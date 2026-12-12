import { NextResponse,type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createOpaqueSecret,isStudioName,sha256,studioSupportsMime } from "@/lib/studio-api";
export const runtime="nodejs"; export const dynamic="force-dynamic";
export async function POST(request:NextRequest){
 if(request.headers.get("origin")!==request.nextUrl.origin)return NextResponse.json({error:"Invalid request origin."},{status:403});
 let b:{documentId?:unknown;studio?:unknown;codeChallenge?:unknown};try{b=await request.json();}catch{return NextResponse.json({error:"Invalid JSON."},{status:400});}
 if(typeof b.documentId!=="string"||!/^[0-9a-f-]{36}$/i.test(b.documentId)||(b.studio!=="word"&&b.studio!=="presentation")||typeof b.codeChallenge!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(b.codeChallenge))return NextResponse.json({error:"A document, Office studio and PKCE challenge are required."},{status:400});
 const collabora=process.env.PAPERPILOT_COLLABORA_ORIGIN;if(!collabora)return NextResponse.json({error:"Collabora is not configured."},{status:503});\n const studioOrigin=resolveStudioOrigin(b.studio);if(!studioOrigin)return NextResponse.json({error:"The exact Office studio origin is not configured."},{status:503});
 try{const u=new URL(collabora);if((u.protocol!=="https:"&&!["localhost","127.0.0.1"].includes(u.hostname))||u.username||u.password||u.search||u.hash)throw Error("invalid engine origin");
 const auth=await createClient();const {data:{user},error:ae}=await auth.auth.getUser();if(ae||!user)return NextResponse.json({error:"Sign in to open Office Studio."},{status:401});
 const admin=createAdminClient();const {data:d,error:de}=await admin.from("documents").select("id,name,owner_id,current_revision_id,status").eq("id",b.documentId).eq("owner_id",user.id).maybeSingle();if(de)throw de;
 if(!d||d.status!=="ready"||!d.current_revision_id)return NextResponse.json({error:"Document is not ready."},{status:423});
 const {data:r,error:re}=await admin.from("studio_document_revisions").select("id,status,storage_bucket,mime_type,size_bytes").eq("id",d.current_revision_id).eq("document_id",d.id).eq("owner_id",user.id).maybeSingle();if(re)throw re;
 if(!r||r.status!=="clean"||r.storage_bucket!=="documents"||!studioSupportsMime(b.studio,r.mime_type))return NextResponse.json({error:"Only scanner-approved DOCX/PPTX revisions can be opened."},{status:423});
 const code=createOpaqueSecret();const expiry=new Date(Date.now()+60000).toISOString();
 const {error:ie}=await admin.from("office_launch_codes").insert({code_hash:sha256(code),code_challenge:b.codeChallenge,owner_id:user.id,document_id:d.id,revision_id:r.id,studio:b.studio,studio_origin:studioOrigin,expires_at:expiry});if(ie)throw ie;
 return NextResponse.json({launchCode:code,expiresAt:expiry,studioOrigin,document:{id:d.id,name:d.name,mimeType:r.mime_type,revisionId:r.id}},{headers:{"Cache-Control":"no-store, private"}});
 }catch{return NextResponse.json({error:"Office launch configuration or session storage is unavailable."},{status:503});}
}
