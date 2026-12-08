# PaperPilot security threat model

**Status:** Draft for engineering review; not a security sign-off  
**Reviewed:** 29 November 2026  
**Reference:** `document-processing-saas-architecture.md`, especially §§3, 8, 9, 12 and 14

## 1. Scope and security objectives

This model covers the current Next.js browser workspace, Supabase Auth/Postgres/Storage integration, GitHub CI and the proposed asynchronous document-processing plane. It records the repository state observed on 29 November 2026. It does not claim that a scanner, queue, worker sandbox or production tenant model has been deployed.

Security objectives:

1. Keep every source, derivative and revision private and scoped to its owner/tenant.
2. Treat browser input, filenames, MIME types, metadata and all uploaded bytes as untrusted.
3. Do not preview or process a cloud asset until server-authoritative validation and malware scanning have succeeded.
4. Make asset/job state transitions server-authoritative and auditable.
5. Keep parsers, LibreOffice, OCR and AV engines out of Next.js request handlers.
6. Preserve originals; publish immutable, validated outputs only.
7. Fail closed on scanner, queue, storage or authorization errors.
8. Never log document contents, OCR text, passwords, signed URLs, access tokens or service-role credentials.

## 2. Current system snapshot

The following are source-level observations, not claims about live Supabase policy state:

- The dashboard uploads from the browser directly to the private `documents` Storage bucket.
- After upload, the browser inserts a `public.documents` row with `status: "ready"`.
- The current migration defines document states `uploaded`, `processing`, `ready` and `failed`; it has no quarantine, scan-pending, scanning or rejected state.
- The migration's owner-scoped document RLS policies allow authenticated users to insert and update their own rows. The update policy checks ownership but does not make fields such as status, MIME type, size or storage path server-only.
- The migration grants authenticated users select/insert/update/delete on `public.documents` and `public.processing_jobs`. The job table also has owner-scoped client insert/update policies; client-written job state must not be trusted as worker evidence.
- Storage policies scope objects in the `documents` bucket to a first path segment equal to the authenticated user's UUID. There is no separate quarantine/clean bucket boundary.
- The cloud vault creates short-lived signed download URLs for rows it receives; the component does not independently verify a scan state before requesting a URL.
- The repository currently has only a health API route and an auth callback route; no authoritative upload-intent, scan orchestration or job-processing API is present on main.
- PR #9 adds a read-only CI/test baseline, but remains a draft and is not merged into main.

## 3. Assets, actors and trust boundaries

### Assets to protect

- Original uploaded documents and images.
- Clean originals, immutable outputs, previews and document revisions.
- User identity, sessions, account membership and future tenant membership.
- Asset/job metadata, state transitions, idempotency keys and queue messages.
- Signed upload/download URLs and all server-side credentials.
- Audit records, usage records, retention/deletion metadata and build artifacts.

### Actors

- Unauthenticated internet users and automated abuse.
- Authenticated users acting maliciously or with compromised sessions.
- Another tenant/user attempting object-ID guessing or BOLA/IDOR.
- A user-controlled browser or modified client that bypasses UI checks.
- Malicious documents, macros, embedded objects, malformed PDFs and archive/XML payloads.
- Compromised dependencies, build actions or worker images.
- Provider outages, queue duplication, worker crashes and stale callbacks.

### Trust boundaries

1. **Browser → application:** browser state and client validation are advisory only.
2. **Application → Supabase Auth/DB/Storage:** publishable keys identify the project, not a trusted authorization decision; RLS is defense in depth.
3. **Quarantine → scanner:** uploaded bytes remain hostile until validation and AV complete.
4. **Scanner → clean storage:** only a trusted scanner identity may publish a clean immutable object and promote the asset state.
5. **Queue → worker:** queue messages are untrusted/replayable delivery; database state and ownership must be rechecked.
6. **Worker → object storage/database:** workload identity must be least-privilege and restricted to its task/tenant.
7. **CI/deployment → runtime:** build credentials and runtime secrets must be separated; document data must never enter CI logs or artifacts.

## 4. Threat register

| ID | Threat | Current exposure | Required control / release gate |
|---|---|---|---|
| T-01 | Client forges an asset as ready | Current browser insert sets ready; owner RLS does not restrict status columns | Remove client write access to trusted state; server-only transition/RPC after scan |
| T-02 | Malicious file reaches a parser or preview | No quarantine or scanner gate on main | Private quarantine, magic-byte validation, AV, archive/XML limits; fail closed |
| T-03 | Cross-user object access | Owner-scoped RLS and path prefix exist, but end-to-end IDOR suite is absent | Tenant-scoped checks on every row, object, URL, job, callback and subscription |
| T-04 | Client forges job completion | Authenticated owners can write their own job rows/status | Clients may request jobs, but only orchestrator/worker identity may mutate execution state |
| T-05 | ZIP/XML expansion, traversal or XXE | No authoritative OOXML package inspection | Bound compressed/expanded bytes, entry count, depth and ratio; reject traversal; disable external entities/network resolution |
| T-06 | Parser RCE or resource exhaustion | No production worker boundary exists on main | Non-root isolated task/container, read-only root, no Docker socket/host mounts, no network by default, CPU/RAM/PID/disk/time limits |
| T-07 | Signed URL leakage or excessive lifetime | Vault creates a 60-second URL; no end-to-end authorization/expiry tests | Server-minted, object-scoped, short-lived URLs only after ready; never log URL/token |
| T-08 | Mutable original/output or race | Current storage path is a mutable row field; no immutable revision pipeline | Random object keys, immutable originals/outputs, attempt-specific temp keys, publish after output validation |
| T-09 | Queue duplicate/lost work | No durable queue/outbox on main | Transactional outbox, idempotency key, bounded retries, DLQ and duplicate-delivery tests |
| T-10 | Commercial hosting terms or free-tier exhaustion | Vercel team was previously identified as Hobby; quota headroom is not exposed | No commercial production on Hobby; no paid fallback; approve only a verified free commercial host and worker |

