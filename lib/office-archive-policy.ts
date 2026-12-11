export const MAX_OFFICE_ARCHIVE_BYTES = 40 * 1024 * 1024;
export const MAX_OFFICE_UNCOMPRESSED_BYTES = 200 * 1024 * 1024;
export const MAX_OFFICE_ARCHIVE_ENTRIES = 5000;

function readU16(view: DataView, offset: number) { return view.getUint16(offset, true); }
function readU32(view: DataView, offset: number) { return view.getUint32(offset, true); }

/** Preflight untrusted OOXML ZIP metadata before a browser-side decompressor sees it. */
export function preflightOfficeZip(bytes: Uint8Array): void {
  if (bytes.byteLength < 22 || bytes.byteLength > MAX_OFFICE_ARCHIVE_BYTES) {
    throw new Error("Office file must be a valid ZIP package smaller than 40 MB.");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22, min = Math.max(0, bytes.length - 65557); i >= min; i--) {
    if (readU32(view, i) === 0x06054b50) {
      const commentLength = readU16(view, i + 20);
      if (i + 22 + commentLength === bytes.length) { eocd = i; break; }
    }
  }
  if (eocd < 0) throw new Error("The Office package directory is missing or invalid.");
  const disk = readU16(view, eocd + 4);
  const directoryDisk = readU16(view, eocd + 6);
  const diskCount = readU16(view, eocd + 8);
  const count = readU16(view, eocd + 10);
  const directorySize = readU32(view, eocd + 12);
  const directoryOffset = readU32(view, eocd + 16);
  if (disk !== 0 || directoryDisk !== 0 || diskCount !== count) throw new Error("Multi-disk ZIP packages are not supported.");
  if (count === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff || count > MAX_OFFICE_ARCHIVE_ENTRIES) {
    throw new Error("ZIP64 or unusually large Office packages are not supported.");
  }
  if (directoryOffset + directorySize !== eocd) throw new Error("The Office package directory is malformed.");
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
    if (expanded > MAX_OFFICE_UNCOMPRESSED_BYTES) throw new Error("The expanded Office file is too large to edit safely.");
    if (uncompressed > 1024 * 1024 && uncompressed / Math.max(compressed, 1) > 150) {
      throw new Error("The Office package has an unsafe compression ratio.");
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  if (offset !== eocd) throw new Error("The Office package directory size does not match its entries.");
}
