"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, FileText, Presentation, Upload, ArrowDown, ArrowUp, Trash2, Save, ShieldCheck } from "lucide-react";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

type StudioKind = "word" | "presentation";
type SlideShape = { text: string };
type SlideModel = { relId: string; target: string; shapes: SlideShape[] };
type WordParagraph = { text: string };

const MAX_ARCHIVE_BYTES = 40 * 1024 * 1024;
const MAX_UNCOMPRESSED_BYTES = 200 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 5000;
const XML_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const P_NS = "http://schemas.openxmlformats.org/presentationml/2006/main";

function readU16(view: DataView, offset: number) { return view.getUint16(offset, true); }
function readU32(view: DataView, offset: number) { return view.getUint32(offset, true); }

/** Reject ZIP64, encrypted, traversal and excessive-expansion packages before inflating. */
function preflightZip(bytes: Uint8Array) {
  if (bytes.byteLength < 22 || bytes.byteLength > MAX_ARCHIVE_BYTES) throw new Error("Office file must be a valid ZIP package smaller than 40 MB.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22, min = Math.max(0, bytes.length - 65557); i >= min; i--) {
    if (readU32(view, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("The Office package directory is missing or invalid.");
  const count = readU16(view, eocd + 10);
  const directorySize = readU32(view, eocd + 12);
  const directoryOffset = readU32(view, eocd + 16);
  if (count === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff || count > MAX_ARCHIVE_ENTRIES) {
    throw new Error("ZIP64 or unusually large Office packages are not supported.");
  }
  if (directoryOffset + directorySize > eocd || directoryOffset < 0) throw new Error("The Office package directory is malformed.");
  let offset = directoryOffset;
  let expanded = 0;
  for (let i = 0; i < count; i++) {
    if (offset + 46 > eocd || readU32(view, offset) !== 0x02014b50) throw new Error("The Office package contains an invalid directory entry.");
    const flags = readU16(view, offset + 8);
    const compressed = readU32(view, offset + 20);
    const uncompressed = readU32(view, offset + 24);
    const nameLength = readU16(view, offset + 28);
    const extraLength = readU16(view, offset + 30);
    const commentLength = readU16(view, offset + 32);
    if (flags & 1) throw new Error("Encrypted Office files are not supported.");
    if (compressed === 0xffffffff || uncompressed === 0xffffffff) throw new Error("ZIP64 entries are not supported.");
    if (offset + 46 + nameLength + extraLength + commentLength > eocd) throw new Error("The Office package directory is truncated.");
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    if (name.startsWith("/") || name.split("/").includes("..") || name.includes("\\")) throw new Error("The Office package contains an unsafe path.");
    expanded += uncompressed;
    if (expanded > MAX_UNCOMPRESSED_BYTES) throw new Error("The expanded Office file is too large to edit safely.");
    if (uncompressed > 1024 * 1024 && uncompressed / Math.max(compressed, 1) > 150) throw new Error("The Office package has an unsafe compression ratio.");
    offset += 46 + nameLength + extraLength + commentLength;
  }
}

function parseXml(xml: string, label: string): XMLDocument {
  const parsed = new DOMParser().parseFromString(xml, "application/xml");
  if (parsed.querySelector("parsererror")) throw new Error(label + " is not valid XML.");
  return parsed;
}
function localElements(parent: ParentNode, name: string): Element[] {
  return Array.from(parent.querySelectorAll("*")).filter((node) => node.localName === name);
}
function normalizeTarget(target: string) {
  const parts: string[] = [];
  for (const part of (target.startsWith("/") ? target.slice(1) : "ppt/" + target).split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop(); else parts.push(part);
  }
  return parts.join("/");
}
function saveDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export default function OfficeDocumentStudio({ kind, initialFile, onExported }: { kind: StudioKind; initialFile?: File; onExported?: (file: File) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [wordParagraphs, setWordParagraphs] = useState<WordParagraph[]>([]);
  const [slides, setSlides] = useState<SlideModel[]>([]);
  const [entryData, setEntryData] = useState<Record<string, Uint8Array>>({});
  const [dirty, setDirty] = useState(false);
  const title = kind === "word" ? "Word Studio" : "Presentation Studio";
  const description = kind === "word"
    ? "Edit DOCX paragraph text while preserving the original Office package, tables, images, styles and other untouched parts."
    : "Edit text in existing PowerPoint shapes, reorder slides and remove slides while retaining the rest of the PPTX package.";

  const totalTextBlocks = useMemo(() => kind === "word" ? wordParagraphs.length : slides.reduce((n, slide) => n + slide.shapes.length, 0), [kind, wordParagraphs, slides]);

  async function openFile(next: File) {
    setError(""); setBusy(true);
    try {
      if (kind === "word" && !/\.docx$/i.test(next.name)) throw new Error("This editor supports DOCX. Legacy binary .doc files need conversion to DOCX first.");
      if (kind === "presentation" && !/\.pptx$/i.test(next.name)) throw new Error("This editor supports PPTX. Legacy binary .ppt files need conversion to PPTX first.");
      if (next.size > MAX_ARCHIVE_BYTES) throw new Error("Choose an Office file smaller than 40 MB.");
      const bytes = new Uint8Array(await next.arrayBuffer());
      preflightZip(bytes);
      const entries = unzipSync(bytes);
      const asText = (path: string) => {
        const value = entries[path];
        if (!value) throw new Error("Required Office part is missing: " + path);
        return strFromU8(value);
      };
      if (kind === "word") {
        const doc = parseXml(asText("word/document.xml"), "Word document");
        const paragraphs = localElements(doc, "p").map((p) => ({ text: localElements(p, "t").map((t) => t.textContent || "").join("") }));
        setWordParagraphs(paragraphs);
        setSlides([]);
      } else {
        const presentation = parseXml(asText("ppt/presentation.xml"), "PowerPoint presentation");
        const rels = parseXml(asText("ppt/_rels/presentation.xml.rels"), "PowerPoint relationships");
        const relMap = new Map(localElements(rels, "Relationship").map((r) => [r.getAttribute("Id") || "", r.getAttribute("Target") || ""]));
        const ids = localElements(presentation, "sldId");
        const loaded: SlideModel[] = ids.map((id) => {
          const relId = id.getAttributeNS(REL_NS, "id") || id.getAttribute("r:id") || "";
          const target = relMap.get(relId);
          if (!target) throw new Error("A slide relationship is missing from the presentation.");
          const path = normalizeTarget(target);
          const slide = parseXml(asText(path), "PowerPoint slide");
          const shapes = localElements(slide, "sp").map((shape) => ({ text: localElements(shape, "t").map((t) => t.textContent || "").join("") }));
          return { relId, target: path, shapes };
        });
        setSlides(loaded);
        setWordParagraphs([]);
      }
      setEntryData(entries);
      setFile(next);
      setDirty(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open this Office document.");
      setFile(null); setWordParagraphs([]); setSlides([]); setEntryData({});
    } finally { setBusy(false); }
  }

  useEffect(() => {
    if (initialFile && initialFile !== file) void openFile(initialFile);
  }, [initialFile]);

  function updateParagraph(index: number, text: string) {
    setWordParagraphs((items) => items.map((item, i) => i === index ? { text } : item));
    setDirty(true);
  }
  function updateShape(slideIndex: number, shapeIndex: number, text: string) {
    setSlides((items) => items.map((slide, i) => i === slideIndex ? { ...slide, shapes: slide.shapes.map((shape, j) => j === shapeIndex ? { text } : shape) } : slide));
    setDirty(true);
  }
  function moveSlide(index: number, direction: -1 | 1) {
    setSlides((items) => {
      const next = [...items]; const target = index + direction;
      if (target < 0 || target >= next.length) return items;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setDirty(true);
  }
  function removeSlide(index: number) {
    if (!window.confirm("Remove this slide from the exported presentation? The source file remains unchanged.")) return;
    setSlides((items) => items.filter((_, i) => i !== index));
    setDirty(true);
  }

  async function exportFile() {
    if (!file || busy) return;
    setBusy(true); setError("");
    try {
      const output = { ...entryData };
      if (kind === "word") {
        const doc = parseXml(strFromU8(output["word/document.xml"]), "Word document");
        const paragraphs = localElements(doc, "p");
        if (paragraphs.length !== wordParagraphs.length) throw new Error("The document structure changed. Reopen the original before exporting.");
        paragraphs.forEach((paragraph, index) => {
          const textNodes = localElements(paragraph, "t");
          if (textNodes.length) {
            textNodes[0].textContent = wordParagraphs[index].text;
            textNodes[0].setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
            textNodes.slice(1).forEach((node) => node.textContent = "");
          } else if (wordParagraphs[index].text) {
            const run = doc.createElementNS(XML_NS, "w:r");
            const text = doc.createElementNS(XML_NS, "w:t");
            text.textContent = wordParagraphs[index].text;
            text.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
            run.appendChild(text); paragraph.appendChild(run);
          }
        });
        output["word/document.xml"] = strToU8(new XMLSerializer().serializeToString(doc));
      } else {
        const presentation = parseXml(strFromU8(output["ppt/presentation.xml"]), "PowerPoint presentation");
        const rels = parseXml(strFromU8(output["ppt/_rels/presentation.xml.rels"]), "PowerPoint relationships");
        const list = localElements(presentation, "sldId")[0]?.parentElement;
        if (!list) throw new Error("The slide list is missing.");
        const originalIds = localElements(list, "sldId");
        const byRel = new Map(originalIds.map((node) => [node.getAttributeNS(REL_NS, "id") || node.getAttribute("r:id") || "", node]));
        const kept = new Set(slides.map((slide) => slide.relId));
        originalIds.forEach((node) => node.remove());
        slides.forEach((slide) => {
          const node = byRel.get(slide.relId);
          if (node) list.appendChild(node);
          const slideXml = parseXml(strFromU8(output[slide.target]), "PowerPoint slide");
          const shapes = localElements(slideXml, "sp");
          if (shapes.length !== slide.shapes.length) throw new Error("Slide structure changed. Reopen the original before exporting.");
          shapes.forEach((shape, index) => {
            const textNodes = localElements(shape, "t");
            if (textNodes.length) {
              textNodes[0].textContent = slide.shapes[index].text;
              textNodes.slice(1).forEach((node) => node.textContent = "");
            } else if (slide.shapes[index].text) {
              const run = slideXml.createElementNS("http://schemas.openxmlformats.org/drawingml/2006/main", "a:r");
              const text = slideXml.createElementNS("http://schemas.openxmlformats.org/drawingml/2006/main", "a:t");
              text.textContent = slide.shapes[index].text; run.appendChild(text); shape.appendChild(run);
            }
          });
          output[slide.target] = strToU8(new XMLSerializer().serializeToString(slideXml));
        });
        localElements(rels, "Relationship").filter((rel) => !kept.has(rel.getAttribute("Id") || "") && (rel.getAttribute("Type") || "").endsWith("/slide")).forEach((rel) => rel.remove());
        output["ppt/presentation.xml"] = strToU8(new XMLSerializer().serializeToString(presentation));
        output["ppt/_rels/presentation.xml.rels"] = strToU8(new XMLSerializer().serializeToString(rels));
      }
      const zipped = zipSync(output, { level: 6 });
      const mime = kind === "word"
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : "application/vnd.openxmlformats-officedocument.presentationml.presentation";
      const extension = kind === "word" ? ".docx" : ".pptx";
      const base = file.name.replace(/\.(docx|pptx)$/i, "");
      const outputBuffer = new ArrayBuffer(zipped.byteLength);
      new Uint8Array(outputBuffer).set(zipped);
      const editedFile = new File([outputBuffer], base + "-edited" + extension, { type: mime, lastModified: Date.now() });
      saveDownload(editedFile, editedFile.name);
      onExported?.(editedFile);
      setDirty(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not export this Office document.");
    } finally { setBusy(false); }
  }

  const card: React.CSSProperties = { border: "1px solid var(--border-color)", borderRadius: 10, padding: 14, background: "var(--bg-surface)" };
  const input: React.CSSProperties = { width: "100%", minHeight: 42, padding: 10, border: "1px solid var(--border-color)", borderRadius: 7, background: "var(--bg-subtle)", color: "var(--text-primary)" };

  return <section className="studio-container" style={{ display: "grid", gap: 16 }}>
    <header className="studio-header-row"><div><h2 className="studio-title">{title}</h2><p className="studio-sub">{description}</p></div><span className="privacy-pill"><ShieldCheck size={14}/> Browser-local editing</span></header>
    <div style={{ ...card, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <label className="office-cta-btn" style={{ cursor: "pointer" }}><Upload size={14}/> Open {kind === "word" ? "DOCX" : "PPTX"}<input className="sr-only" type="file" accept={kind === "word" ? ".docx" : ".pptx"} onChange={(event) => { const next = event.target.files?.[0]; if (next) void openFile(next); event.currentTarget.value = ""; }}/></label>
      {file && <><span style={{ fontSize: 12, color: "var(--text-secondary)" }}>{file.name} · {totalTextBlocks} editable text blocks</span><button className="office-cta-btn" onClick={() => void exportFile()} disabled={busy}><Download size={14}/> {busy ? "Preparing…" : "Export edited copy"}</button><span aria-live="polite" style={{ fontSize: 12 }}>{dirty ? "Unsaved changes" : "All changes exported"}</span></>}
    </div>
    {error && <p role="alert" style={{ color: "#dc2626", fontSize: 13 }}>{error}</p>}
    {!file ? <div style={{ ...card, minHeight: 260, display: "grid", placeItems: "center", textAlign: "center" }}><div>{kind === "word" ? <FileText size={42}/> : <Presentation size={42}/>}<h3 style={{ marginTop: 12 }}>Open a {kind === "word" ? "Word document" : "PowerPoint presentation"}</h3><p className="studio-sub">Your document is processed locally in this browser. Nothing is uploaded.</p></div></div> :
      kind === "word" ? <div style={{ display: "grid", gap: 9 }}>{wordParagraphs.map((paragraph, index) => <div key={index} style={card}><div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 7 }}>Paragraph {index + 1}</div><textarea aria-label={"Edit paragraph " + (index + 1)} style={{ ...input, minHeight: Math.max(54, Math.min(240, paragraph.text.length / 2)) }} value={paragraph.text} onChange={(event) => updateParagraph(index, event.target.value)}/></div>)}</div> :
      <div style={{ display: "grid", gap: 12 }}>{slides.map((slide, index) => <article key={slide.relId} style={{ ...card, display: "grid", gap: 10 }}><header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}><b>Slide {index + 1}</b><div style={{ display: "flex", gap: 6 }}><button aria-label={"Move slide " + (index + 1) + " up"} className="table-action-btn" disabled={index === 0} onClick={() => moveSlide(index, -1)}><ArrowUp size={14}/></button><button aria-label={"Move slide " + (index + 1) + " down"} className="table-action-btn" disabled={index === slides.length - 1} onClick={() => moveSlide(index, 1)}><ArrowDown size={14}/></button><button aria-label={"Delete slide " + (index + 1)} className="table-action-btn danger" onClick={() => removeSlide(index)}><Trash2 size={14}/></button></div></header><div style={{ background: "white", color: "#172033", borderRadius: 8, padding: 18, minHeight: 120, display: "grid", gap: 8 }}>{slide.shapes.length ? slide.shapes.map((shape, shapeIndex) => <textarea key={shapeIndex} aria-label={"Slide " + (index + 1) + " text " + (shapeIndex + 1)} value={shape.text} onChange={(event) => updateShape(index, shapeIndex, event.target.value)} style={{ ...input, background: "#fff", color: "#172033", fontSize: 15, fontWeight: shapeIndex === 0 ? 700 : 400, minHeight: 42 }}/> ) : <p style={{ color: "#64748b" }}>No editable text shapes on this slide. Graphics and embedded media are retained unchanged.</p>}</div></article>)}</div>}
    <p style={{ fontSize: 11, color: "var(--text-muted)" }}>{kind === "word" ? "DOCX editing updates paragraph text while retaining the package's existing styles, images, tables and other untouched parts. Replacing a paragraph's text uses its first existing run's formatting; mixed character formatting within an edited paragraph may be simplified. Headers, footers and comments are retained but are not directly editable here." : "PPTX editing changes text in existing shapes and supports slide reorder/delete. Layout, masters, themes, pictures, charts, animations, speaker notes and embedded objects remain in the package, but this is a text/slide-structure editor rather than a pixel-perfect PowerPoint renderer. Legacy PPT is not supported."}</p>
  </section>;
}
