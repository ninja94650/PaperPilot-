import React, { useEffect, useRef, useState } from "react";
import { FileText, Upload, ShieldCheck, ArrowLeft, FilePlus2 } from "lucide-react";
import DocumentEditor from "./DocumentEditor";
import type { WorkspaceDocument } from "./types";

type StudioSession = {
  sessionId: string;
  sessionToken: string;
  documentId: string;
  expiresAt: string;
  pending: boolean;
};

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

const mainOrigin = import.meta.env.VITE_PAPERPILOT_ORIGIN as string | undefined;
const apiOrigin = (import.meta.env.VITE_PAPERPILOT_API_URL as string | undefined) || mainOrigin;

export default function App() {
  const input = useRef<HTMLInputElement>(null);
  const verifierRef = useRef<string | null>(null);
  const [doc, setDoc] = useState<WorkspaceDocument | null>(null);
  const [session, setSession] = useState<StudioSession | null>(null);
  const [error, setError] = useState("");

  function openFile(file?: File, documentId?: string) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setError("Please choose a PDF file.");
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setError("This PDF exceeds the 100 MB browser editing limit.");
      return;
    }
    const url = URL.createObjectURL(file);
    setDoc({
      id: documentId || crypto.randomUUID(),
      name: file.name,
      size: file.size,
      mimeType: "application/pdf",
      file,
      blobUrl: url,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      status: "ready",
    });
    setError("");
  }

  function updateDocument(id: string, file: File, url: string) {
    setDoc((current) => current?.id === id ? { ...current, file, blobUrl: url, size: file.size, updatedAt: Date.now() } : current);
  }

  useEffect(() => {
    let active = true;
    const receive = async (event: MessageEvent) => {
      if (!mainOrigin || !apiOrigin || event.origin !== new URL(mainOrigin).origin || event.source !== window.opener) return;
      const message = event.data as { type?: unknown; launchCode?: unknown } | null;
      if (!message || message.type !== "PAPERPILOT_STUDIO_LAUNCH" || typeof message.launchCode !== "string" || message.launchCode.length > 128) return;
      const verifier = verifierRef.current;
      if (!verifier) return;
      try {
        setError("Verifying secure PaperPilot session…");
        const exchange = await fetch(new URL("/api/studio-sessions/exchange", apiOrigin), {
          method: "POST",
          credentials: "omit",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: message.launchCode, verifier }),
        });
        const exchangeData = await exchange.json();
        if (!exchange.ok) throw new Error(exchangeData.error || "The studio session could not be verified.");
        const content = await fetch(new URL("/api/documents/" + encodeURIComponent(exchangeData.document.id) + "/content", apiOrigin), {
          method: "GET",
          credentials: "omit",
          headers: { Authorization: "Bearer " + exchangeData.sessionToken },
        });
        if (!content.ok) {
          await fetch(new URL("/api/studio-sessions/" + exchangeData.sessionId + "/close", apiOrigin), {
            method: "POST", credentials: "omit", headers: { Authorization: "Bearer " + exchangeData.sessionToken },
          });
          throw new Error("The authorized PDF revision could not be loaded.");
        }
        const blob = await content.blob();
        const file = new File([await blob.arrayBuffer()], exchangeData.document.name, { type: "application/pdf" });
        if (!active) return;
        setSession({
          sessionId: exchangeData.sessionId,
          sessionToken: exchangeData.sessionToken,
          documentId: exchangeData.document.id,
          expiresAt: exchangeData.expiresAt,
          pending: false,
        });
        openFile(file, exchangeData.document.id);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not open the authorized document.");
      }
    };

    const startHandshake = async () => {
      if (!window.opener || !mainOrigin) return;
      try {
        const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
        verifierRef.current = verifier;
        window.opener.postMessage({
          type: "PAPERPILOT_STUDIO_READY",
          studio: "pdf",
          codeChallenge: base64Url(digest),
        }, new URL(mainOrigin).origin);
      } catch {
        setError("This browser could not establish the secure launch handshake.");
      }
    };

    window.addEventListener("message", receive);
    void startHandshake();
    return () => {
      active = false;
      window.removeEventListener("message", receive);
    };
  }, []);

  useEffect(() => {
    if (!session || !apiOrigin) return;
    const closeOnExit = () => {
      void fetch(new URL("/api/studio-sessions/" + session.sessionId + "/close", apiOrigin), {
        method: "POST",
        credentials: "omit",
        headers: { Authorization: "Bearer " + session.sessionToken },
        keepalive: true,
      });
    };
    window.addEventListener("pagehide", closeOnExit);
    return () => window.removeEventListener("pagehide", closeOnExit);
  }, [session]);

  useEffect(() => () => {
    if (doc?.blobUrl) URL.revokeObjectURL(doc.blobUrl);
  }, [doc?.blobUrl]);

  async function saveRevision(file: File) {
    try {
      if (!session || !apiOrigin) throw new Error("This document is not attached to an authenticated PaperPilot session.");
      if (session.pending) throw new Error("A revision is already quarantined. Reopen the document after the scan completes.");
      const filename = file.name.replace(/[^\\x20-\\x7e]/g, "_").slice(0, 120);
      const response = await fetch(new URL("/api/documents/" + encodeURIComponent(session.documentId) + "/revisions", apiOrigin), {
        method: "PUT",
        credentials: "omit",
        headers: {
          Authorization: "Bearer " + session.sessionToken,
          "Content-Type": "application/pdf",
          "X-PaperPilot-Filename": filename,
        },
        body: file,
      });
      const payload = await response.json();
      if (!response.ok || response.status !== 202) throw new Error(payload.error || "The revision could not be submitted.");
      setSession((current) => current ? { ...current, pending: true } : current);
      window.alert("Revision submitted to private quarantine. It is not the current document until the trusted malware scan approves it. Reopen the document after scanning.");
    } catch (cause) {
      window.alert(cause instanceof Error ? cause.message : "The revision could not be submitted.");
    }
  }

  async function closeEditor() {
    if (session && apiOrigin) {
      await fetch(new URL("/api/studio-sessions/" + session.sessionId + "/close", apiOrigin), {
        method: "POST",
        credentials: "omit",
        headers: { Authorization: "Bearer " + session.sessionToken },
      }).catch(() => {});
    }
    setSession(null);
    setDoc(null);
  }

  if (doc) {
    return <DocumentEditor
      document={doc}
      onClose={() => void closeEditor()}
      onUpdateDocument={updateDocument}
      autosaveStatus={session ? "Secure studio session" : "Local session"}
      onSaveToCloud={session ? saveRevision : undefined}
      cloudSaveLabel="Submit for scan"
      cloudSaveDisabled={session?.pending}
    />;
  }

  return <main className="pdf-launch">
    <header className="pdf-topbar"><div className="pdf-brand"><span className="pdf-brand-icon"><FileText size={19}/></span><span>PaperPilot <b>PDF Editor</b></span></div><span className="pdf-private"><ShieldCheck size={15}/> {session ? "Secure studio session" : "Files stay in this browser"}</span></header>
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
      <small>Browser-based processing · No upload required for local files · Original file is never overwritten</small>
    </section>
    <footer className="pdf-footer"><button onClick={()=>window.location.href=(mainOrigin || "https://paperpilot.vercel.app")}><ArrowLeft size={14}/> Back to PaperPilot</button><span>PaperPilot PDF Studio</span></footer>
  </main>;
}
