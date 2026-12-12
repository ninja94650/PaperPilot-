# Shared Studio Session and Document Revision API

## Security and deployment boundary

The main PaperPilot Next.js app is the authentication authority. The studio applications receive a short-lived, opaque capability token, not a Supabase access token, refresh token, service key, or signed Storage URL.

- Launch codes are 256-bit random values. Only SHA-256 hashes are stored.
- Launch codes expire after 60 seconds and are atomically consumed once.
- A redeemed studio token is random, stored only as a hash, bound to one user, one studio origin, one document, and one immutable revision.
- Studio tokens expire after 15 minutes and can be closed individually or revoked for the signed-in user.
- Browser CORS is restricted to the exact configured studio origins. It is not treated as authentication; every route independently checks the bearer token and database binding.
- Revision uploads enter a private `documents-quarantine` bucket. Studio revision metadata lives in `studio_document_revisions`, deliberately separate from the existing processing-pipeline `document_revisions` table. They never replace the current document until a trusted scanner calls the completion endpoint and the database atomically checks the parent revision.
- Existing Storage objects are migrated as `legacy_unverified`. They cannot be launched until a trusted scanner has approved them. This intentionally fails closed rather than assuming older uploads were scanned.

## Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/documents` | Authenticated initial upload into quarantine |\n| DELETE | `/api/documents/:documentId` | Delete metadata, revoke bound sessions, and clean all revision objects |
| POST | `/api/studio-sessions` | Authenticated main-app user issues a one-time launch code |
| POST | `/api/studio-sessions/exchange` | Configured studio origin redeems the code for an opaque session token |
| POST | `/api/studio-sessions/:sessionId/close` | Revoke one studio session |
| POST | `/api/studio-sessions/revoke-all` | Revoke every studio session for the authenticated user |
| GET | `/api/documents/:documentId/content` | Stream the session's pinned clean revision |
| PUT | `/api/documents/:documentId/revisions` | Upload a new candidate revision to quarantine |
| POST | `/api/documents/:documentId/revisions/:revisionId/complete` | Scanner-authenticated clean/rejected verdict; clean promotion is atomic |

### Create a launch code

The studio first creates a random PKCE verifier in memory and computes `codeChallenge = BASE64URL(SHA-256(verifier))`. It sends only the challenge to the main app over the trusted `postMessage` channel. The main app calls `POST /api/studio-sessions` with its same-origin Supabase cookie:

```json
{ "studio": "pdf", "documentId": "document-uuid", "codeChallenge": "base64url-sha256-challenge" }
```

The server validates the signed-in user, document ownership, current revision state, MIME-to-studio compatibility, configured studio origin, and challenge format. It stores the challenge with the hashed launch code. It returns `launchCode`, `expiresAt`, `studioOrigin`, and minimal document metadata. The main app must send the code to the exact configured origin using `postMessage`; never place it in a URL.

### Redeem from a studio

The studio calls `POST /api/studio-sessions/exchange` with JSON `{ "code": "...", "verifier": "original-random-verifier" }`. The server verifies the S256 challenge before atomically consuming the code; a party that only intercepts the launch code cannot redeem it or burn it. The request must have an exact configured `Origin`. The server atomically consumes the launch code and returns `sessionToken`, `sessionId`, expiry, and minimal document metadata.

The studio keeps `sessionToken` in memory only and sends it as `Authorization: Bearer ...` on API requests. Do not persist it in localStorage, sessionStorage, IndexedDB, query strings, or logs.

### Initial upload

`POST /api/documents` accepts raw file bytes with the authenticated main-app cookie, a MIME type, and `X-PaperPilot-Filename`. It creates a private document record in `processing` state and a revision in `documents-quarantine`. The scanner must approve this first revision before it can become the document's current clean revision.

## Read and save

The studio fetches the pinned revision from `GET /api/documents/:id/content`. To save, it sends the complete file bytes with `PUT /api/documents/:id/revisions`, a correct MIME type, and `X-PaperPilot-Filename`. The server verifies the format, magic bytes, 20 MiB limit, owner, studio, session and optimistic parent revision, then writes a quarantined candidate.

A successful upload returns HTTP 202 with `status: quarantined`. This is **not** a completed save and does not change the current document. A trusted malware scanner must review the object and call the completion endpoint. If another revision has become current, the candidate cannot be promoted and the scanner route returns a conflict.

## Required server environment

- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` for cookie-authenticated Supabase Auth.
- server-only `SUPABASE_SECRET_KEY` (preferred) or legacy `SUPABASE_SERVICE_ROLE_KEY` for server-side session and private Storage operations. Never expose this as a `NEXT_PUBLIC_*` variable.
- `PAPERPILOT_PDF_STUDIO_ORIGIN`, `PAPERPILOT_PICTURE_STUDIO_ORIGIN`, `PAPERPILOT_WORD_STUDIO_ORIGIN`, and `PAPERPILOT_PRESENTATION_STUDIO_ORIGIN`. HTTPS origins only, except localhost during development. Existing `NEXT_PUBLIC_*_URL` studio URL variables are accepted as fallback.
- `PAPERPILOT_SCAN_WEBHOOK_SECRET` for the trusted scanner callback. If it is absent, candidate revisions remain quarantined and the completion route returns 503.

## Studio application environment

On the main PaperPilot Vercel project, configure the public PDF/Picture editor URLs as `NEXT_PUBLIC_PDF_EDITOR_URL` and `NEXT_PUBLIC_PICTURE_EDITOR_URL`; configure the matching server-side `PAPERPILOT_PDF_STUDIO_ORIGIN` and `PAPERPILOT_PICTURE_STUDIO_ORIGIN` to the same HTTPS origins.

On the PDF and Picture Studio Vercel projects, configure:
- `VITE_PAPERPILOT_ORIGIN`: exact main PaperPilot HTTPS origin.
- `VITE_PAPERPILOT_API_URL`: main PaperPilot API origin (normally the same value).

Word and Presentation use the WOPI host described below. Their branch-preview origins are configured in Vercel, but `VITE_OFFICE_ENGINE_ORIGIN` and `PAPERPILOT_COLLABORA_ORIGIN` must remain unset until the Windows Collabora service is reachable through HTTPS.

## Scanner worker

A self-hostable ClamAV worker is provided in `services/malware-scanner/`. It
claims work through the service-role-only `claim_document_revision_for_scan()`
lease function, verifies size and SHA-256, scans with ClamAV INSTREAM, and
submits only clean/rejected verdicts to the callback. See
`services/malware-scanner/README.md` for setup. The Docker worker runs on a
machine you already own; when it is offline, uploads remain quarantined. A
continuously available hosted scanner needs always-on compute and is not
assumed to be free.

## Live schema compatibility

The live project already contains a processing-pipeline table named
`public.document_revisions` with a different schema, plus separate
`editor_revisions` and `editor_revision_scan_jobs` tables. The studio API
therefore uses `public.studio_document_revisions`; it does not alter or
repurpose the existing processing revision table. The live project was inspected before migration. The compatibility-adjusted migration has now been applied and the new tables, private quarantine bucket, RLS, storage policies, and service-role-only functions were verified.

## Deliberate limitations

- This API does not pretend that CORS or hidden links make static Vercel studio pages private. Static HTML remains publicly addressable; document content and editing capabilities are server-authorized.
- No scanner is automatically deployed by Vercel. The ClamAV worker must be run and configured separately, and the same `PAPERPILOT_SCAN_WEBHOOK_SECRET` must be set on the PaperPilot server and worker. Until then, candidates remain quarantined.
- Word and Presentation remain fail-closed until the WOPI host and Office engine are configured. Their current frontend expects a WOPI launch response, not this generic studio session response.
- The API does not enable the existing cloud upload UI or sign download links.
- The Supabase project is `ACTIVE_HEALTHY`; migration `paperpilot_shared_studio_sessions` is applied and verified. No user documents existed in the live `documents` table at migration time.


## Office WOPI / Collabora integration

Word and Presentation use a separate WOPI capability path; the generic studio bearer token is never reused as a WOPI token.

- Authenticated main-app launch: POST /api/office/sessions creates a 60-second PKCE-bound one-time launch code for a clean DOCX/PPTX revision.
- Studio exchange: POST /api/office/sessions/exchange atomically consumes the code and issues a one-hour opaque WOPI access token. Only its SHA-256 hash is stored.
- WOPI CheckFileInfo: GET /api/office/wopi/files/:sessionId.
- WOPI GetFile: GET /api/office/wopi/files/:sessionId/contents.
- WOPI lock operations: POST /api/office/wopi/files/:sessionId with X-WOPI-Override and lock headers. WOPI PutFile: POST /api/office/wopi/files/:sessionId/contents with X-WOPI-Override: PUT and the current X-WOPI-Lock.
- WOPI lock state is held in office_sessions and changed through a service-role-only atomic SQL function. Locks refresh for 30 minutes; LOCK supports X-WOPI-OldLock replacement and UNLOCK_AND_RELOCK is atomic. A lock mismatch returns 409 and the current X-WOPI-Lock.
- PutFile validates bounded ZIP/OOXML structure, requires the session lock, and writes only to documents-quarantine. One unscanned save is allowed per session.
- On clean scanner promotion, the session advances to the new clean revision and its lock is cleared. Rejected candidates clear the pending save and keep the old clean revision pinned.
- Sign-out revokes both generic studio sessions and WOPI sessions.

The additive WOPI migrations `20261212084220_paperpilot_office_wopi` and `20261212085204_paperpilot_office_wopi_lock_refresh` have been applied to the live Supabase project after checking the existing audit constraint and confirming that the Office tables did not exist. RLS is enabled on both tables; anon/authenticated have no SELECT privileges; only service_role can access them and execute `office_wopi_lock`. The matching repository migrations are `supabase/migrations/20261212084220_paperpilot_office_wopi.sql` and `supabase/migrations/20261212085204_paperpilot_office_wopi_lock_refresh.sql`.

The Collabora CODE container is in services/collabora and binds to loopback only. A secure HTTPS tunnel/reverse proxy is still required. Set PAPERPILOT_COLLABORA_ORIGIN server-side and VITE_OFFICE_ENGINE_ORIGIN in both Office preview projects to the exact HTTPS engine origin. The main project also needs exact PAPERPILOT_WORD_STUDIO_ORIGIN and PAPERPILOT_PRESENTATION_STUDIO_ORIGIN values. Do not use a placeholder origin.

The WOPI API and database schema are implemented, but no live Collabora round-trip has been run. The preview Vercel project now has the encrypted `PAPERPILOT_SCAN_WEBHOOK_SECRET`; the worker still needs the same value in its local `.env` plus the Supabase server Secret API key in both Vercel Preview and the worker. The Windows Docker host, HTTPS tunnel, and ClamAV worker have not been started. Until the engine and scanner are online, Office editing cannot complete and unscanned revisions remain quarantined.
