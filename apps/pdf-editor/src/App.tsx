import React, { useRef, useState } from "react";
import { FileText, Upload, ShieldCheck, ArrowLeft, FilePlus2 } from "lucide-react";
import DocumentEditor from "./DocumentEditor";
import type { WorkspaceDocument } from "./types";

export default function App() {
  const input = useRef<HTMLInputElement>(null);
  const [doc,setDoc] = useState<WorkspaceDocument|null>(null);
  const [error,setError] = useState("");
  function openFile(file?:File) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") { setError("Please choose a PDF file."); return; }
    if (file.size > 100 * 1024 * 1024) { setError("This PDF exceeds the 100 MB browser editing limit."); return; }
    const url=URL.createObjectURL(file);
    setDoc({id:crypto.randomUUID(),name:file.name,size:file.size,mimeType:"application/pdf",file,blobUrl:url,createdAt:Date.now(),updatedAt:Date.now(),status:"ready"});
    setError("");
  }
  function updateDocument(id:string,file:File,url:string) {
    setDoc(current=>current?.id===id?{...current,file,blobUrl:url,size:file.size,updatedAt:Date.now()}:current);
  }
  if (doc) return <DocumentEditor document={doc} onClose={()=>setDoc(null)} onUpdateDocument={updateDocument} autosaveStatus="Local session" />;
  return <main className="pdf-launch">
    <header className="pdf-topbar"><div className="pdf-brand"><span className="pdf-brand-icon"><FileText size={19}/></span><span>PaperPilot <b>PDF Editor</b></span></div><span className="pdf-private"><ShieldCheck size={15}/> Files stay in this browser</span></header>
    <section className="pdf-hero">
      <div className="pdf-kicker">DOCUMENT WORKSPACE</div>
      <h1>Make every page<br/><span>work harder.</span></h1>
      <p>Open a PDF to edit pages, annotate, sign, add watermarks, number pages, optimize and download your updated document.</p>
      <button className="pdf-open-btn" onClick={()=>input.current?.click()}><Upload size={18}/> Open PDF</button>
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={e=>openFile(e.target.files?.[0]||undefined)}/>
      {error && <p className="pdf-error" role="alert">{error}</p>}
      <div className="pdf-feature-grid">
        <article><FilePlus2/><b>Page management</b><span>Rotate, reorder, duplicate and delete pages.</span></article>
        <article><FileText/><b>Markup & signature</b><span>Add text notes and draw or type a signature.</span></article>
        <article><ShieldCheck/><b>Document finishing</b><span>Watermarks, page numbers and optimization.</span></article>
      </div>
      <small>Browser-based processing · No upload required · Original file is not overwritten</small>
    </section>
    <footer className="pdf-footer"><button onClick={()=>window.location.href=(import.meta.env.VITE_PAPERPILOT_ORIGIN || "https://paperpilot.vercel.app")}><ArrowLeft size={14}/> Back to PaperPilot</button><span>PaperPilot PDF Studio</span></footer>
  </main>;
}
