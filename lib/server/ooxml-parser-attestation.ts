import {
  validateOoxmlArchiveManifest,
  type OoxmlDocumentKind,
  type OoxmlArchivePolicyResult,
} from "./ooxml-archive-policy.ts";

export type ExpectedOoxmlParserSource = {
  bucket: string;
  objectKey: string;
  objectVersion: string;
  sha256: string;
  documentKind: OoxmlDocumentKind;
  parserName: string;
  parserVersion: string;
  parserImageDigest: string;
};

export type OoxmlParserAttestationResult =
  | {
      ok: true;
      archive: Extract<OoxmlArchivePolicyResult, { ok: true }>["value"];
      sourceBinding: "matched";
      parserBinding: "matched";
      canPromoteToClean: false;
    }
  | {
      ok: false;
      code: "INVALID_EXPECTED_SOURCE" | "INVALID_ATTESTATION" | "SOURCE_MISMATCH" | "PARSER_MISMATCH" | "ARCHIVE_POLICY_REJECTED";
      message: string;
      archiveCode?: string;
    };

const SHA256 = /^[a-f0-9]{64}$/;
const IMAGE_DIGEST = /^sha256:[a-f0-9]{64}$/;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.trim() === value;
}

/**
 * Binds an untrusted parser report to the exact object version and parser
 * deployment selected by trusted orchestration code.
 *
 * This is an identity/consistency check, NOT cryptographic authentication of
 * the worker. The caller must authenticate the worker channel or verify a
 * signed attestation before trusting this report.
 */
export function validateOoxmlParserAttestation(
  report: unknown,
  expected: ExpectedOoxmlParserSource,
): OoxmlParserAttestationResult {
  if (
    !record(expected) ||
    !nonEmpty(expected.bucket) ||
    !nonEmpty(expected.objectKey) ||
    !nonEmpty(expected.objectVersion) ||
    !SHA256.test(expected.sha256) ||
    (expected.documentKind !== "docx" && expected.documentKind !== "pptx") ||
    !nonEmpty(expected.parserName) ||
    !nonEmpty(expected.parserVersion) ||
    !IMAGE_DIGEST.test(expected.parserImageDigest)
  ) {
    return { ok: false, code: "INVALID_EXPECTED_SOURCE", message: "Trusted parser expectations are incomplete or invalid." };
  }

  const keys = ["bucket", "objectKey", "objectVersion", "sha256", "documentKind", "parserName", "parserVersion", "parserImageDigest", "manifest"];
  if (!record(report) || Object.keys(report).length !== keys.length || !keys.every((key) => key in report)) {
    return { ok: false, code: "INVALID_ATTESTATION", message: "The parser attestation has an invalid shape." };
  }

  const sourceMatches =
    report.bucket === expected.bucket &&
    report.objectKey === expected.objectKey &&
    report.objectVersion === expected.objectVersion &&
    report.sha256 === expected.sha256 &&
    report.documentKind === expected.documentKind;
  if (!sourceMatches) {
    return { ok: false, code: "SOURCE_MISMATCH", message: "Parser output does not identify the exact quarantined object version and digest." };
  }

  const parserMatches =
    report.parserName === expected.parserName &&
    report.parserVersion === expected.parserVersion &&
    report.parserImageDigest === expected.parserImageDigest;
  if (!parserMatches) {
    return { ok: false, code: "PARSER_MISMATCH", message: "Parser provenance does not match the worker image selected by the orchestrator." };
  }

  const archive = validateOoxmlArchiveManifest(report.manifest, expected.documentKind);
  if (!archive.ok) {
    return { ok: false, code: "ARCHIVE_POLICY_REJECTED", message: "The parser manifest failed OOXML archive policy.", archiveCode: archive.code };
  }

  return {
    ok: true,
    archive: archive.value,
    sourceBinding: "matched",
    parserBinding: "matched",
    canPromoteToClean: false,
  };
}
