import test from "node:test";
import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";
import { preflightOfficeZip } from "../lib/office-archive-policy.ts";

test("accepts a small well-formed Office ZIP package", () => {
  const bytes = zipSync({ "[Content_Types].xml": strToU8("<Types/>"), "word/document.xml": strToU8("<document/>") });
  assert.doesNotThrow(() => preflightOfficeZip(bytes));
});

test("rejects non-ZIP and truncated packages", () => {
  assert.throws(() => preflightOfficeZip(new Uint8Array([1, 2, 3])), /valid ZIP package/);
  const bytes = zipSync({ "word/document.xml": strToU8("<document/>") });
  assert.throws(() => preflightOfficeZip(bytes.subarray(0, bytes.length - 10)), /directory is missing or invalid/);
});

test("rejects encrypted ZIP entries", () => {
  const bytes = zipSync({ "word/document.xml": strToU8("<document/>") });
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let central = -1;
  for (let i = 0; i < bytes.length - 4; i++) {
    if (view.getUint32(i, true) === 0x02014b50) { central = i; break; }
  }
  assert.notEqual(central, -1);
  view.setUint16(central + 8, 1, true);
  assert.throws(() => preflightOfficeZip(bytes), /Encrypted Office files/);
});

test("rejects ZIP64 directory markers", () => {
  const bytes = zipSync({ "word/document.xml": strToU8("<document/>") });
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  assert.notEqual(eocd, -1);
  view.setUint16(eocd + 10, 0xffff, true);
  assert.throws(() => preflightOfficeZip(bytes), /ZIP64/);
});

test("rejects excessive decompression ratios before inflation", () => {
  const payload = strToU8("A".repeat(2 * 1024 * 1024));
  const bytes = zipSync({ "word/document.xml": payload }, { level: 9 });
  assert.throws(() => preflightOfficeZip(bytes), /unsafe compression ratio/);
});

test("rejects path traversal entries", () => {
  const bytes = zipSync({ "../escape.xml": strToU8("x") });
  assert.throws(() => preflightOfficeZip(bytes), /unsafe path/);
});
