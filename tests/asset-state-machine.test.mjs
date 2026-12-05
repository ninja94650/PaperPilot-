import assert from "node:assert/strict";
import test from "node:test";
import { ASSET_STATES, checkAssetReadyForUse, transitionAssetState } from "../lib/server/asset-state-machine.ts";

const SHA = "a".repeat(64);
const SOURCE_VERSION = "quarantine-version-0001";
const NOW = "2026-12-02T10:00:00.000Z";

function evidence(overrides = {}) {
  return {
    containerType: "pdf",
    sourceObjectVersion: SOURCE_VERSION,
    cleanObjectVersion: "clean-version-0001",
    sourceSha256: SHA,
    cleanObjectSha256: SHA,
    signatureValidation: "passed",
    parserValidation: "passed",
    archiveValidation: "not_applicable",
    malwareScan: "clean",
    cleanPromotion: "completed",
    scannerVersion: "clamav-1.4.2",
    parserVersion: "pdf-parser-1.0.0",
    malwareDefinitionsVersion: "daily-20261202",
    scannedAt: NOW,
    ...overrides,
  };
}
function move(from, to, actor, extra = {}) {
  return transitionAssetState({ from, to, actor, ...extra });
}

test("exports the complete asset state set", () => {
  assert.deepEqual(ASSET_STATES, ["upload_pending", "quarantined", "scan_pending", "scanning", "ready", "rejected", "failed", "expired"]);
});
test("rejects malformed states, actors and request objects", () => {
  assert.equal(transitionAssetState(null).code, "INVALID_REQUEST");
  assert.equal(move("unknown", "quarantined", "upload-service").code, "INVALID_STATE");
  assert.equal(move("upload_pending", "quarantined", "browser").code, "INVALID_ACTOR");
});
test("clients cannot mutate authoritative asset state", () => {
  assert.equal(move("upload_pending", "quarantined", "client").code, "CLIENT_TRANSITION_FORBIDDEN");
  assert.equal(move("scanning", "ready", "client").code, "CLIENT_TRANSITION_FORBIDDEN");
});
test("only upload-service can quarantine a versioned object", () => {
  assert.equal(move("upload_pending", "quarantined", "scanner", { quarantineObjectVersion: "v1" }).code, "ACTOR_NOT_AUTHORIZED");
  assert.equal(move("upload_pending", "quarantined", "upload-service").code, "QUARANTINE_VERSION_REQUIRED");
  assert.equal(move("upload_pending", "quarantined", "upload-service", { quarantineObjectVersion: "v1" }).ok, true);
});
test("outbox dispatch requires a durable event identifier", () => {
  assert.equal(move("quarantined", "scan_pending", "orchestrator").code, "OUTBOX_EVENT_REQUIRED");
  assert.equal(move("quarantined", "scan_pending", "orchestrator", { outboxEventId: "evt-1" }).ok, true);
});
test("scanner claim requires a lease identifier", () => {
  assert.equal(move("scan_pending", "scanning", "scanner").code, "SCAN_LEASE_REQUIRED");
  assert.equal(move("scan_pending", "scanning", "scanner", { scanLeaseId: "lease-1" }).ok, true);
});
test("scan_pending cannot be promoted directly to ready", () => {
  assert.equal(move("scan_pending", "ready", "scanner", { evidence: evidence() }).code, "TRANSITION_NOT_ALLOWED");
});
test("ready promotion requires complete evidence and a matching source digest/version", () => {
  assert.equal(move("scanning", "ready", "scanner").code, "READY_EVIDENCE_REQUIRED");
  assert.equal(move("scanning", "ready", "scanner", {
    expectedSha256: SHA, expectedSourceObjectVersion: SOURCE_VERSION, evidence: evidence(),
  }).ok, true);
  assert.equal(move("scanning", "ready", "scanner", {
    expectedSha256: "b".repeat(64), expectedSourceObjectVersion: SOURCE_VERSION, evidence: evidence(),
  }).code, "READY_EVIDENCE_INVALID");
  assert.equal(move("scanning", "ready", "scanner", {
    expectedSha256: SHA, expectedSourceObjectVersion: "stale-version", evidence: evidence(),
  }).code, "READY_EVIDENCE_INVALID");
});
test("clean promotion must preserve the source bytes and use a distinct object version", () => {
  assert.equal(move("scanning", "ready", "scanner", {
    expectedSha256: SHA, expectedSourceObjectVersion: SOURCE_VERSION,
    evidence: evidence({ cleanObjectSha256: "c".repeat(64) }),
  }).code, "READY_EVIDENCE_INVALID");
  assert.equal(move("scanning", "ready", "scanner", {
    expectedSha256: SHA, expectedSourceObjectVersion: SOURCE_VERSION,
    evidence: evidence({ cleanObjectVersion: SOURCE_VERSION }),
  }).code, "READY_EVIDENCE_INVALID");
});
test("OOXML requires a successful archive inspection", () => {
  assert.equal(move("scanning", "ready", "scanner", {
    expectedSha256: SHA, expectedSourceObjectVersion: SOURCE_VERSION,
    evidence: evidence({ containerType: "ooxml-zip", archiveValidation: "not_applicable" }),
  }).code, "READY_EVIDENCE_INVALID");
  assert.equal(move("scanning", "ready", "scanner", {
    expectedSha256: SHA, expectedSourceObjectVersion: SOURCE_VERSION,
    evidence: evidence({ containerType: "ooxml-zip", archiveValidation: "passed" }),
  }).ok, true);
});
test("ready evidence requires clean scan, parser provenance and valid timestamp", () => {
  assert.equal(move("scanning", "ready", "scanner", {
    expectedSha256: SHA, expectedSourceObjectVersion: SOURCE_VERSION,
    evidence: evidence({ malwareScan: "unknown" }),
  }).code, "READY_EVIDENCE_INVALID");
  assert.equal(move("scanning", "ready", "scanner", {
    expectedSha256: SHA, expectedSourceObjectVersion: SOURCE_VERSION,
    evidence: evidence({ scannedAt: "not-a-date" }),
  }).code, "READY_EVIDENCE_INVALID");
});
test("scanner rejection requires a stable allowlisted reason", () => {
  assert.equal(move("scanning", "rejected", "scanner").code, "REJECTION_CODE_REQUIRED");
  assert.equal(move("scanning", "rejected", "scanner", { rejectionCode: "document contents" }).code, "INVALID_REJECTION_CODE");
  assert.equal(move("scanning", "rejected", "scanner", { rejectionCode: "MALWARE_DETECTED" }).ok, true);
});
test("failure transitions require a stable allowlisted code", () => {
  assert.equal(move("scanning", "failed", "scanner").code, "FAILURE_CODE_REQUIRED");
  assert.equal(move("scanning", "failed", "scanner", { failureCode: "raw parser exception" }).code, "INVALID_FAILURE_CODE");
  assert.equal(move("scan_pending", "failed", "orchestrator", { failureCode: "QUEUE_FAILED" }).ok, true);
});
test("failed assets retry only within a bounded, retryable policy", () => {
  assert.equal(move("failed", "scan_pending", "orchestrator").code, "RETRY_POLICY_REQUIRED");
  assert.equal(move("failed", "scan_pending", "orchestrator", { retry: { retryable: false, attempt: 1, maxAttempts: 3 } }).code, "RETRY_NOT_ALLOWED");
  assert.equal(move("failed", "scan_pending", "orchestrator", { retry: { retryable: true, attempt: 3, maxAttempts: 3 } }).code, "RETRY_EXHAUSTED");
  assert.equal(move("failed", "scan_pending", "orchestrator", { retry: { retryable: true, attempt: 1, maxAttempts: 3 } }).ok, true);
});
test("stale scanner lease recovery requires expiry and remaining retry budget", () => {
  const retry = { retryable: true, attempt: 1, maxAttempts: 3 };
  assert.equal(move("scanning", "scan_pending", "orchestrator", {
    retry, now: NOW, leaseExpiresAt: "2026-12-02T10:01:00.000Z",
  }).code, "LEASE_NOT_EXPIRED");
  assert.equal(move("scanning", "scan_pending", "orchestrator", {
    retry, now: NOW, leaseExpiresAt: "2026-12-02T09:59:00.000Z",
  }).ok, true);
});
test("retention cannot expire an asset before its deadline", () => {
  assert.equal(move("quarantined", "expired", "retention-worker", {
    now: NOW, retentionDeadlineAt: "2026-12-02T10:01:00.000Z",
  }).code, "RETENTION_NOT_DUE");
  assert.equal(move("quarantined", "expired", "retention-worker", {
    now: NOW, retentionDeadlineAt: NOW,
  }).ok, true);
});
test("active scans cannot be expired and only retention-worker can expire", () => {
  assert.equal(move("scanning", "expired", "retention-worker", {
    now: NOW, retentionDeadlineAt: "2026-12-02T09:00:00.000Z",
  }).code, "ACTOR_NOT_AUTHORIZED");
  assert.equal(move("ready", "expired", "scanner", {
    now: NOW, retentionDeadlineAt: "2026-12-02T09:00:00.000Z",
  }).code, "ACTOR_NOT_AUTHORIZED");
});
test("expired is terminal and same-state transitions are rejected", () => {
  assert.equal(move("expired", "scan_pending", "orchestrator", {
    retry: { retryable: true, attempt: 1, maxAttempts: 3 },
  }).code, "TRANSITION_NOT_ALLOWED");
  assert.equal(move("ready", "ready", "scanner").code, "TRANSITION_NOT_ALLOWED");
});
test("only ready assets pass the clean-use status gate", () => {
  assert.deepEqual(checkAssetReadyForUse("ready"), { ok: true, state: "ready" });
  for (const state of ASSET_STATES.filter((item) => item !== "ready")) {
    assert.deepEqual(checkAssetReadyForUse(state), { ok: false, code: "ASSET_NOT_READY" });
  }
  assert.deepEqual(checkAssetReadyForUse(undefined), { ok: false, code: "ASSET_NOT_READY" });
});
