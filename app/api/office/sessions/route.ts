import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createOpaqueSecret, resolveStudioOrigin, sha256, studioSupportsMime } from "@/lib/studio-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type OfficeStudio = "word" | "presentation";

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let body: { documentId?: unknown; studio?: unknown; codeChallenge?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (
    typeof body.documentId !== "string" ||
    !/^[0-9a-f-]{36}$/i.test(body.documentId) ||
    (body.studio !== "word" && body.studio !== "presentation") ||
    typeof body.codeChallenge !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(body.codeChallenge)
  ) {
    return NextResponse.json({ error: "A document, Office studio and PKCE challenge are required." }, { status: 400 });
  }

  const studio = body.studio as OfficeStudio;
  const studioOrigin = resolveStudioOrigin(studio);
  const collaboraOrigin = process.env.PAPERPILOT_COLLABORA_ORIGIN;
  if (!studioOrigin || !collaboraOrigin) {
    return NextResponse.json({ error: "The exact Office studio and Collabora origins must be configured." }, { status: 503 });
  }

  try {
    const collabora = new URL(collaboraOrigin);
    if (
      (collabora.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(collabora.hostname)) ||
      collabora.username || collabora.password || collabora.search || collabora.hash
    ) {
      throw new Error("Invalid Collabora origin.");
    }

    const auth = await createClient();
    const { data: { user }, error: authError } = await auth.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Sign in to open Office Studio." }, { status: 401 });
    }

    const admin = createAdminClient();
    const { data: document, error: documentError } = await admin
      .from("documents")
      .select("id,name,owner_id,current_revision_id,status")
      .eq("id", body.documentId)
      .eq("owner_id", user.id)
      .maybeSingle();
    if (documentError) throw documentError;
    if (!document || document.status !== "ready" || !document.current_revision_id) {
      return NextResponse.json({ error: "Document is not ready." }, { status: 423 });
    }

    const { data: revision, error: revisionError } = await admin
      .from("studio_document_revisions")
      .select("id,status,storage_bucket,mime_type,size_bytes")
      .eq("id", document.current_revision_id)
      .eq("document_id", document.id)
      .eq("owner_id", user.id)
      .maybeSingle();
    if (revisionError) throw revisionError;
    if (
      !revision ||
      revision.status !== "clean" ||
      revision.storage_bucket !== "documents" ||
      !studioSupportsMime(studio, revision.mime_type)
    ) {
      return NextResponse.json({ error: "Only scanner-approved DOCX/PPTX revisions can be opened." }, { status: 423 });
    }

    const launchCode = createOpaqueSecret();
    const expiresAt = new Date(Date.now() + 60_000).toISOString();
    const { error: insertError } = await admin.from("office_launch_codes").insert({
      code_hash: sha256(launchCode),
      code_challenge: body.codeChallenge,
      owner_id: user.id,
      document_id: document.id,
      revision_id: revision.id,
      studio,
      studio_origin: studioOrigin,
      expires_at: expiresAt,
    });
    if (insertError) throw insertError;

    return NextResponse.json({
      launchCode,
      expiresAt,
      studioOrigin,
      document: { id: document.id, name: document.name, mimeType: revision.mime_type, revisionId: revision.id },
    }, { headers: { "Cache-Control": "no-store, private" } });
  } catch {
    return NextResponse.json({ error: "Office launch configuration or session storage is unavailable." }, { status: 503 });
  }
}
