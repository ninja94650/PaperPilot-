import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createOpaqueSecret,
  sha256,
  studioCorsHeaders,
  studioForOrigin,
  sha256Base64Url,
  safeEqual,
  STUDIO_SESSION_TTL_SECONDS,
} from "@/lib/studio-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS(request: NextRequest) {
  const headers = studioCorsHeaders(request.headers.get("origin"), "POST, OPTIONS");
  return headers ? new Response(null, { status: 204, headers }) : new Response(null, { status: 403 });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const headers = studioCorsHeaders(origin, "POST, OPTIONS");
  const studio = studioForOrigin(origin);
  if (!headers || !studio) return NextResponse.json({ error: "Studio origin is not allowed." }, { status: 403 });

  let body: { code?: unknown; verifier?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400, headers });
  }
  if (typeof body.code !== "string" || !/^[A-Za-z0-9_-]{40,128}$/.test(body.code) || typeof body.verifier !== "string" || !/^[A-Za-z0-9_-]{43,128}$/.test(body.verifier)) {
    return NextResponse.json({ error: "Invalid or expired launch code." }, { status: 401, headers });
  }

  try {
    const admin = createAdminClient();
    const now = new Date().toISOString();
    const { data: pendingCode, error: lookupError } = await admin
      .from("studio_launch_codes")
      .select("id,code_challenge")
      .eq("code_hash", sha256(body.code))
      .eq("studio", studio)
      .eq("studio_origin", origin)
      .is("consumed_at", null)
      .gt("expires_at", now)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!pendingCode || !safeEqual(sha256Base64Url(body.verifier), pendingCode.code_challenge)) {
      return NextResponse.json({ error: "Invalid, expired, or already used launch code." }, { status: 401, headers });
    }

    // The conditional UPDATE is the atomic single-use operation. The verifier
    // is checked before consumption so a code-only interceptor cannot burn it.
    const { data: code, error: codeError } = await admin
      .from("studio_launch_codes")
      .update({ consumed_at: now })
      .eq("id", pendingCode.id)
      .is("consumed_at", null)
      .gt("expires_at", now)
      .select("id,owner_id,document_id,revision_id,studio")
      .maybeSingle();
    if (codeError) throw codeError;
    if (!code) return NextResponse.json({ error: "Invalid, expired, or already used launch code." }, { status: 401, headers });

    const { data: document, error: documentError } = await admin
      .from("documents")
      .select("id,name,current_revision_id")
      .eq("id", code.document_id)
      .eq("owner_id", code.owner_id)
      .maybeSingle();
    if (documentError || !document) throw documentError || new Error("Document unavailable.");
    if (document.current_revision_id !== code.revision_id) {
      return NextResponse.json({ error: "The document changed after this launch link was issued. Reopen the latest revision.", code: "REVISION_CONFLICT" }, { status: 409, headers });
    }
    const { data: revision, error: revisionError } = await admin
      .from("studio_document_revisions")
      .select("id,status,storage_bucket,storage_path")
      .eq("id", code.revision_id)
      .eq("document_id", code.document_id)
      .eq("owner_id", code.owner_id)
      .maybeSingle();
    if (revisionError || !revision || revision.status !== "clean" || revision.storage_bucket !== "documents") {
      return NextResponse.json({ error: "Only a scanner-approved current revision can be opened in a studio." }, { status: 409, headers });
    }

    const token = createOpaqueSecret();
    const expiresAt = new Date(Date.now() + STUDIO_SESSION_TTL_SECONDS * 1000).toISOString();
    const { data: session, error: sessionError } = await admin
      .from("studio_sessions")
      .insert({
        token_hash: sha256(token),
        owner_id: code.owner_id,
        document_id: code.document_id,
        revision_id: code.revision_id,
        studio: code.studio,
        studio_origin: origin,
        expires_at: expiresAt,
      })
      .select("id")
      .single();
    if (sessionError) throw sessionError;

    await admin.from("studio_audit_events").insert({
      owner_id: code.owner_id,
      document_id: code.document_id,
      studio,
      action: "studio_session_created",
      metadata: { session_id: session.id },
    });

    return NextResponse.json({
      sessionId: session.id,
      sessionToken: token,
      expiresAt,
      studio,
      document: { id: document.id, name: document.name, revisionId: code.revision_id },
    }, { headers: { ...headers, "Cache-Control": "no-store, private" } });
  } catch {
    return NextResponse.json({ error: "The launch code could not be exchanged. Server-side session storage may be unavailable." }, { status: 503, headers });
  }
}
