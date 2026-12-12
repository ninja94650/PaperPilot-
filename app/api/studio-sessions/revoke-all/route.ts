import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  try {
    const auth = await createClient();
    const { data: { user }, error } = await auth.auth.getUser();
    if (error || !user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    const admin = createAdminClient();
    const now = new Date().toISOString();
    const { error: revokeError } = await admin
      .from("studio_sessions")
      .update({ revoked_at: now })
      .eq("owner_id", user.id)
      .is("revoked_at", null);
    if (revokeError) throw revokeError;
    const { error: officeRevokeError } = await admin.from("office_sessions").update({ revoked_at: now, lock_id: null, lock_expires_at: null }).eq("owner_id", user.id).is("revoked_at", null);
    if (officeRevokeError) throw officeRevokeError;
    await admin.from("studio_audit_events").insert({
      owner_id: user.id,
      action: "all_studio_sessions_revoked",
      metadata: {},
    });
    return NextResponse.json({ revoked: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Studio sessions could not be revoked." }, { status: 503 });
  }
}
