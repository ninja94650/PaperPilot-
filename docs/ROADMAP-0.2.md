## Daily engineering checkpoint — 11 December 2026

**Schedule of record: Month 1 — Foundation.** Project start is 24 November 2026; Month 1 remains active through 23 December. Do not begin Month 2 while tenant isolation, authenticated quarantine, scan-gated promotion, authentication verification and compliant zero-cost hosting remain open.

### Repository and CI state

- Default branch: `main`, unchanged at `12872cb7fca9c93d878dba0ab13eb3426f8e291d`.
- PR #9 remains open, draft and unmerged on `chore/month1-ci-pdf-tests-20261127`; exact head is `63428dad9b03f5087249eb256abedbfdfc727b71`. It is mergeable but not approved. PR #8 remains an older unmergeable draft; PR #7 remains a separate unmerged Office feature branch. Do not merge stale/broad branches.
- Exact-head GitHub Actions run [#389](https://github.com/ninja94650/PaperPilot-/actions/runs/48521144500) completed with conclusion **success** for PR #9 head `63428dad9b03f5087249eb256abedbfdfc727b71`. The workflow's single verify job succeeded. The workflow includes locked install, high/critical dependency audit, regression suite, licensing-register drift check, CycloneDX SBOM generation/validation, TypeScript typecheck, production build and artifact upload. Detailed step logs/test counts were not independently extracted in this checkpoint; no counts or audit totals are inferred.
- Current main still has no merged PR #9 CI/test baseline. The successful run is for the draft PR branch only.
- Vercel read-only deployment listing shows the latest PR #9 preview still on older SHA `af4f242ae7d66006d097fc18f8edb2113bac5adb`, and the production-target deployment on main SHA `12872cb7fca9c93d878dba0ab13eb3426f8e291d`. No deployment for today's PR head was verified or initiated.

### Security and implementation decision

- PR #9 includes the fail-closed browser UI mitigation: the dashboard no longer performs direct browser upload into the clean bucket and the vault no longer mints signed download URLs. This is a UI safeguard only; direct authenticated Supabase Data API/Storage calls may still bypass it under existing policies.
- Existing upload-preflight, OOXML archive-policy, parser-attestation and asset-state-machine modules are policy/validation helpers. They are not a live upload-intent route, quarantine bucket, cryptographically authenticated worker, bounded streaming ZIP/XML parser, malware scanner, durable queue/outbox, transactional server-only state transition, immutable clean-object promotion or cross-tenant/IDOR proof.
- Issue #10 remains open for the actual quarantine and fail-closed scan-promotion implementation. Issue #11 remains open for commercial-eligible zero-spend hosting.
- No application code or database change was safe in this run. The required Supabase skill is absent from the installed skill catalogue; the existing PaperPilot Supabase project was last recorded as INACTIVE. No restore, schema, Auth, Storage or user-data mutation was attempted. An unreviewed migration against an inactive/unverified project would risk breaking the current application without proving the policy boundary.
- The named `document-processing-saas-architecture.md` was not found at the repository root on main or in the accessible Library context for this run. Continue to treat the user's six-month schedule as authoritative and reconcile with the architecture file when it becomes available.

### Plugins, cost and deployment

- GitHub connector: repository, PR, issue, commit and CI read-only inspection; roadmap update.
- Vercel connector: existing deployment history only; no deployment action.
- Supabase, Figma, Adobe and other plugins: none used. No installed skills were returned; no Supabase or Figma work was attempted.
- No dependency, asset, database restore, cloud resource, trial, paid add-on or deployment was initiated. Account-wide billing is not observable, so total account-wide ₹0 cannot be independently certified; no paid usage was intentionally initiated.
- Vercel Hobby remains blocked for intended commercial SaaS production under the recorded terms; remaining quota is not verified. No production promotion is approved.

### Next daily priority

1. Obtain the primary architecture document and reconcile acceptance criteria without replacing the approved six-month schedule.
2. Resolve Supabase integration/skill availability and verify the existing project's no-cost status before considering a restore; do not create a second database.
3. Verify a genuinely free, commercially eligible isolated worker/hosting option.
4. Review the existing migration and RLS grants with an executable local/disposable-database test plan before changing them. Remove authenticated client write authority over trusted owner/status/storage fields and prevent clean-bucket writes.
5. Add tenant-crossing tests for documents, jobs, storage objects and downloads; then implement authenticated upload intent/completion, quarantine, cryptographic worker authentication, bounded parsing, ClamAV EICAR verification and immutable scan-gated promotion.
6. Keep cloud upload/download disabled and all non-clean assets inaccessible until the complete server-side boundary passes. Keep PR #9 draft pending human review; do not merge/deploy automatically.

## Current engineering checkpoint — 9 December 2026

- **Schedule of record:** Month 1 — Foundation remains active (project start 24 November; Month 1 ends 23 December). Month 2 remains gated by upload security, tenant isolation, Auth verification and compliant hosting.
- **Repository state:** current `main` remains `12872cb7fca9c93d878dba0ab13eb3426f8e291d`; work remains isolated in draft PR #9 on `chore/month1-ci-pdf-tests-20261127`. No application or database changes were made in this checkpoint.
- **Exact-head CI verification:** workflow run [#387](https://github.com/ninja94650/PaperPilot-/actions/runs/48035423486) completed successfully for commit `19494406ccbc8b404761e60b9b5472416f357bff`. The workflow conclusion is success. Earlier exact-head evidence in run #386 also succeeded; no new test result is inferred beyond the workflow's reported conclusion.
- **Review state:** PR #9 has no submitted review records at this check and remains open/draft. Do not merge or promote it automatically.
- **Architecture reference:** `document-processing-saas-architecture.md` is still absent from the repository path checked and was not located in the accessible conversation/Library search. The approved six-month schedule and checked-in threat model/upload docs remain the available references; reconcile when the primary file is supplied.
- **Security boundary unchanged:** policy helpers for upload preflight, OOXML archive reports, parser-report consistency and asset lifecycle do not constitute a live quarantine upload route, authenticated worker channel, scanner, transactional server-only promotion, or cross-tenant/IDOR proof. Main's existing upload workflow remains a known security blocker; no client-controlled ready state is accepted as safe.
- **Supabase/plugin status:** the installed skill catalogue returned no skills, including no Supabase skill. No Supabase connector call, migration, Auth/Storage mutation or external data transfer was attempted. GitHub was the only materially useful connector for this repository/CI checkpoint; no unrelated plugin was needed.
- **Licensing/cost/deployment:** no dependencies, assets, hosted resources, trials or deployments were added. The recorded Vercel Hobby commercial-use restriction and unknown remaining quota still block production approval. Account-wide billing is not observable here, so ₹0 total spend cannot be independently certified; no paid usage was intentionally initiated.
- **Next daily priority:** keep Month 1 active. First resolve the missing Supabase skill/instructions and verify a genuinely free, commercially eligible isolated worker/hosting path; then implement server-authoritative tenant-scoped quarantine and scan-gated promotion with executable authorization/IDOR tests. Do not wire a browser-controlled clean/ready transition or start Month 2 early.

## Current engineering checkpoint — 8 December 2026

- **Schedule of record:** Month 1 — Foundation. Project start is 24 November 2026; Month 1 remains active through 23 December. Do not begin Month 2 processing-engine scope until the Month 1 security and hosting exit gates are met.
- **Main:** `12872cb7fca9c93d878dba0ab13eb3426f8e291d` (unchanged during this run). The current engineering work remains isolated in draft PR #9, branch `chore/month1-ci-pdf-tests-20261127`.
- **Latest exact-head CI:** GitHub Actions run [#386](https://github.com/ninja94650/PaperPilot-/actions/runs/48002227616) succeeded on `e548e8eec7aa9c8b9dd795e24b5a849d6351fc93` (8 December 2026). All job steps passed: locked install, high/critical npm audit gate, PDF/workspace regression tests, licence-register drift check, CycloneDX SBOM generation/validation, TypeScript typecheck, production build and artifact upload. This is a CI result for the PR head, not a merge or production release.
- **Security implementation boundary:** reusable upload preflight, OOXML archive policy, parser-report consistency checks and asset lifecycle transition policy exist on PR #9. They are policy/helpers only. `docs/upload-validation.md` explicitly says the preflight is not an authorization boundary, scanner, archive parser or promotion mechanism. The parser attestation is not cryptographic worker authentication. No live upload route, authenticated quarantine flow, scanner/orchestrator, trusted clean-object promotion or end-to-end tenant/IDOR verification is evidenced.
- **Current Month 1 blockers:** (1) authenticated tenant-scoped upload intent and private quarantine; (2) worker-authenticated, bounded streaming parser and scanner pipeline; (3) server-only state transitions and immutable clean promotion; (4) cross-tenant RLS/IDOR and storage/job/download authorization tests; (5) verified zero-cost, commercial-eligible hosting plus isolated worker. Keep assets inaccessible/non-ready on any missing or failed gate.
- **Architecture reference:** the requested `document-processing-saas-architecture.md` was not found in the repository tree or the accessible conversation/Library search. Continue using the approved six-month schedule and the checked-in threat model, upload contract and validation docs; reconcile against the primary architecture document when it is made available.
- **Supabase and plugins:** the installed skill catalogue returned no Supabase skill. No Supabase schema, Auth, Storage or user-data mutation was attempted. GitHub was the only connector materially needed for repository inspection and the exact-head CI evidence; no design, PDF or other plugin was needed for this documentation-only checkpoint.
- **Cost/deployment:** no dependency, asset, hosted resource, trial or deployment was created. The existing hosting issue records that Vercel Hobby is not approved for commercial SaaS production and that quotas/account-wide billing are not fully observable. No paid usage was initiated; account-wide ₹0 spend cannot be independently certified from available billing data.
- **Next daily priority:** implement the authenticated quarantine upload intent and server-authoritative asset transition boundary only after the required Supabase skill/instructions and a compliant, verified zero-cost isolated worker/hosting path are available. First add executable tenant-isolation and authorization tests; do not wire a client-controlled `ready` transition or let the browser select clean storage keys.

## Current engineering checkpoint — 5 December 2026

- **Phase:** Month 1 — Foundation remains in progress; do not advance while quarantine, tenant authorization, scan promotion and hosting gates remain open.
- **CI regression diagnosis:** the 4 December exact-head run #378 failed in the Node regression suite (77 passed, 1 failed), not in TypeScript. Node 22.16 native ESM resolution could not resolve the extensionless import `./ooxml-archive-policy` from the parser-attestation TypeScript module.
- **Repair:** restored the explicit `.ts` import and enabled TypeScript `allowImportingTsExtensions` while retaining `noEmit: true`. This matches Node's native TypeScript test runner and TypeScript's no-emit constraint. Commits: `2dc1514fa6db89e440c66775c63a671c6300f1a4` (tsconfig) and `993c35bac6b832d7cd92f9d4ea5fa9d2e3d7becd` (import).
- **Verification:** run #378 passed dependency installation and high/critical npm audit, but the regression suite failed because the attestation test module could not resolve the extensionless ESM import; 77/78 tests passed. The failure was isolated from the earlier TS5097 issue. A new exact-head CI run is required after this repair; no passing result is assumed.
- **Repository:** work remains in draft PR #9 on `chore/month1-ci-pdf-tests-20261127`; main remains unchanged at `12872cb7fca9c93d878dba0ab13eb3426f8e291d`.
- **Architecture:** `document-processing-saas-architecture.md` remains unavailable in the repository root and accessible Library; use the approved six-month schedule and existing threat model/upload docs until it is supplied.
- **Security boundary:** parser attestation is still consistency validation, not cryptographic worker authentication. It does not verify downloaded bytes, scan malware, implement a streaming parser or authorize clean promotion.
- **Cost/deployment:** no dependencies, cloud resources or deployments added. Vercel Hobby commercial-use/quota limitations remain. Account-wide expenditure is not exposed for independent ₹0 certification.
- **Next:** verify exact-head CI, then address the actual authenticated quarantine and worker pipeline only when the Supabase skill and a compliant zero-cost isolated runtime are available.

# PaperPilot 0.2 — Advanced Document Workspace

## Current engineering checkpoint — 4 December 2026

- **Schedule of record:** Month 1 — Foundation. Month 1 exit gates remain incomplete; do not advance to processing-engine work.
- **Repository state:** default branch is `main`; current main checkpoint remains `12872cb7fca9c93d878dba0ab13eb3426f8e291d`. Work remains isolated in draft PR #9, branch `chore/month1-ci-pdf-tests-20261127`.
- **PR head before today's repair:** `f6ad1199b9d3d4d682f1c478630250b3bb227411`. Exact-head workflow run #375 failed at TypeScript typecheck; install, audit, 77 regression tests, licence-register drift, SBOM validation and artifact upload passed. Production build was skipped.
- **Failure repair:** `lib/server/ooxml-parser-attestation.ts` used an explicit `.ts` extension for an internal TypeScript import. The repository `tsconfig.json` does not enable `allowImportingTsExtensions`; commit `dd54fa020490029fc01de5b2a7458abae9f491b7` changes that internal import to extensionless resolution. Exact-head CI is required to verify the repair.
- **Trust boundary:** parser attestation remains a consistency check, not cryptographic worker authentication or proof of downloaded bytes. It does not scan malware or authorize clean promotion.
- **Tests:** eight synthetic parser-attestation tests were included in the failed run's passing 77-test suite. They must pass again on the repaired head.
- **Architecture reference:** the named `document-processing-saas-architecture.md` was not found at repository root or in the accessible Library. Existing threat model, upload contract and validation docs remain available.
- **Connectors:** GitHub used for inspection and repair. Supabase skill catalogue is empty; no Supabase mutation. No unrelated design plugins were needed.
- **Cost/deployment:** no dependencies, assets, resources or deployments were added. Vercel Hobby and quota-visibility blockers remain; account-wide charges cannot be certified.
- **Next:** verify exact-head CI; then address cryptographically authenticated worker reports and a bounded streaming parser in a verified isolated zero-cost runtime. Keep promotion disabled.

Status: Month 1 — Foundation in progress. Project start: 24 November 2026. Last reviewed: 2 December 2026.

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

## Current engineering checkpoint — 2 December 2026

- **Schedule of record:** Month 1 — Foundation. Project start remains 24 November 2026; do not advance to Month 2 while tenant isolation, authenticated quarantine uploads, server-authoritative scan promotion, authentication verification and zero-spend production hosting remain unresolved.
- **Main branch:** unchanged at `12872cb7fca9c93d878dba0ab13eb3426f8e291d`. The secure upload work remains isolated in draft PR #9.
- **PR #9:** branch `chore/month1-ci-pdf-tests-20261127`, base `main`; asset lifecycle commit `ce875b0e23e691820e3cbcff42cf204483fd31eb` and OOXML archive-policy implementation commit `4ffa6649d2137dc9e27cfa2825b433ba313af495` are isolated in this draft PR. Roadmap verification commits `bf0bf1669fda5f1109be2e1df897bf68841554c8` and `20b7c5fe099f8a1c8f9efb6cafafab094a81f745` also passed CI. The PR remains open, draft and mergeable; it is not merged.
- **Asset lifecycle policy:** added `lib/server/asset-state-machine.ts`. It defines the upload/quarantine/scan/ready/rejected/failed/expired states, actor-specific transitions, versioned quarantine and outbox requirements, scanner leases, strict ready evidence, allowlisted reason codes, bounded retries (maximum five attempts), stale-lease recovery and retention deadlines. `checkAssetReadyForUse` rejects every state other than server-confirmed `ready`.
- **Ready invariant:** the policy requires the scan result to match the exact quarantined object version and source SHA-256; the clean copy must have a distinct object version and unchanged digest. Signature validation, parser validation, OOXML archive validation where applicable, clean malware result, tool/definition provenance and completed clean promotion are all required.
- **Regression tests and exact-head CI:** added `tests/asset-state-machine.test.mjs` with 19 focused tests. [Run #46858799653](https://github.com/ninja94650/PaperPilot-/actions/runs/46858799653) passed on exact commit `ce875b0e23e691820e3cbcff42cf204483fd31eb`: `npm ci` installed 50 packages and audited 51; `npm audit --audit-level=high` found 0 vulnerabilities; 58/58 regression tests passed; licence-register drift check passed; CycloneDX SBOM validated and uploaded as artifact `15593121707` (10,534 bytes); TypeScript typecheck and Next.js production build passed. The roadmap-only follow-up commit `040b6b88b06d6f3bc812f73804eb85881f2f88ef` also passed the same workflow in [run #46859162112](https://github.com/ninja94650/PaperPilot-/actions/runs/46859162112).
- **Boundary and limitations:** this is a pure policy guard, not authentication, a transactional database state machine, RLS, durable outbox, scanner, parser, storage promotion or runtime upload route. Actor identity must be derived by trusted server code; the database/service layer must enforce the same rules atomically. The current client upload path is unchanged and cloud uploads remain untrusted.
- **OOXML archive policy guard:** added lib/server/ooxml-archive-policy.ts. It checks a parser-produced manifest for entry count, compressed/expanded sizes, per-entry and aggregate compression ratios, path depth/traversal, duplicate names, encryption, symlinks, supported compression methods, nested archives, macro indicators, required package parts and XML DTD/XXE/network-access findings. It always requires malware scanning and sets canPromoteToClean=false.
- **Parser boundary:** this helper does not parse ZIP bytes, decompress entries or parse XML. The isolated streaming parser must enforce expansion limits before allocating data; this policy is defense-in-depth, not a ZIP-bomb or XXE parser sandbox. No scanner, CDR, quarantine bucket, queue, worker, runtime route, RLS or clean-object promotion is implemented by this increment.
- **OOXML tests and CI:** added tests/ooxml-archive-policy.test.mjs with 19 synthetic-manifest regression cases. [Run #46868937832](https://github.com/ninja94650/PaperPilot-/actions/runs/46868937832) passed on implementation commit 4ffa6649d2137dc9e27cfa2825b433ba313af495: 77/77 regression tests passed; npm audit --audit-level=high found 0 vulnerabilities; licence-register drift check, CycloneDX SBOM validation/upload (artifact 15596257701), TypeScript typecheck and Next.js production build passed. Roadmap verification commit `bf0bf1669fda5f1109be2e1df897bf68841554c8` passed [run #46869310091](https://github.com/ninja94650/PaperPilot-/actions/runs/46869310091), and checkpoint commit `20b7c5fe099f8a1c8f9efb6cafafab094a81f745` passed [run #46869786861](https://github.com/ninja94650/PaperPilot-/actions/runs/46869786861); both also passed the 77/77 suite and refreshed the CycloneDX SBOM (artifacts 15597662730 and 15596883671 respectively).
- **Dependencies/licensing:** no dependency, binary, fixture or asset was added. The direct-dependency licence register and existing CycloneDX dependency graph are unchanged.
- **Non-blocking build warnings:** Supabase realtime-js/supabase-js Node APIs (`process.versions`/`process.version`) remain in the Edge middleware bundle; `punycode` and `url.parse()` deprecation notices remain; `actions/upload-artifact@v4` reports its Node 20 deprecation (the runner forced Node 24). The Next.js build itself succeeded.
- **Supabase:** the installed skill catalogue remains empty. No Supabase connector action, schema migration, storage policy, bucket or Auth setting was changed.
- **Hosting/deployment:** the linked Vercel team is Hobby. The existing production-target deployment remains on main SHA `12872cb7fca9c93d878dba0ab13eb3426f8e291d`; no deployment records exist for the OOXML implementation commit `4ffa6649d2137dc9e27cfa2825b433ba313af495` or the checked PR branch commits `bf0bf1669fda5f1109be2e1df897bf68841554c8` and `20b7c5fe099f8a1c8f9efb6cafafab094a81f745`. No new preview or production deployment was initiated. Vercel's 19 October 2026 Terms restrict Hobby to personal/non-commercial use; commercial SaaS production remains blocked. Remaining quotas and account-wide charges are not exposed, so account-wide ₹0 cannot be independently certified. Issue #11 was updated with the current check.
- **Next:** review the Supabase migration/permissions only when the required skill is available, and verify a commercially eligible zero-cost isolated scanner/worker path. Until then, do not wire the policy helper to a live upload endpoint or promote any object to ready.

## Current engineering checkpoint — 1 December 2026

- **Schedule of record:** Month 1 — Foundation. Project start remains 24 November 2026. Do not advance to Month 2 while tenant isolation, authenticated quarantine uploads, server-authoritative scan promotion, auth verification and zero-spend production hosting remain unresolved.
- **Main branch:** unchanged at `12872cb7fca9c93d878dba0ab13eb3426f8e291d`. The main dashboard still uploads directly to the existing private documents bucket and writes a client-controlled ready status. No production code path was switched to the design-time upload contract.
- **PR #9:** remains open, draft and mergeable on `chore/month1-ci-pdf-tests-20261127`. The existing exact-head CI run #359 passed before this increment; the new head's CI is pending.
- **Upload preflight utility:** added `lib/server/upload-validation.ts`. It validates strict upload-intent metadata, idempotency key, filename safety and extension/MIME consistency, the 20 MiB cap, SHA-256 syntax, measured byte count, recomputed digest and PDF/image/Office signature prefixes.
- **Fail-closed invariant:** the inspection result always reports `canPromoteToClean: false` and `requiresSandboxedParser: true`. OOXML signatures require separate archive inspection. This helper is not an AV scanner, parser, CDR, authorization check, storage route or clean-promotion service; it is not wired to a live upload endpoint.
- **Documentation and contract:** added `docs/upload-validation.md`; aligned the OpenAPI filename description and contract regression test with the extension/MIME rule. No new package, dependency, binary or fixture licence was added.
- **Exact-head CI:** [run #364](https://github.com/ninja94650/PaperPilot-/actions/runs/46619215667) passed on `2e21c6a354a03599c4ac6c46818559e313a92d81`: 39/39 regression tests, `npm audit` 0 vulnerabilities, licence-register drift check, CycloneDX SBOM validation/upload (artifact ID `15471912946`, 10,534 bytes), TypeScript typecheck and Next.js production build. The build still reports the pre-existing Supabase SSR Node APIs in the Edge Runtime bundle, punycode/url.parse deprecations, Node type-stripping/module-type warnings and upload-artifact Node 20 deprecation.
- **Supabase guardrail:** the installed skill catalogue is still empty. No Supabase connector action, schema migration, storage policy, bucket or Auth setting was changed.
- **Hosting/deployment:** the Vercel branch query still shows only the earlier READY previews for commits `43f61b2...` and `af4f242...`; no deployment for this increment was observed. Vercel project metadata reports Node 26.x while CI pins Node 22.16.0; reconcile this runtime difference before relying on deployment parity. Remaining free-tier headroom and account-wide charges are not exposed, so ₹0 cannot be independently certified.
- **Next:** wire the preflight utility only after the Supabase skill/schema review and a verified commercially eligible zero-cost isolated scanner path. Implement server-only upload intent, tenant membership authorization, private quarantine storage, durable scan handoff and immutable clean promotion as one fail-closed pipeline.

## Current engineering checkpoint — 30 November 2026

- **Schedule of record:** Month 1 — Foundation. Project start remains 24 November 2026; do not advance to Month 2 while secure upload, tenant isolation, auth verification and release gates remain incomplete.
- **Main branch:** unchanged at `12872cb7fca9c93d878dba0ab13eb3426f8e291d`. The current main dashboard still uploads directly to the private `documents` bucket and inserts a client-written `ready` row; the vault still requests signed URLs without checking scan state.
- **PR #9:** remains open, draft and mergeable, based directly on current main. Head before this increment: `4ad2d122d9cea5fda0449be7b6ce065334dfaf1c`.
- **OpenAPI upload contract:** added `docs/openapi/upload-api.json` with authenticated upload-intent, completion, asset-status and ready-only download URL operations. It requires idempotency, derives owner/tenant from validated auth, caps the initial object at 20 MiB, verifies SHA-256 and keeps storage paths private.
- **Contract boundary:** the OpenAPI file is design-time only. No runtime route, database migration, bucket, scanner, queue, signed URL service or live Supabase setting was implemented by this increment. The contract's 202 completion response can only be `scan_pending`; a client cannot set asset or job state.
- **Regression tests and exact-head CI:** added `tests/upload-api-contract.test.mjs` using Node's built-in test/assert modules; [run #46399526319](https://github.com/ninja94650/PaperPilot-/actions/runs/46399526319) passed on contract commit `4c28ae6ba3d0dc1a0c282db84b42378723548ee2`: 20/20 tests, `npm audit` 0 vulnerabilities, licence-register drift check, CycloneDX SBOM validation/upload, TypeScript typecheck and production build. No new dependency or fixture licence was added.
- **Security blocker:** Issue #10 remains open. Current main is not safe for untrusted cloud uploads because it has no quarantine/AV promotion gate or server-authoritative status transitions.
- **Supabase guardrail:** the installed skill catalogue is empty; no Supabase connector, schema/storage mutation or auth setting change was attempted.
- **Hosting/cost:** Vercel context still identifies the linked team as Hobby. A read-only deployment query for 29 November 10:16 UTC through 30 November 10:16 UTC returned zero deployments. Remaining build/storage quota and account-wide charges are not exposed; ₹0 cannot be independently certified. No paid resource was provisioned.
- **Post-commit deployment check:** a Vercel query beginning at the contract commit time (30 November 10:23:19 UTC) returned zero deployments; the branch suppression remained effective in the observed window. No new preview was created.
- **Next:** implement the route and database transition boundary against this contract only after the Supabase skill/schema review and a compliant no-cost isolated worker path are available. Until then, uploads must not be represented as scanned or ready.

## Previous engineering checkpoint — 29 November 2026

- **Schedule of record:** Month 1 — Foundation. Do not advance to Month 2 while authentication, explicit tenant/account isolation, secure upload/quarantine, private storage, API contracts, threat model and release gates remain incomplete.
- **Current main:** `12872cb7fca9c93d878dba0ab13eb3426f8e291d`. Main has the existing Next.js workspace and Supabase client integration, but no CI workflow or automated test directory.
- **CI baseline:** [PR #9](https://github.com/ninja94650/PaperPilot-/pull/9) is still an open draft based directly on current main. Its previously verified head was `af4f242ae7d66006d097fc18f8edb2113bac5adb`; [run #355](https://github.com/ninja94650/PaperPilot-/actions/runs/45982971936) passed 12/12 PDF/workspace tests, `npm ci`, high/critical npm audit (0 advisories), licensing-register drift check, CycloneDX SBOM validation, typecheck and Next.js build. This checkpoint adds documentation/config/test coverage; the new exact head must pass CI before review.
- **Current upload finding:** `handleSaveToCloud` uploads directly to the private `documents` bucket and inserts `status: "ready"`. The migration's owner-scoped UPDATE policy does not make status/storage metadata server-only; authenticated users also have client write grants on processing-job rows. The status enum has no quarantine/scan-pending state. See [Issue #10](https://github.com/ninja94650/PaperPilot-/issues/10).
- **Security documentation:** this PR adds a draft [threat model](threat-model.md) and records the observed current-state gaps, trust boundaries, required state machine, worker isolation and acceptance tests. It is not a security sign-off.
- **Hosting decision:** no zero-cost, commercially eligible, production-usable scanner/worker host has been verified. Vercel Hobby is non-commercial; Cloudflare Workers Free is a lightweight edge runtime, not a ClamAV/native parser worker; Render Free background workers require paid compute. See [ADR-0001](adr/ADR-0001-zero-spend-hosting.md) and [Issue #11](https://github.com/ninja94650/PaperPilot-/issues/11).
- **Deployment churn:** this PR adds a branch-specific Vercel Git deployment disable entry for `chore/month1-ci-pdf-tests-20261127`; it does not disable `main`. The config is covered by a regression test. Verify the Vercel API after the push; do not assume the setting worked until no new preview deployment is observed.
- **Vercel usage:** the latest read-only team-scoped query returned zero deployment records in the preceding 24 hours. The billing API still returns `costs_not_found`, and remaining monthly build/storage usage is not exposed. No paid provisioning was performed; account-wide zero spend cannot be certified.
- **Supabase guardrail:** the installed skill catalogue returned no Supabase skill. No Supabase connector action, live schema/storage mutation or auth setting change was attempted.
- **Older PRs:** PR #8 is based on older main and overlaps current implementation; do not merge it wholesale. PR #7 is a separate Office workspace branch based on older main; its results do not establish current-main security. Keep Office Studio pilot-only.

## Approved six-month delivery schedule of record

1. **Month 1 — Foundation:** authentication, tenant/account model, database, private storage, upload validation/quarantine/security, cloud infrastructure, API/OpenAPI contracts, CI/CD, threat model and licensing register.
2. **Month 2 — Processing Engine:** merge, split, extract, reorder, rotate, compression tiers, image↔PDF, PDF→image, asynchronous job state machine, queue/retry/DLQ, progress/reconnect and validation.
3. **Month 3 — Built-in Editor + MVP:** PDF.js preview/thumbnails/search, page controls, annotations/overlays/forms/metadata, immutable revisions, responsive UI, DOCX/PPTX preview and Office-editor evaluation/proof-of-concept only if a genuinely free production-usable licence exists.
4. **Month 4 — Advanced Processing:** OCRmyPDF/Tesseract workers and language packs, searchable PDFs, batch fan-out/fan-in, billing/usage scaffolding, API keys, JavaScript and Python SDKs.
5. **Month 5 — Enterprise:** RBAC, SSO evaluation, audit logs, retention controls, security hardening, malware/CDR tuning, autoscaling design, load/resilience tests and advanced editing evaluation.
6. **Month 6 — Production Launch:** penetration/security testing, remediation, load testing, monitoring/SLIs/SLOs, backups/disaster recovery drills, data export/deletion, runbooks and staged public-launch readiness.

## Next Month 1 priorities

1. Finish review of PR #9 and verify its latest exact-head CI run after this documentation update.
2. Implement quarantine upload intents and fail-closed scan state transitions; prevent preview/processing until clean-object promotion.
3. Add authoritative magic-byte/type validation, archive/XML expansion limits, malware scanning and safe output promotion.
4. Verify tenant-scoped private object access, signed URL expiry, retention and deletion end-to-end.
5. Implement the upload-intent and scan-state routes against [the upload OpenAPI contract](openapi/upload-api.json); verify Supabase Auth redirects and actual confirmation-email delivery.
6. Review transitive licences and the SBOM before any public release.


## Release goals

Evolve the current browser-based PDF foundation into a reliable document workspace while preserving the existing production experience. Every capability must have acceptance tests, explicit limits, and safe failure behavior.

## Delivery sequence

### 0.2.0 — Foundation and dependency hygiene
- Add and commit the package manager lockfile; standardize the Node.js version used locally and in CI/Vercel.
- Run a full dependency audit, update vulnerable direct/transitive packages, and document any accepted residual advisories.
- Add CI checks for install from lockfile, typecheck, production build, and unit tests.
- Add regression coverage for existing PDF merge, extraction, rotation, signature, and multi-file import flows.
- Keep the production deployment stable; use preview deployments for feature work.

**Exit criteria:** clean reproducible install; no unreviewed high/critical dependency advisories; existing PDF workflows pass automated tests.

### 0.2.1 — PDF workspace
- Introduce PDF.js for rendering and text/viewport access, with a pinned compatible version and worker configuration.
- Add page thumbnails, page selection, drag-to-reorder, and delete/undo.
- Keep editing operations non-destructive until the user confirms export; preserve page order and document integrity.
- Add large-file handling, loading/error states, and accessibility for keyboard users.

**Exit criteria:** viewer renders multi-page PDFs; reorder/delete/undo/export preserve expected page content and order.

### 0.2.2 — Real PDF compression
- Implement a measurable compression pipeline with presets (light, balanced, strong) and a custom quality option where supported.
- Explain that image downsampling/re-encoding can reduce visual quality; preserve vector/text content where possible.
- Report input/output size and percentage saved; never claim savings when output is larger.
- Test text-heavy, image-heavy, scanned, mixed, encrypted, and malformed PDFs.

**Exit criteria:** deterministic tests validate output readability, page count, size reporting, and graceful unsupported-file handling.

### 0.2.3 — Office conversion workers
- Add isolated LibreOffice workers for DOCX/PPTX to PDF and supported reverse conversions.
- Run workers in non-root containers with CPU, memory, time, disk, and network limits.
- Validate MIME type and file signatures; randomize temporary paths; enforce upload and output limits.
- Clean temporary files on success, failure, timeout, and cancellation.
- Queue jobs and expose truthful progress states (queued, processing, completed, failed).

**Exit criteria:** representative DOCX/PPTX fixtures convert correctly; worker isolation and cleanup tests pass.

### 0.2.4 — ONLYOFFICE editing
- Integrate ONLYOFFICE Docs through its documented editor configuration and callback flow.
- Keep document storage and editor callbacks behind authenticated server endpoints.
- Use short-lived, document-scoped access tokens; validate callback signatures/tokens and permissions.
- Define supported formats, licensing, deployment requirements, and operational costs before enabling production.

**Exit criteria:** authenticated user can open, edit, save, and reopen an authorized test document; cross-user access is denied.

### 0.2.5 — Secure cloud processing
- Add private object storage with randomized object keys, encryption in transit/at rest, signed short-lived upload/download URLs, and lifecycle cleanup.
- Add a job queue and worker status API; do not expose internal storage paths.
- Enforce file size, page count, format, rate, concurrency, and retention limits.
- Add malware scanning where operationally available and reject malformed or mismatched file types.
- Ensure logs contain job identifiers and safe metadata, not document contents or secrets.

**Exit criteria:** upload/process/download flow works end-to-end; authorization, expiry, cleanup, and abuse-limit tests pass.

### 0.2.6 — Accounts and document history
- Add authentication, verified sessions, account recovery, and optional OAuth only after the security model is reviewed.
- Enforce ownership checks on every document, job, and download endpoint.
- Add document history with timestamps, processing status, retention controls, and user-initiated deletion.
- Provide account data export and deletion workflows; never make documents public by default.

**Exit criteria:** multi-user isolation tests prove one user cannot list, read, edit, or download another user's files.

## Architecture guardrails

- Keep browser-local processing for suitable operations; route CPU/memory-heavy conversion through isolated workers.
- Treat every uploaded document as untrusted input.
- Separate web/API, queue, conversion workers, object storage, and relational metadata.
- Use least-privilege service credentials, secret management, structured audit events, and explicit retention.
- Never trust a client-supplied filename, MIME type, document ID, callback URL, or processing status.
- Add observability for job latency, failures, queue depth, worker resource use, and storage lifecycle.
- Use feature flags and preview deployments for staged rollout.

## Required test matrix

- Unit: page operations, compression settings, validation, authorization policy.
- Integration: upload -> queue -> worker -> storage -> download.
- Security: IDOR/cross-user access, expired tokens, path traversal, oversized files, malformed inputs, callback forgery, rate limits.
- Regression: merge, extraction, rotation, signature, multiple imports during editing.
- E2E: keyboard navigation, progress states, cancellation, retry, and mobile/responsive workspace.

## Explicitly not assumed complete

PDF.js rendering, real compression, LibreOffice conversion, ONLYOFFICE editing, cloud storage, background processing, accounts, and document history are planned work until implemented and verified.

## Daily engineering checkpoint — 6 December 2026

**Phase remains Month 1 — Foundation.** Project start is recorded as 24 November 2026; no Month 2 work is authorized while the quarantine, tenant-isolation, authentication and hosting gates remain open.

### Exact-head CI verification

- PR #9 branch head checked: `7497a81aae92f400db0aa42aef29100a9fe8d498`.
- GitHub Actions [run #380](https://github.com/ninja94650/PaperPilot-/actions/runs/47508873348) completed with conclusion **success** on that exact head.
- The `verify` job passed checkout, Node setup, locked dependency installation, high/critical npm audit gate, PDF/workspace regression tests, direct dependency licence-register drift check, CycloneDX SBOM generation/validation, TypeScript typecheck, production build, and audit/SBOM artifact upload.
- The branch's `tsconfig.json` enables `allowImportingTsExtensions` while retaining `noEmit: true`; the attestation module uses the explicit `.ts` import required by the native Node ESM test runner. This resolves the paired TS5097 / ERR_MODULE_NOT_FOUND failures observed during the preceding repairs.
- PR #9 remains open, draft and unmerged. Main remains `12872cb7fca9c93d878dba0ab13eb3426f8e291d`; the feature branch is 30 commits ahead and zero behind at this checkpoint. No production merge or deployment was performed.

### Scope and security limitations

- The OOXML parser attestation helper checks source object identity/version/digest, parser name/version/image digest and delegates manifest validation to the archive policy. It explicitly returns `canPromoteToClean: false`.
- This helper is a consistency check, not cryptographic worker authentication. It does not implement the actual bounded streaming ZIP/XML parser, a signed worker attestation protocol, ClamAV execution, a quarantine-to-clean promotion pipeline, or authenticated upload routes.
- Current main still has the client-writable `ready` status and direct-upload path documented in [Issue #10](https://github.com/ninja94650/PaperPilot-/issues/10). The PR's helper tests do not close that production security gap.
- The architecture reference `document-processing-saas-architecture.md` was not present at the repository root; the checked-in roadmap and threat-model/upload-validation artefacts remain the available project references.

### Immediate next priorities

1. Obtain a reviewed, authenticated Supabase migration path and verify a genuinely free, commercially eligible isolated scanner/worker runtime before implementing quarantine promotion. No Supabase skill was available in the installed skill catalogue during this run; no live Supabase mutation was attempted.
2. Implement server-only status transitions and ensure preview/download/processing paths reject every asset not independently marked clean by trusted orchestration.
3. Implement and test a bounded streaming OOXML parser with archive entry/expanded-byte/ratio/depth limits, traversal and symlink rejection, and XML external-entity/network resolution disabled.
4. Add cryptographic worker authentication, replay protection and binding to the immutable quarantined object version and parser image.
5. Keep Vercel Hobby out of commercial production; Issue #11 remains open because no zero-cost, commercially eligible production host and isolated worker have been verified.

### Cost and deployment

- No dependencies, external assets, hosted resources, paid add-ons or trials were added or provisioned in this checkpoint.
- CI ran on the existing GitHub integration. No account-wide billing data was available, so zero account-wide spend is not independently certified.
- No Vercel deployment or production promotion was initiated.


## Daily engineering checkpoint — 7 December 2026

**Phase remains Month 1 — Foundation.** The project start recorded in this roadmap is 24 November 2026. Month 1 exit gates remain incomplete; do not advance to Month 2.

### Exact-head verification

- The 6 December checkpoint commit is `e6d47d95ac11d0609f825b8f782e97db1a6b8796`.
- GitHub Actions [run #381](https://github.com/ninja94650/PaperPilot-/actions/runs/47635032139) is associated with that exact commit and completed with conclusion **success**.
- The workflow exposed one `verify` job; the job completed successfully. The workflow definition includes locked install, dependency audit, regression tests, licensing-register drift validation, CycloneDX SBOM generation/validation, TypeScript typecheck and Next.js production build. The job summary confirms success; individual step logs were not independently retrieved in this checkpoint.
- This verifies the documentation checkpoint commit, not the subsequent commit that this entry will create. A fresh exact-head run is required for this update.

### Main-branch security finding reconfirmed

Read-only inspection of current `main` at `12872cb7fca9c93d878dba0ab13eb3426f8e291d` reconfirmed the Month 1 blocker in `supabase/migrations/20261124000000_paperpilot_workspace_foundation.sql`:

- The documents status constraint permits `uploaded`, `processing`, `ready`, `failed` and `deleted`, but has no quarantine/scanning/rejected states.
- Authenticated owners have table-level INSERT/UPDATE grants and owner-only RLS policies. The policy checks ownership, but does not make status transitions server-only.
- The private Storage bucket policy permits an authenticated owner to insert objects under their own user-ID prefix. Private visibility does not itself provide malware quarantine.
- The current dashboard upload path and vault/download path therefore cannot establish scanner-clean provenance. Do not treat owner-scoped RLS as scan authorization.

No migration was applied and no live database, Auth, Storage or user data was changed.

### PR and reference status

- PR #9 remains open and draft. It is 31 commits ahead and zero behind `main` at the latest compare; it is not approved for merge.
- The PR's policy helpers and synthetic tests remain non-production enforcement: no authenticated quarantine API, cryptographic worker identity, bounded streaming parser, malware scanner, durable queue/outbox or immutable clean promotion is wired into current `main`.
- The named `document-processing-saas-architecture.md` was not present at repository root and was not found in the accessible conversation/Library search. The checked-in roadmap, threat model and upload contract remain the available references.
- The installed skill catalogue returned no skills. In particular, no Supabase skill was available; therefore no Supabase connector operation or migration authoring/application was attempted.

### Cost, checks and deployment

- This checkpoint adds documentation only; no dependency, asset, cloud resource, trial or paid service is introduced.
- The successful #381 run is on the previous exact commit. This documentation commit still requires its own CI.
- No Vercel deployment was initiated. Existing issue #11 records the Vercel Hobby commercial-use restriction and the absence of a verified zero-cost commercial production host/isolated worker.
- Account-wide billing data remains unavailable; no claim of independently verified account-wide ₹0 spend is made.

### Next daily priority

1. Review and implement the quarantine boundary only after the required Supabase skill and a safe, reviewed migration/RLS design are available.
2. Ensure browser clients cannot set `ready`, change owner/storage identity, or mint processing/download authorization.
3. Add an authenticated upload-intent/completion API and private quarantine storage, with immutable object-version/digest binding.
4. Authenticate scanner/parser workers cryptographically with replay protection; validate downloaded bytes independently.
5. Implement bounded streaming ZIP/XML inspection and ClamAV EICAR integration in a genuinely free, isolated, commercially eligible worker runtime.
6. Keep every non-clean asset unavailable to preview, processing and download; do not deploy or merge while the release gates remain open.


## Daily engineering checkpoint — 8 December 2026

**Phase remains Month 1 — Foundation.** Project start remains 24 November 2026. Quarantine, tenant authorization, scan promotion and zero-cost production-hosting exit gates remain incomplete.

### Exact-head baseline and first-party fail-closed mitigation

- The prior PR head `b88ef49f903e360e6e21e090f92b86e3ab1849e7` has GitHub Actions run #382 completed with conclusion **success**.
- Read-only Supabase project discovery found the existing `paperpilot` project `ueiwxomoirmncomzyudu` in `INACTIVE` state. No database, Auth or Storage mutation was attempted; no restore or billable resource was requested.
- The dashboard cloud-save handler now refuses direct browser uploads; it no longer uploads to the clean `documents` bucket or inserts a document row with `status: ready`.
- The cloud-vault UI no longer mints signed download URLs; its download action is disabled until server-side quarantine, scanning and trusted clean promotion are implemented.
- Added a dependency-free regression test for these first-party UI controls.

### Security limitation — not a completed authorization boundary

These UI controls are a fail-safe mitigation only. They do **not** close the underlying Supabase Data API/Storage RLS permissions: an authenticated caller may still attempt direct API operations under the existing policies. Direct API callers can bypass the UI. A reviewed database migration must remove client write authority for trusted status/storage fields and separate quarantine from clean storage, then server routes and workers must restore only intended operations. Do not describe this UI mitigation as a complete security fix or production-safe cloud vault.

### Architecture and hosting

- `document-processing-saas-architecture.md` was not found in the repository or accessible Library; the checked-in roadmap, threat model, upload contract and approved six-month schedule remain the available references.
- Supabase's current Storage guidance confirms object operations are controlled by RLS on `storage.objects`; signed URLs are authorized when created. Storage versioning is in public alpha and is not enabled or relied upon here.
- Supabase project inactivity blocks live database verification. ADR-0001 continues to block Vercel Hobby as commercial SaaS production hosting and no always-on isolated scanner worker is approved.

### Cost and release status

- No dependencies, external assets, database changes, storage changes, project restores, cloud resources, trials or deployments were initiated.
- Account-wide billing evidence is unavailable; actual account-wide spend cannot be independently certified.
- PR #9 remains draft and unmerged. Main remains unchanged. A fresh exact-head CI run is required for this commit.

### Next priority

1. Restore/activate only the existing Supabase project after checking free-tier and billing status; do not create a second database.
2. Author and test a migration that prevents authenticated clients from inserting/updating trusted document/job state or writing to the clean bucket, while retaining tenant-scoped reads and user-requested deletion.
3. Implement authenticated upload-intent/completion routes with opaque quarantine keys and immutable source digest/version binding.
4. Add cryptographic worker authentication, replay protection, durable outbox/queue, bounded streaming archive/XML parser and fail-closed ClamAV integration.
5. Restore cloud upload/download only after cross-tenant, EICAR, worker-isolation and immutable-promotion acceptance tests pass.


### CI repair — 8 December 2026

- The first UI-mitigation commit `5fd0eb2f7a4e22acfe45c0faba22c34f42607052` triggered workflow run #383. All 88 regression tests, dependency audit, licence-register check and SBOM validation passed; TypeScript typecheck failed because three existing studio callbacks require `Promise<void>`.
- Corrected the callback to remain async and explicitly return `Promise<void>`; no upload or download behavior was re-enabled.
- Run #383: [workflow](https://github.com/ninja94650/PaperPilot-/actions/runs/48001873201). The failure was limited to the three TypeScript callback assignability errors; production build was skipped as expected after typecheck failed.
- The corrected exact head requires a fresh CI run. No local test/build result is claimed because the execution environment could not resolve github.com for a repository clone.


### Exact-head verification — 8 December 2026

- Corrected code/documentation head: d8396ab714a6afc807e861cd84416450dc3279a0.
- GitHub Actions [run #385](https://github.com/ninja94650/PaperPilot-/actions/runs/48002049294) completed successfully on this exact commit.
- npm ci: passed.
- Dependency audit: 0 vulnerabilities (both audit-report capture and high/critical gate completed).
- Regression tests: 88 passed, 0 failed.
- Direct dependency licence-register regeneration/drift check: passed; 12 direct dependencies and overrides recorded.
- CycloneDX SBOM generation/validation and audit/SBOM artifact upload: passed.
- TypeScript typecheck: passed.
- Next.js production build: passed.
- The first attempt (#383) exposed the callback return-type issue; the async Promise<void> repair is included in this exact passing head.
- This does not verify the Supabase RLS boundary or a live scanner. The UI-only mitigation remains bypassable through direct authenticated API calls.

### Hosting and service availability check — 8 December 2026

- Vercel linked project is on the Hobby plan. The current production deployment remains on main SHA 12872cb7fca9c93d878dba0ab13eb3426f8e291d; the latest preview in the deployment listing is an older PR branch commit. No deployment was initiated for this work. The maintenance branch remains excluded by its branch-specific deployment setting.
- Vercel billing charges lookup returned costs_not_found; this is not proof of zero account-wide spend. No deployment or paid operation was attempted.
- Supabase's existing PaperPilot project is INACTIVE. It was not restored, and no schema, Auth, Storage or user data was changed.
- The latest exact-head workflow result applies to this code head. Any subsequent documentation commit needs its own CI verification.


## Daily engineering checkpoint — 10 December 2026

**Schedule of record: Month 1 — Foundation.** The repository was created on 24 November 2026; Month 1 remains active through 23 December. Do not start Month 2 until the authentication, tenant isolation, quarantine/scan promotion and compliant hosting exit gates are satisfied.

### Repository and review state

- Current `main`: `12872cb7fca9c93d878dba0ab13eb3426f8e291d`; no main-branch write was made in this run.
- Open draft PR #9 head: `f1b0ab947bcff9d2c089a6c62b410dac3d7adc87`; PR #8 remains open/draft and unmergeable; PR #7 remains open and unmerged with a very large, separately gated feature set. Do not merge stale or broad PRs as a substitute for closing Month 1 gates.
- Open Month 1 issues include #10 (quarantine and fail-closed scan promotion) and #11 (zero-spend production hosting restriction). Issue #10 remains open.
- The requested `document-processing-saas-architecture.md` is not in the checked main tree and was not found by the Library search. The approved six-month roadmap, `docs/ROADMAP-0.2.md`, threat model and upload-validation artefacts remain the available references.

### Exact-head CI — PR #9

- GitHub Actions run [#388](https://github.com/ninja94650/PaperPilot-/actions/runs/48275860376) completed with conclusion **success** for exact head `f1b0ab947bcff9d2c089a6c62b410dac3d7adc87`.
- The `verify` job passed locked dependency installation, audit report capture, high/critical npm audit gate, PDF/workspace regression suite, licensing-register drift check, CycloneDX SBOM generation/validation, TypeScript typecheck, production build and audit/SBOM artifact upload.
- Individual test counts and audit totals were not extracted from job logs in this checkpoint; no numerical result is inferred.
- This is PR CI evidence only. PR #9 remains draft and unmerged; main and production deployment were not changed.

### Security and implementation decision

- Issue #10's acceptance criteria remain unmet on current main. PR #9 contains a UI-level fail-closed mitigation for cloud upload/download controls, but direct authenticated Supabase API/Storage calls remain outside that UI guard. It is not a database authorization boundary and does not establish a scanner-clean asset.
- The existing PR #9 validation/lifecycle helpers are not a live authenticated quarantine route, durable queue/outbox, cryptographically authenticated worker, bounded isolated parser, ClamAV scan, immutable clean promotion or cross-tenant/IDOR proof.
- Supabase's existing project was last recorded as **INACTIVE**. The installed skill catalogue returned no skills, including no Supabase skill. No Supabase migration, restore, Auth/Storage operation or user-data mutation was attempted. Creating a replacement database would violate the no-duplicate-database constraint.
- No code change was safe in this run: the highest-priority task requires a reviewed database/RLS/storage boundary and a verified production-usable worker/hosting path. Neither the required Supabase skill nor a zero-cost commercially eligible isolated worker has been verified. Do not add an untested migration or pretend a browser-only check closes this boundary.

### Cost, deployment and next priority

- No dependency, asset, hosted resource, paid add-on, trial, database restore or deployment was initiated. No account-wide billing data is available, so account-wide ₹0 spend cannot be independently certified; no paid usage was intentionally initiated.
- Vercel Hobby remains unsuitable as the approved commercial production host under the recorded restriction; deployment quota/headroom is not verified. No deployment was attempted.
- **Next priority:** resolve the Supabase skill/integration guidance and verify the existing project/free-tier status without restoring or provisioning; in parallel, establish a genuinely free commercially eligible isolated worker option. Then design and test the migration that removes client write authority over trusted status/owner/storage fields, separates quarantine from clean storage, and adds tenant-scoped authorization tests before implementing upload-intent and scan promotion.


## Studio editor repair checkpoint — 11 December 2026

**Schedule of record:** Month 1 — Foundation remains active. This studio work does not advance the processing-engine milestone or waive Month 1 security/hosting exit gates.

### Implementation in draft PR #13

- Branch: `feat/studio-repair-picture-editor-ci-20261211`.
- Exact code head: `b1f65be08cd218428a36b66b3aae694b812ceb26`.
- PR #13 targets `chore/month1-ci-pdf-tests-20261127` (PR #9's CI branch); it remains draft and unmerged. PR #9 remains separately draft/unmerged.
- **Picture Editor:** browser-local canvas editing for genuine PNG/JPEG/WebP files; signature validation; 25 MiB input and 40 MP decode/export limits; crop, resize, rotate, horizontal/vertical flip, brightness, contrast and saturation; PNG/JPEG/WebP export. Original file is not overwritten. Edited copy returns to workspace history.
- **Word Studio:** browser-local DOCX paragraph text editing; edits `word/document.xml` and repacks the package while retaining other parts. Existing tables, images, styles, headers/footers and other untouched package parts remain in the archive. Editing a paragraph replaces its text using the first existing run's formatting, so mixed inline formatting inside an edited paragraph may be simplified. Legacy binary `.doc` is unsupported.
- **Presentation Studio:** browser-local PPTX text-shape editing, slide reorder and slide deletion; repacks the presentation while retaining other package parts such as masters, themes, media, charts and notes. It is a text/slide-structure editor, not a pixel-perfect PowerPoint renderer. Legacy binary `.ppt` is unsupported.
- Generic single-file imports and document-list opens route images, DOCX and PPTX into their matching studios. Exported copies return to local workspace history. The existing PDF editor and PDF processing modules remain independent and unchanged.
- Adds `fflate@0.8.4` (MIT) for OOXML ZIP read/write and a preflight that bounds archive size, entry count, expanded size and compression ratio, and rejects encrypted, ZIP64 and traversal-path packages. Six archive-policy regression tests are included. The direct dependency licensing register and lockfile are updated.

### Exact-head verification

- GitHub Actions [run #397](https://github.com/ninja94650/PaperPilot-/actions/runs/48803824361) passed on exact head `b1f65be08cd218428a36b66b3aae694b812ceb26`.
- `npm ci`: passed; npm audit: **0 vulnerabilities**.
- Regression suite: **94/94 passed** (includes the six new Office ZIP preflight tests).
- Direct dependency licence-register drift check: passed.
- CycloneDX SBOM generation and validation: passed; audit/SBOM artifact uploaded.
- TypeScript typecheck: passed.
- Next.js production build: passed.
- Vercel preview deployment `dpl_9rr2JwhxLt6qhp76A8giaYRzAXJC` is **READY** at https://paperpilot-biuatg7vo-ninja94650-5268.vercel.app for the exact code head. A GET of the root route returned HTTP 200. This verifies preview availability only; no browser interaction or Office round-trip is claimed.

### Remaining acceptance gates

- Manually exercise image open/edit/export/reopen in supported browsers, including crop/rotation/resize edge cases and mobile layout.
- Open representative DOCX samples containing tables, images, headers/footers, multiple runs and mixed formatting; edit, export, reopen in Word/LibreOffice and compare.
- Open representative PPTX samples containing multiple slides, masters, themes, images, charts, notes and mixed text; edit, reorder/delete, export, reopen in PowerPoint/LibreOffice and compare.
- Verify unsaved-change behavior, accessibility and no cross-routing into the PDF editor.
- Keep Issue #12 open and PR #13 draft until those manual acceptance checks are recorded. Only then consider universal-editor consolidation; do not change PDF editor architecture before that gate.

No production deployment, merge, paid editor/API, new database, storage bucket or worker resource was initiated.


## Daily engineering checkpoint — 12 December 2026

**Approved schedule of record: Month 1 — Foundation.** Project start is recorded as 24 November 2026. Month 1 remains active through 23 December 2026; do not advance to Month 2 while the foundation security and hosting gates below remain open. The user's six-month roadmap supersedes any conflicting inferred sequencing in this legacy 0.2 release checklist.

### Repository state and branch safety

- Default branch: `main`; current main SHA remains `12872cb7fca9c93d878dba0ab13eb3426f8e291d`. Main has not received the recent foundation/security implementation.
- Open draft PR #9 remains the CI/supply-chain baseline and is not merged. PR #15 is the audit-repair layer; PR #16 is stacked on PR #15 and is the current shared-studio/quarantine implementation. These stacked PRs must be reviewed and integrated in dependency order; do not cherry-pick or merge them independently without checking their base relationships.
- PR #16 head at this checkpoint: `aca2a0f262f6b35527710634f45bb891a15a9768`, branch `feat/shared-studio-session-api-20261212`, base `fix/paperpilot-audit-repairs-20261212`. PR remains open, draft and mergeable.
- Exact-head GitHub Actions run [#48954656291](https://github.com/ninja94650/PaperPilot-/actions/runs/48954656291) completed successfully at 08:54 UTC on 12 December. Its verify job passed locked root install, high/critical npm audit, regression + studio API tests, TypeScript check, main Next.js production build, PDF/Picture/Word/Presentation app builds and scanner-worker JavaScript syntax check. This workflow does not prove the scanner runtime is running, an EICAR scan works, or live RLS/IDOR security acceptance tests pass. The workflow step list did not expose a test count; do not infer one.
- Vercel status contexts for the exact PR #16 head report `build-rate-limit` failures for PaperPilot and all four standalone studio projects. No new deployment was attempted.

### Month 1 implementation progress and remaining security gates

- PR #16 adds authenticated document upload/revision routes, private quarantine storage integration, server-only revision/session tables, one-time PKCE launch codes, short-lived origin/document/revision-scoped studio capabilities, scanner-authenticated completion, expected-parent revision conflict checks, and a self-hostable ClamAV worker. It also adds the Office WOPI lock/revision path. These are branch-level changes only until the stacked PR chain is reviewed and merged.
- The scanner README requires a machine already owned by the user, Docker, the Supabase server key and callback secret. No secrets were retrieved or copied in this run; no worker runtime was started. While it is offline or unconfigured, uploads and Office saves remain quarantined. This is the intended fail-closed behavior.
- The passing workflow checks scanner source syntax only. The following remain unverified or incomplete: live EICAR/ClamAV integration; bounded archive/XML expansion and macro rejection; scanner timeout/duplicate delivery/crash tests; tenant-crossing IDOR tests across all document/job/storage/download endpoints; retention cleanup; authentication email verification/recovery; live end-to-end upload → queue → scan → promotion; and production worker isolation/resource enforcement.
- PR #16's description reports that additive Supabase migrations were applied and schema objects verified. This run did not independently inspect the live project. The installed skill catalogue returned no skills, including no Supabase skill, so no Supabase connector, Auth, Storage or database operation was performed.
- The architecture file `document-processing-saas-architecture.md` is not present at the checked repository root and was not found in the accessible Library search. Continue using the user's approved six-month schedule and the security requirements already recorded in Issue #10 until that primary document is supplied.
- Issue #11 remains open: Vercel Hobby is not an acceptable commercial SaaS production host under the recorded terms, and current build-rate-limit failures block new previews. Do not upgrade or exceed the ₹0 cap.

### Plugins, licensing, cost and deployment

- GitHub connector was used for repository/branch/PR/issue/CI inspection and this roadmap update.
- Supabase, Figma, Adobe, Vercel deployment actions and other plugins were not used for writes. No installed skills were returned; no Supabase/Figma action was attempted.
- No dependency, paid asset, hosted worker, database, storage resource, trial, paid add-on or deployment was provisioned. The repository licensing register on the PR #16 branch lists permissive direct dependencies; the workflow did not regenerate the SBOM/licence drift report on this PR, so no new supply-chain result is claimed. Account-wide billing is not visible, so total account-wide spend cannot be independently certified; no paid usage was intentionally initiated.
- No commit was pushed to `main`. The only repository write in this checkpoint is this roadmap update on the existing PR #16 branch.

### Next daily priority

1. Review the PR #15 → PR #16 stacked changes and the migration/RLS boundary, without running live Supabase mutations until the required skill/instructions and project status are verified.
2. Add executable authorization tests for owner/status/storage-path tampering and cross-tenant access; add worker tests for EICAR, scanner outage, timeout, duplicate delivery and crash/retry behavior.
3. Add bounded OOXML ZIP/XML validation and explicit resource limits before accepting Office documents for processing; keep unscanned content quarantined.
4. Verify authentication email confirmation/recovery and tenant/account isolation; reconcile the architecture document when available.
5. Resolve the zero-spend, commercial-use-compliant hosting and worker deployment decision. Keep production launch blocked while no compliant free host/always-on worker is verified.
6. Keep Month 1 active; do not begin Month 2 processing-engine scope until its foundation exit criteria pass.
