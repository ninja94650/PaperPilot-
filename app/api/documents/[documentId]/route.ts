import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ documentId: string }> };

export async function DELETE(request: NextRequest, context: Context) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const auth = await createClient();
  const { data: { user }, error: authError } = await auth.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { documentId } = await context.params;
  try {
    const admin = createAdminClient();
    const { data: document, error: documentError } = await admin
      .from("documents")
      .select("id,owner_id,storage_path")
      .eq("id", documentId)
      .eq("owner_id", user.id)
      .maybeSingle();
    if (documentError) throw documentError;
    if (!document) return NextResponse.json({ error: "Document not found." }, { status: 404 });

    const { data: revisions, error: revisionError } = await admin
      .from("studio_document_revisions")
      .select("storage_bucket,storage_path")
      .eq("document_id", documentId)
      .eq("owner_id", user.id);
    if (revisionError) throw revisionError;

    const paths = new Map<string, Set<string>>([
      ["documents", new Set<string>()],
      ["documents-quarantine", new Set<string>()],
    ]);
    for (const revision of revisions || []) {
      if (paths.has(revision.storage_bucket)) paths.get(revision.storage_bucket)?.add(revision.storage_path);
    }
    if (document.storage_path && !document.storage_path.startsWith("pending/")) {
      paths.get("documents")?.add(document.storage_path);
    }

    await admin.from("studio_audit_events").insert({
      owner_id: user.id,
      document_id: documentId,
      action: "document_deleted",
      metadata: { revision_count: revisions?.length || 0 },
    });

    // Remove metadata first. Cascades revoke launch codes and studio sessions.
    const { error: deleteError } = await admin.from("documents")
      .delete()
      .eq("id", documentId)
      .eq("owner_id", user.id);
    if (deleteError) throw deleteError;

    const cleanupErrors: string[] = [];
    for (const [bucket, bucketPaths] of paths) {
      if (bucketPaths.size === 0) continue;
      const { error } = await admin.storage.from(bucket).remove([...bucketPaths]);
      if (error) cleanupErrors.push(bucket);
    }

    return NextResponse.json({
      deleted: true,
      storageCleanupPending: cleanupErrors.length > 0,
      cleanupBuckets: cleanupErrors,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "The document could not be safely deleted." }, { status: 503 });
  }
}
