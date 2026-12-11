// Server-only policy guard. This is not an authentication, database or storage boundary.
export const ASSET_STATES = [
  "upload_pending", "quarantined", "scan_pending", "scanning",
  "ready", "rejected", "failed", "expired",
] as const;

export type AssetState = (typeof ASSET_STATES)[number];
export const ASSET_ACTORS = ["client", "upload-service", "orchestrator", "scanner", "retention-worker"] as const;
export type AssetActor = (typeof ASSET_ACTORS)[number];

export const ASSET_FAILURE_CODES = [
  "SCANNER_UNAVAILABLE", "SCAN_TIMEOUT", "PARSER_FAILED", "STORAGE_FAILED", "QUEUE_FAILED",
] as const;
export type AssetFailureCode = (typeof ASSET_FAILURE_CODES)[number];

export const ASSET_REJECTION_CODES = [
  "MALWARE_DETECTED", "FILE_SIGNATURE_MISMATCH", "UNSUPPORTED_FORMAT",
  "ARCHIVE_POLICY_VIOLATION", "PARSER_REJECTED", "ENCRYPTED_UNSUPPORTED",
] as const;
export type AssetRejectionCode = (typeof ASSET_REJECTION_CODES)[number];

export type AssetTransitionErrorCode =
  | "INVALID_REQUEST" | "INVALID_STATE" | "INVALID_ACTOR" | "CLIENT_TRANSITION_FORBIDDEN"
  | "TRANSITION_NOT_ALLOWED" | "ACTOR_NOT_AUTHORIZED" | "QUARANTINE_VERSION_REQUIRED"
  | "OUTBOX_EVENT_REQUIRED" | "SCAN_LEASE_REQUIRED" | "READY_EVIDENCE_REQUIRED"
  | "READY_EVIDENCE_INVALID" | "REJECTION_CODE_REQUIRED" | "INVALID_REJECTION_CODE"
  | "FAILURE_CODE_REQUIRED" | "INVALID_FAILURE_CODE" | "RETRY_POLICY_REQUIRED"
  | "RETRY_NOT_ALLOWED" | "RETRY_EXHAUSTED" | "LEASE_NOT_EXPIRED"
  | "RETENTION_DEADLINE_REQUIRED" | "RETENTION_NOT_DUE";

export type AssetTransitionFailure = {
  ok: false;
  code: AssetTransitionErrorCode;
  message: string;
};

export type AssetTransitionResult =
  | { ok: true; value: { from: AssetState; to: AssetState; actor: AssetActor; reasonCode?: AssetFailureCode | AssetRejectionCode } }
  | AssetTransitionFailure;

export type ReadyEvidence = {
  containerType: "pdf" | "raster" | "ooxml-zip" | "legacy-ole";
  sourceObjectVersion: string;
  cleanObjectVersion: string;
  sourceSha256: string;
  cleanObjectSha256: string;
  signatureValidation: "passed";
  parserValidation: "passed";
  archiveValidation: "passed" | "not_applicable";
  malwareScan: "clean";
  cleanPromotion: "completed";
  scannerVersion: string;
  parserVersion: string;
  malwareDefinitionsVersion: string;
  scannedAt: string;
};

const SHA256 = /^[a-fA-F0-9]{64}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/;
const MAX_SCAN_ATTEMPTS = 5;
const STATES = new Set<string>(ASSET_STATES);
const ACTORS = new Set<string>(ASSET_ACTORS);
const FAILURE_CODES = new Set<string>(ASSET_FAILURE_CODES);
const REJECTION_CODES = new Set<string>(ASSET_REJECTION_CODES);

const TRANSITIONS: Record<string, AssetActor> = {
  "upload_pending:quarantined": "upload-service",
  "quarantined:scan_pending": "orchestrator",
  "quarantined:failed": "orchestrator",
  "scan_pending:scanning": "scanner",
  "scan_pending:failed": "orchestrator",
  "scanning:ready": "scanner",
  "scanning:rejected": "scanner",
  "scanning:failed": "scanner",
  "failed:scan_pending": "orchestrator",
  "scanning:scan_pending": "orchestrator",
};

const EXPIRABLE: readonly AssetState[] = [
  "upload_pending", "quarantined", "scan_pending", "failed", "ready", "rejected",
];

