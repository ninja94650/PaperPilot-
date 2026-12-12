import { NextResponse, type NextRequest } from "next/server";
import { authenticateStudioRequest } from "@/lib/studio-session-auth";
import { studioCorsHeaders } from "@/lib/studio-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ documentId: string }> };

export async function OPTIONS(request: NextRequest) {
  const headers = studioCorsHeaders(request.headers.get("origin"), "GET, OPTIONS");
  return headers ? new Response(null, { status: 204, headers }) : new Response(null, { status: 403 });
}

export async function GET(request: NextRequest, context: Context) {
  const origin = request.headers.get("origin");
  const headers = studioCorsHeaders(origin, "GET, OPTIONS");
  if (!headers) return NextResponse.json({ error: "Studio origin is not allowed." }, { status: 403 });

  const { documentId } = await context.params;
  const auth = await authenticateStudioRequest(request, documentId);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status, headers });

  const { data: revision, error: revisionError } = await auth.admin
    .from("studio_document_revisions")
    .select("storage_bucket,storage_path,mime_type,size_bytes,status")
    .eq("id", auth.session.revision_id)
    .eq("document_id", documentId)
    .eq("owner_id", auth.session.owner_id)
    .maybeSingle();

  if (revisionError || !revision || revision.status !== "clean" || revision.storage_bucket !== "documents") {
    return NextResponse.json({ error: "The authorized document revision is not available." }, { status: 404, headers });
  }

  const { data: file, error: storageError } = await auth.admin.storage
    .from("documents")
    .download(revision.storage_path);
  if (storageError || !file) {
    return NextResponse.json({ error: "The authorized document content could not be retrieved." }, { status: 404, headers });
  }

  const body = await file.arrayBuffer();
  return new Response(body, {
    status: 200,
    headers: {
      ...headers,
      "Content-Type": revision.mime_type,
      "Content-Length": String(body.byteLength),
      "Content-Disposition": "attachment; filename=\"paperpilot-document\"",
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    },
  });
}
