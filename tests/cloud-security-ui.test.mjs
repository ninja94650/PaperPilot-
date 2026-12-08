import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const [policy, dashboard, cloudDocuments] = await Promise.all([
  readFile(new URL("../lib/cloud-security.ts", import.meta.url), "utf8"),
  readFile(new URL("../components/dashboard.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/cloud-documents.tsx", import.meta.url), "utf8"),
]);

test("cloud document access remains fail-closed until trusted scanning is deployed", () => {
  assert.match(policy, /CLOUD_DOCUMENTS_ENABLED = false/);
  assert.match(policy, /server-side quarantine, malware scanning, and trusted clean promotion/);
});

test("dashboard never uploads directly to the clean bucket or writes ready status", () => {
  const handler = dashboard.match(/function handleSaveToCloud\([\s\S]*?\n  }\n\n  const storageUsedBytes/);
  assert.ok(handler, "cloud-save handler must exist");
  assert.match(handler[0], /CLOUD_DOCUMENTS_DISABLED_MESSAGE/);
  assert.doesNotMatch(handler[0], /\.upload\s*\(/);
  assert.doesNotMatch(handler[0], /status:\s*["']ready["']/);
  assert.doesNotMatch(handler[0], /from\(["']documents["']\)/);
});

test("cloud vault does not mint signed download URLs before clean promotion exists", () => {
  assert.doesNotMatch(cloudDocuments, /createSignedUrl/);
  assert.match(cloudDocuments, /disabled={!CLOUD_DOCUMENTS_ENABLED \|\| !!busy}/);
  assert.match(cloudDocuments, /CLOUD_DOCUMENTS_DISABLED_MESSAGE/);
});
