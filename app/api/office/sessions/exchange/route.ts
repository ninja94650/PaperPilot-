import { NextResponse,type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createOpaqueSecret,safeEqual,sha256,sha256Base64Url } from "@/lib/studio-api";
export const runtime="nodejs";export const dynamic="force-dynamic";
function cors(o:string|null){const a=[process.env.PAPERPILOT_WORD_STUDIO_ORIGIN,process.env.PAPERPILOT_PRESENTATION_STUDIO_ORIGIN].filter(Boolean);return o&&a.includes(o)?{"Access-Control-Allow-Origin":o,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Access-Control-Max-Age":"300",Vary:"Origin"}:null;}
export async function OPTIONS(r:NextRequest){const h=cors(r.headers.get("origin"));return h?new Response(null,{status:204,headers:h}):new Response(null,{status:403});}
export async function POST(req:NextRequest){
 const origin=req.headers.get("origin"),h=cors(origin);if(!h)return NextResponse.json({error:"Office studio origin is not allowed."},{status:403});
 let b:{code?:unknown;verifier?:unknown;studio?:unknown};try{b=await req.json();}catch{return NextResponse.json({error:"Invalid JSON."},{status:400,headers:h});}
 if(typeof b.code!=="string"||!/^[A-Za-z0-9_-]{40,128}$/.test(b.code)||typeof b.verifier!=="string"||!/^[A-Za-z0-9_-]{43,128}$/.test(b.verifier))return NextResponse.json({error:"Invalid launch code."},{status:401,headers:h});
 const studio=origin===process.env.PAPERPILOT_WORD_STUDIO_ORIGIN?"word":origin===process.env.PAPERPILOT_PRESENTATION_STUDIO_ORIGIN?"presentation":null;
 if(!studio||(b.studio!==undefined&&b.studio!==studio))return NextResponse.json({error:"Studio binding mismatch."},{status:403,headers:h});
 try{const admin=createAdminClient(),now=new Date().toISOString();const {data:p,error:pe}=await admin.from("office_launch_codes").select("id,code_challenge").eq("code_hash",sha256(b.code)).eq("studio",studio).eq("studio_origin",origin).is("consumed_at",null).gt("expires_at",now).maybeSingle();if(pe)throw pe;
 if(!p||!safeEqual(sha256Base64Url(b.verifier),p.code_challenge))return NextResponse.json({error:"Invalid or expired launch code."},{status:401,headers:h});
 const {data:c,error:ce}=await admin.from("office_launch_codes").update({consumed_at:now}).eq("id",p.id).is("consumed_at",null).gt("expires_at",now).select("owner_id,document_id,revision_id,studio").maybeSingle();if(ce)throw ce;if(!c)return NextResponse.json({error:"Launch code already used."},{status:401,headers:h});
 const {data:d,error:de}=await admin.from("documents").select("id,name,current_revision_id").eq("id",c.document_id).eq("owner_id",c.owner_id).maybeSingle();if(de)throw de;if(!d||d.current_revision_id!==c.revision_id)return NextResponse.json({error:"Document revision changed. Reopen the latest version."},{status:409,headers:h});
 const {data:r,error:re}=await admin.from("studio_document_revisions").select("status,storage_bucket").eq("id",c.revision_id).eq("document_id",c.document_id).maybeSingle();if(re)throw re;if(!r||r.status!=="clean"||r.storage_bucket!=="documents")return NextResponse.json({error:"Only clean revisions may be opened."},{status:423,headers:h});
 const token=createOpaqueSecret(),expiresAt=new Date(Date.now()+3600000).toISOString();const {data:s,error:se}=await admin.from("office_sessions").insert({token_hash:sha256(token),owner_id:c.owner_id,document_id:c.document_id,revision_id:c.revision_id,studio,expires_at:expiresAt}).select("id").single();if(se)throw se;
 const appOrigin=new URL(req.url).origin,wopiSrc=new URL("/api/office/wopi/files/"+s.id,appOrigin).toString(),engine=process.env.PAPERPILOT_COLLABORA_ORIGIN;if(!engine)throw Error("Collabora not configured");
 const dr=await fetch(new URL("/hosting/discovery",engine),{cache:"no-store",signal:AbortSignal.timeout(5000)});if(!dr.ok)throw Error("Discovery unavailable");const xml=await dr.text(),ext=studio==="word"?"docx":"pptx";
 const m=xml.match(new RegExp('<action[^>]*name="edit"[^>]*ext="'+ext+'"[^>]*urlsrc="([^"]+)"','i'))||xml.match(new RegExp('<action[^>]*ext="'+ext+'"[^>]*name="edit"[^>]*urlsrc="([^"]+)"','i'));if(!m?.[1])throw Error("Edit action not advertised");
 return NextResponse.json({actionUrl:new URL(m[1],engine).toString(),wopiSrc,accessToken:token,accessTokenTtl:Date.now()+900000,expiresAt},{headers:{...h,"Cache-Control":"no-store, private"}});
 }catch{return NextResponse.json({error:"Office session exchange failed. Verify Collabora and server configuration."},{status:503,headers:h});}
}
