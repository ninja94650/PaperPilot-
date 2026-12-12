import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sha256 } from "@/lib/studio-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ fileId: string }> };

async function authenticateWopi(request: NextRequest, fileId: string) {
  const token = request.nextUrl.searchParams.get("access_token");
  if (!token || token.length < 40 || token.length > 128) return null;
  const admin = createAdminClient();
  const { data: session, error } = await admin
    .from("office_sessions")
    .select("id,owner_id,document_id,revision_id,pending_revision_id,studio,expires_at,revoked_at")
    .eq("id", fileId)
    .eq("token_hash", sha256(token))
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  return error || !session ? null : { admin, session };
}

async function readCleanRevision(admin: ReturnType<typeof createAdminClient>, documentId: string, revisionId: string) {
  const { data: revision, error } = await admin
    .from("studio_document_revisions")
    .select("storage_bucket,storage_path,mime_type,size_bytes,status")
    .eq("id", revisionId)
    .eq("document_id", documentId)
    .maybeSingle();
  if (error || !revision || revision.status !== "clean" || revision.storage_bucket !== "documents") return null;
  const { data: file, error: downloadError } = await admin.storage.from("documents").download(revision.storage_path);
  return downloadError || !file ? null : { revision, file };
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

  const { data: document, error: documentError } = await auth.admin
    .from("documents")
    .select("id,name")
    .eq("id", auth.session.document_id)
    .eq("owner_id", auth.session.owner_id)
    .maybeSingle();
  if (documentError || !document) return NextResponse.json({ error: "Document unavailable." }, { status: 404 });

  const clean = await readCleanRevision(auth.admin, document.id, auth.session.revision_id);
  if (!clean) return NextResponse.json({ error: "Pinned revision is not clean." }, { status: 423 });

  return NextResponse.json({
    BaseFileName: document.name,
    OwnerId: auth.session.owner_id,
    Size: clean.revision.size_bytes,
    UserId: auth.session.owner_id,
    UserFriendlyName: "PaperPilot user",
    Version: auth.session.revision_id,
    UserCanWrite: !auth.session.pending_revision_id,
    SupportsLocks: true,
    SupportsUpdate: true,
    SupportsGetLock: true,
    ReadOnly: !!auth.session.pending_revision_id,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest, context: Context) {
  const { fileId } = await context.params;
  const auth = await authenticateWopi(request, fileId);
  if (!auth) return NextResponse.json({ error: "Invalid or expired WOPI token." }, { status: 401 });

  const override = request.headers.get("x-wopi-override") || "";
  const lock = request.headers.get("x-wopi-lock") || "";
  const oldLock = request.headers.get("x-wopi-oldlock");
  const operation = override === "LOCK" ? "LOCK"
    : override === "REFRESH_LOCK" ? "REFRESH_LOCK"
      : override === "UNLOCK" ? "UNLOCK"
        : override === "GET_LOCK" ? "GET_LOCK"
          : override === "UNLOCK_AND_RELOCK" ? "UNLOCK_AND_RELOCK"
            : null;
  if (!operation) return NextResponse.json({ error: "Unsupported WOPI lock operation." }, { status: 501 });
  if (operation !== "GET_LOCK" && (!lock || lock.length > 1024 || (oldLock !== null && oldLock.length > 1024))) {
    return NextResponse.json({ error: "A valid WOPI lock identifier is required." }, { status: 400 });
  }

  const { data, error } = await auth.admin.rpc("office_wopi_lock", {
    p_session_id: auth.session.id,
    p_operation: operation,
    p_lock_id: lock,
    p_old_lock: oldLock,
  });
  if (error || !Array.isArray(data) || !data[0]) {
    return NextResponse.json({ error: "Lock service unavailable." }, { status: 503 });
  }
  const result = data[0] as { status_code: number; current_lock: string | null };
  if (result.status_code === 409) return lockConflict(result.current_lock);
  if (result.status_code !== 200) return NextResponse.json({ error: "WOPI session expired." }, { status: 401 });
  return new Response(null, {
    status: 200,
    headers: { "X-WOPI-Lock": result.current_lock || "", "Cache-Control": "no-store" },
  });
}