function fail(code: AssetTransitionErrorCode, message: string): AssetTransitionFailure {
  return { ok: false, code, message };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function identifier(value: unknown, max = 256): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max &&
    !/[\u0000-\u001f\u007f-\u009f]/.test(value);
}

function timestamp(value: unknown): number | null {
  if (typeof value !== "string" || !ISO_UTC.test(value)) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function validReadyEvidence(
  value: unknown,
  expectedSha256: unknown,
  expectedSourceObjectVersion: unknown,
): value is ReadyEvidence {
  if (!isRecord(value) || typeof expectedSha256 !== "string" || !SHA256.test(expectedSha256) ||
      !identifier(expectedSourceObjectVersion)) return false;

  const allowed = new Set([
    "containerType", "sourceObjectVersion", "cleanObjectVersion", "sourceSha256",
    "cleanObjectSha256", "signatureValidation", "parserValidation", "archiveValidation",
    "malwareScan", "cleanPromotion", "scannerVersion", "parserVersion",
    "malwareDefinitionsVersion", "scannedAt",
  ]);
  if (Object.keys(value).some((key) => !allowed.has(key))) return false;

  const digest = expectedSha256.toLowerCase();
  if (!["pdf", "raster", "ooxml-zip", "legacy-ole"].includes(String(value.containerType))) return false;
  if (!identifier(value.sourceObjectVersion) || value.sourceObjectVersion !== expectedSourceObjectVersion) return false;
  if (!identifier(value.cleanObjectVersion) || value.cleanObjectVersion === value.sourceObjectVersion) return false;
  if (typeof value.sourceSha256 !== "string" || !SHA256.test(value.sourceSha256) || value.sourceSha256.toLowerCase() !== digest) return false;
  if (typeof value.cleanObjectSha256 !== "string" || !SHA256.test(value.cleanObjectSha256) || value.cleanObjectSha256.toLowerCase() !== digest) return false;
  if (value.signatureValidation !== "passed" || value.parserValidation !== "passed") return false;
  if (value.malwareScan !== "clean" || value.cleanPromotion !== "completed") return false;
  if (value.archiveValidation !== "passed" && value.archiveValidation !== "not_applicable") return false;
  if (value.containerType === "ooxml-zip" && value.archiveValidation !== "passed") return false;
  if (!identifier(value.scannerVersion, 128) || !identifier(value.parserVersion, 128) ||
      !identifier(value.malwareDefinitionsVersion, 128)) return false;
  return timestamp(value.scannedAt) !== null;
}

function retryAllowed(value: unknown): true | AssetTransitionFailure {
  if (!isRecord(value) || typeof value.retryable !== "boolean" ||
      typeof value.attempt !== "number" || !Number.isSafeInteger(value.attempt) ||
      typeof value.maxAttempts !== "number" || !Number.isSafeInteger(value.maxAttempts)) {
    return fail("RETRY_POLICY_REQUIRED", "A bounded retry policy is required.");
  }
  if (!value.retryable) return fail("RETRY_NOT_ALLOWED", "This failure is not eligible for retry.");
  if (value.attempt < 1 || value.maxAttempts < 1 || value.maxAttempts > MAX_SCAN_ATTEMPTS) {
    return fail("RETRY_POLICY_REQUIRED", "The retry policy is outside the supported bounds.");
  }
  if (value.attempt >= value.maxAttempts) return fail("RETRY_EXHAUSTED", "The configured retry budget is exhausted.");
  return true;
}

/**
 * Validates a proposed state transition. The actor must be derived by a trusted
 * server component; this pure function does not authenticate callers or make
 * a database transition atomic.
 */
export function transitionAssetState(input: unknown): AssetTransitionResult {
  if (!isRecord(input)) return fail("INVALID_REQUEST", "A transition request object is required.");

  const { from, to, actor } = input;
  if (typeof from !== "string" || !STATES.has(from) || typeof to !== "string" || !STATES.has(to)) {
    return fail("INVALID_STATE", "The source or target asset state is invalid.");
  }
  if (typeof actor !== "string" || !ACTORS.has(actor)) return fail("INVALID_ACTOR", "The transition actor is invalid.");
  if (actor === "client") return fail("CLIENT_TRANSITION_FORBIDDEN", "Clients cannot change authoritative asset state.");
  if (from === to) return fail("TRANSITION_NOT_ALLOWED", "An asset cannot transition to its current state.");

  if (to === "expired") {
    if (actor !== "retention-worker" || !EXPIRABLE.includes(from as AssetState)) {
      return fail("ACTOR_NOT_AUTHORIZED", "Only the retention worker may expire an eligible asset.");
    }
    const now = timestamp(input.now);
    const deadline = timestamp(input.retentionDeadlineAt);
    if (now === null || deadline === null) {
      return fail("RETENTION_DEADLINE_REQUIRED", "A valid server time and retention deadline are required.");
    }
    if (now < deadline) return fail("RETENTION_NOT_DUE", "The asset retention deadline has not elapsed.");
    return { ok: true, value: { from: from as AssetState, to: "expired", actor: "retention-worker" } };
  }

  const expectedActor = TRANSITIONS[from + ":" + to];
  if (!expectedActor) return fail("TRANSITION_NOT_ALLOWED", "The requested asset state transition is not permitted.");
  if (actor !== expectedActor) return fail("ACTOR_NOT_AUTHORIZED", "The actor is not authorized for this transition.");

  if (from === "upload_pending" && to === "quarantined" && !identifier(input.quarantineObjectVersion)) {
    return fail("QUARANTINE_VERSION_REQUIRED", "A versioned quarantine object is required.");
  }
  if (from === "quarantined" && to === "scan_pending" && !identifier(input.outboxEventId)) {
    return fail("OUTBOX_EVENT_REQUIRED", "A durable scan outbox event identifier is required.");
  }
  if (from === "scan_pending" && to === "scanning" && !identifier(input.scanLeaseId)) {
    return fail("SCAN_LEASE_REQUIRED", "A scanner lease identifier is required.");
  }

  let reasonCode: AssetFailureCode | AssetRejectionCode | undefined;
  if (to === "ready") {
    if (input.evidence === undefined || input.evidence === null) {
      return fail("READY_EVIDENCE_REQUIRED", "Complete validation, scan and promotion evidence is required.");
    }
    if (!validReadyEvidence(input.evidence, input.expectedSha256, input.expectedSourceObjectVersion)) {
      return fail("READY_EVIDENCE_INVALID", "Ready evidence does not match the source object and required security gates.");
    }
  }
  if (to === "rejected") {
    if (typeof input.rejectionCode !== "string") return fail("REJECTION_CODE_REQUIRED", "A stable rejection code is required.");
    if (!REJECTION_CODES.has(input.rejectionCode)) return fail("INVALID_REJECTION_CODE", "The rejection code is not recognized.");
    reasonCode = input.rejectionCode as AssetRejectionCode;
  }
  if (to === "failed") {
    if (typeof input.failureCode !== "string") return fail("FAILURE_CODE_REQUIRED", "A stable failure code is required.");
    if (!FAILURE_CODES.has(input.failureCode)) return fail("INVALID_FAILURE_CODE", "The failure code is not recognized.");
    reasonCode = input.failureCode as AssetFailureCode;
  }
  if (to === "scan_pending" && (from === "failed" || from === "scanning")) {
    const retry = retryAllowed(input.retry);
    if (retry !== true) return retry;
  }
  if (from === "scanning" && to === "scan_pending") {
    const now = timestamp(input.now);
    const leaseExpiresAt = timestamp(input.leaseExpiresAt);
    if (now === null || leaseExpiresAt === null || now < leaseExpiresAt) {
      return fail("LEASE_NOT_EXPIRED", "A valid expired scanner lease and server time are required.");
    }
  }

  return {
    ok: true,
    value: {
      from: from as AssetState,
      to: to as AssetState,
      actor: actor as AssetActor,
      ...(reasonCode ? { reasonCode } : {}),
    },
  };
}

export type AssetReadinessResult =
  | { ok: true; state: "ready" }
  | { ok: false; code: "ASSET_NOT_READY" };

/** Status gate only. Perform user/tenant authorization separately before calling this. */
export function checkAssetReadyForUse(state: unknown): AssetReadinessResult {
  return state === "ready" ? { ok: true, state: "ready" } : { ok: false, code: "ASSET_NOT_READY" };
}
