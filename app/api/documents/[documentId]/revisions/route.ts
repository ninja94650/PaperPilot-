import { NextResponse, type NextRequest } from "next/server";
import { authenticateStudioRequest } from "@/lib/studio-session-auth";
import { MAX_STUDIO_FILE_BYTES, sanitizeFilename, sha256, studioCorsHeaders, validateStudioFile } from "@/lib/studio-api";
import { createOpaqueSecret } from "@/lib/studio-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ documentId: string }> };

export async function OPTIONS(request: NextRequest) {
  const headers = studioCorsHeaders(request.headers.get("origin"), "PUT, OPTIONS");
  return headers ? new Response(null, { status: 204, headers }) : new Response(null, { status: 403 });
}

async function readBoundedBody(request: Request, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new Error("FILE_TOO_LARGE");
  if (!request.body) throw new Error("EMPTY_FILE");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error("FILE_TOO_LARGE");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function PUT(request: NextRequest, context: Context) {
  const origin = request.headers.get("origin");
  const headers = studioCorsHeaders(origin, "PUT, OPTIONS");
  if (!headers) return NextResponse.json({ error: "Studio origin is not allowed." }, { status: 403 });

  const { documentId } = await context.params;
  const auth = await authenticateStudioRequest(request, documentId);
  if ("error" in auth) return NextResponse.json({ error: auth.error }, { status: auth.status, headers });

  const contentType = request.headers.get("content-type") || "";
  const filename = sanitizeFilename(request.headers.get("x-paperpilot-filename"));
  let bytes: Uint8Array;
  try {
    bytes = await readBoundedBody(request, MAX_STUDIO_FILE_BYTES);
  } catch (error) {
    const tooLarge = error instanceof Error && error.message === "FILE_TOO_LARGE";
    return NextResponse.json({ error: tooLarge ? "The maximum revision size is 20 MB." : "A non-empty revision file is required." }, { status: tooLarge ? 413 : 400, headers });
  }

  const validationError = validateStudioFile(auth.studio, filename, contentType, bytes);
  if (validationError) return NextResponse.json({ error: validationError }, { status: 415, headers });

  const { data: document, error: documentError } = await auth.admin
    .from("documents")
    .select("id,owner_id,current_revision_id")
    .eq("id", documentId)
    .eq("owner_id", auth.session.owner_id)
    .maybeSingle();
  if (documentError || !document) return NextResponse.json({ error: "Document not found." }, { status: 404, headers });
  if (document.current_revision_id !== auth.session.revision_id) {
    return NextResponse.json({ error: "This document changed after the studio session started. Reopen the latest revision before saving.", code: "REVISION_CONFLICT" }, { status: 409, headers });
  }

  const { data: latest, error: latestError } = await auth.admin
    .from("studio_document_revisions")
    .select("revision_number")
    .eq("document_id", documentId)
    .order("revision_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestError) return NextResponse.json({ error: "Revision history is unavailable." }, { status: 503, headers });

  const revisionId = crypto.randomUUID();
  const revisionNumber = Number(latest?.revision_number || 0) + 1;
  const extension = filename.includes(".") ? filename.split(".").pop() : "bin";
  const storagePath = `${auth.session.owner_id}/${documentId}/${revisionId}.${extension}`;
  const quarantine = auth.admin.storage.from("documents-quarantine");
  const { error: uploadError } = await quarantine.upload(storagePath, new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: contentType }), {
    contentType,
    cacheControl: "0",
    upsert: false,
  });
  if (uploadError) return NextResponse.json({ error: "The candidate revision could not be quarantined." }, { status: 503, headers });

  const { error: insertError } = await auth.admin.from("studio_document_revisions").insert({
    id: revisionId,
    document_id: documentId,
    owner_id: auth.session.owner_id,
    revision_number: revisionNumber,
    parent_revision_id: auth.session.revision_id,
    storage_bucket: "documents-quarantine",
    storage_path: storagePath,
    mime_type: contentType.split(";")[0].trim().toLowerCase(),
    size_bytes: bytes.byteLength,
    sha256: sha256(bytes),
    status: "quarantined",
  });
  if (insertError) {
    await quarantine.remove([storagePath]);
    const conflict = insertError.code === "23505";
    return NextResponse.json({ error: conflict ? "Another revision was saved at the same time. Reopen the latest document." : "The candidate revision could not be recorded.", code: conflict ? "REVISION_CONFLICT" : "REVISION_STORE_FAILED" }, { status: conflict ? 409 : 503, headers });
  }

  await auth.admin.from("studio_audit_events").insert({
    owner_id: auth.session.owner_id,
    document_id: documentId,
    studio: auth.studio,
    action: "revision_quarantined",
    metadata: { revision_id: revisionId, revision_number: revisionNumber, size_bytes: bytes.byteLength },
  });

  return NextResponse.json({
    revisionId,
    revisionNumber,
    status: "quarantined",
    message: "The candidate is isolated and cannot become the current document until a trusted malware scanner approves it.",
  }, { status: 202, headers: { ...headers, "Cache-Control": "no-store, private" } });
}
