import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const spec = JSON.parse(
  await readFile(new URL("../docs/openapi/upload-api.json", import.meta.url), "utf8")
);

const createIntent = spec.paths["/v1/uploads"]?.post;
const completeUpload = spec.paths["/v1/uploads/{uploadId}/complete"]?.post;
const getAsset = spec.paths["/v1/assets/{assetId}"]?.get;
const createDownload = spec.paths["/v1/assets/{assetId}/download-url"]?.post;

test("upload contract is valid OpenAPI 3.1 with authenticated API operations", () => {
  assert.equal(spec.openapi, "3.1.0");
  assert.deepEqual(spec.security, [{ supabaseAccessToken: [] }]);
  assert.equal(spec.components.securitySchemes.supabaseAccessToken.scheme, "bearer");
  for (const operation of [createIntent, completeUpload, getAsset, createDownload]) {
    assert.ok(operation, "all required operations must exist");
  }
});

test("upload intent requires idempotency and accepts no client ownership or storage fields", () => {
  assert.ok(createIntent.parameters.some((parameter) =>
    parameter.$ref === "#/components/parameters/IdempotencyKey"
  ));
  const schema = spec.components.schemas.CreateUploadIntentRequest;
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(
    Object.keys(schema.properties).sort(),
    ["declaredContentType", "fileName", "sha256", "sizeBytes"]
  );
  for (const forbidden of ["ownerId", "tenantId", "storagePath", "objectKey", "state", "status"]) {
    assert.equal(Object.hasOwn(schema.properties, forbidden), false, forbidden);
  }
  assert.equal(schema.properties.sizeBytes.maximum, 20 * 1024 * 1024);
});

test("upload intent returns an opaque short-lived quarantine URL, not a storage path", () => {
  const response = createIntent.responses["201"].content["application/json"].schema;
  const schema = spec.components.schemas[response.$ref.split("/").at(-1)];
  assert.ok(schema.required.includes("uploadUrl"));
  assert.ok(schema.required.includes("expiresAt"));
  assert.equal(schema.properties.state.const, "upload_pending");
  for (const forbidden of ["storagePath", "bucket", "objectKey", "ownerId", "tenantId"]) {
    assert.equal(Object.hasOwn(schema.properties, forbidden), false, forbidden);
  }
});

test("upload completion verifies size and digest and its accepted state is scan_pending only", () => {
  const request = spec.components.schemas.CompleteUploadRequest;
  assert.deepEqual(request.required.sort(), ["sha256", "sizeBytes"]);
  const accepted = spec.components.schemas.UploadCompletionAccepted;
  assert.equal(accepted.properties.state.const, "scan_pending");
  const acceptedResponse = completeUpload.responses["202"].content["application/json"].schema;
  assert.equal(acceptedResponse.$ref, "#/components/schemas/UploadCompletionAccepted");
  assert.equal(completeUpload.responses["503"].description.includes("non-ready"), true);
});

test("asset status exposes scan lifecycle but no internal ownership or storage metadata", () => {
  const schema = spec.components.schemas.AssetStatus;
  for (const state of ["quarantined", "scan_pending", "scanning", "ready", "rejected", "failed"]) {
    assert.ok(spec.components.schemas.AssetState.enum.includes(state), state);
  }
  for (const forbidden of ["ownerId", "tenantId", "storagePath", "objectKey", "bucket", "scanDetails"]) {
    assert.equal(Object.hasOwn(schema.properties, forbidden), false, forbidden);
  }
});

test("clean download is gated on ready state and expires within 60 seconds", () => {
  assert.match(createDownload.description, /Only state=ready/);
  assert.equal(createDownload.responses["409"].description.includes("ready state"), true);
  assert.equal(spec.components.schemas.CleanDownloadUrl.properties.expiresInSeconds.maximum, 60);
});

test("contract exposes no client operation for setting asset or job status", () => {
  const operations = Object.entries(spec.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => ({ path, method, operation }))
  );
  assert.equal(operations.some(({method,path}) =>
    ["patch","put"].includes(method) && /assets|jobs/.test(path)
  ), false);
  assert.equal(operations.some(({operation}) =>
    /setAssetStatus|updateAssetStatus|completeJob|setJobStatus/i.test(operation.operationId ?? "")
  ), false);
});

test("upload intent contract requires filename extension and declared MIME consistency", () => {
  const description = spec.components.schemas.CreateUploadIntentRequest.properties.fileName.description;
  assert.match(description, /extension.*declaredContentType/i);
});
