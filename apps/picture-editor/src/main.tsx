import React, { useEffect, useRef, useState } from "react";

type StudioSession = { sessionId: string; sessionToken: string; documentId: string; pending: boolean };
const mainOrigin = import.meta.env.VITE_PAPERPILOT_ORIGIN as string | undefined;
const apiOrigin = (import.meta.env.VITE_PAPERPILOT_API_URL as string | undefined) || mainOrigin;
function base64Url(bytes: Uint8Array): string { let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte); return btoa(binary).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/g, ""); }
import { createRoot } from "react-dom/client";
import "./style.css";

function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [fileName, setFileName] = useState("");
  const [format, setFormat] = useState("image/png");
  const [quality, setQuality] = useState(0.9);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [flipX, setFlipX] = useState(false);
  const [flipY, setFlipY] = useState(false);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [session, setSession] = useState<StudioSession | null>(null);
  const [sessionMessage, setSessionMessage] = useState("");
  const verifierRef = useRef<string | null>(null);
  const MAX_BYTES = 25 * 1024 * 1024;
  const MAX_PIXELS = 40_000_000;

  function draw() {
    const canvas = canvasRef.current, image = imageRef.current;
    if (!canvas || !image) return;
    const quarter = Math.abs(rotation % 180) === 90;
    canvas.width = quarter ? height : width;
    canvas.height = quarter ? width : height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rotation * Math.PI / 180);
    ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;
    ctx.drawImage(image, -width / 2, -height / 2, width, height);
    ctx.restore();
  }
  useEffect(() => { draw(); }, [brightness, contrast, saturation, rotation, flipX, flipY, width, height]);
  useEffect(() => {
    let active = true;
    const receive = async (event: MessageEvent) => {
      if (!mainOrigin || !apiOrigin || event.origin !== new URL(mainOrigin).origin || event.source !== window.opener) return;
      const message = event.data as { type?: unknown; launchCode?: unknown } | null;
      if (!message || message.type !== "PAPERPILOT_STUDIO_LAUNCH" || typeof message.launchCode !== "string") return;
      const verifier = verifierRef.current;
      if (!verifier) return;
      try {
        setSessionMessage("Verifying secure PaperPilot session…");
        const exchange = await fetch(new URL("/api/studio-sessions/exchange", apiOrigin), {
          method: "POST", credentials: "omit", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: message.launchCode, verifier }),
        });
        const data = await exchange.json();
        if (!exchange.ok) throw new Error(data.error || "The studio session could not be verified.");
        const response = await fetch(new URL("/api/documents/" + encodeURIComponent(data.document.id) + "/content", apiOrigin), {
          credentials: "omit", headers: { Authorization: "Bearer " + data.sessionToken },
        });
        if (!response.ok) throw new Error("The authorized image revision could not be loaded.");
        const blob = await response.blob();
        const file = new File([await blob.arrayBuffer()], data.document.name, { type: blob.type });
        if (!active) return;
        setSession({ sessionId: data.sessionId, sessionToken: data.sessionToken, documentId: data.document.id, pending: false });
        openFile(file);
        setSessionMessage("Secure session connected. Save a candidate revision for malware scanning when ready.");
      } catch (cause) {
        setSessionMessage(cause instanceof Error ? cause.message : "Could not open the authorized image.");
      }
    };
    const start = async () => {
      if (!window.opener || !mainOrigin) return;
      try {
        const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
        const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
        verifierRef.current = verifier;
        window.opener.postMessage({ type: "PAPERPILOT_STUDIO_READY", studio: "picture", codeChallenge: base64Url(digest) }, new URL(mainOrigin).origin);
      } catch {
        setSessionMessage("This browser could not establish the secure launch handshake.");
      }
    };
    window.addEventListener("message", receive);
    void start();
    return () => { active = false; window.removeEventListener("message", receive); };
  }, []);

  useEffect(() => {
    if (!session || !apiOrigin) return;
    const closeOnExit = () => {
      void fetch(new URL("/api/studio-sessions/" + session.sessionId + "/close", apiOrigin), {
        method: "POST", credentials: "omit", headers: { Authorization: "Bearer " + session.sessionToken }, keepalive: true,
      });
    };
    window.addEventListener("pagehide", closeOnExit);
    return () => window.removeEventListener("pagehide", closeOnExit);
  }, [session]);

  useEffect(() => () => {
    if (imageRef.current?.src.startsWith("blob:")) URL.revokeObjectURL(imageRef.current.src);
  }, []);

  function openFile(file?: File) {
    if (!file) return;
    setError("");
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { setError("Choose a PNG, JPEG or WebP image."); return; }
    if (file.size > MAX_BYTES) { setError("Images are limited to 25 MiB."); return; }
    const url = URL.createObjectURL(file), image = new Image();
    image.onload = () => {
      if (image.naturalWidth * image.naturalHeight > MAX_PIXELS) { URL.revokeObjectURL(url); setError("Images are limited to 40 megapixels."); return; }
      if (imageRef.current?.src.startsWith("blob:")) URL.revokeObjectURL(imageRef.current.src);
      imageRef.current = image; setFileName(file.name); setWidth(image.naturalWidth); setHeight(image.naturalHeight);
      setRotation(0); setFlipX(false); setFlipY(false); setBrightness(100); setContrast(100); setSaturation(100);
    };
    image.onerror = () => { URL.revokeObjectURL(url); setError("This image could not be decoded."); };
    image.src = url;
  }
  function reset() {
    const img = imageRef.current; if (!img) return;
    setWidth(img.naturalWidth); setHeight(img.naturalHeight); setRotation(0); setFlipX(false); setFlipY(false);
    setBrightness(100); setContrast(100); setSaturation(100);
  }
  async function submitRevision() {
    const canvas = canvasRef.current;
    if (!session || !apiOrigin || !canvas || !imageRef.current || busy) return;
    if (session.pending) { setSessionMessage("A revision is already quarantined. Reopen the document after scanning completes."); return; }
    if (canvas.width * canvas.height > MAX_PIXELS) { setError("Export dimensions exceed the 40-megapixel limit."); return; }
    setBusy(true); setError(""); setSessionMessage("Submitting a private revision for malware scanning…");
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, format, format === "image/png" ? undefined : quality));
      if (!blob) throw new Error("The browser could not encode this image.");
      const extension = format === "image/jpeg" ? ".jpg" : format === "image/webp" ? ".webp" : ".png";
      const filename = fileName.replace(/\\.[^.]+$/, "") + "-edited" + extension;
      const file = new File([blob], filename, { type: format });
      const response = await fetch(new URL("/api/documents/" + encodeURIComponent(session.documentId) + "/revisions", apiOrigin), {
        method: "PUT", credentials: "omit",
        headers: { Authorization: "Bearer " + session.sessionToken, "Content-Type": format, "X-PaperPilot-Filename": filename.replace(/[^\\x20-\\x7e]/g, "_") },
        body: file,
      });
      const result = await response.json();
      if (!response.ok || response.status !== 202) throw new Error(result.error || "The revision could not be submitted.");
      setSession((current) => current ? { ...current, pending: true } : current);
      setSessionMessage("Revision safely quarantined. It is not the current document until the trusted scan approves it. Reopen the document after scanning.");
    } catch (cause) {
      setSessionMessage(cause instanceof Error ? cause.message : "Could not submit the revision.");
    } finally { setBusy(false); }
  }

  function exportImage() {
    const canvas = canvasRef.current; if (!canvas || !imageRef.current || busy) return;
    if (canvas.width * canvas.height > MAX_PIXELS) { setError("Export dimensions exceed the 40-megapixel limit."); return; }
    setBusy(true); setError("");
    canvas.toBlob(blob => {
      setBusy(false);
      if (!blob) { setError("The browser could not encode this image."); return; }
      const url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = fileName.replace(/\.[^.]+$/, "") + (format === "image/jpeg" ? ".jpg" : format === "image/webp" ? ".webp" : ".png");
      a.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    }, format, format === "image/png" ? undefined : quality);
  }
  return <main className="shell">
    <header><a className="brand" href={import.meta.env.VITE_PAPERPILOT_ORIGIN || "https://paperpilot.vercel.app"}>◈ PaperPilot</a><span className="tag">PICTURE STUDIO</span><span className="spacer"/><span className="local">● {session ? "Secure PaperPilot session" : "Local processing · files stay in this browser"}</span></header>
    <section className="intro"><div><p className="eyebrow">IMAGE WORKSPACE</p><h1>Make every pixel count.</h1><p>Crop-ready transforms, color tuning and export — without uploading your image.</p></div><label className="upload">＋ Open image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => openFile(e.target.files?.[0])}/></label></section>
    <div className="workspace">
      <section className="preview"><div className="previewtop"><b>{fileName || "Canvas preview"}</b><span>{imageRef.current ? `${width} × ${height} px` : "No image loaded"}</span></div><div className="canvasarea">{imageRef.current ? <canvas ref={canvasRef}/> : <div className="empty"><div className="imageicon">▧</div><b>Your canvas is ready</b><span>Open a PNG, JPEG or WebP to start editing.</span></div>}</div></section>
      <aside className="panel"><h2>Adjustments</h2>
        <label className="field">Brightness <output>{brightness}%</output><input type="range" min="0" max="200" value={brightness} onChange={e=>setBrightness(+e.target.value)} disabled={!imageRef.current}/></label>
        <label className="field">Contrast <output>{contrast}%</output><input type="range" min="0" max="200" value={contrast} onChange={e=>setContrast(+e.target.value)} disabled={!imageRef.current}/></label>
        <label className="field">Saturation <output>{saturation}%</output><input type="range" min="0" max="200" value={saturation} onChange={e=>setSaturation(+e.target.value)} disabled={!imageRef.current}/></label>
        <div className="field"><span>Transform</span><div className="actions"><button onClick={()=>setRotation(v=>(v+270)%360)} disabled={!imageRef.current}>↶ Rotate</button><button onClick={()=>setRotation(v=>(v+90)%360)} disabled={!imageRef.current}>↷ Rotate</button></div><div className="actions"><button onClick={()=>setFlipX(v=>!v)} disabled={!imageRef.current}>⇆ Flip H</button><button onClick={()=>setFlipY(v=>!v)} disabled={!imageRef.current}>⇅ Flip V</button></div></div>
        <div className="field"><span>Output dimensions</span><div className="dimensions"><input aria-label="Width" type="number" min="1" max="40000" value={width} onChange={e=>setWidth(Math.max(1,Math.min(40000,+e.target.value||1)))}/><span>×</span><input aria-label="Height" type="number" min="1" max="40000" value={height} onChange={e=>setHeight(Math.max(1,Math.min(40000,+e.target.value||1)))}/></div></div>
        <div className="field"><span>Export format</span><select value={format} onChange={e=>setFormat(e.target.value)}><option value="image/png">PNG · lossless</option><option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option></select></div>
        {format !== "image/png" && <label className="field">Quality <output>{Math.round(quality*100)}%</output><input type="range" min=".1" max="1" step=".05" value={quality} onChange={e=>setQuality(+e.target.value)}/></label>}
        <div className="actions"><button className="secondary" onClick={reset} disabled={!imageRef.current}>Reset</button><button className="primary" onClick={exportImage} disabled={!imageRef.current || busy}>{busy ? "Exporting…" : "Export image ↓"}</button></div>
        {session && <button className="primary" style={{ width: "100%", marginTop: 8 }} onClick={() => void submitRevision()} disabled={!imageRef.current || busy || session.pending}>{session.pending ? "Awaiting malware scan" : "Submit revision for scan"}</button>}
        {sessionMessage && <p className="error" role="status">{sessionMessage}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </aside>
    </div>
    <footer>PaperPilot Picture Editor · Browser-based · Original file is never overwritten</footer>
  </main>;
}
createRoot(document.getElementById("root")!).render(<React.StrictMode><App/></React.StrictMode>);