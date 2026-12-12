import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createOpaqueSecret, safeEqual, sha256, sha256Base64Url } from "@/lib/studio-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const OFFICE_SESSION_TTL_SECONDS = 60 * 60;

function cors(origin: string | null): HeadersInit | null {
  const allowed = [
    process.env.PAPERPILOT_WORD_STUDIO_ORIGIN,
    process.env.PAPERPILOT_PRESENTATION_STUDIO_ORIGIN,
  ].filter((value): value is string => Boolean(value));
  if (!origin || !allowed.includes(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "300",
    Vary: "Origin",
  };
}

export async function OPTIONS(request: NextRequest) {
  const headers = cors(request.headers.get("origin"));
  return headers ? new Response(null, { status: 204, headers }) : new Response(null, { status: 403 });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  const headers = cors(origin);
  if (!headers) return NextResponse.json({ error: "Office studio origin is not allowed." }, { status: 403 });

  let body: { code?: unknown; verifier?: unknown; studio?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400, headers });
  }
  if (
    typeof body.code !== "string" ||
    !/^[A-Za-z0-9_-]{40,128}$/.test(body.code) ||
    typeof body.verifier !== "string" ||
    !/^[A-Za-z0-9_-]{43,128}$/.test(body.verifier)
  ) {
    return NextResponse.json({ error: "Invalid launch code." }, { status: 401, headers });
  }

  const studio = origin === process.env.PAPERPILOT_WORD_STUDIO_ORIGIN
    ? "word"
    : origin === process.env.PAPERPILOT_PRESENTATION_STUDIO_ORIGIN
      ? "presentation"
      : null;
  if (!studio || (body.studio !== undefined && body.studio !== studio)) {
    return NextResponse.json({ error: "Studio binding mismatch." }, { status: 403, headers });
  }

  try {
    const admin = createAdminClient();
    const now = new Date().toISOString();
    const { data: pendingCode, error: lookupError } = await admin
      .from("office_launch_codes")
      .select("id,code_challenge")
      .eq("code_hash", sha256(body.code))
      .eq("studio", studio)
      .eq("studio_origin", origin)
      .is("consumed_at", null)
      .gt("expires_at", now)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (!pendingCode || !safeEqual(sha256Base64Url(body.verifier), pendingCode.code_challenge)) {
      return NextResponse.json({ error: "Invalid or expired launch code." }, { status: 401, headers });
    }

    const { data: code, error: consumeError } = await admin
      .from("office_launch_codes")
      .update({ consumed_at: now })
      .eq("id", pendingCode.id)
      .eq("studio_origin", origin)
      .is("consumed_at", null)
      .gt("expires_at", now)
      .select("owner_id,document_id,revision_id,studio")
      .maybeSingle();
    if (consumeError) throw consumeError;
    if (!code) return NextResponse.json({ error: "Launch code already used." }, { status: 401, headers });

    const { data: document, error: documentError } = await admin
      .from("documents")
      .select("id,name,current_revision_id")
      .eq("id", code.document_id)
      .eq("owner_id", code.owner_id)
      .maybeSingle();
    if (documentError) throw documentError;
    if (!document || document.current_revision_id !== code.revision_id) {
      return NextResponse.json({ error: "Document revision changed. Reopen the latest version." }, { status: 409, headers });
    }

    const { data: revision, error: revisionError } = await admin
      .from("studio_document_revisions")
      .select("status,storage_bucket")
      .eq("id", code.revision_id)
      .eq("document_id", code.document_id)
      .maybeSingle();
    if (revisionError) throw revisionError;
    if (!revision || revision.status !== "clean" || revision.storage_bucket !== "documents") {
      return NextResponse.json({ error: "Only clean revisions may be opened." }, { status: 423, headers });
    }

    const collaboraOrigin = process.env.PAPERPILOT_COLLABORA_ORIGIN;
    if (!collaboraOrigin) throw new Error("Collabora is not configured.");
    const discoveryResponse = await fetch(new URL("/hosting/discovery", collaboraOrigin), {
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    if (!discoveryResponse.ok) throw new Error("Collabora discovery is unavailable.");
    const discovery = await discoveryResponse.text();
    const extension = studio === "word" ? "docx" : "pptx";
    const editAction = [...discovery.matchAll(/<action\b[^>]*>/gi)]
      .map((match) => match[0])
      .find((tag) =>
        /\bname=["']edit["']/i.test(tag) &&
        (tag.includes('ext="' + extension + '"') || tag.includes("ext='" + extension + "'"))
      );
    const actionSource = editAction?.match(/\burlsrc=["']([^"']+)["']/i)?.[1];
    if (!actionSource) throw new Error("Collabora does not advertise an edit action for this Office format.");

    const token = createOpaqueSecret();
    const expiresAt = new Date(Date.now() + OFFICE_SESSION_TTL_SECONDS * 1000).toISOString();
    const { data: session, error: sessionError } = await admin
      .from("office_sessions")
      .insert({
        token_hash: sha256(token),
        owner_id: code.owner_id,
        document_id: code.document_id,
        revision_id: code.revision_id,
        studio,
        expires_at: expiresAt,
      })
      .select("id")
      .single();
    if (sessionError) throw sessionError;

    const appOrigin = new URL(request.url).origin;
    const wopiSrc = new URL("/api/office/wopi/files/" + session.id, appOrigin).toString();
    const actionUrl = new URL(actionSource, collaboraOrigin).toString();
    return NextResponse.json({
      actionUrl,
      wopiSrc,
      accessToken: token,
      accessTokenTtl: Date.now() + OFFICE_SESSION_TTL_SECONDS * 1000,
      expiresAt,
    }, { headers: { ...headers, "Cache-Control": "no-store, private" } });
  } catch {
    return NextResponse.json({ error: "Office session exchange failed. Verify Collabora and server configuration." }, { status: 503, headers });
  }
}
