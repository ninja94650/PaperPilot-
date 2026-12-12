import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const STUDIO_NAMES = ["pdf", "picture", "word", "presentation"] as const;
export type StudioName = (typeof STUDIO_NAMES)[number];

export const LAUNCH_CODE_TTL_SECONDS = 60;
export const STUDIO_SESSION_TTL_SECONDS = 15 * 60;
export const MAX_STUDIO_FILE_BYTES = 20 * 1024 * 1024;

const STUDIO_ENV: Record<StudioName, string[]> = {
  pdf: ["PAPERPILOT_PDF_STUDIO_ORIGIN", "NEXT_PUBLIC_PDF_EDITOR_URL"],
  picture: ["PAPERPILOT_PICTURE_STUDIO_ORIGIN", "NEXT_PUBLIC_PICTURE_EDITOR_URL"],
  word: ["PAPERPILOT_WORD_STUDIO_ORIGIN", "NEXT_PUBLIC_WORD_STUDIO_URL"],
  presentation: ["PAPERPILOT_PRESENTATION_STUDIO_ORIGIN", "NEXT_PUBLIC_PRESENTATION_STUDIO_URL"],
};

const STUDIO_FILE_TYPES: Record<StudioName, { mimes: string[]; extensions: string[] }> = {
  pdf: { mimes: ["application/pdf"], extensions: [".pdf"] },
  picture: { mimes: ["image/jpeg", "image/png", "image/webp"], extensions: [".jpg", ".jpeg", ".png", ".webp"] },
  word: { mimes: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"], extensions: [".docx"] },
  presentation: { mimes: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"], extensions: [".pptx"] },
};

export function isStudioName(value: unknown): value is StudioName {
  return typeof value === "string" && (STUDIO_NAMES as readonly string[]).includes(value);
}

export function resolveStudioOrigin(studio: StudioName): string | null {
  for (const key of STUDIO_ENV[studio]) {
    const raw = process.env[key];
    if (!raw) continue;
    try {
      const url = new URL(raw);
      if (url.username || url.password || url.search || url.hash) return null;
      if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) return null;
      return url.origin;
    } catch {
      return null;
    }
  }
  return null;
}

export function studioSupportsMime(studio: StudioName, mimeType: string): boolean {
  return STUDIO_FILE_TYPES[studio].mimes.includes(mimeType.split(";")[0].trim().toLowerCase());
}

export function studioForMime(mimeType: string): StudioName | null {
  const normalized = mimeType.split(";")[0].trim().toLowerCase();
  return STUDIO_NAMES.find((studio) => STUDIO_FILE_TYPES[studio].mimes.includes(normalized)) || null;
}

export function studioForOrigin(origin: string | null): StudioName | null {
  if (!origin) return null;
  for (const studio of STUDIO_NAMES) {
    if (resolveStudioOrigin(studio) === origin) return studio;
  }
  return null;
}

export function studioCorsHeaders(origin: string | null, methods = "GET, PUT, POST, OPTIONS"): HeadersInit | null {
  if (!origin || !studioForOrigin(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": methods,
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-PaperPilot-Filename",
    "Access-Control-Max-Age": "300",
    "Vary": "Origin",
  };
}

export function sha256(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

export function sha256Base64Url(value: string): string {
  return createHash("sha256").update(value).digest("base64url");
}

export function createOpaqueSecret(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header || !/^Bearer [A-Za-z0-9_-]{40,128}$/.test(header)) return null;
  return header.slice(7);
}

export function sanitizeFilename(value: string | null): string {
  const fallback = "document";
  if (!value) return fallback;
  const clean = value.normalize("NFKC").replace(/[\\/]/g, "_").replace(/[\x00-\x1f\x7f]/g, "_").replace(/^\.+/, "").trim();
  return clean.slice(0, 120) || fallback;
}

export function validateStudioFile(
  studio: StudioName,
  filename: string,
  contentType: string,
  bytes: Uint8Array,
): string | null {
  const rule = STUDIO_FILE_TYPES[studio];
  const lower = filename.toLowerCase();
  if (!rule.extensions.some((extension) => lower.endsWith(extension))) return "The file extension is not supported by this studio.";
  const mime = contentType.split(";")[0].trim().toLowerCase();
  if (!rule.mimes.includes(mime)) return "The declared file type does not match this studio.";
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_STUDIO_FILE_BYTES) return "The file must be between 1 byte and 20 MB.";
  if (studio === "pdf" && Buffer.from(bytes.subarray(0, 5)).toString("ascii") !== "%PDF-") return "The file does not have a valid PDF signature.";
  if (studio === "picture") {
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    const isPng = bytes.length >= 8 && bytes[0] === 0x89 && Buffer.from(bytes.subarray(1, 4)).toString("ascii") === "PNG";
    const isWebp = bytes.length >= 12 && Buffer.from(bytes.subarray(0, 4)).toString("ascii") === "RIFF" && Buffer.from(bytes.subarray(8, 12)).toString("ascii") === "WEBP";
    if ((mime === "image/jpeg" && !isJpeg) || (mime === "image/png" && !isPng) || (mime === "image/webp" && !isWebp)) {
      return "The image signature does not match its declared MIME type.";
    }
  }
  if ((studio === "word" || studio === "presentation") && !(bytes[0] === 0x50 && bytes[1] === 0x4b)) return "The Office package does not have a valid ZIP signature for a DOCX/PPTX file.";
  return null;
}
