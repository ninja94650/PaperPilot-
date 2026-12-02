import assert from "node:assert/strict";
import test from "node:test";
import {
  OOXML_ARCHIVE_LIMITS,
  validateOoxmlArchiveManifest,
} from "../lib/server/ooxml-archive-policy.ts";

function entry(path, overrides = {}) {
  return {
    path,
    compressedBytes: 100,
    expandedBytes: 500,
    compressionMethod: 8,
    isDirectory: false,
    encrypted: false,
    symlink: false,
    ...overrides,
  };
}

function manifest(kind = "docx", entries = null, overrides = {}) {
  const required = kind === "pptx"
    ? ["[Content_Types].xml", "_rels/.rels", "ppt/presentation.xml"]
    : ["[Content_Types].xml", "_rels/.rels", "word/document.xml"];
  return {
    entries: entries ?? required.map((path) => entry(path)),
    xmlSafety: {
      doctypeDeclarations: 0,
      externalEntityDeclarations: 0,
      externalEntityResolutions: 0,
      networkFetches: 0,
    },
    macroIndicators: {
      macroEnabledContentType: false,
      vbaProjectPart: false,
    },
    ...overrides,
  };
}

test("accepts a bounded DOCX manifest but never authorizes clean promotion", () => {
  const result = validateOoxmlArchiveManifest(manifest(), "docx");
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.archiveValidation, "passed");
    assert.equal(result.value.requiresMalwareScan, true);
    assert.equal(result.value.canPromoteToClean, false);
    assert.equal(result.value.documentKind, "docx");
    assert.equal(result.value.entryCount, 3);
    assert.equal(result.value.expandedBytes, 1500);
  }
});

test("accepts a bounded PPTX manifest", () => {
  const result = validateOoxmlArchiveManifest(manifest("pptx"), "pptx");
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.value.documentKind, "pptx");
});

test("rejects invalid manifests and unknown top-level fields", () => {
  assert.equal(validateOoxmlArchiveManifest(null, "docx").code, "INVALID_MANIFEST");
  assert.equal(validateOoxmlArchiveManifest(manifest("docx", []), "docx").code, "INVALID_MANIFEST");
  assert.equal(
    validateOoxmlArchiveManifest(manifest("docx", null, { ownerId: "user-1" }), "docx").code,
    "INVALID_MANIFEST",
  );
  assert.equal(validateOoxmlArchiveManifest(manifest(), "xlsm").code, "INVALID_MANIFEST");
});

test("rejects excessive entry counts before inspecting individual descriptors", () => {
  const entries = Array.from(
    { length: OOXML_ARCHIVE_LIMITS.maxEntries + 1 },
    (_, index) => entry("part-" + index + ".xml"),
  );
  assert.equal(validateOoxmlArchiveManifest(manifest("docx", entries), "docx").code, "ENTRY_COUNT_EXCEEDED");
});

test("rejects absolute paths, traversal, backslashes, drive paths and empty segments", () => {
  const unsafe = [
    "../word/document.xml",
    "/word/document.xml",
    "C:/word/document.xml",
    "word\\document.xml",
    "word//document.xml",
    "word/../document.xml",
    "word/./document.xml",
    "word/",
    "bad" + String.fromCharCode(0) + "name.xml",
  ];
  for (const path of unsafe) {
    const result = validateOoxmlArchiveManifest(
      manifest("docx", [entry(path), entry("_rels/.rels"), entry("[Content_Types].xml")]),
      "docx",
    );
    assert.equal(result.code, "UNSAFE_ENTRY_PATH", path);
  }
});

test("rejects duplicate and case-colliding entry paths", () => {
  const entries = [
    entry("[Content_Types].xml"),
    entry("_rels/.rels"),
    entry("word/document.xml"),
    entry("WORD/Document.xml"),
  ];
  assert.equal(validateOoxmlArchiveManifest(manifest("docx", entries), "docx").code, "DUPLICATE_ENTRY_PATH");
});

test("enforces path length and nesting depth", () => {
  const tooLong = "a".repeat(OOXML_ARCHIVE_LIMITS.maxPathLength + 1) + ".xml";
  assert.equal(
    validateOoxmlArchiveManifest(manifest("docx", [entry(tooLong)]), "docx").code,
    "UNSAFE_ENTRY_PATH",
  );
  const deep = Array.from({ length: OOXML_ARCHIVE_LIMITS.maxPathDepth + 1 }, () => "a").join("/") + "/part.xml";
  assert.equal(
    validateOoxmlArchiveManifest(manifest("docx", [entry(deep)]), "docx").code,
    "UNSAFE_ENTRY_PATH",
  );
});

test("rejects encrypted and symbolic-link entries", () => {
  assert.equal(
    validateOoxmlArchiveManifest(manifest("docx", [entry("x.xml", { encrypted: true })]), "docx").code,
    "ENCRYPTED_ENTRY",
  );
  assert.equal(
    validateOoxmlArchiveManifest(manifest("docx", [entry("x.xml", { symlink: true })]), "docx").code,
    "SYMLINK_ENTRY",
  );
});