## 5. Required upload and asset state machine

Recommended states:

`created → uploading → quarantined → scan_pending → scanning`

From `scanning`:

- `ready` only after signature/type checks, archive/XML policy and malware scan pass, and clean-object promotion succeeds.
- `rejected` for malicious, malformed, unsupported or policy-violating input.
- `failed` for exhausted infrastructure failure, without granting preview/processing access.

Invariants:

- Only the upload-intent service creates upload authorization.
- The client can write only to a random quarantine object key; it cannot write to clean storage.
- The client cannot set `owner_id`, `tenant_id`, `storage_path`, `scan_result`, `ready`, worker/job status or output keys.
- A scanner event is authenticated, tenant/asset scoped, idempotent and tied to the exact quarantine object version/hash.
- Scanner timeout, unavailable AV, malformed result, worker crash, duplicate event or failed promotion never produces `ready`.
- Clean promotion writes a new immutable object key; the original quarantine object is removed only after successful promotion and policy checks.
- Preview, processing and clean-download URL issuance require server-confirmed `ready`.
- Rejected/abandoned quarantine objects are removed by a bounded retention process; originals are not silently deleted.

## 6. Worker isolation requirements

The scanner and document-processing workers must be separate from the web/API request process.

- Run as non-root with a read-only root filesystem and a per-task scratch directory.
- No Docker socket, host mounts, privileged mode or broad service-role credential.
- Deny outbound network by default; permit only explicitly required object-storage/database endpoints through controlled egress.
- Set CPU, memory, PID, file-size, scratch-disk and wall-clock limits.
- Use one isolated process/container per high-risk parser task; terminate on timeout.
- Pin and patch native engines; generate an SBOM and scan the image before release.
- Delete temporary files on success, failure, cancellation and timeout.
- Log opaque asset/job IDs and safe error codes only.

ClamAV is a candidate open-source scanner, not a deployed service or a substitute for archive/XML validation or parser sandboxing.

## 7. Verification plan

Before cloud upload is enabled for processing:

- RLS tests prove a user cannot read, update, delete, subscribe to or sign a URL for another tenant's asset/job.
- Authenticated clients cannot insert/update their own asset/job to trusted states or rewrite trusted ownership/storage fields.
- Synthetic valid PDF, PNG, JPEG, DOCX and PPTX fixtures remain quarantined until a clean scanner result.
- EICAR is detected by a live ClamAV integration.
- Signature/extension/MIME mismatches, malformed and encrypted unsupported inputs fail safely.
- ZIP bomb, path traversal, excessive entries/depth/ratio and XXE fixtures are rejected.
- Scanner outage, timeout, duplicate delivery, stale hash, worker crash and failed promotion never mark an asset ready.
- Clean objects are immutable; signed URLs are short-lived and scoped.
- Logs are scanned for document bytes/text, passwords, credentials and signed URLs.
- Worker tests prove non-root execution, network denial, resource limits and scratch cleanup.
- Refresh/reconnect and retry preserve server-authoritative state without duplicating outputs.

## 8. Residual risks and current release decision

- The current main upload path is not a quarantine-and-scan pipeline. Treat cloud uploads as private storage only; do not use them as trusted inputs to server processing.
- The existing owner-only policies are not an explicit organization/tenant model. Add tenant/account membership and authorization before multi-user workspaces.
- Supabase schema/storage changes are not included in this documentation increment. The installed Supabase skill catalogue was empty, so no live Supabase mutation was attempted.
- A zero-cost, commercially eligible, always-on isolated scanner/worker host has not been verified. See [ADR-0001](adr/ADR-0001-zero-spend-hosting.md).
- This draft is an engineering baseline, not a penetration test, legal opinion, compliance attestation or production security approval.

**Release decision:** Month 1 remains open. Do not enable cloud processing or claim production document security until the upload, tenancy, worker and hosting gates above pass.


## First-party cloud UI mitigation — 8 December 2026

The dashboard cloud-save handler now refuses direct browser uploads to the clean \`documents\` bucket, and the cloud-vault UI no longer creates signed download URLs. The UI reports that cloud saving/downloads are paused until server-side quarantine, malware scanning and trusted clean promotion are deployed. Local browser editing and local exports remain available.

This is a **UI-level fail-safe only**, not a security boundary. Existing Supabase RLS and table grants still permit authenticated users to attempt direct storage uploads and document-row writes. Direct API callers can bypass the UI. Do not treat this mitigation as closing Issue #10, enforcing scan provenance, or providing production security. The Supabase project was discovered in \`INACTIVE\` state during this checkpoint; no restore or live schema mutation was attempted.
