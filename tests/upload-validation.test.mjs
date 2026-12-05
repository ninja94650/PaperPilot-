import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  inspectQuarantinedUpload,
  MAX_UPLOAD_BYTES,
  validateUploadIntent,
} from "../lib/server/upload-validation.ts";

const IDEMPOTENCY_KEY = "paperpilot-upload-0001";
const SHA = "a".repeat(64);

function intent(overrides = {}) {
  return {
    fileName: "report.pdf",
    declaredContentType: "application/pdf",
    sizeBytes: 32,
    sha256: SHA,
    ...overrides,
  };
}

function digest(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function inspect(bytes, declaredContentType, overrides = {}) {
  return inspectQuarantinedUpload({
    bytes,
    declaredContentType,
    expectedSizeBytes: bytes.byteLength,
    expectedSha256: digest(bytes),
    ...overrides,
  });
}

test("validates and normalizes an upload intent without trusting the filename as a path", () => {
  const result = validateUploadIntent(intent({ fileName: "  résumé.PDF  ", sha256: SHA.toUpperCase() }), IDEMPOTENCY_KEY);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.fileName, "résumé.PDF");
    assert.equal(result.value.sha256, SHA);
    assert.equal(result.value.idempotencyKey, IDEMPOTENCY_KEY);
  }
});

test("rejects non-object bodies and client-controlled ownership or storage fields", () => {
  assert.equal(validateUploadIntent(null, IDEMPOTENCY_KEY).code, "INVALID_REQUEST");
  assert.equal(validateUploadIntent([], IDEMPOTENCY_KEY).code, "INVALID_REQUEST");
  assert.equal(validateUploadIntent(intent({ ownerId: "user-1" }), IDEMPOTENCY_KEY).code, "INVALID_REQUEST");
  assert.equal(validateUploadIntent(intent({ storagePath: "clean/user/file.pdf" }), IDEMPOTENCY_KEY).code, "INVALID_REQUEST");
});

test("rejects path separators, control characters, empty names and dot segments", () => {
  for (const fileName of ["../report.pdf", "folder\\report.pdf", "folder/report.pdf", "bad\u0000.pdf", " ", ".pdf", "..pdf"]) {
    assert.equal(validateUploadIntent(intent({ fileName }), IDEMPOTENCY_KEY).ok, false, fileName);
  }
});

test("rejects filenames longer than 255 Unicode code points", () => {
  const fileName = "a".repeat(252) + ".pdf";
  assert.equal(validateUploadIntent(intent({ fileName }), IDEMPOTENCY_KEY).code, "INVALID_FILE_NAME");
});

test("requires the declared MIME type and filename extension to agree", () => {
  assert.equal(
    validateUploadIntent(intent({ fileName: "report.png", declaredContentType: "application/pdf" }), IDEMPOTENCY_KEY).code,
    "FILE_EXTENSION_MISMATCH",
  );
});

test("rejects unsupported MIME types", () => {
  assert.equal(validateUploadIntent(intent({ declaredContentType: "application/zip" }), IDEMPOTENCY_KEY).status, 415);
});

test("enforces positive integer sizes and the 20 MiB initial cap", () => {
  assert.equal(validateUploadIntent(intent({ sizeBytes: 0 }), IDEMPOTENCY_KEY).code, "INVALID_SIZE");
  assert.equal(validateUploadIntent(intent({ sizeBytes: 1.5 }), IDEMPOTENCY_KEY).code, "INVALID_SIZE");
  assert.equal(validateUploadIntent(intent({ sizeBytes: MAX_UPLOAD_BYTES + 1 }), IDEMPOTENCY_KEY).status, 413);
});

test("requires a valid SHA-256 digest and an idempotency key", () => {
  assert.equal(validateUploadIntent(intent({ sha256: "not-a-digest" }), IDEMPOTENCY_KEY).code, "INVALID_CHECKSUM");
  assert.equal(validateUploadIntent(intent(), "short").code, "INVALID_IDEMPOTENCY_KEY");
  assert.equal(validateUploadIntent(intent(), undefined).code, "INVALID_IDEMPOTENCY_KEY");
});

test("accepts a matching PDF signature and digest but never authorizes clean promotion", () => {
  const bytes = new TextEncoder().encode("%PDF-1.7\nsynthetic fixture");
  const result = inspect(bytes, "application/pdf");
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.signatureCheck, "matched");
    assert.equal(result.value.container, "pdf");
    assert.equal(result.value.requiresSandboxedParser, true);
    assert.equal(result.value.canPromoteToClean, false);
  }
});

test("finds a PDF header within the first 1024 bytes", () => {
  const bytes = new Uint8Array(40);
  bytes.set(new TextEncoder().encode("%PDF-1.7"), 12);
  assert.equal(inspect(bytes, "application/pdf").ok, true);
});

test("recognizes PNG, JPEG and WebP signatures", () => {
  const fixtures = [
    ["image/png", Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
    ["image/jpeg", Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])],
    ["image/webp", Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0x04, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])],
  ];
  for (const [contentType, bytes] of fixtures) {
    assert.equal(inspect(bytes, contentType).ok, true, contentType);
  }
});

test("recognizes OOXML ZIP headers but requires a separate archive inspection", () => {
  const bytes = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0, 0, 0]);
  for (const contentType of [
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ]) {
    const result = inspect(bytes, contentType);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.container, "ooxml-zip");
      assert.equal(result.value.requiresArchiveInspection, true);
      assert.equal(result.value.canPromoteToClean, false);
    }
  }
});

test("recognizes legacy Office OLE signatures without claiming parser validation", () => {
  const bytes = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  for (const contentType of ["application/msword", "application/vnd.ms-powerpoint"]) {
    const result = inspect(bytes, contentType);
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.container, "legacy-ole");
      assert.equal(result.value.requiresSandboxedParser, true);
      assert.equal(result.value.canPromoteToClean, false);
    }
  }
});

test("rejects a content signature that does not match the declared type", () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
  const result = inspect(jpeg, "application/pdf");
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "CONTENT_SIGNATURE_MISMATCH");
});

test("rejects measured object sizes that differ from the upload intent", () => {
  const bytes = new TextEncoder().encode("%PDF-1.7");
  const result = inspect(bytes, "application/pdf", { expectedSizeBytes: bytes.byteLength + 1 });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "SIZE_MISMATCH");
});

test("rejects checksum mismatches before signature acceptance", () => {
  const bytes = new TextEncoder().encode("%PDF-1.7");
  const result = inspect(bytes, "application/pdf", { expectedSha256: "b".repeat(64) });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "CHECKSUM_MISMATCH");
});

test("rejects invalid expected checksums and unsupported content types", () => {
  const bytes = new TextEncoder().encode("%PDF-1.7");
  assert.equal(inspect(bytes, "application/pdf", { expectedSha256: "bad" }).code, "INVALID_CHECKSUM");
  assert.equal(inspect(bytes, "application/zip").status, 415);
});

test("rejects non-byte input rather than throwing", () => {
  const result = inspectQuarantinedUpload({
    bytes: "not bytes",
    declaredContentType: "application/pdf",
    expectedSizeBytes: 8,
    expectedSha256: SHA,
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.code, "INVALID_REQUEST");
});
