# PaperPilot self-hosted Office engine (pilot)

This directory defines the Office engine container only. It does **not** expose an HTTP port to the public internet. Put a TLS reverse proxy or Cloudflare Tunnel in front of the service and allow WOPI traffic only from the PaperPilot backend. Never expose the Docker socket or the Collabora admin console.

## Pilot engine

The initial adapter target is Collabora CODE. CODE is a development/community edition, not a production-supported service with an SLA. Treat this as a private pilot, not a production guarantee. Review the pinned image tag and upstream security advisories before each update; do not use `latest`.

## Host requirements and ₹0 constraint

A compatible Oracle Cloud Always Free Ampere VM may work if capacity is available, but availability is not guaranteed and free-tier eligibility/limits can change. A local Linux Docker host is an alternative. The repository does not provision a VM, DNS record, tunnel, or cloud account.

## Start

1. Copy `.env.example` to `.env`; set a long random admin password and exact WOPI host/alias values.
2. Review the pinned Collabora tag against upstream security advisories and compatibility guidance.
3. Run `docker compose config` and inspect the resolved configuration.
4. Run `docker compose up -d`.
5. Configure a TLS-terminating reverse proxy or Cloudflare Tunnel to reach `http://collabora:9980` on a private Docker network. Do not publish port 9980 directly.
6. Verify `/hosting/discovery` through the trusted proxy, then test a WOPI round-trip with a disposable document.

## Required integration before editing is enabled

The Word and Presentation frontends fail closed until the PaperPilot backend implements the WOPI host and one-time launch-code exchange. Required server endpoints:

- `POST /api/office/sessions`: authenticate the user, check document ownership, accept a document ID and studio, and return a high-entropy, single-use, short-lived launch code.
- `POST /api/office/sessions/exchange`: atomically consume the code; validate audience, studio and expiry; return a short-lived WOPI access token, WOPI file URL, and discovered Collabora action URL.
- WOPI `CheckFileInfo`, `GetFile`, `PutFile`, and lock/refresh/unlock operations with tenant/document authorization on every request.
- Save to a new revision, malware-scan it, then promote it; preserve the original.
- Strict origin allowlist, CSRF protection for browser-facing session creation, rate limits, size limits, audit events, and token revocation.

The launch message must be sent to the exact configured studio origin with `postMessage`; the studio validates `event.origin` and never accepts tokens from URL parameters. The backend must not expose storage service keys to either frontend.

## Limitations

- Collabora CODE is not recommended by upstream for production business use and has no production SLA.
- No credentials are included. Never commit `.env`.
- Cloudflare Tunnel and Oracle VM setup require the user's own account and explicit provisioning.
- Vercel projects still need to be connected and deployed after these roots exist.
