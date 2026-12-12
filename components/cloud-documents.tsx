"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Trash2, FileText, LoaderCircle, Check, AlertCircle, ExternalLink } from "lucide-react";
import { CLOUD_DOCUMENTS_DISABLED_MESSAGE, CLOUD_DOCUMENTS_ENABLED } from "@/lib/cloud-security";

type DocumentRow = {
  id: string;
  name: string;
  mime_type: string;
  size_bytes: number;
  status: string;
  storage_path: string;
  created_at: string;
};

export default function CloudDocuments({ documents }: { documents: DocumentRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  function download() {
    setMessage(CLOUD_DOCUMENTS_DISABLED_MESSAGE);
  }

  function studioForDocument(doc: DocumentRow): "pdf" | "picture" | "word" | "presentation" | null {
    if (doc.mime_type === "application/pdf") return "pdf";
    if (["image/jpeg", "image/png", "image/webp"].includes(doc.mime_type)) return "picture";
    if (doc.mime_type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") return "word";
    if (doc.mime_type === "application/vnd.openxmlformats-officedocument.presentationml.presentation") return "presentation";
    return null;
  }

  async function launch(doc: DocumentRow) {
    const studio = studioForDocument(doc);
    const configuredUrl = studio === "pdf"
      ? process.env.NEXT_PUBLIC_PDF_EDITOR_URL
      : studio === "picture"
        ? process.env.NEXT_PUBLIC_PICTURE_EDITOR_URL
        : studio === "word"
          ? process.env.NEXT_PUBLIC_WORD_STUDIO_URL
          : studio === "presentation"
            ? process.env.NEXT_PUBLIC_PRESENTATION_STUDIO_URL
            : null;
    const officeStudio = studio === "word" || studio === "presentation";
    if (!studio || !configuredUrl) {
      setMessage("This document's studio is not configured for secure launch yet.");
      return;
    }

    let studioOrigin: string;
    try {
      const parsed = new URL(configuredUrl);
      if (parsed.protocol !== "https:") throw new Error("Studio URL must use HTTPS.");
      studioOrigin = parsed.origin;
    } catch {
      setMessage("The configured studio URL is invalid.");
      return;
    }

    const popup = window.open("about:blank", "_blank", "popup,width=1440,height=960");
    if (!popup) {
      setMessage("Your browser blocked the studio window. Allow pop-ups for PaperPilot and retry.");
      return;
    }

    setBusy(doc.id);
    setMessage("Waiting for the studio to establish its secure launch challenge…");
    let finished = false;
    let timeout = 0;

    const onReady = async (event: MessageEvent) => {
      if (event.source !== popup || event.origin !== studioOrigin) return;
      const data = event.data as { type?: unknown; studio?: unknown; codeChallenge?: unknown } | null;
      if (!data || data.type !== "PAPERPILOT_STUDIO_READY" || data.studio !== studio ||
          typeof data.codeChallenge !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(data.codeChallenge)) return;
      if (finished) return;
      finished = true;
      window.clearTimeout(timeout);
      window.removeEventListener("message", onReady);
      try {
        const response = await fetch(officeStudio ? "/api/office/sessions" : "/api/studio-sessions", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ studio, documentId: doc.id, codeChallenge: data.codeChallenge }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "The secure launch could not be created.");
        if (typeof payload.studioOrigin !== "string" || new URL(payload.studioOrigin).origin !== studioOrigin) {
          throw new Error("The server and studio origins do not match. Check the exact preview environment configuration.");
        }
        popup.postMessage({ type: officeStudio ? "PAPERPILOT_OFFICE_LAUNCH" : "PAPERPILOT_STUDIO_LAUNCH", launchCode: payload.launchCode }, studioOrigin);
        setMessage("Secure launch code delivered. The document remains protected by its studio session.");
      } catch (error) {
        popup.close();
        setMessage(error instanceof Error ? error.message : "The studio could not be launched.");
      } finally {
        setBusy(null);
      }
    };

    timeout = window.setTimeout(() => {
      if (finished) return;
      finished = true;
      window.removeEventListener("message", onReady);
      popup.close();
      setBusy(null);
      setMessage("The studio did not respond in time. Please retry.");
    }, 20000);

    window.addEventListener("message", onReady);
    popup.location.assign(studioOrigin);
  }

  async function remove(id: string) {
    if (!window.confirm("Permanently delete this cloud document, its revision history, and any active studio sessions?")) return;
    setBusy(id);
    setMessage("");
    try {
      const response = await fetch("/api/documents/" + encodeURIComponent(id), {
        method: "DELETE",
        credentials: "same-origin",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Delete failed.");
      setMessage(result.storageCleanupPending
        ? "Document and studio access deleted. Some stored revision objects need background cleanup."
        : "Document, revision history, and studio sessions deleted.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Delete failed.");
    } finally {
      setBusy(null);
    }
  }

  if (!documents.length) {
    return (
      <div style={emptyBoxStyle}>
        <FileText size={36} color="#94A3B8" style={{ margin: "0 auto 10px" }} />
        <b style={{ display: "block", color: "#0F172A", fontSize: 14 }}>No cloud documents saved yet</b>
        <p style={{ margin: "4px 0 0", fontSize: 12 }}>
          Use &ldquo;Save to Cloud&rdquo; inside the PaperPilot workspace to store documents privately.
        </p>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: 10, marginTop: 16 }}>
      {!CLOUD_DOCUMENTS_ENABLED && (
        <p role="status" style={{ color: "#92400E", fontSize: 13, background: "#FEF3C7", padding: 10, borderRadius: 8 }}>
          {CLOUD_DOCUMENTS_DISABLED_MESSAGE}
        </p>
      )}
      {message && (
        <p role="status" style={{ color: "#E11D48", fontSize: 13, background: "#FFE4E6", padding: 8, borderRadius: 6 }}>
          {message}
        </p>
      )}
      {documents.map((doc) => (
        <div key={doc.id} style={docRowStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={docIconWrapStyle}>
              <FileText size={18} color="#4F46E5" />
            </div>
            <div>
              <b style={{ fontSize: 13, color: "#0F172A" }}>{doc.name}</b>
              <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>
                {Math.ceil(Number(doc.size_bytes) / 1024)} KB · {doc.status} · {new Date(doc.created_at).toLocaleDateString()}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            {studioForDocument(doc) && (
              <button
                disabled={!!busy}
                onClick={() => void launch(doc)}
                style={actionBtnStyle}
              >
                {busy === doc.id ? <LoaderCircle size={13} className="spin-fast" /> : <ExternalLink size={13} />}
                <span>Open Studio</span>
              </button>
            )}
            <button
              disabled={!CLOUD_DOCUMENTS_ENABLED || !!busy}
              onClick={() => download()}
              style={actionBtnStyle}
            >
              {busy === doc.id ? <LoaderCircle size={13} className="spin-fast" /> : <Download size={13} />}
              <span>Download</span>
            </button>
            <button
              disabled={!!busy}
              onClick={() => remove(doc.id)}
              style={{ ...actionBtnStyle, color: "#E11D48" }}
            >
              <Trash2 size={13} />
              <span>Delete</span>
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

const emptyBoxStyle: React.CSSProperties = {
  marginTop: 16,
  padding: 36,
  border: "1.5px dashed #E2E8F0",
  borderRadius: 14,
  textAlign: "center",
  color: "#64748B",
  background: "#F8FAFC",
};

const docRowStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: 12,
  padding: "12px 16px",
  border: "1px solid #E2E8F0",
  borderRadius: 10,
  background: "#FFFFFF",
  flexWrap: "wrap",
};

const docIconWrapStyle: React.CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: 8,
  background: "#EEF2FF",
  display: "grid",
  placeItems: "center",
};

const actionBtnStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  border: "1px solid #E2E8F0",
  borderRadius: 8,
  padding: "6px 12px",
  background: "#FFFFFF",
  fontWeight: 700,
  fontSize: 12,
  cursor: "pointer",
  color: "#334155",
};
