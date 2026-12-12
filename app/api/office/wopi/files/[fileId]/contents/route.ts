import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sha256 } from "@/lib/studio-api";
import { preflightOfficeZip } from "@/lib/office-archive-policy";
import { unzipSync } from "fflate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ fileId: string }> };
const MAX_OFFICE_BYTES = 20 * 1024 * 1024;

async function authenticateWopi(request: NextRequest, fileId: string) {
  const token = request.nextUrl.searchParams.get("access_token");
  if (!token || token.length < 40 || token.length > 128) return null;
  const admin = createAdminClient();
  const { data: session, error } = await admin
    .from("office_sessions")
    .select("id,owner_id,document_id,revision_id,pending_revision_id,studio,expires_at,revoked_at,lock_id")
    .eq("id", fileId)
    .eq("token_hash", sha256(token))
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  return error || !session ? null : { admin, session };
}

async function readBoundedBody(request: Request): Promise<Uint8Array> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("EMPTY_BODY");
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_OFFICE_BYTES) {
      await reader.cancel();
      throw new Error("BODY_TOO_LARGE");
    }
    chunks.push(value);
  }
  if (total === 0) throw new Error("EMPTY_BODY");
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function lockConflict(lock: string | null) {
  return new Response("WOPI lock mismatch", {
    status: 409,
    headers: { "X-WOPI-Lock": lock || "", "Cache-Control": "no-store" },
  });
}

