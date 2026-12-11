import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { bearerToken, sha256, studioForOrigin } from "@/lib/studio-api";

export async function authenticateStudioRequest(request: Request, documentId?: string) {
  const origin = request.headers.get("origin");
  const studio = studioForOrigin(origin);
  const token = bearerToken(request);
  if (!origin || !studio || !token) return { error: "A valid studio origin and session token are required.", status: 401 as const };

  const admin = createAdminClient();
  const { data: session, error } = await admin
    .from("studio_sessions")
    .select("id,owner_id,document_id,revision_id,studio,studio_origin,expires_at,revoked_at")
    .eq("token_hash", sha256(token))
    .eq("studio", studio)
    .eq("studio_origin", origin)
    .is("revoked_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();

  if (error || !session) return { error: "Studio session is invalid, expired, or revoked.", status: 401 as const };
  if (documentId && session.document_id !== documentId) {
    return { error: "This studio session is not authorized for the requested document.", status: 403 as const };
  }

  return { admin, session, studio, origin };
}