test("rejects unsupported compression methods and inconsistent stored entries", () => {
  assert.equal(
    validateOoxmlArchiveManifest(manifest("docx", [entry("x.xml", { compressionMethod: 12 })]), "docx").code,
    "UNSUPPORTED_COMPRESSION",
  );
  assert.equal(
    validateOoxmlArchiveManifest(
      manifest("docx", [entry("x.xml", { compressionMethod: 0, compressedBytes: 10, expandedBytes: 11 })]),
      "docx",
    ).code,
    "STORED_SIZE_MISMATCH",
  );
});

test("rejects invalid, negative and unsafe integer size metadata", () => {
  for (const value of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, "100"]) {
    assert.equal(
      validateOoxmlArchiveManifest(manifest("docx", [entry("x.xml", { expandedBytes: value })]), "docx").code,
      "INVALID_ENTRY_METADATA",
    );
  }
});

test("rejects per-entry expanded-size excess", () => {
  assert.equal(
    validateOoxmlArchiveManifest(
      manifest("docx", [entry("x.xml", {
        compressedBytes: 400_000,
        expandedBytes: OOXML_ARCHIVE_LIMITS.maxEntryExpandedBytes + 1,
      })]),
      "docx",
    ).code,
    "ENTRY_EXPANDED_SIZE_EXCEEDED",
  );
});

test("rejects aggregate expanded-size excess", () => {
  const entries = [
    entry("[Content_Types].xml", { compressedBytes: 300_000, expandedBytes: 30_000_000 }),
    entry("_rels/.rels", { compressedBytes: 300_000, expandedBytes: 30_000_000 }),
    entry("word/document.xml", { compressedBytes: 300_000, expandedBytes: 30_000_000 }),
    entry("word/styles.xml", { compressedBytes: 300_000, expandedBytes: 30_000_000 }),
  ];
  assert.equal(validateOoxmlArchiveManifest(manifest("docx", entries), "docx").code, "EXPANDED_SIZE_EXCEEDED");
});

test("rejects compressed package size excess", () => {
  assert.equal(
    validateOoxmlArchiveManifest(
      manifest("docx", [entry("x.xml", {
        compressedBytes: OOXML_ARCHIVE_LIMITS.maxTotalCompressedBytes + 1,
        expandedBytes: OOXML_ARCHIVE_LIMITS.maxTotalCompressedBytes + 1,
        compressionMethod: 0,
      })]),
      "docx",
    ).code,
    "COMPRESSED_SIZE_EXCEEDED",
  );
});

test("rejects per-entry and aggregate compression-ratio bombs", () => {
  assert.equal(
    validateOoxmlArchiveManifest(
      manifest("docx", [entry("x.xml", { compressedBytes: 1, expandedBytes: 101 })]),
      "docx",
    ).code,
    "COMPRESSION_RATIO_EXCEEDED",
  );
  assert.equal(
    validateOoxmlArchiveManifest(
      manifest("docx", [entry("x.xml", { compressedBytes: 0, expandedBytes: 1 })]),
      "docx",
    ).code,
    "COMPRESSION_RATIO_EXCEEDED",
  );
});

test("rejects nested archive payloads", () => {
  assert.equal(
    validateOoxmlArchiveManifest(manifest("docx", [entry("word/embeddings/attached.zip")]), "docx").code,
    "NESTED_ARCHIVE_UNSUPPORTED",
  );
});

test("requires the correct OOXML package parts for the validated document kind", () => {
  assert.equal(
    validateOoxmlArchiveManifest(
      manifest("docx", [entry("[Content_Types].xml"), entry("_rels/.rels"), entry("ppt/presentation.xml")]),
      "docx",
    ).code,
    "MISSING_REQUIRED_PART",
  );
  assert.equal(
    validateOoxmlArchiveManifest(
      manifest("pptx", [entry("[Content_Types].xml"), entry("_rels/.rels"), entry("word/document.xml")]),
      "pptx",
    ).code,
    "MISSING_REQUIRED_PART",
  );
});

test("rejects macro-enabled content types and VBA project parts", () => {
  assert.equal(
    validateOoxmlArchiveManifest(
      manifest("docx", null, { macroIndicators: { macroEnabledContentType: true, vbaProjectPart: false } }),
      "docx",
    ).code,
    "MACRO_ENABLED_UNSUPPORTED",
  );
  assert.equal(
    validateOoxmlArchiveManifest(
      manifest("docx", [
        entry("[Content_Types].xml"),
        entry("_rels/.rels"),
        entry("word/document.xml"),
        entry("word/vbaProject.bin"),
      ]),
      "docx",
    ).code,
    "MACRO_ENABLED_UNSUPPORTED",
  );
});

test("rejects DTD, external-entity and parser network-access findings", () => {
  for (const field of [
    "doctypeDeclarations",
    "externalEntityDeclarations",
    "externalEntityResolutions",
    "networkFetches",
  ]) {
    const xmlSafety = { ...manifest().xmlSafety, [field]: 1 };
    assert.equal(
      validateOoxmlArchiveManifest(manifest("docx", null, { xmlSafety }), "docx").code,
      "XML_POLICY_VIOLATION",
      field,
    );
  }
});

test("rejects directory entries that claim payload bytes", () => {
  assert.equal(
    validateOoxmlArchiveManifest(
      manifest("docx", [entry("word/", { isDirectory: true, compressedBytes: 1, expandedBytes: 1 })]),
      "docx",
    ).code,
    "DIRECTORY_METADATA_INVALID",
  );
});
