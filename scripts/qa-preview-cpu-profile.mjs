#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRouteRequest, parseRouteMix, summarizeMeasurements } from "../server/utils/preview-cpu-profile.mjs";

function parseArgs(argv) {
  const result = {};
  for (let index = 0; index < argv.length; index += 1) {
    const key = argv[index];
    if (!key.startsWith("--")) continue;
    const value = argv[index + 1];
    if (value && !value.startsWith("--")) {
      result[key.slice(2)] = value;
      index += 1;
    } else {
      result[key.slice(2)] = true;
    }
  }
  return result;
}

const MIXED_ROUTES = ["product", "product", "api", "home", "product", "api", "article", "collection", "webhook"];

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const route = String(args.route || "");
  const previewId = String(args["preview-id"] || "");
  const deploymentId = String(args["deployment-id"] || "");
  const previewUrl = String(args["preview-url"] || "");
  const outputPath = String(args.output || "");
  const mode = String(args.mode || "native-ssr");
  const productPath = String(args["product-path"] || "/deals/P000000001");
  const productCount = Number(args["product-count"] || 1);
  const missEvery = Number(args["miss-every"] || 0);
  if (args["mix"] && route !== "mixed") throw new Error("--mix requires mixed mode");
  const mix = args["mix"] ? parseRouteMix(String(args["mix"])) : MIXED_ROUTES;
  if (!Number.isInteger(productCount) || productCount < 1 || productCount > 100 || (productCount > 1 && args["product-path"])) throw new Error("Use 1-100 synthetic catalog paths, without a custom product path");
  if (!Number.isInteger(missEvery) || missEvery < 0 || missEvery === 1 || (missEvery && route !== "mixed")) throw new Error("MISS frequency is permitted only in mixed mode, every 2 or more product requests");
  const durationMs = Number(args["duration-ms"] || 10_000);
  const workloadOnly = args["workload-only"] === true;
  const latestTarget = args["latest-target"] === true;
  const stableOrigin = args["stable-origin"] === true || latestTarget;
  const concurrency = Number(args.concurrency || 2);
  if (!["home", "product", "api", "article", "collection", "webhook", "scheduler", "mixed"].includes(route)) {
    throw new Error("Use --route home|product|api|article|collection|webhook|scheduler|mixed");
  }
  if (!["native-ssr", "snapshot-miss", "snapshot-hit", "mixed", "publication-tick"].includes(mode)) {
    throw new Error("Use --mode native-ssr|snapshot-miss|snapshot-hit|mixed|publication-tick");
  }
  if ((route === "scheduler") !== (mode === "publication-tick") || (route === "scheduler" && concurrency !== 1)) throw new Error("Scheduler mode requires --route scheduler --mode publication-tick --concurrency 1");
  if ((route === "mixed") !== (mode === "mixed")) {
    throw new Error("Use --route mixed together with --mode mixed; all other routes require an explicit single-route mode");
  }
  if ((mode === "snapshot-miss" || mode === "snapshot-hit") && route !== "product") {
    throw new Error(`${mode} mode requires --route product`);
  }
  if (mode === "snapshot-miss" && !args["product-path"]) {
    throw new Error("snapshot-miss requires --product-path for a synthetic eligible product with no published snapshot");
  }
  if (mode === "snapshot-miss" || mode === "snapshot-hit") {
    const parsedProductPath = new URL(productPath, "https://preview.invalid");
    if (parsedProductPath.origin !== "https://preview.invalid" ||
        !new RegExp("^/deals/[A-Z0-9]{10}$").test(parsedProductPath.pathname) ||
        [...parsedProductPath.searchParams.keys()].some(key => key !== "market")) {
      throw new Error("Snapshot product path must be an eligible /deals/{10-char-ASIN} path, optionally with market");
    }
  }
  if (!previewId || !deploymentId || !previewUrl || !outputPath) {
    throw new Error("Missing --preview-id, --deployment-id, --preview-url, or --output");
  }
  if (existsSync(resolve(outputPath)) || existsSync(resolve(outputPath + ".receipt.json"))) throw new Error("Refusing to overwrite an existing profiling artifact");
  if (!Number.isInteger(durationMs) || durationMs < 2_000 || durationMs > 30_000) {
    throw new Error("--duration-ms must be between 2000 and 30000");
  }
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) {
    throw new Error("--concurrency must be between 1 and 8");
  }

  // Never send synthetic QA credentials or writes to an arbitrary host.
  const target = new URL(previewUrl);
  if (target.protocol !== "https:" || target.username || target.password || target.port ||
      target.pathname !== "/" || target.search || target.hash ||
      !/^[a-z0-9-]+-dealsrky-bridge\.rahmatullahzisan\.workers\.dev$/.test(target.hostname)) {
    throw new Error("Expected isolated DealsRky Preview URL");
  }
  // The version-specific host redirects to the canonical stable Preview origin
  // when publication is enabled. Associate every response with its required
  // version header while profiling the exact deployment ID, not "latest".
  if (stableOrigin && target.hostname !== "cpu-20261130-dealsrky-bridge.rahmatullahzisan.workers.dev") throw new Error("Stable target requires the isolated Preview URL");
  if (!stableOrigin && !target.hostname.startsWith(deploymentId.slice(0,8)+"-")) throw new Error("Deployment URL must match deployment ID");
  let webhookSecret = "";
  let publisherAuth = "";
  if (route === "webhook" || route === "mixed" || route === "scheduler") {
    const secretFile = String(args["secrets-file"] || "");
    if (!secretFile) throw new Error("Webhook profiling requires --secrets-file");
    const secrets = JSON.parse(readFileSync(secretFile, "utf8"));
    const secretName = ["SHEET", "WEBHOOK", "SECRET"].join("_");
    if (route === "scheduler") {
      publisherAuth = String(secrets[["PREVIEW", "PUBLISHER", "AUTH"].join("_")] || "");
      if (publisherAuth.length < 32) throw new Error("Preview publisher credential is missing or too short");
    } else {
      webhookSecret = String(secrets[secretName] || "");
      if (webhookSecret.length < 32) throw new Error("Preview webhook credential is missing or too short");
    }
  }

  const measurements = [];
  const responseBytes = [];
  const statusCounts = {};
  const publicationCounts = { hit: 0, notHit: 0, missing: 0 };
  const routeCounts = {};
  const routeMeasurements = {};
  const routeStatusCounts = {};
  const schedulerCounts = { checked: 0, generated: 0, unchanged: 0, hidden: 0, failed: 0, leaseHeld: 0 };
  const observedProductPaths = new Set();
  const observedHitPaths = new Set();
  const observedMissPaths = new Set();
  const productCoverage = () => ({ distinct: observedProductPaths.size, hit: observedHitPaths.size, miss: observedMissPaths.size });
  let failures = 0;
  let sequence = 0;
  let productSequence = 0;
  const sendOne = async () => {
    const current = sequence++;
    const selectedRoute = route === "mixed" ? mix[current % mix.length] : route;
    let requestedProduct = productPath;
    let expectedMixedHit = null;
    if (selectedRoute === "product" && (productCount > 1 || missEvery)) {
      const index = productSequence++;
      requestedProduct = `/deals/P${String(index % productCount + 1).padStart(9, "0")}`;
      if (mode === "mixed" && missEvery) {
        expectedMixedHit = (index + 1) % missEvery !== 0;
        if (!expectedMixedHit) requestedProduct += "?market=US";
      }
    }
    const startedAt = performance.now();
    try {
      const request = createRouteRequest(selectedRoute, previewUrl, current, webhookSecret, mode, requestedProduct, publisherAuth);
      const response = await fetch(request.url, { ...request.init, redirect: "error" });
      const body = await response.arrayBuffer();
      const reportedVersion = response.headers.get("x-dealsrky-preview-version");
      if (reportedVersion !== deploymentId) throw new Error("Missing or mismatched Preview deployment identity");
      if (selectedRoute === "api" && response.status === 200) {
        const payload = JSON.parse(new TextDecoder().decode(body));
        if (!Array.isArray(payload) || payload.length !== 8 || payload.some(row => !row || typeof row.asin !== "string" || typeof row.title !== "string")) throw new Error("Public featured API response parity failed");
      }
      if (selectedRoute === "webhook" && response.status === 200) {
        const payload = JSON.parse(new TextDecoder().decode(body));
        if (payload.status !== "ok" || !Array.isArray(payload.results) || payload.results.length !== 25 || payload.results.some(row => row.status !== "existing")) throw new Error("Webhook response parity failed");
      }
      if (selectedRoute === "scheduler" && response.status === 200) {
        const result = JSON.parse(new TextDecoder().decode(body));
        if (result.skipped === "lease-held") schedulerCounts.leaseHeld++;
        else {
          for (const key of ["checked", "generated", "unchanged", "hidden", "failed"]) {
            if (!Number.isInteger(result[key]) || result[key] < 0) throw new Error("Unexpected scheduler result");
            schedulerCounts[key] += result[key];
          }
          if (result.failed > 0) failures++;
        }
      }
      const elapsed = performance.now() - startedAt;
      measurements.push(elapsed);
      responseBytes.push(body.byteLength);
      statusCounts[response.status] = (statusCounts[response.status] || 0) + 1;
      routeCounts[selectedRoute] = (routeCounts[selectedRoute] || 0) + 1;
      routeMeasurements[selectedRoute] ??= [];
      routeMeasurements[selectedRoute].push(elapsed);
      routeStatusCounts[selectedRoute] ??= {};
      routeStatusCounts[selectedRoute][response.status] = (routeStatusCounts[selectedRoute][response.status] || 0) + 1;
      const publication = response.headers.get("x-publication-render");
      if (selectedRoute === "product" && response.status === 200) {
        observedProductPaths.add(requestedProduct);
        (publication?.toUpperCase() === "HIT" ? observedHitPaths : observedMissPaths).add(requestedProduct);
      }
      if (selectedRoute === "product") {
        if (publication?.toUpperCase() === "HIT") publicationCounts.hit += 1;
        else if (publication) publicationCounts.notHit += 1;
        else publicationCounts.missing += 1;
      }
      if (response.status !== 200) failures += 1;
      if (mode === "snapshot-hit" && publication?.toUpperCase() !== "HIT") failures += 1;
      if (expectedMixedHit !== null && (publication?.toUpperCase() === "HIT") !== expectedMixedHit) failures += 1;
      if ((mode === "snapshot-miss" || mode === "native-ssr") && publication?.toUpperCase() === "HIT") failures += 1;
    } catch {
      failures += 1;
    }
  };

  // Warm the exact Preview deployment before asking Cloudflare to attach to an active isolate.
  // A snapshot HIT warm-up must itself prove that the durable response was used.
  if (mode === "snapshot-hit") {
    const warmRequest = createRouteRequest("product", previewUrl, -1, webhookSecret, mode, productPath);
    const warm = await fetch(warmRequest.url, { ...warmRequest.init, redirect: "error" });
    await warm.arrayBuffer();
    if (warm.status !== 200 || warm.headers.get("x-dealsrky-preview-version") !== deploymentId || warm.headers.get("x-publication-render")?.toUpperCase() !== "HIT") {
      throw new Error(`Snapshot HIT preflight failed: HTTP ${warm.status}, X-Publication-Render=${warm.headers.get("x-publication-render") || "(missing)"}`);
    }
  } else {
    await sendOne();
    if (route !== "scheduler") await sendOne();
  }
  if (failures > 0) {
    throw new Error(`Workload preflight failed with ${failures} request/provenance failures; refusing to profile an unqualified workload`);
  }

  // Workload-only mode provides a clean route-specific observation window
  // for Cloudflare Analytics, even when on-demand profiling is unavailable.
  if (workloadOnly) {
    const from = new Date().toISOString();
    // Exclude preflight from the observation window and workload counters.
    measurements.length = 0; responseBytes.length = 0;
    for (const map of [statusCounts,routeCounts,routeMeasurements,routeStatusCounts]) for(const key of Object.keys(map)) delete map[key];
    publicationCounts.hit=0;publicationCounts.notHit=0;publicationCounts.missing=0;
    for (const key of Object.keys(schedulerCounts)) schedulerCounts[key] = 0;
    sequence = 0; productSequence = 0;
    observedProductPaths.clear(); observedHitPaths.clear(); observedMissPaths.clear();
    const deadline = performance.now() + durationMs;
    await Promise.all(Array.from({length:concurrency},async()=>{while(performance.now()<deadline)await sendOne();}));
    const to = new Date().toISOString();
    if (route === "product" && mode === "snapshot-hit" && productCoverage().hit !== productCount) failures++;
    const result = {route,mode,previewId,deploymentId,previewUrl,from,to,routeMix:routeCounts,routeWallMs:Object.fromEntries(Object.entries(routeMeasurements).map(([name,values])=>[name,summarizeMeasurements(values)])),statusCounts,publicationCounts,schedulerCounts,productCount,productCoverage:productCoverage(),missEvery,requestedMix:route === "mixed" ? mix : undefined,failures,wallMs:summarizeMeasurements(measurements),qualification:"HTTP workload only; CPU must be read from exact-version Cloudflare telemetry"};
    const output=resolve(outputPath);
    mkdirSync(dirname(output),{recursive:true});
    writeFileSync(output,JSON.stringify(result,null,2)+"\n",{mode:0o600,flag:"wx"});
    console.log(JSON.stringify(result));
    if(failures>0)process.exitCode=1;
    return;
  }
  // Maintain a recently active isolate before the capture. This is separate
  // from the measured profile; route requests remain bounded.
  const warmDeadline = performance.now()+5000;
  await Promise.all(Array.from({length:concurrency},async()=>{while(performance.now()<warmDeadline)await sendOne();}));
  if(failures>0)throw new Error("Warm workload failed");
  const output = resolve(outputPath);
  mkdirSync(dirname(output), { recursive: true });
  const cliArgs = [
    "--offline", "cf@1.0.0-rc.7", "workers", "previews", "deployments", "profile",
    latestTarget ? "latest" : deploymentId,
    "--worker", "dealsrky-bridge",
    "--preview-id", latestTarget ? "cpu-20261130" : previewId,
    "--duration-ms", String(durationMs),
    "--profile-type", "cpu",
    "--quiet",
  ];
  const profiler = spawn("npx", cliArgs, { stdio: ["ignore", "pipe", "pipe"] });
  const chunks = [];
  let stderr = "";
  profiler.stdout.on("data", chunk => chunks.push(chunk));
  profiler.stderr.on("data", chunk => { stderr += chunk.toString(); });
  const startedAt = Date.now();
  const from = new Date(startedAt).toISOString();
  let active = true;
  const runners = Array.from({ length: concurrency }, async () => {
    while (active) await sendOne();
  });
  const exit = await new Promise(resolveExit => {
    profiler.on("close", (code, signal) => resolveExit({ code, signal }));
    profiler.on("error", error => resolveExit({ code: 1, signal: String(error) }));
  });
  active = false;
  await Promise.all(runners);
  const profile = Buffer.concat(chunks);
  writeFileSync(output, profile, { mode: 0o600, flag: "wx" });
  // A nonempty response alone is not a valid profile: decode it and require CPU samples.
  let profileSummary = null;
  if (exit.code === 0 && profile.byteLength > 0) {
    const decoder = spawnSync(process.execPath, [fileURLToPath(new URL("./qa-summarize-pprof.mjs", import.meta.url)), output], { encoding: "utf8", maxBuffer: 2 * 1024 * 1024 });
    if (decoder.status === 0) {
      try {
        const decoded = JSON.parse(decoder.stdout);
        if (decoded.sampleRecords > 0 && decoded.totalSampleValue > 0) profileSummary = { sampleRecords: decoded.sampleRecords, totalSampleValue: decoded.totalSampleValue, unit: decoded.unit };
      } catch { /* fail closed on malformed decoder output */ }
    }
  }
  const report = {
    route,
    previewId,
    deploymentId,
    previewUrl,
    mode,
    routeMix: routeCounts,
    routeWallMs: Object.fromEntries(Object.entries(routeMeasurements).map(([name, values]) => [name, summarizeMeasurements(values)])),
    routeStatusCounts,
    profileType: "cpu",
    from,
    to: new Date().toISOString(),
    schedulerCounts,
    productCount,
    productCoverage: productCoverage(),
    missEvery,
    profileDurationMs: Date.now() - startedAt,
    profileBytes: profile.byteLength,
    profileSha256: createHash("sha256").update(profile).digest("hex"),
    profileHeaderHex: profile.subarray(0, 8).toString("hex"),
    profilePath: output,
    requests: measurements.length,
    wallMs: summarizeMeasurements(measurements),
    responseBytes: summarizeMeasurements(responseBytes),
    statusCounts,
    publicationCounts,
    failures,
    profileValid: profileSummary !== null,
    profileSummary,
    profilerExitCode: exit.code,
    profilerSignal: exit.signal,
    profilerStderrTail: stderr.slice(-1600),
  };
  writeFileSync(output + ".receipt.json", JSON.stringify(report, null, 2) + "\n", { mode: 0o600, flag: "wx" });
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
  if (exit.code !== 0 || !profileSummary || failures > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
    process.exitCode = 1;
  });
}
