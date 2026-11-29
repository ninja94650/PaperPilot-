# ADR-0001: Zero-spend hosting and document-worker boundary

- **Date:** 29 November 2026
- **Status:** Proposed hold; no new provider approved
- **Decision owners:** Project owner / engineering
- **Related:** [Threat model](../threat-model.md), [Issue #11](https://github.com/ninja94650/PaperPilot-/issues/11), Primary technical reference: document-processing-saas-architecture.md (project Library document; not copied into this repository)

## Context

PaperPilot has a strict ₹0 spending ceiling and is intended to become a multi-tenant SaaS. The architecture requires private storage, a durable queue/outbox, an isolated scanner and separate PDF/Office/image/OCR workers. The API must not run LibreOffice, OCR, ClamAV or arbitrary document parsers inside request handlers.

A free web/API endpoint is not sufficient: the scanner needs persistent, isolated compute with bounded CPU/RAM/disk/time, controlled object-storage access, no default outbound network, reliable task execution and auditable lifecycle handling.

## Evidence reviewed on 29 November 2026

### Vercel Hobby

The project is connected to a Vercel team previously identified as Hobby. The latest read-only team query returned team metadata but did not expose the plan or remaining usage. The billing-charges API returned `costs_not_found`; this is not evidence of zero account-wide spend.

Vercel's current official guidance says Hobby is for personal/non-commercial use; commercial usage requires Pro or Enterprise:

- https://vercel.com/docs/limits/fair-use-guidelines
- https://vercel.com/docs/plans/hobby
- https://vercel.com/legal/terms

**Conclusion:** do not treat the existing Hobby deployment as eligible for commercial SaaS production. Reconfirm the account plan and intended use with Vercel before any commercial deployment. No upgrade or trial is allowed under the ₹0 policy.

### Cloudflare Workers Free

Official limits currently document 100,000 requests/day, 10 ms CPU time per invocation and 128 MB memory for Workers Free. The Free account request-body cap is 100 MB:

- https://developers.cloudflare.com/workers/platform/limits/

**Conclusion:** potentially useful for lightweight edge routing/auth/control-plane calls after compatibility testing. It is not a ClamAV, LibreOffice, OCR or general document-parser worker host. Do not attempt to run heavy parsers in the free Worker runtime.

### Render Free

Render's official Docker-hosting documentation says free web services spin down after 15 minutes of inactivity, while background workers, cron jobs and persistent disks require paid compute; free Postgres expires after 30 days:

- https://render.com/hosting/docker

**Conclusion:** not a suitable always-on, durable scanner/worker tier under the current zero-spend requirement.

### Unverified free-host claims

Search results may advertise always-on free containers or databases. Marketing claims alone do not establish commercial-use permission, durable storage, isolation, resource limits, regional data handling, no-card/no-auto-upgrade billing safety or long-term availability. No new account or provider has been authorized or created.

## Decision

1. **No commercial production host or isolated document-worker host is approved at this checkpoint.**
2. Keep Vercel Hobby, if used at all, to use permitted by its terms; do not promote PaperPilot's intended commercial SaaS there.
3. Do not provision Cloudflare, Render, an alternative cloud, a managed scanner or a second database merely to make the upload pipeline appear complete.
4. Use browser-local processing for small, supported operations where the user keeps control of the file. Browser validation is advisory and is not a server malware scan.
5. Keep cloud uploads and all server-side processing out of the trusted processing path until a server-authoritative quarantine/scanner/clean-promotion path and a compliant worker host exist.
6. If no genuinely free, commercially eligible, production-usable worker is available, keep that capability blocked. Do not silently substitute client-side scanning or a short-lived web function.
7. Revisit this ADR only after the provider's terms, current free quota, actual project usage, data-processing terms, worker isolation, persistence and operational limits are verified in writing.

## Alternatives considered

| Option | Decision | Reason |
|---|---|---|
| Vercel Hobby for commercial production | Rejected | Official non-commercial restriction |
| Cloudflare Workers Free for AV/document parsing | Rejected | 10 ms CPU / 128 MB runtime is not a native parser/container worker |
| Render Free background worker | Rejected | Background workers and persistent disks require paid compute; free web service sleeps |
| GitHub Actions as production scanner queue | Rejected | CI is not a durable user-job queue or isolated always-on processing service |
| Unverified "free forever" container host | Deferred | Terms, usage, isolation, retention and billing safety not yet verified |
| User-operated self-hosted worker | Future option only | Could keep compute on user-controlled hardware, but requires an explicit deployment, network and operational model; not a hosted SaaS worker |

## Consequences

- The current READY Vercel deployment is a development artifact, not approval for commercial launch.
- No worker/queue integration can be marked production-ready.
- Month 1 cannot close until either a compliant zero-cost worker/host is verified or the product scope is explicitly limited to local browser processing and non-commercial development.
- The strict ₹0 constraint takes precedence over delivery dates and feature completeness.
