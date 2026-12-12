import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read=(path)=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const migration=read("supabase/migrations/20261212084220_paperpilot_office_wopi.sql");
const lockMigration=read("supabase/migrations/20261212085204_paperpilot_office_wopi_lock_refresh.sql");
const launch=read("app/api/office/sessions/route.ts");
const exchange=read("app/api/office/sessions/exchange/route.ts");
const wopi=read("app/api/office/wopi/files/[fileId]/route.ts");
const getFile=read("app/api/office/wopi/files/[fileId]/contents/route.ts");
const cloud=read("components/cloud-documents.tsx");
const word=read("apps/word-studio/src/main.tsx");
const presentation=read("apps/presentation-studio/src/main.tsx");
const scanner=read("app/api/documents/[documentId]/revisions/[revisionId]/complete/route.ts");
const account=read("app/account/page.tsx");

test("WOPI persistence is private and service-role only",()=>{
  assert.match(migration,/create table if not exists public\.office_launch_codes/i);
  assert.match(migration,/create table if not exists public\.office_sessions/i);
  assert.match(migration,/alter table public\.office_sessions enable row level security/i);
  assert.match(migration,/revoke all on public\.office_launch_codes,public\.office_sessions from public,anon,authenticated/i);
  assert.match(migration,/security invoker/i);
  assert.match(migration,/office_wopi_service_role_only/i);
});

test("Office launch is authenticated, revision-pinned and PKCE-bound",()=>{
  assert.match(launch,/auth\.auth\.getUser\(\)/);
  assert.match(launch,/revision\.status\s*!==\s*"clean"/);
  assert.match(launch,/code_challenge/);
  assert.match(launch,/studio_origin:\s*studioOrigin/);
  assert.match(exchange,/eq\("studio_origin", origin\)/);
  assert.match(migration,/studio_origin text not null/);
  assert.match(exchange,/sha256Base64Url\(body\.verifier\)/);
  assert.match(exchange,/consumed_at/);
  assert.match(exchange,/token_hash: sha256\(token\)/);
});

test("WOPI reads and writes require unexpired hashed capabilities",()=>{
  assert.match(wopi,/eq\("token_hash", sha256\(token\)\)/g);
  assert.match(wopi,/gt\("expires_at", new Date\(\)\.toISOString\(\)\)/g);
  assert.match(wopi,/office_wopi_lock/);
  assert.match(wopi,/x-wopi-oldlock/);
  assert.match(wopi,/UNLOCK_AND_RELOCK/);
  assert.match(lockMigration,/interval '30 minutes'/);
  assert.match(lockMigration,/p_old_lock/);
  assert.match(getFile,/preflightOfficeZip/);
  assert.match(getFile,/readBoundedBody/);
  assert.match(getFile,/documents-quarantine/);
  assert.match(getFile,/office_wopi_lock/);
  assert.match(wopi,/pending_revision_id/);
  assert.match(getFile,/eq\("token_hash", sha256\(token\)\)/);
  assert.match(getFile,/revision\.status\s*!==\s*"clean"/);
});

test("both Office studios use PKCE and validate engine/WOPI origins",()=>{
  for(const source of [word,presentation]){
    assert.match(source,/PAPERPILOT_STUDIO_READY/);
    assert.match(source,/crypto\.subtle\.digest/);
    assert.match(source,/PAPERPILOT_OFFICE_LAUNCH/);
    assert.match(source,/access_token_ttl/);
    assert.match(source,/action\.origin!==new URL\(engine\)\.origin/);
  }
  assert.match(cloud,/\/api\/office\/sessions/);
  assert.match(cloud,/PAPERPILOT_OFFICE_LAUNCH/);
});

test("sign-out revokes Office sessions and scanner promotion advances clean sessions",()=>{
  assert.match(account,/from\("office_sessions"\)/);
  assert.match(account,/lock_id: null, lock_expires_at: null/);
  assert.match(scanner,/eq\("pending_revision_id", revisionId\)/);
  assert.match(scanner,/revision_id: revisionId, pending_revision_id: null/);
});
