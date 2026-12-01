// Server-only preflight validation. Do not import this Node.js module from client components.
import { createHash } from "node:crypto";

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

export const SUPPORTED_UPLOAD_CONTENT_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
] as const;

export type SupportedUploadContentType = (typeof SUPPORTED_UPLOAD_CONTENT_TYPES)[number];

export type UploadValidationCode =
  | "INVALID_REQUEST"
  | "INVALID_IDEMPOTENCY_KEY"
  | "INVALID_FILE_NAME"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "FILE_EXTENSION_MISMATCH"
  | "INVALID_SIZE"
  | "FILE_TOO_LARGE"
  | "INVALID_CHECKSUM"
  | "SIZE_MISMATCH"
  | "CHECKSUM_MISMATCH"
  | "CONTENT_SIGNATURE_MISMATCH";

export type UploadValidationFailure = {
  ok: false;
  status: 400 | 413 | 415 | 422;
  code: UploadValidationCode;
  message: string;
};

export type UploadValidationResult<T> = { ok: true; value: T } | UploadValidationFailure;

export type ValidatedUploadIntent = {
  fileName: string;
  declaredContentType: SupportedUploadContentType;
  sizeBytes: number;
  sha256: string;
  idempotencyKey: string;
};

const SHA256_PATTERN = /^[a-fA-F0-9]{64}$/;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{16,128}$/;

