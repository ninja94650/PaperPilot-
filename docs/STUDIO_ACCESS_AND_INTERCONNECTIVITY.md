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
- Word and Presentation already accept a `PAPERPILOT_OFFICE_LAUNCH` message and exchange a launch code with the main API. The session API and Office host are not implemented/configured in this branch, so these remain fail-closed shells.
- PDF and Picture still run as independent browser-local editors. Their files are not automatically shared with the main app or other origins.

## Access-control requirement (not yet satisfied)

A referrer check, hidden link, client-side flag, query parameter, or CORS rule is not authentication. A static Vite deployment is publicly addressable by anyone who knows its URL. Therefore the current Vercel static studio deployments cannot honestly be described as "main-site-only" protected.

Do not ship a fake gate. Enforce this requirement with server-validated launch sessions:

1. User signs in to PaperPilot. The main backend validates the Supabase session server-side.
2. Main backend issues a random, short-lived, single-use launch code bound to user ID, studio audience, document ID, document revision, and a PKCE-style verifier/challenge. Store only a hash of the code.
3. The studio redeems the code server-to-server through the PaperPilot API. The API atomically consumes it, verifies audience, expiry, user, document ownership, and revision, and creates a narrowly scoped studio session.
4. Studio API calls require that session. Direct navigation without a valid session shows a locked screen and a link back to the main site. Static HTML may load, but no document or editor capability is authorized.
5. Use HttpOnly, Secure, SameSite cookies on a shared first-party domain where possible. Separate `vercel.app` hostnames do not share cookies; a custom domain/subdomain strategy or a token-mediating backend is required.
6. Never place access tokens, refresh tokens, signed file URLs, or document bytes in query strings, browser history, referrers, or logs.
7. Revoke sessions on sign-out, expiry, document deletion, ownership change, or explicit close.

## Inter-app document contract

The main app remains the document/session authority. Studios exchange documents using opaque document IDs and server-authorized APIs, not shared localStorage:

- `POST /api/studio-sessions`: create launch session for a selected studio and document.
- `POST /api/studio-sessions/exchange`: redeem a one-time code; return minimal studio-scoped session bootstrap.
- `GET /api/documents/:id/content`: stream the authorized current revision.
- `PUT /api/documents/:id/revisions`: upload an edited candidate revision into quarantine.
- `POST /api/documents/:id/revisions/:revisionId/complete`: promote only after size/type validation, malware scan, and ownership checks.
- `POST /api/studio-sessions/:id/close`: revoke session and return the latest revision metadata.

Every endpoint must enforce Supabase user identity and row-level/document ownership checks on the server. Browser-local drafts must be explicitly identified as local-only until a secure persistence pipeline exists.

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
