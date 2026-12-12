import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  createOpaqueSecret,
  isStudioName,
  LAUNCH_CODE_TTL_SECONDS,
  resolveStudioOrigin,
  sha256,
  studioSupportsMime,
} from "@/lib/studio-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let body: { studio?: unknown; documentId?: unknown; revisionId?: unknown; codeChallenge?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (!isStudioName(body.studio) || typeof body.codeChallenge !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.codeChallenge) || typeof body.documentId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.documentId)) {
    return NextResponse.json({ error: "A supported studio and document ID are required." }, { status: 400 });
  }

  const studioOrigin = resolveStudioOrigin(body.studio);
  if (!studioOrigin) {
    return NextResponse.json({ error: "This studio origin is not configured on the server." }, { status: 503 });
  }

  try {
    const auth = await createClient();
    const { data: { user }, error: authError } = await auth.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Sign in to launch a studio." }, { status: 401 });

    const admin = createAdminClient();
    const { data: document, error: documentError } = await admin
      .from("documents")
      .select("id,owner_id,name,mime_type,size_bytes,status,current_revision_id")
      .eq("id", body.documentId)
      .eq("owner_id", user.id)
      .maybeSingle();
    if (documentError) throw documentError;
    if (!document || document.status !== "ready" || !document.current_revision_id) {
      return NextResponse.json({ error: "This document is not available for secure studio editing." }, { status: 404 });
    }
    if (body.revisionId !== undefined && body.revisionId !== document.current_revision_id) {
      return NextResponse.json({ error: "The selected document revision is out of date. Refresh the document list." }, { status: 409 });
    }

    const { data: revision, error: revisionError } = await admin
      .from("studio_document_revisions")
      .select("id,status,storage_bucket,mime_type,size_bytes")
      .eq("id", document.current_revision_id)
      .eq("document_id", document.id)
      .eq("owner_id", user.id)
      .maybeSingle();
    if (revisionError) throw revisionError;
    if (!revision || revision.status !== "clean" || revision.storage_bucket !== "documents") {
      return NextResponse.json({ error: "This document has not passed the trusted scanning gate." }, { status: 423 });
    }
    if (!studioSupportsMime(body.studio, revision.mime_type)) {
      return NextResponse.json({ error: "This document format cannot be opened in the selected studio." }, { status: 415 });
    }

    const launchCode = createOpaqueSecret();
    const expiresAt = new Date(Date.now() + LAUNCH_CODE_TTL_SECONDS * 1000).toISOString();
    const { data: codeRow, error: codeError } = await admin
      .from("studio_launch_codes")
      .insert({
        code_hash: sha256(launchCode),
        code_challenge: body.codeChallenge,
        owner_id: user.id,
        document_id: document.id,
        revision_id: revision.id,
        studio: body.studio,
        studio_origin: studioOrigin,
        expires_at: expiresAt,
      })
      .select("id")
      .single();
    if (codeError) throw codeError;

    await admin.from("studio_audit_events").insert({
      owner_id: user.id,
      document_id: document.id,
      studio: body.studio,
      action: "launch_code_issued",
      metadata: { launch_code_id: codeRow.id },
    });

    return NextResponse.json({
      launchCode,
      expiresAt,
      studioOrigin,
      studio: body.studio,
      document: { id: document.id, name: document.name, mimeType: revision.mime_type, sizeBytes: revision.size_bytes, revisionId: revision.id },
    }, { headers: { "Cache-Control": "no-store, private" } });
  } catch {
    return NextResponse.json({ error: "The studio session could not be created. Check server-side Supabase configuration." }, { status: 503 });
  }
}