const EXTENSIONS: Record<SupportedUploadContentType, readonly string[]> = {
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
  "application/msword": [".doc"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/vnd.ms-powerpoint": [".ppt"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": [".pptx"],
};

function failure(
  status: UploadValidationFailure["status"],
  code: UploadValidationCode,
  message: string,
): UploadValidationFailure {
  return { ok: false, status, code, message };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSupportedContentType(value: unknown): value is SupportedUploadContentType {
  return typeof value === "string" &&
    (SUPPORTED_UPLOAD_CONTENT_TYPES as readonly string[]).includes(value);
}

function isValidFileName(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const normalized = value.normalize("NFC").trim();
  if (!normalized || normalized === "." || normalized === ".." || normalized.startsWith(".")) return false;
  if (Array.from(normalized).length > 255) return false;
  if (/[\\/\u0000-\u001f\u007f-\u009f]/.test(normalized)) return false;
  const dot = normalized.lastIndexOf(".");
  return dot > 0 && dot < normalized.length - 1;
}

export function validateUploadIntent(
  input: unknown,
  idempotencyKey: unknown,
): UploadValidationResult<ValidatedUploadIntent> {
  if (typeof idempotencyKey !== "string" || !IDEMPOTENCY_KEY_PATTERN.test(idempotencyKey)) {
    return failure(400, "INVALID_IDEMPOTENCY_KEY", "A valid Idempotency-Key header is required.");
  }
  if (!isRecord(input)) {
    return failure(400, "INVALID_REQUEST", "The upload request must be a JSON object.");
  }

  const allowedKeys = new Set(["fileName", "declaredContentType", "sizeBytes", "sha256"]);
  if (Object.keys(input).some((key) => !allowedKeys.has(key))) {
    return failure(400, "INVALID_REQUEST", "The upload request contains unsupported fields.");
  }

  if (!isValidFileName(input.fileName)) {
    return failure(400, "INVALID_FILE_NAME", "The file name is invalid.");
  }
  const fileName = input.fileName.normalize("NFC").trim();

  if (!isSupportedContentType(input.declaredContentType)) {
    return failure(415, "UNSUPPORTED_MEDIA_TYPE", "The declared file type is not supported.");
  }
  const extension = fileName.slice(fileName.lastIndexOf(".")).toLowerCase();
  if (!EXTENSIONS[input.declaredContentType].includes(extension)) {
    return failure(422, "FILE_EXTENSION_MISMATCH", "The file extension does not match the declared file type.");
  }

  if (typeof input.sizeBytes !== "number" || !Number.isSafeInteger(input.sizeBytes) || input.sizeBytes < 1) {
    return failure(400, "INVALID_SIZE", "The file size must be a positive integer.");
  }
  if (input.sizeBytes > MAX_UPLOAD_BYTES) {
    return failure(413, "FILE_TOO_LARGE", "The file exceeds the configured upload limit.");
  }
  if (typeof input.sha256 !== "string" || !SHA256_PATTERN.test(input.sha256)) {
    return failure(400, "INVALID_CHECKSUM", "A valid SHA-256 checksum is required.");
  }

  return {
    ok: true,
    value: {
      fileName,
      declaredContentType: input.declaredContentType,
      sizeBytes: input.sizeBytes,
      sha256: input.sha256.toLowerCase(),
      idempotencyKey,
    },
  };
}

function asciiAt(bytes: Uint8Array, offset: number, value: string): boolean {
  if (offset < 0 || bytes.byteLength < offset + value.length) return false;
  for (let index = 0; index < value.length; index += 1) {
    if (bytes[offset + index] !== value.charCodeAt(index)) return false;
  }
  return true;
}

function hasPdfHeader(bytes: Uint8Array): boolean {
  const lastStart = Math.min(1023, bytes.byteLength - 5);
  for (let offset = 0; offset <= lastStart; offset += 1) {
    if (asciiAt(bytes, offset, "%PDF-")) return true;
  }
  return false;
}

function signatureMatches(bytes: Uint8Array, contentType: SupportedUploadContentType): boolean {
  switch (contentType) {
    case "application/pdf":
      return hasPdfHeader(bytes);
    case "image/png":
      return bytes.byteLength >= 8 &&
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value);
    case "image/jpeg":
      return bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case "image/webp":
      return bytes.byteLength >= 12 && asciiAt(bytes, 0, "RIFF") && asciiAt(bytes, 8, "WEBP");
    case "application/msword":
    case "application/vnd.ms-powerpoint":
      return bytes.byteLength >= 8 &&
        [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].every((value, index) => bytes[index] === value);
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    case "application/vnd.openxmlformats-officedocument.presentationml.presentation":
      return bytes.byteLength >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  }
}

export type QuarantinedUploadInspection = {
  byteLength: number;
  sha256: string;
  declaredContentType: SupportedUploadContentType;
  signatureCheck: "matched";
  container: "pdf" | "raster" | "ooxml-zip" | "legacy-ole";
  requiresArchiveInspection: boolean;
  requiresSandboxedParser: true;
  canPromoteToClean: false;
};

/**
 * Checks measured size, SHA-256 and the leading file signature only.
 * This is not malware scanning, archive/XML inspection or parser validation.
 */
export function inspectQuarantinedUpload(input: {
  bytes: Uint8Array;
  declaredContentType: unknown;
  expectedSizeBytes: number;
  expectedSha256: string;
}): UploadValidationResult<QuarantinedUploadInspection> {
  if (!(input.bytes instanceof Uint8Array)) {
    return failure(400, "INVALID_REQUEST", "The quarantined object bytes are invalid.");
  }
  if (!isSupportedContentType(input.declaredContentType)) {
    return failure(415, "UNSUPPORTED_MEDIA_TYPE", "The declared file type is not supported.");
  }
  if (!Number.isSafeInteger(input.expectedSizeBytes) || input.expectedSizeBytes < 1) {
    return failure(400, "INVALID_SIZE", "The expected file size is invalid.");
  }
  if (input.expectedSizeBytes > MAX_UPLOAD_BYTES || input.bytes.byteLength > MAX_UPLOAD_BYTES) {
    return failure(413, "FILE_TOO_LARGE", "The uploaded object exceeds the configured limit.");
  }
  if (input.bytes.byteLength !== input.expectedSizeBytes) {
    return failure(422, "SIZE_MISMATCH", "The uploaded object size does not match the upload intent.");
  }
  if (!SHA256_PATTERN.test(input.expectedSha256)) {
    return failure(400, "INVALID_CHECKSUM", "The expected SHA-256 checksum is invalid.");
  }

  const actualSha256 = createHash("sha256").update(input.bytes).digest("hex");
  if (actualSha256 !== input.expectedSha256.toLowerCase()) {
    return failure(422, "CHECKSUM_MISMATCH", "The uploaded object checksum does not match the upload intent.");
  }
  if (!signatureMatches(input.bytes, input.declaredContentType)) {
    return failure(422, "CONTENT_SIGNATURE_MISMATCH", "The uploaded object signature does not match the declared file type.");
  }

  const isOoxml = input.declaredContentType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    input.declaredContentType ===
      "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  const isLegacyOffice = input.declaredContentType === "application/msword" ||
    input.declaredContentType === "application/vnd.ms-powerpoint";
  const isPdf = input.declaredContentType === "application/pdf";

  return {
    ok: true,
    value: {
      byteLength: input.bytes.byteLength,
      sha256: actualSha256,
      declaredContentType: input.declaredContentType,
      signatureCheck: "matched",
      container: isOoxml ? "ooxml-zip" : isLegacyOffice ? "legacy-ole" : isPdf ? "pdf" : "raster",
      requiresArchiveInspection: isOoxml,
      requiresSandboxedParser: true,
      canPromoteToClean: false,
    },
  };
}