export async function GET(request: NextRequest, context: Context) {
  const { fileId } = await context.params;
  const auth = await authenticateWopi(request, fileId);
  if (!auth) return NextResponse.json({ error: "Invalid or expired WOPI token." }, { status: 401 });

  const { data: revision, error: revisionError } = await auth.admin
    .from("studio_document_revisions")
    .select("storage_bucket,storage_path,mime_type,size_bytes,status")
    .eq("id", auth.session.revision_id)
    .eq("document_id", auth.session.document_id)
    .maybeSingle();
  if (revisionError || !revision || revision.status !== "clean" || revision.storage_bucket !== "documents") {
    return NextResponse.json({ error: "Only a clean pinned revision can be read." }, { status: 423 });
  }
  const { data: file, error: fileError } = await auth.admin.storage.from("documents").download(revision.storage_path);
  if (fileError || !file) return NextResponse.json({ error: "Document bytes are unavailable." }, { status: 404 });

  const bytes = await file.arrayBuffer();
  return new Response(bytes, {
    headers: {
      "Content-Type": revision.mime_type,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(request: NextRequest, context: Context) {
  const { fileId } = await context.params;
  const auth = await authenticateWopi(request, fileId);
  if (!auth) return NextResponse.json({ error: "Invalid or expired WOPI token." }, { status: 401 });

  if (request.headers.get("x-wopi-override") !== "PUT") {
    return NextResponse.json({ error: "Only WOPI PutFile is supported on the contents endpoint." }, { status: 501 });
  }

  const lock = request.headers.get("x-wopi-lock") || "";
  if (!lock || lock.length > 1024) return lockConflict(auth.session.lock_id);
  const { data: lockState, error: lockError } = await auth.admin.rpc("office_wopi_lock", {
    p_session_id: auth.session.id,
    p_operation: "GET_LOCK",
    p_lock_id: lock,
  });
  const currentLock = Array.isArray(lockState) ? lockState[0] as { current_lock: string | null } : null;
  if (lockError || !currentLock || currentLock.current_lock !== lock) return lockConflict(currentLock?.current_lock || null);
  if (auth.session.pending_revision_id) {
    return NextResponse.json({ error: "A previous save is awaiting malware scanning." }, { status: 423 });
  }

  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > MAX_OFFICE_BYTES) return NextResponse.json({ error: "Office file exceeds 20 MB." }, { status: 413 });
  let bytes: Uint8Array;
  try {
    bytes = await readBoundedBody(request);
  } catch (error) {
    const tooLarge = error instanceof Error && error.message === "BODY_TOO_LARGE";
    return NextResponse.json({ error: tooLarge ? "Office file exceeds 20 MB." : "An Office file is required." }, { status: tooLarge ? 413 : 400 });
  }

  const mimeType = auth.session.studio === "word"
    ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    : "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  const extension = auth.session.studio === "word" ? "docx" : "pptx";
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    return NextResponse.json({ error: "Invalid Office ZIP signature." }, { status: 415 });
  }

  try {
    preflightOfficeZip(bytes);
    const entries = unzipSync(bytes);
    const requiredParts = auth.session.studio === "word"
      ? ["[Content_Types].xml", "word/document.xml"]
      : ["[Content_Types].xml", "ppt/presentation.xml"];
    if (requiredParts.some((part) => !entries[part])) throw new Error("Required OOXML package part is missing.");
  } catch {
    return NextResponse.json({ error: "The saved file is not a valid, safe OOXML document package." }, { status: 415 });
  }

  const { data: refreshedLock, error: refreshedLockError } = await auth.admin.rpc("office_wopi_lock", {
    p_session_id: auth.session.id,
    p_operation: "GET_LOCK",
    p_lock_id: lock,
  });
  const refreshed = Array.isArray(refreshedLock) ? refreshedLock[0] as { current_lock: string | null } : null;
  if (refreshedLockError || !refreshed || refreshed.current_lock !== lock) return lockConflict(refreshed?.current_lock || null);

  const { data: parent, error: parentError } = await auth.admin
    .from("studio_document_revisions")
    .select("revision_number")
    .eq("id", auth.session.revision_id)
    .eq("document_id", auth.session.document_id)
    .eq("status", "clean")
    .maybeSingle();
  if (parentError || !parent) return NextResponse.json({ error: "Pinned parent revision unavailable." }, { status: 409 });

  const revisionId = crypto.randomUUID();
  const storagePath = auth.session.owner_id + "/" + auth.session.document_id + "/" + revisionId + "." + extension;
  const { data: updatedSession, error: sessionUpdateError } = await auth.admin
    .from("office_sessions")
    .update({ pending_revision_id: revisionId, updated_at: new Date().toISOString() })
    .eq("id", auth.session.id)
    .eq("revision_id", auth.session.revision_id)
    .is("pending_revision_id", null)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .select("id")
    .maybeSingle();
  if (sessionUpdateError || !updatedSession) {
    return NextResponse.json({ error: "Save reservation conflict; reopen the editor." }, { status: 409 });
  }

  const blob = new Blob([
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
  ], { type: mimeType });
  const { error: uploadError } = await auth.admin.storage.from("documents-quarantine").upload(storagePath, blob, {
    contentType: mimeType,
    cacheControl: "0",
    upsert: false,
  });
  if (uploadError) {
    await auth.admin.from("office_sessions").update({ pending_revision_id: null }).eq("id", auth.session.id).eq("pending_revision_id", revisionId);
    return NextResponse.json({ error: "Could not quarantine Office save." }, { status: 503 });
  }

  const { error: insertError } = await auth.admin.from("studio_document_revisions").insert({
    id: revisionId,
    document_id: auth.session.document_id,
    owner_id: auth.session.owner_id,
    revision_number: parent.revision_number + 1,
    parent_revision_id: auth.session.revision_id,
    storage_bucket: "documents-quarantine",
    storage_path: storagePath,
    mime_type: mimeType,
    size_bytes: bytes.length,
    sha256: sha256(bytes),
    status: "quarantined",
  });
  if (insertError) {
    await auth.admin.storage.from("documents-quarantine").remove([storagePath]);
    await auth.admin.from("office_sessions").update({ pending_revision_id: null }).eq("id", auth.session.id).eq("pending_revision_id", revisionId);
    return NextResponse.json({ error: "Could not register Office save." }, { status: 503 });
  }

  await auth.admin.from("studio_audit_events").insert({
    owner_id: auth.session.owner_id,
    document_id: auth.session.document_id,
    studio: auth.session.studio,
    action: "office_revision_quarantined",
    metadata: { revision_id: revisionId, session_id: auth.session.id },
  });
  return new Response(null, {
    status: 200,
    headers: { "X-WOPI-ItemVersion": "pending-scan", "Cache-Control": "no-store" },
  });
}
