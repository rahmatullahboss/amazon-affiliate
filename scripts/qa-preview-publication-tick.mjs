// Isolated scheduler acceptance. Never load or transmit credentials to Production.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { isAllowedPreviewTarget } from "../server/utils/preview-cpu-profile.mjs";
const [origin, version, credentials, countArg, output] = process.argv.slice(2);
const count = Number(countArg);
let target;
try { target = new URL(origin); } catch { throw new Error("Expected isolated Preview origin"); }
if (target.protocol !== "https:" || target.username || target.password || target.port ||
    target.pathname !== "/" || target.search || target.hash ||
    !isAllowedPreviewTarget(target.hostname, "", true) ||
    !/^[a-f0-9-]{36}$/.test(version || "") ||
    !Number.isInteger(count) || count < 1 || count > 20 || !credentials || !output) {
  throw new Error("Expected isolated Preview origin, exact version, credentials path, 1-20 ticks, output");
}
if (existsSync(output)) throw new Error("Refusing to overwrite a scheduler receipt");
const preflight = await fetch(origin + "/deals/P000000001", { redirect: "error" });
await preflight.arrayBuffer();
if (preflight.status !== 200 || preflight.headers.get("x-dealsrky-preview-version") !== version) {
  throw new Error("Preview provenance preflight failed");
}
const secrets = JSON.parse(readFileSync(credentials, "utf8"));
const auth = secrets[["PREVIEW", "PUBLISHER", "AUTH"].join("_")];
if (typeof auth !== "string" || auth.length < 32) throw new Error("Missing isolated publisher credential");
const from = new Date().toISOString();
const ticks = [];
for (let i = 0; i < count; i++) {
  const started = performance.now();
  const response = await fetch(origin + "/__preview/publication-tick", {
    method: "POST", headers: { "x-dealsrky-preview-auth": auth }, redirect: "error"
  });
  const value = await response.json();
  if (response.headers.get("x-dealsrky-preview-version") !== version) throw new Error("Scheduler version mismatch");
  if (response.status !== 200) throw new Error("Scheduler returned HTTP " + response.status);
  if (value.skipped !== "lease-held" &&
      !["checked", "generated", "unchanged", "hidden", "failed"].every(key => Number.isInteger(value[key]) && value[key] >= 0)) {
    throw new Error("Unexpected scheduler result");
  }
  if (value.skipped !== "lease-held" && value.checked !== value.generated + value.unchanged + value.hidden + value.failed) throw new Error("Inconsistent scheduler counters");
  ticks.push({ wallMs: Math.round((performance.now() - started) * 1000) / 1000, ...value });
  if (value.failed > 0) break;
}
const to = new Date().toISOString();
const hit = await fetch(origin + "/deals/P000000001", { redirect: "error" });
await hit.arrayBuffer();
const report = { origin, version, from, to, ticks, product: { status: hit.status, version: hit.headers.get("x-dealsrky-preview-version"), publication: hit.headers.get("x-publication-render") } };
writeFileSync(output, JSON.stringify(report, null, 2) + "\n", { mode: 0o600, flag: "wx" });
console.log(JSON.stringify(report));
if (ticks.some(tick => tick.failed > 0) || hit.status !== 200 || report.product.version !== version) process.exitCode = 1;
