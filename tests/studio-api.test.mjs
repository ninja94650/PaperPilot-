import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  bearerToken,
  createOpaqueSecret,
  LAUNCH_CODE_TTL_SECONDS,
  MAX_STUDIO_FILE_BYTES,
  safeEqual,
  sanitizeFilename,
  sha256,
  sha256Base64Url,
  STUDIO_SESSION_TTL_SECONDS,
  studioCorsHeaders,
  studioForMime,
  studioForOrigin,
  studioSupportsMime,
  validateStudioFile,
} from "../lib/studio-api.ts";

const pdf = new TextEncoder().encode("%PDF-1.7\n");
const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const webp = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const zip = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0, 0]);

test("launch and session capabilities are high entropy and time bounded", () => {
  const code = createOpaqueSecret();
  const token = createOpaqueSecret();
  assert.ok(code.length >= 40);
  assert.ok(token.length >= 40);
  assert.notEqual(code, token);
  assert.equal(LAUNCH_CODE_TTL_SECONDS, 60);
  assert.equal(STUDIO_SESSION_TTL_SECONDS, 900);
  assert.equal(sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(sha256Base64Url("abc"), "ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0");
});

test("constant-time comparison rejects different secrets", () => {
  assert.equal(safeEqual("secret", "secret"), true);
  assert.equal(safeEqual("secret", "secreT"), false);
  assert.equal(safeEqual("short", "longer"), false);
});

test("studio origin allowlist requires exact configured HTTPS origins", () => {
  process.env.PAPERPILOT_PDF_STUDIO_ORIGIN = "https://pdf.example.test";
  process.env.PAPERPILOT_PICTURE_STUDIO_ORIGIN = "https://picture.example.test/";
  assert.equal(studioForOrigin("https://pdf.example.test"), "pdf");
  assert.equal(studioForOrigin("https://pdf.example.test.evil"), null);
  assert.equal(studioForOrigin("https://unknown.example.test"), null);
  assert.equal(studioForOrigin(null), null);
  assert.equal(studioCorsHeaders("https://pdf.example.test")?.["Access-Control-Allow-Origin"], "https://pdf.example.test");
  assert.equal(studioCorsHeaders("https://attacker.example.test"), null);
  process.env.PAPERPILOT_PDF_STUDIO_ORIGIN = "http://pdf.example.test";
  assert.equal(studioForOrigin("http://pdf.example.test"), null);
});

test("MIME types map to the correct studio and unsupported formats stay rejected", () => {
  assert.equal(studioForMime("application/pdf"), "pdf");
  assert.equal(studioForMime("image/png"), "picture");
  assert.equal(studioForMime("image/webp"), "picture");
  assert.equal(studioForMime("application/vnd.openxmlformats-officedocument.wordprocessingml.document"), "word");
  assert.equal(studioForMime("application/vnd.openxmlformats-officedocument.presentationml.presentation"), "presentation");
  assert.equal(studioForMime("application/msword"), null);
  assert.equal(studioSupportsMime("word", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"), true);
  assert.equal(studioSupportsMime("word", "application/msword"), false);
});

test("filename sanitizer removes path separators, control characters and leading dots", () => {
  assert.equal(sanitizeFilename("../private\\report.pdf"), "_private_report.pdf");
  assert.equal(sanitizeFilename(".."), "document");
  assert.equal(sanitizeFilename(""), "document");
  assert.ok(sanitizeFilename("a".repeat(200) + ".pdf").length <= 120);
});

test("PDF and image signatures are checked against declared extension and MIME", () => {
  assert.equal(validateStudioFile("pdf", "file.pdf", "application/pdf", pdf), null);
  assert.match(validateStudioFile("pdf", "file.pdf", "application/pdf", jpeg) || "", /signature/);
  assert.match(validateStudioFile("pdf", "file.jpg", "application/pdf", pdf) || "", /extension/);
  assert.equal(validateStudioFile("picture", "photo.jpg", "image/jpeg", jpeg), null);
  assert.equal(validateStudioFile("picture", "photo.png", "image/png", png), null);
  assert.equal(validateStudioFile("picture", "photo.webp", "image/webp", webp), null);
  assert.match(validateStudioFile("picture", "photo.png", "image/png", jpeg) || "", /signature/);
  assert.match(validateStudioFile("picture", "photo.png", "image/jpeg", png) || "", /declared/);
});

test("Office formats require ZIP package signatures and matching MIME", () => {
  assert.equal(validateStudioFile("word", "file.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", zip), null);
  assert.equal(validateStudioFile("presentation", "file.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", zip), null);
  assert.match(validateStudioFile("word", "file.doc", "application/msword", zip) || "", /extension/);
  assert.match(validateStudioFile("presentation", "file.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", pdf) || "", /signature/);
});

test("upload limit is exactly the private Storage bucket limit", () => {
  assert.equal(MAX_STUDIO_FILE_BYTES, 20 * 1024 * 1024);
  assert.match(validateStudioFile("pdf", "file.pdf", "application/pdf", new Uint8Array(MAX_STUDIO_FILE_BYTES + 1)) || "", /20 MB/);
});

test("studio bearer parser accepts only opaque base64url capability tokens", () => {
  const token = createOpaqueSecret();
  const request = new Request("https://api.example.test", { headers: { Authorization: "Bearer " + token } });
  assert.equal(bearerToken(request), token);
  assert.equal(bearerToken(new Request("https://api.example.test", { headers: { Authorization: "Bearer short" } })), null);
  assert.equal(bearerToken(new Request("https://api.example.test", { headers: { Authorization: "Basic " + token } })), null);
});

test("session routes atomically consume one-time codes and store only capability hashes", async () => {
  const exchange = await readFile(new URL("../app/api/studio-sessions/exchange/route.ts", import.meta.url), "utf8");
  const create = await readFile(new URL("../app/api/studio-sessions/route.ts", import.meta.url), "utf8");
  const auth = await readFile(new URL("../lib/studio-session-auth.ts", import.meta.url), "utf8");
  assert.match(create, /auth\.auth\.getUser\(\)/);
  assert.match(create, /code_hash: sha256\(launchCode\)/);
  assert.match(create, /code_challenge: body\.codeChallenge/);
  assert.match(exchange, /sha256Base64Url\(body\.verifier\)/);
  assert.match(exchange, /safeEqual/);
  assert.match(exchange, /\.update\(\{ consumed_at: now \}\)/);
  assert.match(exchange, /\.is\("consumed_at", null\)/);
  assert.match(exchange, /\.gt\("expires_at", now\)/);
  assert.match(exchange, /\.eq\("studio_origin", origin\)/);
  assert.match(exchange, /token_hash: sha256\(token\)/);
  assert.match(auth, /\.eq\("token_hash", sha256\(token\)\)/);
  assert.match(auth, /\.is\("revoked_at", null\)/);
  assert.match(auth, /\.gt\("expires_at"/);
  const mainClient = await readFile(new URL("../components/cloud-documents.tsx", import.meta.url), "utf8");
  const pdfClient = await readFile(new URL("../apps/pdf-editor/src/App.tsx", import.meta.url), "utf8");
  const pictureClient = await readFile(new URL("../apps/picture-editor/src/main.tsx", import.meta.url), "utf8");
  assert.match(mainClient, /PAPERPILOT_STUDIO_READY/);
  assert.match(mainClient, /PAPERPILOT_STUDIO_LAUNCH/);
  assert.match(pdfClient, /codeChallenge: base64Url\(digest\)/);
  assert.match(pdfClient, /sessionToken/);
  assert.match(pictureClient, /codeChallenge: base64Url\(digest\)/);
  assert.match(pictureClient, /Submit revision for scan/);
  assert.doesNotMatch(exchange, /console\.(log|info|debug)\(.*(token|code)/i);
});

test("document content and revision routes bind access to the session document and revision", async () => {
  const content = await readFile(new URL("../app/api/documents/[documentId]/content/route.ts", import.meta.url), "utf8");
  const revisions = await readFile(new URL("../app/api/documents/[documentId]/revisions/route.ts", import.meta.url), "utf8");
  assert.match(content, /authenticateStudioRequest\(request, documentId\)/);
  assert.match(content, /revision\.status !== "clean"/);
  assert.match(content, /revision\.storage_bucket !== "documents"/);
  assert.match(revisions, /authenticateStudioRequest\(request, documentId\)/);
  assert.match(revisions, /current_revision_id !== auth\.session\.revision_id/);
  assert.match(revisions, /documents-quarantine/);
  assert.match(revisions, /status: "quarantined"/);
  assert.match(revisions, /upsert: false/);
  assert.match(revisions, /REVISION_CONFLICT/);
});

test("initial document uploads also enter quarantine and cannot be read as clean", async () => {
  const route = await readFile(new URL("../app/api/documents/route.ts", import.meta.url), "utf8");
  assert.match(route, /auth\.auth\.getUser\(\)/);
  assert.match(route, /status: "processing"/);
  assert.match(route, /documents-quarantine/);
  assert.match(route, /status: "quarantined"/);
  assert.doesNotMatch(route, /storage\.from\("documents"\)\.upload/);
});

test("launch-code exchange rechecks current revision and trusted clean status", async () => {
  const route = await readFile(new URL("../app/api/studio-sessions/exchange/route.ts", import.meta.url), "utf8");
  assert.match(route, /current_revision_id/);
  assert.match(route, /revision\.status !== "clean"/);
  assert.match(route, /revision\.storage_bucket !== "documents"/);
  assert.match(route, /REVISION_CONFLICT/);
});

test("scanner callback is fail-closed and uses atomic expected-parent promotion", async () => {
  const route = await readFile(new URL("../app/api/documents/[documentId]/revisions/[revisionId]/complete/route.ts", import.meta.url), "utf8");
  const migration = await readFile(new URL("../supabase/migrations/20261211203600_paperpilot_shared_studio_sessions.sql", import.meta.url), "utf8");
  assert.match(route, /PAPERPILOT_SCAN_WEBHOOK_SECRET/);
  assert.match(route, /Trusted malware scanning is not configured/);
  assert.match(route, /admin\.rpc\("promote_document_revision"/);
  assert.match(route, /revision_conflict/);
  assert.match(migration, /security invoker/i);
  assert.match(migration, /p_expected_parent_revision_id/);
  assert.match(migration, /code_challenge text not null/);
  assert.match(migration, /default 'legacy_unverified'/);
  assert.match(migration, /documents-quarantine/);
  assert.match(migration, /guard_document_revision_fields/);
  assert.match(migration, /documents_storage_insert_own/);
  assert.match(migration, /drop policy if exists documents_storage_insert_own/);
});

test("studio revision schema does not collide with the existing processing revision table", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261211203600_paperpilot_shared_studio_sessions.sql", import.meta.url), "utf8");
  assert.match(migration, /create table if not exists public\.studio_document_revisions/i);
  assert.doesNotMatch(migration, /create table if not exists public\.document_revisions/i);
  assert.match(migration, /references public\.studio_document_revisions\(id\)/i);
  assert.match(migration, /current_user <> 'service_role'/);
});

test("scanner worker verifies quarantine integrity and never promotes an indeterminate verdict", async () => {
  const worker = await readFile(new URL("../services/malware-scanner/worker.mjs", import.meta.url), "utf8");
  const migration = await readFile(new URL("../supabase/migrations/20261211203600_paperpilot_shared_studio_sessions.sql", import.meta.url), "utf8");
  assert.match(worker, /claim_document_revision_for_scan/);
  assert.match(worker, /storage\.from\("documents-quarantine"\)/);
  assert.match(worker, /sha256\(bytes\) !== revision\.sha256/);
  assert.match(worker, /scanWithClamAV\(bytes\)/);
  assert.match(worker, /verdict \}\)/);
  assert.match(migration, /for update skip locked/i);
  assert.match(migration, /scan_attempts < 5/);
  assert.match(migration, /interval '10 minutes'/);
  assert.match(migration, /current_user <> 'service_role'/);
});

test("revision guard migration uses balanced PostgreSQL dollar quotes", async () => {
  const migration = await readFile(new URL("../supabase/migrations/20261211203600_paperpilot_shared_studio_sessions.sql", import.meta.url), "utf8");
  assert.ok(migration.includes("as $$\nbegin"));
  assert.ok(migration.includes("end;\n$$;"));
  const lines = migration.split("\n");
  assert.equal(lines.includes("as $"), false);
  assert.equal(lines.includes("$;"), false);
});

test("document deletion cascades studio access and cleans every revision bucket", async () => {
  const route = await readFile(new URL("../app/api/documents/[documentId]/route.ts", import.meta.url), "utf8");
  const client = await readFile(new URL("../components/cloud-documents.tsx", import.meta.url), "utf8");
  assert.match(route, /auth\.auth\.getUser\(\)/);
  assert.match(route, /document_revisions/);
  assert.match(route, /documents-quarantine/);
  assert.match(route, /Remove metadata first/);
  assert.match(route, /studio_audit_events/);
  assert.match(client, /fetch\("\/api\/documents\//);
  assert.doesNotMatch(client, /storage\.from\("documents"\)\.remove/);
});

test("session revocation is wired to account sign-out", async () => {
  const account = await readFile(new URL("../app/account/page.tsx", import.meta.url), "utf8");
  const close = await readFile(new URL("../app/api/studio-sessions/[sessionId]/close/route.ts", import.meta.url), "utf8");
  const revokeAll = await readFile(new URL("../app/api/studio-sessions/revoke-all/route.ts", import.meta.url), "utf8");
  assert.match(account, /studio_sessions/);
  assert.match(account, /revoked_at/);
  assert.match(close, /\.eq\("id", sessionId\)/);
  assert.match(revokeAll, /\.eq\("owner_id", user\.id\)/);
});

test("server-only Supabase secret is not exposed through NEXT_PUBLIC variables", async () => {
  const admin = await readFile(new URL("../lib/supabase/admin.ts", import.meta.url), "utf8");
  const env = await readFile(new URL("../.env.example", import.meta.url), "utf8");
  assert.match(admin, /import "server-only"/);
  assert.match(admin, /SUPABASE_SERVICE_ROLE_KEY \|\| process\.env\.SUPABASE_SECRET_KEY/);
  assert.doesNotMatch(env, /NEXT_PUBLIC_SUPABASE_(SERVICE_ROLE|SECRET)_KEY/);
});
