import assert from "node:assert/strict";
import test from "node:test";
import { validateOoxmlParserAttestation } from "../lib/server/ooxml-parser-attestation.ts";

const expected = {
  bucket: "quarantine",
  objectKey: "tenant-a/random-object",
  objectVersion: "version-17",
  sha256: "a".repeat(64),
  documentKind: "docx",
  parserName: "paperpilot-ooxml-parser",
  parserVersion: "1.4.2",
  parserImageDigest: "sha256:" + "b".repeat(64),
};

function report(overrides = {}) {
  return {
    ...expected,
    manifest: {
      entries: [
        { path: "[Content_Types].xml", compressedBytes: 100, expandedBytes: 500, compressionMethod: 8, isDirectory: false, encrypted: false, symlink: false },
        { path: "_rels/.rels", compressedBytes: 100, expandedBytes: 500, compressionMethod: 8, isDirectory: false, encrypted: false, symlink: false },
        { path: "word/document.xml", compressedBytes: 100, expandedBytes: 500, compressionMethod: 8, isDirectory: false, encrypted: false, symlink: false },
      ],
      xmlSafety: { doctypeDeclarations: 0, externalEntityDeclarations: 0, externalEntityResolutions: 0, networkFetches: 0 },
      macroIndicators: { macroEnabledContentType: false, vbaProjectPart: false },
    },
    ...overrides,
  };
}

test("accepts a report bound to exact source version, digest and parser image without authorizing promotion", () => {
  const result = validateOoxmlParserAttestation(report(), expected);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.sourceBinding, "matched");
    assert.equal(result.parserBinding, "matched");
    assert.equal(result.canPromoteToClean, false);
    assert.equal(result.archive.documentKind, "docx");
  }
});

test("rejects missing, malformed and unknown attestation fields", () => {
  assert.equal(validateOoxmlParserAttestation(null, expected).code, "INVALID_ATTESTATION");
  assert.equal(validateOoxmlParserAttestation(report({ unexpected: true }), expected).code, "INVALID_ATTESTATION");
  assert.equal(validateOoxmlParserAttestation(report({ objectVersion: undefined }), expected).code, "SOURCE_MISMATCH");
});

test("rejects a different quarantine bucket or object key", () => {
  assert.equal(validateOoxmlParserAttestation(report({ bucket: "documents" }), expected).code, "SOURCE_MISMATCH");
  assert.equal(validateOoxmlParserAttestation(report({ objectKey: "tenant-a/other-object" }), expected).code, "SOURCE_MISMATCH");
});

test("rejects stale object versions and digest substitution", () => {
  assert.equal(validateOoxmlParserAttestation(report({ objectVersion: "version-16" }), expected).code, "SOURCE_MISMATCH");
  assert.equal(validateOoxmlParserAttestation(report({ sha256: "c".repeat(64) }), expected).code, "SOURCE_MISMATCH");
});

test("rejects document-kind substitution", () => {
  assert.equal(validateOoxmlParserAttestation(report({ documentKind: "pptx" }), expected).code, "SOURCE_MISMATCH");
});

test("rejects parser name, version or immutable image digest mismatch", () => {
  assert.equal(validateOoxmlParserAttestation(report({ parserName: "other-parser" }), expected).code, "PARSER_MISMATCH");
  assert.equal(validateOoxmlParserAttestation(report({ parserVersion: "1.4.1" }), expected).code, "PARSER_MISMATCH");
  assert.equal(validateOoxmlParserAttestation(report({ parserImageDigest: "sha256:" + "c".repeat(64) }), expected).code, "PARSER_MISMATCH");
});

test("rejects invalid trusted expectations before evaluating the report", () => {
  assert.equal(validateOoxmlParserAttestation(report(), { ...expected, sha256: "not-a-digest" }).code, "INVALID_EXPECTED_SOURCE");
  assert.equal(validateOoxmlParserAttestation(report(), { ...expected, parserImageDigest: "latest" }).code, "INVALID_EXPECTED_SOURCE");
});

test("rejects an archive manifest that fails policy even when source and parser match", () => {
  const invalid = report({
    manifest: {
      entries: [
        { path: "../escape", compressedBytes: 1, expandedBytes: 1, compressionMethod: 0, isDirectory: false, encrypted: false, symlink: false },
      ],
      xmlSafety: { doctypeDeclarations: 0, externalEntityDeclarations: 0, externalEntityResolutions: 0, networkFetches: 0 },
      macroIndicators: { macroEnabledContentType: false, vbaProjectPart: false },
    },
  });
  assert.equal(validateOoxmlParserAttestation(invalid, expected).code, "ARCHIVE_POLICY_REJECTED");
});
