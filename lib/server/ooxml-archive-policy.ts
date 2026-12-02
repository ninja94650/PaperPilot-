// Server-only OOXML archive manifest policy. This is not a ZIP/XML parser.
// Call only with a bounded manifest emitted by an isolated parser worker.
export const OOXML_ARCHIVE_LIMITS = Object.freeze({
  maxEntries: 2_000,
  maxPathDepth: 12,
  maxPathLength: 512,
  maxEntryExpandedBytes: 32 * 1024 * 1024,
  maxTotalExpandedBytes: 100 * 1024 * 1024,
  maxTotalCompressedBytes: 20 * 1024 * 1024,
  maxCompressionRatio: 100,
});

export type OoxmlDocumentKind = "docx" | "pptx";

export type OoxmlArchivePolicyCode =
  | "INVALID_MANIFEST"
  | "ENTRY_COUNT_EXCEEDED"
  | "UNSAFE_ENTRY_PATH"
  | "DUPLICATE_ENTRY_PATH"
  | "ENCRYPTED_ENTRY"
  | "SYMLINK_ENTRY"
  | "INVALID_ENTRY_METADATA"
  | "DIRECTORY_METADATA_INVALID"
  | "UNSUPPORTED_COMPRESSION"
  | "STORED_SIZE_MISMATCH"
  | "ENTRY_EXPANDED_SIZE_EXCEEDED"
  | "COMPRESSED_SIZE_EXCEEDED"
  | "EXPANDED_SIZE_EXCEEDED"
  | "COMPRESSION_RATIO_EXCEEDED"
  | "NESTED_ARCHIVE_UNSUPPORTED"
  | "MACRO_ENABLED_UNSUPPORTED"
  | "XML_POLICY_VIOLATION"
  | "MISSING_REQUIRED_PART";

export type OoxmlArchivePolicyFailure = {
  ok: false;
  code: OoxmlArchivePolicyCode;
  message: string;
};

export type OoxmlArchivePolicySuccess = {
  ok: true;
  value: {
    documentKind: OoxmlDocumentKind;
    entryCount: number;
    compressedBytes: number;
    expandedBytes: number;
    maxCompressionRatio: number;
    archiveValidation: "passed";
    requiresMalwareScan: true;
    canPromoteToClean: false;
  };
};

export type OoxmlArchivePolicyResult =
  | OoxmlArchivePolicySuccess
  | OoxmlArchivePolicyFailure;

const ENTRY_KEYS = [
  "path",
  "compressedBytes",
  "expandedBytes",
  "compressionMethod",
  "isDirectory",
  "encrypted",
  "symlink",
] as const;

const XML_SAFETY_KEYS = [
  "doctypeDeclarations",
  "externalEntityDeclarations",
  "externalEntityResolutions",
  "networkFetches",
] as const;

