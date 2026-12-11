import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import {
  addPageNumbers,
  addTextToPdf,
  addWatermarkToPdf,
  deletePages,
  extractPages,
  imageToPdf,
  mergePdfs,
  optimizePdf,
  parsePageRange,
  reorderPages,
  rotatePages,
  splitPdf,
} from "../lib/pdf-tools.ts";

async function createPdfFile(name, pageSizes) {
  const document = await PDFDocument.create();
  for (const [width, height] of pageSizes) {
    document.addPage([width, height]);
  }
  return new File([await document.save()], name, { type: "application/pdf" });
}

async function loadResult(bytes) {
  return PDFDocument.load(bytes);
}

function pageSizes(document) {
  return document.getPages().map((page) => page.getSize());
}

test("parsePageRange expands ranges, removes duplicates, and returns zero-based indexes", () => {
  assert.deepEqual(parsePageRange("1, 3-4, 3", 5), [0, 2, 3]);
  assert.deepEqual(parsePageRange("all", 3), [0, 1, 2]);
});

test("parsePageRange rejects malformed and out-of-bounds input", () => {
  for (const value of ["0", "4", "2-1", "1, nope"]) {
    assert.throws(() => parsePageRange(value, 3), undefined, value);
  }
});

test("mergePdfs preserves requested page selection and input order", async () => {
  const first = await createPdfFile("first.pdf", [[100, 200], [110, 210]]);
  const second = await createPdfFile("second.pdf", [[300, 400]]);
  const result = await mergePdfs([
    { file: first, pageRange: "2" },
    { file: second },
  ]);
  const merged = await loadResult(result.bytes);

  assert.equal(result.pageCount, 2);
  assert.equal(merged.getPageCount(), 2);
  assert.deepEqual(pageSizes(merged), [
    { width: 110, height: 210 },
    { width: 300, height: 400 },
  ]);
});

test("splitPdf creates one readable single-page PDF per source page", async () => {
  const source = await createPdfFile("source.pdf", [[100, 200], [110, 210], [120, 220]]);
  const results = await splitPdf(source);

  assert.equal(results.length, 3);
  for (const result of results) {
    const document = await loadResult(result.bytes);
    assert.equal(document.getPageCount(), 1);
    assert.equal(result.pageCount, 1);
  }
});

test("extractPages exports only the requested page range", async () => {
  const source = await createPdfFile("source.pdf", [[100, 200], [110, 210], [120, 220]]);
  const result = await extractPages(source, "2-3");
  const extracted = await loadResult(result.bytes);

  assert.equal(extracted.getPageCount(), 2);
  assert.deepEqual(pageSizes(extracted), [
    { width: 110, height: 210 },
    { width: 120, height: 220 },
  ]);
});

test("rotatePages applies rotation only to selected pages", async () => {
  const source = await createPdfFile("source.pdf", [[100, 200], [110, 210]]);
  const result = await rotatePages(source, [1], 90);
  const rotated = await loadResult(result.bytes);

  assert.deepEqual(rotated.getPages().map((page) => page.getRotation().angle), [0, 90]);
});

test("reorderPages follows the requested page order", async () => {
  const source = await createPdfFile("source.pdf", [[100, 200], [110, 210], [120, 220]]);
  const result = await reorderPages(source, [2, 0, 1]);
  const reordered = await loadResult(result.bytes);

  assert.deepEqual(pageSizes(reordered), [
    { width: 120, height: 220 },
    { width: 100, height: 200 },
    { width: 110, height: 210 },
  ]);
});

test("deletePages preserves remaining pages and refuses to delete the whole document", async () => {
  const source = await createPdfFile("source.pdf", [[100, 200], [110, 210], [120, 220]]);
  const result = await deletePages(source, [1]);
  const reduced = await loadResult(result.bytes);

  assert.deepEqual(pageSizes(reduced), [
    { width: 100, height: 200 },
    { width: 120, height: 220 },
  ]);
  await assert.rejects(deletePages(source, [0, 1, 2]), /Cannot delete all pages/);
});

test("optimizePdf produces a readable copy without assuming it must be smaller", async () => {
  const source = await createPdfFile("source.pdf", [[100, 200], [110, 210]]);
  const result = await optimizePdf(source, "recommended");
  const optimized = await loadResult(result.bytes);

  assert.equal(optimized.getPageCount(), 2);
  assert.equal(result.pageCount, 2);
  assert.equal(result.filename, "source-optimized.pdf");
});

test("text annotations, watermarks, and page numbers preserve document structure", async () => {
  const source = await createPdfFile("source.pdf", [[612, 792], [612, 792]]);
  const annotated = await addTextToPdf(source, "Review note");
  const watermarked = await addWatermarkToPdf(
    new File([annotated.bytes], "annotated.pdf", { type: "application/pdf" }),
    "DRAFT"
  );
  const numbered = await addPageNumbers(
    new File([watermarked.bytes], "watermarked.pdf", { type: "application/pdf" })
  );
  const finalDocument = await loadResult(numbered.bytes);

  assert.equal(finalDocument.getPageCount(), 2);
});

