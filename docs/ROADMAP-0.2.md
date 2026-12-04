# PaperPilot 0.2 — Advanced Document Workspace

Status: Month 1 — Foundation in progress. Project start: 24 November 2026. Last reviewed: 4 December 2026.

## Current engineering checkpoint — 4 December 2026

- **Schedule of record:** Month 1 — Foundation. Month 1 exit gates remain incomplete; do not advance to processing-engine work.
- **Repository state:** default branch is `main`; current main checkpoint remains `12872cb7fca9c93d878dba0ab13eb3426f8e291d`. Work remains isolated in draft PR #9, branch `chore/month1-ci-pdf-tests-20261127`.
- **PR head before today's repair:** `f6ad1199b9d3d4d682f1c478630250b3bb227411`. The exact-head workflow run #375 failed at the TypeScript typecheck step; dependency installation, audit gate, 77 regression tests, licence-register drift check, CycloneDX SBOM validation and artifact upload all completed successfully. Production build was skipped because typecheck failed.
- **Failure repair:** the new `lib/server/ooxml-parser-attestation.ts` used an explicit `.ts` extension for its internal TypeScript import. The repository's `tsconfig.json` does not enable `allowImportingTsExtensions`; changed the internal import to extensionless module resolution in commit `dd54fa020490029fc01de5b2a7458abae9f491b7`. This is a targeted typecheck repair; exact-head CI must run before claiming it fixed the failure.
- **Attestation boundary:** the helper binds parser report fields to trusted expected quarantine bucket/key, immutable object version, SHA-256, DOCX/PPTX kind, parser name/version and immutable image digest, then invokes the existing OOXML manifest policy. It explicitly does not authenticate the worker cryptographically, verify downloaded bytes, scan malware or authorize clean promotion.
- **New regression coverage:** eight synthetic parser-attestation cases are present in `tests/ooxml-parser-attestation.test.mjs`. They were included in the failed exact-head run's regression step, which passed (77/77 total).
- **Architecture reference:** `document-processing-saas-architecture.md` is not present at the repository root or discoverable in the current conversation Library. Continue using the repository threat model, upload contract and upload-validation documentation until the primary reference is supplied or committed.
- **Plugins/connectors:** GitHub was used for repository/PR/CI inspection and the targeted repair. Supabase skill catalogue returned no installed skills; no Supabase changes were attempted. No design/document plugins were needed for this backend security task.
- **Cost/deployment:** no dependency, asset, cloud resource or deployment was added or initiated. Vercel Hobby/commercial-use and quota visibility blockers remain documented; account-wide charges and remaining quotas cannot be independently certified.
- **Next:** verify CI on the repaired exact head. If typecheck and build pass, review any further findings before adding a cryptographically authenticated worker report contract and a real bounded streaming ZIP/XML parser in an isolated, verified zero-cost environment. Keep clean promotion disabled.

## Current engineering checkpoint — 3 December 2026

- **Schedule of record:** Month 1 — Foundation. Project start remains 24 November 2026; tenant isolation, authenticated quarantine uploads, server-authoritative scan promotion, authentication verification and zero-spend commercial hosting remain unresolved.
- **PR #9:** continued on `chore/month1-ci-pdf-tests-20261127`; main remains unchanged. New increment adds `lib/server/ooxml-parser-attestation.ts`, which binds an untrusted OOXML parser report to the trusted expected quarantine bucket/key, immutable object version, SHA-256, document kind and immutable parser image digest before applying archive policy.
- **Tests:** added `tests/ooxml-parser-attestation.test.mjs` with eight synthetic-report cases covering source substitution, stale versions, digest mismatch, parser/image drift, malformed reports and archive rejection. CI for the new head is required before treating these tests as passing.
- **Trust boundary:** the helper is consistency validation only, not cryptographic worker authentication. The caller must authenticate the worker channel or verify a signed attestation and independently verify the exact downloaded object bytes/version. It is not wired to an upload route, queue, scanner or promotion path; success still cannot promote an object.
- **Dependencies/licensing:** no dependency or asset added; existing licence register and SBOM inputs unchanged.
- **Architecture reference:** `document-processing-saas-architecture.md` is not present at the repository root or discoverable in the current conversation Library. Existing threat model and upload-validation docs remain the available repository guidance; reconcile against the named architecture file when it is supplied or committed.
- **Supabase:** plugin skill catalogue returned no installed skills; no Supabase connector action or live schema/storage mutation was attempted.
- **Hosting:** no deployment initiated. Existing Vercel Hobby/commercial-use and quota visibility blockers remain documented in issue #11.
- **Next:** authenticate parser attestations at the worker/orchestrator boundary and add a streaming parser implementation only after an isolated, no-cost runtime and licence are verified. Do not enable clean promotion until the complete quarantine/scan/authorization flow exists.

