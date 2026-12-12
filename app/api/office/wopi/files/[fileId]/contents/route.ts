import { NextResponse,type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sha256 } from "@/lib/studio-api";
export const runtime="nodejs";export const dynamic="force-dynamic";
type Ctx={params:Promise<{fileId:string}>};
export async function GET(req:NextRequest,ctx:Ctx){
 const {fileId}=await ctx.params,t=req.nextUrl.searchParams.get("access_token");
 if(!t||t.length<40||t.length>128)return NextResponse.json({error:"Invalid WOPI token."},{status:401});
 const admin=createAdminClient();
 const {data:s,error}=await admin.from("office_sessions").select("owner_id,document_id,revision_id").eq("id",fileId).eq("token_hash",sha256(t)).is("revoked_at",null).gt("expires_at",new Date().toISOString()).maybeSingle();
 if(error||!s)return NextResponse.json({error:"Invalid or expired WOPI token."},{status:401});
 const {data:r,error:re}=await admin.from("studio_document_revisions").select("storage_bucket,storage_path,mime_type,size_bytes,status").eq("id",s.revision_id).eq("document_id",s.document_id).maybeSingle();
 if(re||!r||r.status!=="clean"||r.storage_bucket!=="documents")return NextResponse.json({error:"Only a clean pinned revision can be read."},{status:423});
 const {data:file,error:fe}=await admin.storage.from("documents").download(r.storage_path);
 if(fe||!file)return NextResponse.json({error:"Document bytes are unavailable."},{status:404});
 const bytes=await file.arrayBuffer();
 return new Response(bytes,{headers:{"Content-Type":r.mime_type,"Content-Length":String(bytes.byteLength),"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"}});
}
