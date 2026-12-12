# PaperPilot Studio Access, Navigation, and Interconnectivity

## Product boundary

PaperPilot is one product with five separately deployed frontends:

- Main PaperPilot is the only public entry point and owns sign-in, workspace navigation, document selection, and launch authorization.
- PDF Editor, Picture Editor, Word Studio, and Presentation Studio are editor-only applications. They must not duplicate the dashboard, document library, account pages, or global navigation.
- Every studio has a consistent compact shell, a return-to-PaperPilot action, responsive layout, and reduced-motion support.

## Current implementation state

- Main sidebar studio links now navigate in the same tab to avoid proliferating tabs.
- Each studio's brand/return action points to `VITE_PAPERPILOT_ORIGIN` (with a development fallback), rather than hard-coded unrelated preview URLs.
- PDF, Picture, Word, and Presentation shells have consistent entrance motion, sticky navigation treatment, responsive sizing, and reduced-motion handling.
- The shared Next.js studio session and document revision API is implemented on the `feat/shared-studio-session-api-20261212` branch. It issues 60-second, single-use PKCE-bound launch codes and 15-minute studio capability sessions.
- PDF and Picture now have a popup `postMessage` handshake, exchange their code for an in-memory studio token, fetch the authorized clean revision, and can submit candidate revisions into quarantine.
- Word and Presentation now have a dedicated PKCE launch, short-lived WOPI token, CheckFileInfo/GetFile/PutFile routes, atomic lock handling, and quarantine-backed saves. The self-hosted Collabora CODE container is documented in services/collabora; a real HTTPS tunnel, environment configuration, migration, and live runtime verification are still required before enabling the editor.
- The API requires a server-only Supabase secret, configured exact studio origins, and the migration. The Supabase project has been restored to ACTIVE_HEALTHY. Its existing processing `document_revisions` table has a different schema, so the studio API uses a separate `studio_document_revisions` table. The compatibility-adjusted migration is applied and its tables, private quarantine bucket, RLS, storage policies, and server-only function grants have been verified.

## Access-control requirement (not yet satisfied)

A referrer check, hidden link, client-side flag, query parameter, or CORS rule is not authentication. A static Vite deployment is publicly addressable by anyone who knows its URL. Therefore the current Vercel static studio deployments cannot honestly be described as "main-site-only" protected.

Do not ship a fake gate. Enforce this requirement with server-validated launch sessions:

1. User signs in to PaperPilot. The main backend validates the Supabase session server-side.
2. The studio generates a PKCE verifier in memory and sends only its S256 challenge to the main app. The main backend issues a random, 60-second, single-use launch code bound to user ID, studio origin, document ID, document revision, and challenge. Store only the hash of the code.
3. The studio redeems the code through the PaperPilot API with its verifier. The API checks the challenge, atomically consumes the code, verifies origin, expiry, user, document ownership, and revision, and creates a narrowly scoped 15-minute studio session. Only a hash of the opaque session token is stored.
4. Studio API calls require that session. Direct navigation without a valid session shows a locked screen and a link back to the main site. Static HTML may load, but no document or editor capability is authorized.
5. Use HttpOnly, Secure, SameSite cookies on a shared first-party domain where possible. Separate `vercel.app` hostnames do not share cookies; a custom domain/subdomain strategy or a token-mediating backend is required.
6. Never place access tokens, refresh tokens, signed file URLs, or document bytes in query strings, browser history, referrers, or logs.
7. Revoke sessions on sign-out, expiry, document deletion, ownership change, or explicit close.

## Inter-app document contract

The main app remains the document/session authority. Studios exchange documents using opaque document IDs and server-authorized APIs, not shared localStorage:

- `POST /api/documents`: upload a new document into private quarantine for scanning.\n- `POST /api/studio-sessions`: create a launch session for a selected studio and document.
- `POST /api/studio-sessions/exchange`: redeem a one-time code; return minimal studio-scoped session bootstrap.
- `GET /api/documents/:id/content`: stream the authorized current revision.
- `PUT /api/documents/:id/revisions`: upload an edited candidate revision into quarantine.
- `POST /api/documents/:id/revisions/:revisionId/complete`: promote only after size/type validation, malware scan, and ownership checks.
- `POST /api/studio-sessions/:id/close`: revoke session and return the latest revision metadata.

Every endpoint enforces the session origin, token hash, studio audience, document binding, and revision binding on the server. Main-app launch creation validates Supabase user identity and document ownership. Browser-local drafts remain local-only until uploaded through the authenticated quarantine endpoint. Existing cloud objects are migrated as `legacy_unverified` and cannot be launched until a scanner approves them. Candidate revisions remain quarantined; the scanner callback is disabled until `PAPERPILOT_SCAN_WEBHOOK_SECRET` is configured.

## Smooth switching and save safety

- Keep studio navigation same-tab by default; use browser back to return to the previous PaperPilot workspace.
- Before leaving a studio, surface unsaved/processing state and require save, discard, or stay.
- Save a revision before switching editors. Pass only document ID + revision ID to the next studio.
- Main workspace refreshes document metadata after a studio returns; never assume a save succeeded until the API confirms it.
- If a studio is unavailable, return to the main app with the selected document context and a clear recovery message.
- Preserve editor-only layouts; do not embed the full PaperPilot dashboard inside studio apps.

## Required verification before calling this production-ready

- Direct URL without a session is denied by server-side document/session APIs.
- Expired, replayed, wrong-audience, wrong-user, and revoked launch codes are rejected.
- Cross-user document ID substitution is denied.
- Save conflicts are detected and do not overwrite newer revisions.
- File scanning/quarantine gates run before a revision is marked clean.
- Browser Back, return-to-main, and switching after save preserve the latest revision.
- Sign-out revokes studio access.
- PDF and Picture round-trip tests verify exact output bytes and metadata; Word/PPTX tests verify Office WOPI round-trip and lock semantics.
- All four Vite apps pass typecheck/build, and the main Next app passes its regression suite.

## Current deployment constraint

Vercel Hobby build-rate limits are currently blocking new deployments for the main app and all four studios. Code commits do not imply that the latest studio shells are live. Do not upgrade the account or incur paid costs to bypass this limit.


## Collabora / WOPI deployment gates

- The separate WOPI migration is 20261212130000_paperpilot_office_wopi.sql and has not yet been applied. Inspect the live schema and migration history first.
- Main server environment: PAPERPILOT_COLLABORA_ORIGIN, PAPERPILOT_WORD_STUDIO_ORIGIN, PAPERPILOT_PRESENTATION_STUDIO_ORIGIN. Studio Vite previews need VITE_OFFICE_ENGINE_ORIGIN and their existing PaperPilot API/origin values.
- Collabora runs on the user's Windows PC, bound to loopback at 127.0.0.1:9980. A secure HTTPS tunnel is required; do not expose port 9980 directly.
- Each Office save is quarantined and must be scanned before it becomes the current revision. The scanner worker must be running for saves to be promoted.
- No container, tunnel, production environment, or Vercel deployment was started by these code changes. Vercel Hobby build-rate limits remain in force.
