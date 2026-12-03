# Quarantined upload preflight validation

**Status:** reusable server-side preflight utility; not yet connected to a live upload route.  
**Contract:** docs/openapi/upload-api.json  
**Security model:** docs/threat-model.md, especially the quarantine-to-clean trust boundary.

## Purpose and limits

lib/server/upload-validation.ts provides two small, dependency-free checks for the future upload-intent and quarantine-completion handlers:

1. validateUploadIntent validates request metadata, the idempotency header, the declared MIME type, filename/extension consistency, the 20 MiB limit and SHA-256 syntax. It rejects unknown request fields, including client-supplied ownership and storage metadata.
2. inspectQuarantinedUpload verifies the measured byte count, recomputes SHA-256 and compares a small set of file signatures against the declared type.

This is **not** a malware scanner, archive inspector, document parser, CDR implementation or authorization boundary. A matching signature is not proof that a file is valid or safe. The inspection result deliberately includes canPromoteToClean: false and requiresSandboxedParser: true; no code in this module can promote an asset or set its state to ready.

The module imports node:crypto and must remain server-side. Do not import it into browser components or use it as client-side validation.

## Supported preflight signatures

| Declared type | Filename extension | Initial signature check | Further validation |
|---|---|---|---|
| PDF | .pdf | %PDF- within the first 1,024 bytes | Sandboxed PDF parser and AV scan |
| JPEG | .jpg, .jpeg | FF D8 FF | Sandboxed image decoder and AV scan |
| PNG | .png | PNG 8-byte signature | Sandboxed image decoder and AV scan |
| WebP | .webp | RIFF + WEBP markers | Sandboxed image decoder and AV scan |
| Legacy Word | .doc | OLE compound-file marker | Sandboxed format parser and AV scan |
| DOCX | .docx | ZIP local-file header | Full OOXML archive limits, XML policy, parser and AV scan |
| Legacy PowerPoint | .ppt | OLE compound-file marker | Sandboxed format parser and AV scan |
| PPTX | .pptx | ZIP local-file header | Full OOXML archive limits, XML policy, parser and AV scan |

The legacy Office OLE signature is shared by multiple compound document formats. The OOXML ZIP signature only establishes that the prefix resembles a ZIP local-file header; it does not prove that the package is a DOCX or PPTX.


## OOXML archive-manifest policy

lib/server/ooxml-archive-policy.ts adds a dependency-free policy check for a manifest emitted by a sandboxed, streaming ZIP/XML parser. The expected DOCX/PPTX kind must come from the server-validated upload intent, never from a second client-controlled field.

| Control | Limit |
|---|---:|
| Compressed package bytes | 20 MiB |
| Entry count (including directories) | 2,000 |
| Expanded bytes per entry | 32 MiB |
| Total expanded bytes | 100 MiB |
| Compression ratio, per entry and aggregate | 100:1 |
| Path length | 512 characters |
| Path depth | 12 segments |

The policy rejects absolute paths, drive paths, backslashes, empty/dot/dot-dot path segments, duplicate/case-colliding names, encrypted entries, symlinks, unsupported compression methods, inconsistent stored-entry sizes, nested archives, macro-enabled content types, VBA project parts and missing required DOCX/PPTX package parts. The parser's XML-safety report must show zero DOCTYPE declarations, external entity declarations/resolutions and network fetches.

**Critical limitation:** this module does not read ZIP bytes, decompress entries or parse XML. It cannot stop a ZIP bomb by itself. The worker parser must enforce compressed/expanded-byte, entry-count and ratio limits while streaming, before materializing entries; it must run non-root with network denied and CPU/RAM/disk/time limits. The manifest and parser identity must be bound to the exact quarantined object version and SHA-256. Treat parser output as untrusted until the scanner/orchestrator authenticates its job and validates the report.

A successful policy result reports archiveValidation=passed but still sets requiresMalwareScan=true and canPromoteToClean=false. It is not a ClamAV result, CDR result, clean-object promotion or ready-state authorization.

## Required server-side sequence

