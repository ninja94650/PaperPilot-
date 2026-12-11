import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const [policy, dashboard, cloudDocuments, cloudSaveButton] = await Promise.all([
  readFile(new URL("../lib/cloud-security.ts", import.meta.url), "utf8"),
  readFile(new URL("../components/dashboard.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/cloud-documents.tsx", import.meta.url), "utf8"),
  readFile(new URL("../components/cloud-save-button.tsx", import.meta.url), "utf8"),
]);

test("cloud document access remains fail-closed until trusted scanning is deployed", () => {
  assert.match(policy, /CLOUD_DOCUMENTS_ENABLED = false/);
  assert.match(policy, /server-side quarantine, malware scanning, and trusted clean promotion/);
});

test("local workspace does not expose cloud-save controls or direct upload code", () => {
  assert.doesNotMatch(dashboard, /handleSaveToCloud|onSaveToCloud/);
  assert.doesNotMatch(dashboard, /\.upload\s*\(/);
  assert.match(cloudSaveButton, /CLOUD_DOCUMENTS_DISABLED_MESSAGE/);
  assert.match(cloudSaveButton, /disabled/);
  assert.doesNotMatch(cloudSaveButton, /\.upload\s*\(/);
});

test("cloud vault does not mint signed download URLs before clean promotion exists", () => {
  assert.doesNotMatch(cloudDocuments, /createSignedUrl/);
  assert.match(cloudDocuments, /disabled={!CLOUD_DOCUMENTS_ENABLED \|\| !!busy}/);
  assert.match(cloudDocuments, /CLOUD_DOCUMENTS_DISABLED_MESSAGE/);
});
