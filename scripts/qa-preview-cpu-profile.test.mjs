import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWebhookRows, createMixedProductPath, createRouteRequest, isAllowedPreviewTarget, parseRouteMix } from "../server/utils/preview-cpu-profile.mjs";
const origin = "https://preview.invalid";
test("weights yield exact cycle counts and interleave dominant routes", () => {
  const routes = parseRouteMix("product:142,home:5,article:4,webhook:4");
  assert.equal(routes.length, 155);
  assert.deepEqual(Object.fromEntries(["product","home","article","webhook"].map(route => [route,routes.filter(x => x === route).length])), {product:142,home:5,article:4,webhook:4});
  const productionMix = parseRouteMix("product:42,api:25,home:1");
  assert.deepEqual(Object.fromEntries(["product","api","home"].map(route => [route,productionMix.filter(x => x === route).length])), {product:42,api:25,home:1});
  assert.ok(routes.slice(0,40).includes("home"));
  for (const invalid of ["product:1","product:2,product:3","product:0,home:2","product:999,home:1","scheduler:1,product:2"]) assert.throws(() => parseRouteMix(invalid));
});
test("genuine HIT and MISS never get native bypass headers", () => {
  for (const mode of ["snapshot-hit","snapshot-miss","mixed"]) {
    const request = createRouteRequest("product",origin,0,"",mode,"/deals/P000000001?market=US");
    assert.equal(request.url,origin+"/deals/P000000001?market=US");
    assert.equal(request.init.headers["cache-control"],undefined);
    assert.equal(request.init.headers.pragma,undefined);
  }
  const native = createRouteRequest("product",origin,0,"","native-ssr","/deals/P000000001");
  assert.equal(native.init.headers["cache-control"],"no-cache");
});
test("mixed Preview MISS uses an eligible but un-enrolled UK variant", () => {
  assert.equal(createMixedProductPath(0,100,5), "/deals/P000000001");
  assert.equal(createMixedProductPath(4,100,5), "/deals/P000000005?market=UK");
  assert.equal(createMixedProductPath(99,100,5), "/deals/P000000100?market=UK");
  assert.throws(() => createMixedProductPath(0,100,1));
});
test("public API uses the exact JSON fast path and no document cache headers", () => {
  const request = createRouteRequest("api",origin,0,"","mixed","/deals/P000000001");
  assert.equal(request.url,origin+"/api/public/products/featured");
  assert.equal(request.init.method,"GET");
  assert.equal(request.init.headers.accept,"application/json");
  assert.equal(request.init.headers["cache-control"],undefined);
});
test("25-row webhook workload uses existing active synthetic CA product mappings", () => {
  const rows = buildWebhookRows(25);
  assert.equal(rows.length, 25);
  assert.equal(rows[0].asin, "BQA0000001");
  assert.equal(rows[24].asin, "BQA0000025");
  assert.equal(new Set(rows.map(row => row.asin)).size, 25);
  assert.ok(rows.every(row => row.marketplace === "CA" && row.trackingTag === "qa-fixture-ca-20" && row.previousAgentSlug === "qa-catalog-agent"));
});
test("scheduler uses POST and separate credential without leaking it into URL", () => {
  const auth = ["synthetic","publisher","test"].join("-");
  const request = createRouteRequest("scheduler",origin,0,"","publication-tick","/deals/P000000001",auth);
  assert.equal(request.url,origin+"/__preview/publication-tick");
  assert.equal(request.init.method,"POST");
  assert.equal(request.init.headers["x-dealsrky-preview-auth"],auth);
  assert.equal(request.init.headers["x-webhook-secret"],undefined);
});
test("stable Preview routing uses only named isolated Preview hosts", () => {
  const r3 = "cpu-20261201-r3-dealsrky-bridge.rahmatullahzisan.workers.dev";
  const current = "cpu-20261130-dealsrky-bridge.rahmatullahzisan.workers.dev";
  assert.equal(isAllowedPreviewTarget(r3, "", true), true);
  assert.equal(isAllowedPreviewTarget(current, "", true), true);
  assert.equal(isAllowedPreviewTarget("dealsrky.com", "", true), false);
  assert.equal(isAllowedPreviewTarget("unrelated-dealsrky-bridge.rahmatullahzisan.workers.dev", "", true), false);
  assert.equal(isAllowedPreviewTarget("03a1d990-dealsrky-bridge.rahmatullahzisan.workers.dev", "03a1d990-135d-4f1e-98d6-a8e099c179aa", false), true);
  assert.equal(isAllowedPreviewTarget("03a1d991-dealsrky-bridge.rahmatullahzisan.workers.dev", "03a1d990-135d-4f1e-98d6-a8e099c179aa", false), false);
});