const MACRO_INDICATOR_KEYS = [
  "macroEnabledContentType",
  "vbaProjectPart",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function fail(
  code: OoxmlArchivePolicyCode,
  message: string,
): OoxmlArchivePolicyFailure {
  return { ok: false, code, message };
}

function safeEntryPath(path: unknown, isDirectory: boolean): path is string {
  if (typeof path !== "string" || path.length === 0 ||
      path.length > OOXML_ARCHIVE_LIMITS.maxPathLength) return false;
  if (/[\\\u0000-\u001f\u007f-\u009f]/.test(path)) return false;
  if (path.startsWith("/") || /^[a-zA-Z]:/.test(path) || path.includes(":")) return false;
  if (isDirectory !== path.endsWith("/")) return false;

  const withoutTrailingSlash = isDirectory ? path.slice(0, -1) : path;
  if (!withoutTrailingSlash) return false;
  const segments = withoutTrailingSlash.split("/");
  if (segments.length > OOXML_ARCHIVE_LIMITS.maxPathDepth) return false;
  return segments.every((segment) =>
    segment.length > 0 &&
    segment.length <= 128 &&
    segment !== "." &&
    segment !== ".."
  );
}

function isNestedArchive(path: string): boolean {
  return /\.(?:zip|jar|7z|rar|tar|gz|tgz|bz2|xz)$/i.test(path);
}

function isMacroPart(path: string): boolean {
  return /(?:^|\/)vbaproject\.bin$/i.test(path);
}

/**
 * Validates metadata emitted by a sandboxed, streaming ZIP/XML parser.
 *
 * It does not parse ZIP bytes, decompress entries, inspect XML itself, scan
 * malware or authorize clean promotion. The parser must enforce byte and
 * expansion limits while streaming, before it allocates or materializes data.
 */
export function validateOoxmlArchiveManifest(
  input: unknown,
  expectedDocumentKind: OoxmlDocumentKind,
): OoxmlArchivePolicyResult {
  if ((expectedDocumentKind !== "docx" && expectedDocumentKind !== "pptx") ||
      !isRecord(input) ||
      !hasOnlyKeys(input, ["entries", "xmlSafety", "macroIndicators"]) ||
      !Array.isArray(input.entries) ||
      input.entries.length === 0) {
    return fail("INVALID_MANIFEST", "A bounded OOXML archive manifest is required.");
  }

  const entries = input.entries;
  if (entries.length > OOXML_ARCHIVE_LIMITS.maxEntries) {
    return fail("ENTRY_COUNT_EXCEEDED", "The OOXML archive contains too many entries.");
  }

  if (!isRecord(input.xmlSafety)) {
    return fail("INVALID_MANIFEST", "The parser XML-safety report is invalid.");
  }
  const xmlSafety = input.xmlSafety;
  if (!hasOnlyKeys(xmlSafety, XML_SAFETY_KEYS)) {
    return fail("INVALID_MANIFEST", "The parser XML-safety report contains unsupported fields.");
  }
  for (const key of XML_SAFETY_KEYS) {
    const value = xmlSafety[key];
    if (!isNonNegativeSafeInteger(value)) {
      return fail("INVALID_MANIFEST", "The parser XML-safety report is invalid.");
    }
    if (value !== 0) {
      return fail("XML_POLICY_VIOLATION", "DOCTYPE, external entity processing and parser network access must be disabled.");
    }
  }

  if (!isRecord(input.macroIndicators)) {
    return fail("INVALID_MANIFEST", "The parser macro-inspection report is invalid.");
  }
  const macroIndicators = input.macroIndicators;
  if (!hasOnlyKeys(macroIndicators, MACRO_INDICATOR_KEYS) ||
      typeof macroIndicators.macroEnabledContentType !== "boolean" ||
      typeof macroIndicators.vbaProjectPart !== "boolean") {
    return fail("INVALID_MANIFEST", "The parser macro-inspection report is invalid.");
  }
  if (macroIndicators.macroEnabledContentType || macroIndicators.vbaProjectPart) {
    return fail("MACRO_ENABLED_UNSUPPORTED", "Macro-enabled Office documents are not accepted by this upload policy.");
  }

  const seenPaths = new Set<string>();
  const requiredParts = new Set<string>();
  let compressedBytes = 0;
  let expandedBytes = 0;
  let maxCompressionRatio = 1;

  for (const rawEntry of entries) {
    if (!isRecord(rawEntry) || !hasOnlyKeys(rawEntry, ENTRY_KEYS)) {
      return fail("INVALID_ENTRY_METADATA", "An archive entry descriptor is malformed.");
    }

    const pathValue = rawEntry.path;
    const isDirectory = rawEntry.isDirectory;
    const encrypted = rawEntry.encrypted;
    const symlink = rawEntry.symlink;
    const compressed = rawEntry.compressedBytes;
    const expanded = rawEntry.expandedBytes;
    const compressionMethod = rawEntry.compressionMethod;

    if (typeof isDirectory !== "boolean" ||
        typeof encrypted !== "boolean" ||
        typeof symlink !== "boolean" ||
        !isNonNegativeSafeInteger(compressed) ||
        !isNonNegativeSafeInteger(expanded) ||
        !isNonNegativeSafeInteger(compressionMethod)) {
      return fail("INVALID_ENTRY_METADATA", "Archive entry sizes, flags or compression metadata are invalid.");
    }
    if (!safeEntryPath(pathValue, isDirectory)) {
      return fail("UNSAFE_ENTRY_PATH", "Archive paths must be relative, normalized and traversal-free.");
    }
    if (encrypted) {
      return fail("ENCRYPTED_ENTRY", "Encrypted ZIP entries are not supported.");
    }
    if (symlink) {
      return fail("SYMLINK_ENTRY", "Symbolic links are not accepted in OOXML packages.");
    }
    if (compressionMethod !== 0 && compressionMethod !== 8) {
      return fail("UNSUPPORTED_COMPRESSION", "Only stored and deflate ZIP entries are supported.");
    }
    if (isDirectory && (compressed !== 0 || expanded !== 0)) {
      return fail("DIRECTORY_METADATA_INVALID", "Directory entries must not contain file payload bytes.");
    }
    if (!isDirectory && compressionMethod === 0 && compressed !== expanded) {
      return fail("STORED_SIZE_MISMATCH", "Stored ZIP entries must have matching compressed and expanded sizes.");
    }

    const normalizedPath = pathValue.normalize("NFC");
    const pathWithoutTrailingSlash = isDirectory
      ? normalizedPath.slice(0, -1)
      : normalizedPath;
    const pathKey = pathWithoutTrailingSlash.toLowerCase();
    if (seenPaths.has(pathKey)) {
      return fail("DUPLICATE_ENTRY_PATH", "Duplicate or case-colliding archive paths are not accepted.");
    }
    seenPaths.add(pathKey);

    if (!isDirectory && isNestedArchive(normalizedPath)) {
      return fail("NESTED_ARCHIVE_UNSUPPORTED", "Nested archive payloads are not accepted.");
    }
    if (!isDirectory && isMacroPart(normalizedPath)) {
      return fail("MACRO_ENABLED_UNSUPPORTED", "VBA macro projects are not accepted.");
    }

    if (expanded > OOXML_ARCHIVE_LIMITS.maxEntryExpandedBytes) {
      return fail("ENTRY_EXPANDED_SIZE_EXCEEDED", "An OOXML entry exceeds the per-entry expansion limit.");
    }
    if (expanded > 0 && compressed === 0) {
      return fail("COMPRESSION_RATIO_EXCEEDED", "A non-empty entry cannot have zero compressed bytes.");
    }

    const ratio = expanded === 0 ? 1 : expanded / compressed;
    if (ratio > OOXML_ARCHIVE_LIMITS.maxCompressionRatio) {
      return fail("COMPRESSION_RATIO_EXCEEDED", "An OOXML entry exceeds the compression-ratio limit.");
    }
    maxCompressionRatio = Math.max(maxCompressionRatio, ratio);

    if (compressed > Number.MAX_SAFE_INTEGER - compressedBytes ||
        expanded > Number.MAX_SAFE_INTEGER - expandedBytes) {
      return fail("INVALID_ENTRY_METADATA", "Archive size totals exceed safe integer bounds.");
    }
    compressedBytes += compressed;
    expandedBytes += expanded;

    if (compressedBytes > OOXML_ARCHIVE_LIMITS.maxTotalCompressedBytes) {
      return fail("COMPRESSED_SIZE_EXCEEDED", "The compressed OOXML package exceeds the configured limit.");
    }
    if (expandedBytes > OOXML_ARCHIVE_LIMITS.maxTotalExpandedBytes) {
      return fail("EXPANDED_SIZE_EXCEEDED", "The expanded OOXML package exceeds the configured limit.");
    }

    if (!isDirectory) requiredParts.add(pathKey);
  }

  if (expandedBytes > 0 && compressedBytes === 0) {
    return fail("COMPRESSION_RATIO_EXCEEDED", "The archive has an invalid aggregate compression ratio.");
  }
  const aggregateRatio = expandedBytes === 0 ? 1 : expandedBytes / compressedBytes;
  if (aggregateRatio > OOXML_ARCHIVE_LIMITS.maxCompressionRatio) {
    return fail("COMPRESSION_RATIO_EXCEEDED", "The OOXML package exceeds the aggregate compression-ratio limit.");
  }
  maxCompressionRatio = Math.max(maxCompressionRatio, aggregateRatio);

  const required = [
    "[content_types].xml",
    "_rels/.rels",
    expectedDocumentKind === "docx" ? "word/document.xml" : "ppt/presentation.xml",
  ];
  if (required.some((part) => !requiredParts.has(part))) {
    return fail("MISSING_REQUIRED_PART", "The OOXML package is missing a required content or document part.");
  }

  return {
    ok: true,
    value: {
      documentKind: expectedDocumentKind,
      entryCount: entries.length,
      compressedBytes,
      expandedBytes,
      maxCompressionRatio: Number(maxCompressionRatio.toFixed(2)),
      archiveValidation: "passed",
      requiresMalwareScan: true,
      canPromoteToClean: false,
    },
  };
}
