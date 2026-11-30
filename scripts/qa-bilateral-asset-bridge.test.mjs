import { test } from "node:test";
import assert from "node:assert/strict";
import { unionManifest } from "./qa-bilateral-asset-bridge.mjs";
test("asset union preserves byte-identical shared names and all version-specific names",()=>{
  const left=new Map([["assets/old-12345678.js",{sha256:"old",size:5}],["favicon.svg",{sha256:"same",size:2}]]);
  const right=new Map([["assets/new-12345678.js",{sha256:"new",size:6}],["favicon.svg",{sha256:"same",size:2}]]);
  const union=unionManifest(left,right);
  assert.equal(union.size,3);assert.equal(left.size,2);assert.equal(right.size,2);
  assert.equal(union.get("assets/new-12345678.js").sha256,"new");
});
test("same name with different bytes fails closed",()=>{
  assert.throws(()=>unionManifest(new Map([["assets/app-12345678.js",{sha256:"a",size:1}]]),new Map([["assets/app-12345678.js",{sha256:"b",size:1}]])),/Conflicting asset/);
});