test("imageToPdf rejects empty input and unsupported image formats", async () => {
  await assert.rejects(imageToPdf([]), /Choose at least one JPG, PNG or WebP image/);
  const gif = new File(["not-an-image"], "sample.gif", { type: "image/gif" });
  await assert.rejects(imageToPdf([gif]), /not supported/);
});

test("the current workspace keeps its editor and document studios wired", async () => {
  const dashboard = await readFile(new URL("../components/dashboard.tsx", import.meta.url), "utf8");
  for (const component of ["DashboardBento", "DocumentEditor", "MergeStudio", "CompressorStudio", "OfficeStudios"]) {
    assert.ok(dashboard.includes(component), component + " must remain wired into the workspace");
  }
  assert.ok(dashboard.includes("saveAutosaveSession"));
  assert.ok(dashboard.includes("loadAutosaveSession"));
});

test("Vercel skips auto-deploys for the maintenance PR branch without disabling main", async () => {
  const config = JSON.parse(
    await readFile(new URL("../vercel.json", import.meta.url), "utf8")
  );

  assert.equal(
    config.git?.deploymentEnabled?.["chore/month1-ci-pdf-tests-20261127"],
    false
  );
  assert.equal(config.git?.deploymentEnabled?.main, undefined);
});


test("optimizePdf metadata-light mode clears standard metadata and preserves pages", async () => {
  const sourceDoc = await PDFDocument.create();
  sourceDoc.addPage([100, 200]);
  sourceDoc.setTitle("Private title");
  sourceDoc.setAuthor("Private author");
  const source = new File([await sourceDoc.save()], "metadata.pdf", { type: "application/pdf" });
  const result = await optimizePdf(source, "extreme");
  const optimized = await loadResult(result.bytes);

  assert.equal(optimized.getPageCount(), 1);
  assert.equal(optimized.getTitle(), "");
  assert.equal(optimized.getAuthor(), "");
});

test("imageToPdf converts browser-decoded WebP data to an embedded PNG page", async () => {
  const originalDocument = globalThis.document;
  const originalCreateImageBitmap = globalThis.createImageBitmap;
  const pngBytes = Uint8Array.from(Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/9V8AAAAASUVORK5CYII=",
    "base64"
  ));
  globalThis.document = {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({ drawImage() {} }),
      toBlob: (callback) => callback(new Blob([pngBytes], { type: "image/png" })),
    }),
  };
  globalThis.createImageBitmap = async () => ({
    width: 1,
    height: 1,
    close() {},
  });

  try {
    const webp = new File(["webp placeholder"], "sample.webp", { type: "image/webp" });
    const result = await imageToPdf([webp]);
    const converted = await loadResult(result.bytes);
    assert.equal(converted.getPageCount(), 1);
    assert.equal(result.pageCount, 1);
  } finally {
    if (originalDocument === undefined) delete globalThis.document;
    else globalThis.document = originalDocument;
    if (originalCreateImageBitmap === undefined) delete globalThis.createImageBitmap;
    else globalThis.createImageBitmap = originalCreateImageBitmap;
  }
});

test("typed signature styles and explicit PDF coordinates are accepted", async () => {
  const source = await createPdfFile("signature.pdf", [[612, 792]]);
  for (const signatureStyle of ["script", "formal", "casual"]) {
    const result = await addTextToPdf(source, "Test User", true, {
      pageIndex: 0,
      signatureStyle,
      x: 125,
      y: 240,
      color: { r: 0.1, g: 0.2, b: 0.7 },
    });
    const signed = await loadResult(result.bytes);
    assert.equal(signed.getPageCount(), 1);
  }
});

test("editor exposes split/extract actions and no longer advertises fake AI or share links", async () => {
  const editor = await readFile(new URL("../components/document-editor.tsx", import.meta.url), "utf8");
  const dashboardBento = await readFile(new URL("../components/dashboard-bento.tsx", import.meta.url), "utf8");
  const studios = await readFile(new URL("../components/office-studios.tsx", import.meta.url), "utf8");

  assert.ok(editor.includes("handleSplitDocument"));
  assert.ok(editor.includes("handleExtractPages"));
  assert.ok(editor.includes("extractPages(doc.file, pageRange)"));
  assert.ok(dashboardBento.includes("No document content was analyzed"));
  assert.ok(!dashboardBento.includes("100% browser-side privacy preserved"));
  assert.ok(!studios.includes("Math.random"));
  assert.ok(!studios.includes("paperpilot.app/share/session-"));
});