1. Validate the authenticated session and resolve tenant membership on the server. This module does not authenticate users or derive ownership.
2. Call validateUploadIntent before issuing a short-lived, single-object authorization for a private quarantine key.
3. Upload only to quarantine. Never let the browser choose the object key or write to clean storage.
4. Read the quarantined object in a bounded scanner/worker and call inspectQuarantinedUpload with the measured bytes and stored intent values.
5. Continue with isolated parser validation, AV scanning and (for DOCX/PPTX) bounded archive/XML inspection. Enforce expanded-byte, entry-count, nesting-depth and compression-ratio limits; reject path traversal, external entities and unsupported macro-enabled packages.
6. Only a trusted worker/orchestrator may promote a new immutable clean object and perform the server-authoritative ready transition after every gate passes.

On any validation, scanner, queue, storage or promotion failure, keep the asset inaccessible and non-ready. Do not preview, process or issue a clean download URL based on this preflight result.

## Test coverage

tests/upload-validation.test.mjs uses synthetic byte prefixes and Node's built-in test runner. It covers request shape, forbidden ownership/storage fields, filename safety, extension/MIME consistency, size and checksum constraints, PDF/image/Office signatures, archive-inspection requirements, measured size and digest mismatches, and the explicit no-promotion invariant.

These tests do not replace EICAR integration, real parser fuzzing, ZIP-bomb/XXE fixtures, RLS/IDOR tests, worker sandbox tests or end-to-end quarantine promotion tests.


## Asset lifecycle transition policy

\`lib/server/asset-state-machine.ts\` is a dependency-free, server-only policy guard for the lifecycle described in \`docs/openapi/upload-api.json\` and \`docs/threat-model.md\`.

- Only the upload service may move \`upload_pending\` to \`quarantined\`, and it must supply a quarantine object version.
- The orchestrator must persist an outbox event before moving \`quarantined\` to \`scan_pending\`.
- A scanner must hold a lease before moving \`scan_pending\` to \`scanning\`.
- Only the scanner may move \`scanning\` to \`ready\` or \`rejected\`. A \`ready\` transition requires matching source SHA-256 and source object version, a distinct clean-object version with the same digest, successful signature/parser checks, successful archive inspection for OOXML, a clean malware result, versioned scanner/parser/definitions provenance and completed clean-object promotion.
- Failure and rejection reasons use stable allowlisted codes. Retry is bounded to at most five attempts; stale scan recovery requires an expired lease. Retention expiry requires the server time to reach the stored retention deadline.
- \`checkAssetReadyForUse\` is a status gate for preview/process/download paths. Perform user and tenant authorization separately before calling it.

**Important boundary:** this module does not authenticate the actor, persist state, implement compare-and-swap, create an outbox, enforce RLS, scan bytes or promote storage objects. The actor must be derived from trusted server credentials, never from request JSON. The database/service layer must enforce the same transition and evidence rules transactionally. It is not wired to the existing client upload flow and does not make current cloud uploads safe.

\`tests/asset-state-machine.test.mjs\` covers actor restrictions, versioned quarantine, outbox and scanner leases, ready-evidence integrity, OOXML archive gating, stable failure/rejection codes, bounded retries, retention deadlines and ready-only access.


## Parser report source/provenance binding

`lib/server/ooxml-parser-attestation.ts` compares an untrusted parser report with expectations supplied by trusted orchestration code: quarantine bucket, opaque object key, immutable object version, SHA-256, expected DOCX/PPTX kind, parser name/version and immutable parser image digest. It then runs the existing archive-manifest policy. The helper rejects stale object versions, digest substitution, parser-image drift and archive-policy failures. A successful result still sets `canPromoteToClean: false`.

This is a consistency/binding check, **not cryptographic worker authentication**. A caller must authenticate the worker channel or verify a signed attestation before trusting the report; it must also independently verify the downloaded object's version and digest. Do not accept expected values from the browser. The helper is not connected to a live upload route, queue, scanner or storage promotion flow.

`tests/ooxml-parser-attestation.test.mjs` uses synthetic reports to cover exact source binding, stale versions, digest substitution, parser identity/image drift, malformed reports and archive-policy rejection.
