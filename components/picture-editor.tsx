"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Download, Image as ImageIcon, RotateCcw, RotateCw, FlipHorizontal, FlipVertical, Upload, Crop } from "lucide-react";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_PIXELS = 40_000_000;

type ImageFormat = "image/png" | "image/jpeg" | "image/webp";

async function validateImage(file: File): Promise<void> {
  if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
    throw new Error("Choose an image smaller than 25 MB.");
  }
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const png = bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v);
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const webp = bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  if (!png && !jpg && !webp) throw new Error("Unsupported or invalid image. Use a genuine PNG, JPEG or WebP file.");
}

export default function PictureEditor({ initialFile, onExported }: { initialFile?: File; onExported?: (file: File) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [flipX, setFlipX] = useState(false);
  const [flipY, setFlipY] = useState(false);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [crop, setCrop] = useState({ x: 0, y: 0, width: 100, height: 100 });
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const [format, setFormat] = useState<ImageFormat>("image/png");
  const [quality, setQuality] = useState(0.92);

  useEffect(() => () => { if (sourceUrl) URL.revokeObjectURL(sourceUrl); }, [sourceUrl]);

  const originalDimensions = useMemo(() => imageRef.current ? { width: imageRef.current.naturalWidth, height: imageRef.current.naturalHeight } : null, [sourceUrl]);

  function resetEdits() {
    setRotation(0); setFlipX(false); setFlipY(false);
    setBrightness(100); setContrast(100); setSaturation(100);
    setCrop({ x: 0, y: 0, width: 100, height: 100 });
    if (imageRef.current) {
      setWidth(imageRef.current.naturalWidth);
      setHeight(imageRef.current.naturalHeight);
    }
  }

  async function loadFile(next: File) {
    setError("");
    try {
      await validateImage(next);
      const url = URL.createObjectURL(next);
      const image = new Image();
      image.src = url;
      await image.decode();
      if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth * image.naturalHeight > MAX_PIXELS) {
        URL.revokeObjectURL(url);
        throw new Error("Image dimensions exceed the safe 40-megapixel limit.");
      }
      imageRef.current = image;
      setSourceUrl(url);
      setFile(next);
      setWidth(image.naturalWidth);
      setHeight(image.naturalHeight);
      setFormat("image/png");
      setRotation(0); setFlipX(false); setFlipY(false);
      setBrightness(100); setContrast(100); setSaturation(100);
      setCrop({ x: 0, y: 0, width: 100, height: 100 });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open this image.");
    }
  }

  useEffect(() => {
    const image = imageRef.current;
    const canvas = canvasRef.current;
    if (!image || !canvas) return;
    const sx = Math.round(image.naturalWidth * crop.x / 100);
    const sy = Math.round(image.naturalHeight * crop.y / 100);
    const sw = Math.max(1, Math.round(image.naturalWidth * crop.width / 100));
    const sh = Math.max(1, Math.round(image.naturalHeight * crop.height / 100));
    const outW = Math.max(1, Math.min(12000, Math.round(width || sw)));
    const outH = Math.max(1, Math.min(12000, Math.round(height || sh)));
    if (outW * outH > MAX_PIXELS) { setError("Resize dimensions exceed the 40-megapixel safety limit."); return; }
    const rotated = Math.abs(rotation % 180) === 90;
    canvas.width = rotated ? outH : outW;
    canvas.height = rotated ? outW : outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rotation * Math.PI / 180);
    ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
    ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;
    ctx.drawImage(image, sx, sy, sw, sh, -outW / 2, -outH / 2, outW, outH);
    ctx.restore();
  }, [sourceUrl, rotation, flipX, flipY, brightness, contrast, saturation, crop, width, height]);

  async function exportImage() {
    const canvas = canvasRef.current;
    if (!canvas || !file || busy) return;
    if (width * height > MAX_PIXELS || canvas.width * canvas.height > MAX_PIXELS) {
      setError("Export dimensions exceed the 40-megapixel safety limit.");
      return;
    }
    setBusy(true); setError("");
    try {
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("The browser could not encode this image format.")), format, quality));
      if (blob.type !== format) throw new Error("This browser does not support the selected export format.");
      const extension = format === "image/jpeg" ? "jpg" : format.split("/")[1];
      const name = file.name.replace(/\.[^.]+$/, "") + "-edited." + extension;
      const editedFile = new File([blob], name, { type: format, lastModified: Date.now() });
      const url = URL.createObjectURL(editedFile);
      const link = document.createElement("a");
      link.href = url; link.download = name; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      onExported?.(editedFile);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Image export failed.");
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (initialFile && initialFile !== file) void loadFile(initialFile);
    // Only a new imported File object should trigger an open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  const panel: React.CSSProperties = { background: "var(--bg-surface)", border: "1px solid var(--border-color)", borderRadius: 12, padding: 16 };
  const button: React.CSSProperties = { border: "1px solid var(--border-color)", borderRadius: 8, padding: "8px 11px", color: "var(--text-primary)", display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 650 };
  const field: React.CSSProperties = { display: "grid", gap: 5, fontSize: 12, color: "var(--text-secondary)" };

  return <section className="studio-container" style={{ display: "grid", gap: 16 }}>
    <header className="studio-header-row"><div><h2 className="studio-title">Picture Editor</h2><p className="studio-sub">Edit locally in your browser. Your original image is never overwritten.</p></div><span className="privacy-pill"><ImageIcon size={14}/> Local editing</span></header>
    <div style={{ ...panel, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
      <label style={{ ...button, background: "var(--primary-500)", color: "white", cursor: "pointer" }}><Upload size={14}/> Open image<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (f) void loadFile(f); e.currentTarget.value = ""; }}/></label>
      {file && <><span style={{ fontSize: 12, color: "var(--text-secondary)" }}>{file.name} · {originalDimensions?.width} × {originalDimensions?.height}</span><button style={button} onClick={resetEdits}><RotateCcw size={14}/> Reset edits</button><button style={{ ...button, background: "var(--primary-500)", color: "white" }} onClick={() => void exportImage()} disabled={busy}><Download size={14}/>{busy ? "Exporting…" : "Export image"}</button></>}
    </div>
    {error && <p role="alert" style={{ color: "#dc2626", fontSize: 13 }}>{error}</p>}
    {!file ? <div style={{ ...panel, minHeight: 300, display: "grid", placeItems: "center", textAlign: "center" }}><div><ImageIcon size={42}/><h3 style={{ marginTop: 12 }}>Choose an image to begin</h3><p className="studio-sub">PNG, JPEG and WebP · maximum 25 MB and 40 megapixels</p></div></div> :
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: 16, alignItems: "start" }}>
      <div style={{ ...panel, minHeight: 420, display: "grid", placeItems: "center", overflow: "auto", background: "var(--bg-subtle)" }}><canvas ref={canvasRef} aria-label="Edited image preview" style={{ maxWidth: "100%", maxHeight: "70vh", objectFit: "contain", boxShadow: "0 8px 28px #0002" }}/></div>
      <aside style={{ display: "grid", gap: 12 }}>
        <div style={panel}><h3 style={{ fontSize: 13, marginBottom: 12 }}>Transform</h3><div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}><button style={button} onClick={() => setRotation(v => (v + 270) % 360)}><RotateCcw size={14}/> Rotate left</button><button style={button} onClick={() => setRotation(v => (v + 90) % 360)}><RotateCw size={14}/> Rotate right</button><button style={button} onClick={() => setFlipX(v => !v)}><FlipHorizontal size={14}/> Flip H</button><button style={button} onClick={() => setFlipY(v => !v)}><FlipVertical size={14}/> Flip V</button></div></div>
        <div style={panel}><h3 style={{ fontSize: 13, marginBottom: 12 }}><Crop size={14} style={{ display: "inline", verticalAlign: "middle" }}/> Crop area (%)</h3>{(["x","y","width","height"] as const).map(k => <label key={k} style={{ ...field, marginBottom: 9, textTransform: "capitalize" }}>{k}: {crop[k]}<input type="range" min={k === "width" || k === "height" ? 10 : 0} max={k === "x" ? 90 : k === "y" ? 90 : k === "width" ? 100 - crop.x : 100 - crop.y} value={crop[k]} onChange={e => setCrop(v => ({ ...v, [k]: Number(e.target.value), ...(k === "x" ? { width: Math.min(v.width, 100 - Number(e.target.value)) } : {}), ...(k === "y" ? { height: Math.min(v.height, 100 - Number(e.target.value)) } : {}) }))}/></label>)}</div>
        <div style={panel}><h3 style={{ fontSize: 13, marginBottom: 12 }}>Resize (pixels)</h3><div style={{ display: "flex", gap: 8 }}><label style={field}>Width<input type="number" min="1" max="12000" value={width} onChange={e => setWidth(Math.max(1, Math.min(12000, Number(e.target.value))))} style={{ width: "100%", padding: 7, border: "1px solid var(--border-color)", borderRadius: 6 }}/></label><label style={field}>Height<input type="number" min="1" max="12000" value={height} onChange={e => setHeight(Math.max(1, Math.min(12000, Number(e.target.value))))} style={{ width: "100%", padding: 7, border: "1px solid var(--border-color)", borderRadius: 6 }}/></label></div></div>
        <div style={panel}><h3 style={{ fontSize: 13, marginBottom: 12 }}>Adjustments</h3>{([["Brightness",brightness,setBrightness],["Contrast",contrast,setContrast],["Saturation",saturation,setSaturation]] as const).map(([label,value,setter]) => <label key={label} style={{ ...field, marginBottom: 10 }}>{label}: {value}%<input type="range" min="0" max="200" value={value} onChange={e => setter(Number(e.target.value))}/></label>)}</div>
        <div style={panel}><h3 style={{ fontSize: 13, marginBottom: 12 }}>Export settings</h3><label style={field}>Format<select value={format} onChange={e => setFormat(e.target.value as ImageFormat)} style={{ padding: 8, border: "1px solid var(--border-color)", borderRadius: 6 }}><option value="image/png">PNG</option><option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option></select></label>{format !== "image/png" && <label style={{ ...field, marginTop: 10 }}>Quality: {Math.round(quality * 100)}%<input type="range" min="40" max="100" value={Math.round(quality * 100)} onChange={e => setQuality(Number(e.target.value) / 100)}/></label>}</div>
      </aside>
    </div>}
    <p style={{ fontSize: 11, color: "var(--text-muted)" }}>Edits are applied to an in-memory preview. Export creates a new file; the source remains unchanged. Animated images, layered formats and metadata preservation are not supported in this editor.</p>
  </section>;
}
