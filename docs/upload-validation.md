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
