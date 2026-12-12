import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeEqual } from "@/lib/studio-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ documentId: string; revisionId: string }> };

export async function POST(request: NextRequest, context: Context) {
  const expectedSecret = process.env.PAPERPILOT_SCAN_WEBHOOK_SECRET;
  const suppliedSecret = request.headers.get("x-paperpilot-scanner-secret") || "";
  if (!expectedSecret || expectedSecret.length < 32) {
    return NextResponse.json({ error: "Trusted malware scanning is not configured; candidate revisions remain quarantined." }, { status: 503 });
  }
  if (!safeEqual(suppliedSecret, expectedSecret)) {
    return NextResponse.json({ error: "Scanner authentication failed." }, { status: 401 });
  }

  let body: { verdict?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid scanner response." }, { status: 400 });
  }
  if (body.verdict !== "clean" && body.verdict !== "rejected") {
    return NextResponse.json({ error: "Scanner verdict must be clean or rejected." }, { status: 400 });
  }

  const { documentId, revisionId } = await context.params;
  try {
    const admin = createAdminClient();
    const { data: revision, error: revisionError } = await admin
      .from("studio_document_revisions")
      .select("id,owner_id,document_id,parent_revision_id,storage_bucket,storage_path,mime_type,size_bytes,status")
      .eq("id", revisionId)
      .eq("document_id", documentId)
      .maybeSingle();
    if (revisionError || !revision || revision.status !== "quarantined" || revision.storage_bucket !== "documents-quarantine") {
      return NextResponse.json({ error: "Quarantined revision not found." }, { status: 404 });
    }

    if (body.verdict === "rejected") {
      const { error: updateError } = await admin.from("studio_document_revisions")
        .update({ status: "rejected", scanned_at: new Date().toISOString() })
        .eq("id", revisionId)
        .eq("status", "quarantined");
      if (updateError) throw updateError;
      await admin.storage.from("documents-quarantine").remove([revision.storage_path]);
      await admin.from("office_sessions").update({ pending_revision_id: null, lock_id: null, lock_expires_at: null })
        .eq("document_id", documentId).eq("pending_revision_id", revisionId).is("revoked_at", null);
      if (revision.parent_revision_id === null) {
        await admin.from("documents")
          .update({ status: "failed" })
          .eq("id", documentId)
          .eq("owner_id", revision.owner_id)
          .is("current_revision_id", null);
      }
      await admin.from("studio_audit_events").insert({
        owner_id: revision.owner_id,
        document_id: documentId,
        action: "revision_rejected",
        metadata: { revision_id: revisionId },
      });
      return NextResponse.json({ revisionId, status: "rejected" });
    }

    const { data: document, error: documentError } = await admin
      .from("documents")
      .select("id,current_revision_id")
      .eq("id", documentId)
      .eq("owner_id", revision.owner_id)
      .maybeSingle();
    if (documentError || !document) return NextResponse.json({ error: "Document no longer exists." }, { status: 404 });
    if (document.current_revision_id !== revision.parent_revision_id) {
      await admin.from("office_sessions").update({ revoked_at: new Date().toISOString(), pending_revision_id: null, lock_id: null, lock_expires_at: null })
        .eq("document_id", documentId).eq("pending_revision_id", revisionId).is("revoked_at", null);
      return NextResponse.json({ error: "A newer revision is already current. This candidate remains quarantined and was not promoted.", code: "REVISION_CONFLICT" }, { status: 409 });
    }

    const { data: file, error: downloadError } = await admin.storage
      .from("documents-quarantine")
      .download(revision.storage_path);
    if (downloadError || !file) throw new Error("Quarantined object is unavailable.");

    const { error: uploadError } = await admin.storage.from("documents").upload(
      revision.storage_path,
      file,
      { contentType: revision.mime_type, cacheControl: "0", upsert: false },
    );
    if (uploadError) throw new Error("Clean object promotion failed.");

    const { error: promoteError } = await admin.rpc("promote_document_revision", {
      p_revision_id: revisionId,
      p_expected_parent_revision_id: revision.parent_revision_id,
      p_storage_path: revision.storage_path,
    });
    if (promoteError) {
      await admin.storage.from("documents").remove([revision.storage_path]);
      if (promoteError.code === "40001" || promoteError.message.includes("revision_conflict")) {
        return NextResponse.json({ error: "A newer revision is already current. Candidate was not promoted.", code: "REVISION_CONFLICT" }, { status: 409 });
      }
      throw promoteError;
    }

    // Failure to remove the quarantine copy is an orphan, not a loss of the
    // newly promoted clean document. It can be reconciled by the cleanup job.
    await admin.storage.from("documents-quarantine").remove([revision.storage_path]);
    await admin.from("office_sessions").update({ revoked_at: new Date().toISOString(), pending_revision_id: null, lock_id: null, lock_expires_at: null })
      .eq("document_id", documentId).eq("revision_id", revision.parent_revision_id).not("pending_revision_id", "eq", revisionId).not("pending_revision_id", "is", null).is("revoked_at", null);
    await admin.from("office_sessions").update({ revision_id: revisionId, pending_revision_id: null, lock_id: null, lock_expires_at: null, updated_at: new Date().toISOString() })
      .eq("document_id", documentId).eq("revision_id", revision.parent_revision_id).is("revoked_at", null).is("pending_revision_id", null);
    await admin.from("office_sessions").update({ revision_id: revisionId, pending_revision_id: null, lock_id: null, lock_expires_at: null, updated_at: new Date().toISOString() })
      .eq("document_id", documentId).eq("pending_revision_id", revisionId).is("revoked_at", null);
    await admin.from("studio_audit_events").insert({
      owner_id: revision.owner_id,
      document_id: documentId,
      action: "revision_promoted",
      metadata: { revision_id: revisionId },
    });
    return NextResponse.json({ revisionId, status: "clean" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Revision promotion failed safely. The document's current revision was not changed." }, { status: 503 });
  }
}
