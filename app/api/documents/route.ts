import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createOpaqueSecret,
  MAX_STUDIO_FILE_BYTES,
  sanitizeFilename,
  sha256,
  studioForMime,
  validateStudioFile,
} from "@/lib/studio-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function readBoundedBody(request: Request): Promise<Uint8Array> {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_STUDIO_FILE_BYTES) throw new Error("FILE_TOO_LARGE");
  if (!request.body) throw new Error("EMPTY_FILE");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_STUDIO_FILE_BYTES) {
      await reader.cancel();
      throw new Error("FILE_TOO_LARGE");
    }
    chunks.push(value);
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const auth = await createClient();
  const { data: { user }, error: authError } = await auth.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Sign in to upload a document." }, { status: 401 });

  const contentType = request.headers.get("content-type") || "";
  const mimeType = contentType.split(";")[0].trim().toLowerCase();
  const studio = studioForMime(mimeType);
  const filename = sanitizeFilename(request.headers.get("x-paperpilot-filename"));
  if (!studio) return NextResponse.json({ error: "This document format is not supported." }, { status: 415 });

  let bytes: Uint8Array;
  try {
    bytes = await readBoundedBody(request);
  } catch (error) {
    const tooLarge = error instanceof Error && error.message === "FILE_TOO_LARGE";
    return NextResponse.json({ error: tooLarge ? "The maximum upload size is 20 MB." : "A non-empty document is required." }, { status: tooLarge ? 413 : 400 });
  }
  const validationError = validateStudioFile(studio, filename, mimeType, bytes);
  if (validationError) return NextResponse.json({ error: validationError }, { status: 415 });

  try {
    const admin = createAdminClient();
    const documentId = crypto.randomUUID();
    const revisionId = crypto.randomUUID();
    const extension = filename.includes(".") ? filename.split(".").pop() : "bin";
    const quarantinePath = `${user.id}/${documentId}/${revisionId}.${extension}`;

    const { error: documentError } = await admin.from("documents").insert({
      id: documentId,
      owner_id: user.id,
      name: filename,
      mime_type: mimeType,
      size_bytes: bytes.byteLength,
      storage_path: `pending/${documentId}/${revisionId}`,
      status: "processing",
    });
    if (documentError) throw documentError;

    const quarantine = admin.storage.from("documents-quarantine");
    const { error: uploadError } = await quarantine.upload(
      quarantinePath,
      new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: mimeType }),
      { contentType: mimeType, cacheControl: "0", upsert: false },
    );
    if (uploadError) {
      await admin.from("documents").delete().eq("id", documentId).eq("owner_id", user.id);
      throw uploadError;
    }

    const { error: revisionError } = await admin.from("document_revisions").insert({
      id: revisionId,
      document_id: documentId,
      owner_id: user.id,
      revision_number: 1,
      parent_revision_id: null,
      storage_bucket: "documents-quarantine",
      storage_path: quarantinePath,
      mime_type: mimeType,
      size_bytes: bytes.byteLength,
      sha256: sha256(bytes),
      status: "quarantined",
    });
    if (revisionError) {
      await quarantine.remove([quarantinePath]);
      await admin.from("documents").delete().eq("id", documentId).eq("owner_id", user.id);
      throw revisionError;
    }

    await admin.from("studio_audit_events").insert({
      owner_id: user.id,
      document_id: documentId,
      studio,
      action: "revision_quarantined",
      metadata: { revision_id: revisionId, revision_number: 1, size_bytes: bytes.byteLength, initial_upload: true },
    });

    return NextResponse.json({
      documentId,
      revisionId,
      studio,
      status: "quarantined",
      message: "Upload received. The document will become available only after trusted malware scanning approves it.",
    }, { status: 202, headers: { "Cache-Control": "no-store, private" } });
  } catch {
    return NextResponse.json({ error: "The upload could not be placed in private quarantine. Check server-side Supabase configuration." }, { status: 503 });
  }
}
