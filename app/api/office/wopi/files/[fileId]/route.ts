import { NextResponse,type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { sha256 } from "@/lib/studio-api";
import { preflightOfficeZip } from "@/lib/office-archive-policy";
import { unzipSync } from "fflate";
export const runtime="nodejs";export const dynamic="force-dynamic";
type Ctx={params:Promise<{fileId:string}>};const MAX=20*1024*1024;
async function readBoundedBody(request:Request):Promise<Uint8Array>{
 const reader=request.body?.getReader();if(!reader)throw new Error("EMPTY_BODY");
 const chunks:Uint8Array[]=[];let total=0;
 while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX){await reader.cancel();throw new Error("BODY_TOO_LARGE");}chunks.push(value);}
 if(total===0)throw new Error("EMPTY_BODY");
 const result=new Uint8Array(total);let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.byteLength;}return result;
}
async function getSession(req:NextRequest,id:string){const t=req.nextUrl.searchParams.get("access_token");if(!t||t.length<40||t.length>128)return null;const admin=createAdminClient();const {data:s,error}=await admin.from("office_sessions").select("id,owner_id,document_id,revision_id,pending_revision_id,studio,expires_at,revoked_at").eq("id",id).eq("token_hash",sha256(t)).is("revoked_at",null).gt("expires_at",new Date().toISOString()).maybeSingle();return error||!s?null:{admin,s};}
async function readClean(admin:ReturnType<typeof createAdminClient>,doc:string,rev:string){const {data:r,error}=await admin.from("studio_document_revisions").select("storage_bucket,storage_path,mime_type,size_bytes,status").eq("id",rev).eq("document_id",doc).maybeSingle();if(error||!r||r.status!=="clean"||r.storage_bucket!=="documents")return null;const {data:f,error:fe}=await admin.storage.from("documents").download(r.storage_path);return fe||!f?null:{r,f};}
function conflict(lock:string|null){return new Response("WOPI lock mismatch",{status:409,headers:{"X-WOPI-Lock":lock||"","Cache-Control":"no-store"}});}
export async function GET(req:NextRequest,ctx:Ctx){
 const {fileId}=await ctx.params,a=await getSession(req,fileId);if(!a)return NextResponse.json({error:"Invalid or expired WOPI token."},{status:401});
 const {data:d,error}=await a.admin.from("documents").select("id,name").eq("id",a.s.document_id).eq("owner_id",a.s.owner_id).maybeSingle();if(error||!d)return NextResponse.json({error:"Document unavailable."},{status:404});
 if(!req.headers.has("x-wopi-override")){
  const f=await readClean(a.admin,d.id,a.s.revision_id);if(!f)return NextResponse.json({error:"Pinned revision is not clean."},{status:423});
  return NextResponse.json({BaseFileName:d.name,OwnerId:a.s.owner_id,Size:f.r.size_bytes,UserId:a.s.owner_id,UserFriendlyName:"PaperPilot user",Version:a.s.revision_id,UserCanWrite:!a.s.pending_revision_id,SupportsLocks:true,SupportsUpdate:true,SupportsGetLock:true,ReadOnly:!!a.s.pending_revision_id},{headers:{"Cache-Control":"no-store"}});
 }
 const f=await readClean(a.admin,d.id,a.s.revision_id);if(!f)return NextResponse.json({error:"Pinned revision is not clean."},{status:423});const bytes=await f.f.arrayBuffer();
 return new Response(bytes,{headers:{"Content-Type":f.r.mime_type,"Content-Length":String(bytes.byteLength),"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff"}});
}
export async function POST(req:NextRequest,ctx:Ctx){
 const {fileId}=await ctx.params,a=await getSession(req,fileId);if(!a)return NextResponse.json({error:"Invalid or expired WOPI token."},{status:401});
 const op=req.headers.get("x-wopi-override")||"",lock=req.headers.get("x-wopi-lock")||"",lockOp=op==="LOCK"?"LOCK":op==="REFRESH_LOCK"?"REFRESH_LOCK":op==="UNLOCK"?"UNLOCK":op==="GET_LOCK"?"GET_LOCK":null;
 if(lockOp){const {data,error}=await a.admin.rpc("office_wopi_lock",{p_session_id:a.s.id,p_operation:lockOp,p_lock_id:lock});if(error||!Array.isArray(data)||!data[0])return NextResponse.json({error:"Lock service unavailable."},{status:503});const x=data[0] as {status_code:number;current_lock:string|null};if(x.status_code===409)return conflict(x.current_lock);if(x.status_code!==200)return NextResponse.json({error:"Session expired."},{status:401});return new Response(null,{status:200,headers:{"X-WOPI-Lock":x.current_lock||"","Cache-Control":"no-store"}});}
 if(op!=="PUT")return NextResponse.json({error:"Unsupported WOPI operation."},{status:501});
 const {data:ld,error:le}=await a.admin.rpc("office_wopi_lock",{p_session_id:a.s.id,p_operation:"GET_LOCK",p_lock_id:lock});const active=Array.isArray(ld)?ld[0] as {current_lock:string|null}:null;if(le||!active||active.current_lock!==lock||!lock)return conflict(active?.current_lock||null);
 if(a.s.pending_revision_id)return NextResponse.json({error:"A previous save is awaiting malware scanning."},{status:423});
 const declared=Number(req.headers.get("content-length")||0);if(declared>MAX)return NextResponse.json({error:"File exceeds 20 MB."},{status:413});
 let bytes:Uint8Array;try{bytes=await readBoundedBody(req);}catch(e){return NextResponse.json({error:e instanceof Error&&e.message==="BODY_TOO_LARGE"?"File exceeds 20 MB.":"An Office file is required."},{status:e instanceof Error&&e.message==="BODY_TOO_LARGE"?413:400});}
 const mime=a.s.studio==="word"?"application/vnd.openxmlformats-officedocument.wordprocessingml.document":"application/vnd.openxmlformats-officedocument.presentationml.presentation",ext=a.s.studio==="word"?"docx":"pptx";
 if(bytes[0]!==0x50||bytes[1]!==0x4b)return NextResponse.json({error:"Invalid Office ZIP signature."},{status:415});
 try {
  preflightOfficeZip(bytes);
  const entries=unzipSync(bytes);
  const required=a.s.studio==="word"?["[Content_Types].xml","word/document.xml"]:["[Content_Types].xml","ppt/presentation.xml"];
  if(required.some((name)=>!entries[name]))throw new Error("Required OOXML package part is missing.");
 } catch { return NextResponse.json({error:"The saved file is not a valid, safe OOXML document package."},{status:415}); }
 const {data:lockCheck,error:lockCheckError}=await a.admin.rpc("office_wopi_lock",{p_session_id:a.s.id,p_operation:"GET_LOCK",p_lock_id:lock});
 const stillLocked=Array.isArray(lockCheck)?lockCheck[0] as {current_lock:string|null}:null;
 if(lockCheckError||!stillLocked||stillLocked.current_lock!==lock)return conflict(stillLocked?.current_lock||null);
 const {data:p,error:pe}=await a.admin.from("studio_document_revisions").select("revision_number").eq("id",a.s.revision_id).eq("document_id",a.s.document_id).eq("status","clean").maybeSingle();if(pe||!p)return NextResponse.json({error:"Pinned parent revision unavailable."},{status:409});
 const rid=crypto.randomUUID(),path=a.s.owner_id+"/"+a.s.document_id+"/"+rid+"."+ext;
 const {error:ue}=await a.admin.storage.from("documents-quarantine").upload(path,new Blob([bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer],{type:mime}),{contentType:mime,cacheControl:"0",upsert:false});if(ue)return NextResponse.json({error:"Could not quarantine Office save."},{status:503});
 const {error:ie}=await a.admin.from("studio_document_revisions").insert({id:rid,document_id:a.s.document_id,owner_id:a.s.owner_id,revision_number:p.revision_number+1,parent_revision_id:a.s.revision_id,storage_bucket:"documents-quarantine",storage_path:path,mime_type:mime,size_bytes:bytes.length,sha256:sha256(bytes),status:"quarantined"});if(ie){await a.admin.storage.from("documents-quarantine").remove([path]);return NextResponse.json({error:"Could not register Office save."},{status:503});}
 const {data:updated,error:ue2}=await a.admin.from("office_sessions").update({pending_revision_id:rid,updated_at:new Date().toISOString()}).eq("id",a.s.id).is("pending_revision_id",null).eq("revision_id",a.s.revision_id).select("id").maybeSingle();if(ue2||!updated)return NextResponse.json({error:"Save reservation conflict; reopen the editor."},{status:409});
 await a.admin.from("studio_audit_events").insert({owner_id:a.s.owner_id,document_id:a.s.document_id,studio:a.s.studio,action:"office_revision_quarantined",metadata:{revision_id:rid,session_id:a.s.id}});
 return new Response(null,{status:200,headers:{"X-WOPI-ItemVersion":"pending-scan","Cache-Control":"no-store"}});
}
