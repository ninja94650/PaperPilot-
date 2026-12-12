import { NextResponse, type NextRequest } from "next/server";
import { authenticateStudioRequest } from "@/lib/studio-session-auth";
import { studioCorsHeaders } from "@/lib/studio-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ sessionId: string }> };

export async function OPTIONS(request: NextRequest) {
  const headers = studioCorsHeaders(request.headers.get("origin"), "POST, OPTIONS");
  return headers ? new Response(null, { status: 204, headers }) : new Response(null, { status: 403 });
}

export async function POST(request: NextRequest, context: Context) {
  const headers = studioCorsHeaders(request.headers.get("origin"), "POST, OPTIONS");
  if (!headers) return NextResponse.json({ error: "Studio origin is not allowed." }, { status: 403 });
  const { sessionId } = await context.params;
  const auth = await authenticateStudioRequest(request);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status, headers });
  if (auth.session.id !== sessionId) return NextResponse.json({ error: "Session ID does not match the bearer token." }, { status: 403, headers });

  const now = new Date().toISOString();
  const { error } = await auth.admin.from("studio_sessions")
    .update({ revoked_at: now })
    .eq("id", sessionId)
    .eq("owner_id", auth.session.owner_id)
    .is("revoked_at", null);
  if (error) return NextResponse.json({ error: "Studio session could not be closed." }, { status: 503, headers });

  await auth.admin.from("studio_audit_events").insert({
    owner_id: auth.session.owner_id,
    document_id: auth.session.document_id,
    studio: auth.studio,
    action: "studio_session_closed",
    metadata: { session_id: sessionId },
  });
  return NextResponse.json({ closed: true }, { headers: { ...headers, "Cache-Control": "no-store" } });
}
