import { test } from "node:test";
import assert from "node:assert/strict";
import { createRouteRequest, parseRouteMix } from "../server/utils/preview-cpu-profile.mjs";
const origin = "https://preview.invalid";
test("weights yield exact cycle counts and interleave dominant routes", () => {
  const routes = parseRouteMix("product:142,home:5,article:4,webhook:4");
  assert.equal(routes.length, 155);
  assert.deepEqual(Object.fromEntries(["product","home","article","webhook"].map(route => [route,routes.filter(x => x === route).length])), {product:142,home:5,article:4,webhook:4});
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
test("scheduler uses POST and separate credential without leaking it into URL", () => {
  const auth = ["synthetic","publisher","test"].join("-");
  const request = createRouteRequest("scheduler",origin,0,"","publication-tick","/deals/P000000001",auth);
  assert.equal(request.url,origin+"/__preview/publication-tick");
  assert.equal(request.init.method,"POST");
  assert.equal(request.init.headers["x-dealsrky-preview-auth"],auth);
  assert.equal(request.init.headers["x-webhook-secret"],undefined);
});
