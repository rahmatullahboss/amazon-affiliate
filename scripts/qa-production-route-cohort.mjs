import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isAllowedPreviewTarget } from "../server/utils/preview-cpu-profile.mjs";

const ACCOUNT_TAG = process.env.CLOUDFLARE_ACCOUNT_ID || "474078d5f990169d7dadf4e1df83214a";
const SCRIPT_NAME = process.env.CLOUDFLARE_WORKER_NAME || "dealsrky-bridge";
const ENDPOINT = "https://api.cloudflare.com/client/v4/accounts/" + ACCOUNT_TAG + "/workers/observability/telemetry/query";
export const MAX_ROUTE_TELEMETRY_QUERIES = 512;
export const MIN_ROUTE_TELEMETRY_WINDOW_MS = 1000;
export function shouldSplitTelemetryWindow(count, start, end) {
  return Number.isFinite(count) && count >= 50 && end - start > MIN_ROUTE_TELEMETRY_WINDOW_MS;
}

// A log line is not an invocation. Pick one unambiguous execution summary
// per invocation ID; never count repeated events as additional requests.
export function selectInvocationSummary(events) {
  const candidates = events.filter(event => Number.isFinite(event?.$workers?.cpuTimeMs));
  if (!candidates.length) return null;
  const first = candidates[0];
  const worker = first.$workers;
  if (candidates.some(event => {
    const value = event.$workers;
    return value.cpuTimeMs !== worker.cpuTimeMs ||
      value.wallTimeMs !== worker.wallTimeMs ||
      value.scriptVersion?.id !== worker.scriptVersion?.id ||
      value.eventType !== worker.eventType;
  })) return null;
  return candidates.find(event => event.$workers?.event?.response?.status !== undefined) ?? first;
}

export function requestBodyBytes(request) {
  const value = request?.headers?.["content-length"] ??
    request?.headers?.["Content-Length"] ??
    request?.contentLength ??
    request?.bodySize;
  if (value === undefined || value === null || value === "") return null;
  const bytes = Number(value);
  return Number.isSafeInteger(bytes) && bytes >= 0 ? bytes : null;
}

export function classifyProductPublicationEligibility(path, method, headers) {
  if (!headers || typeof headers !== "object") return ["headers-unavailable"];
  let url;
  try {
    url = new URL(path, "https://dealsrky.com");
  } catch {
    return ["invalid-url"];
  }
  const reasons = [];
  if (String(method ?? "").toUpperCase() !== "GET") reasons.push("method");
  if (!/^\/deals\/[A-Z0-9]{10}$/.test(url.pathname)) reasons.push("path");
  if (url.search && !/^\?market=(US|CA|UK|DE|IT|FR|ES)$/.test(url.search)) reasons.push("query");
  const normalized = new Map(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), String(value)]));
  const accept = normalized.get("accept");
  if (accept && !accept.split(",").some((range) => {
    const [mediaType, ...parameters] = range.split(";");
    const qualityParameter = parameters.find((parameter) => /^q\s*=/i.test(parameter.trim()));
    const quality = qualityParameter ? Number(qualityParameter.split("=", 2)[1]?.trim()) : 1;
    if (!(quality > 0)) return false;
    const normalizedType = mediaType.trim().toLowerCase();
    return normalizedType === "text/html" || normalizedType === "text/*" || normalizedType === "*/*";
  })) reasons.push("accept");
  for (const name of [
    "cookie", "authorization", "cf-access-jwt-assertion", "range",
    "if-none-match", "if-modified-since", "if-match",
    "if-unmodified-since", "if-range", "pragma",
  ]) {
    if (normalized.has(name)) reasons.push(name);
  }
  const destination = normalized.get("sec-fetch-dest");
  if (destination && destination !== "document") reasons.push("fetch-dest");
  if (/no-cache|no-store|max-age\s*=\s*0/i.test(normalized.get("cache-control") ?? "")) {
    reasons.push("cache-control");
  }
  return reasons.length ? reasons : ["eligible"];
}

export function classifySafeApiPath(rawPath) {
  const raw = String(rawPath ?? "");
  let pathname = raw.replace(/^https?:\/\/[^/]+/i, "").split(/[?#]/, 1)[0] || "/";
  if (!pathname.startsWith("/")) pathname = "/" + pathname;
  const exact = new Set([
    "/api/webhooks/sheet-row-sync",
    "/api/public/categories",
    "/api/public/social-links",
    "/api/public/products",
    "/api/public/products/featured",
    "/api/health",
  ]);
  if (exact.has(pathname)) return pathname;
  if (/^\/api\/public\/products\/category\/[A-Za-z0-9_-]+$/.test(pathname)) return "/api/public/products/category/:slug";
  if (/^\/api\/webhooks\/[A-Za-z0-9_-]+$/.test(pathname)) return "/api/webhooks/:route";
  if (/^\/api\/[^/]+\/[^/]+/.test(pathname)) return "/api/:group/:route";
  if (/^\/api\/[^/]+$/.test(pathname)) return "/api/:route";
  return "/api/:other";
}

export function classifyProductionRoute(path, eventType = "fetch") {
  if (eventType === "scheduled") return "scheduled";
  let pathname = "";
  try {
    pathname = new URL(path, "https://dealsrky.com").pathname;
  } catch {
    return "other";
  }
  if (pathname === "/") return "home";
  if (pathname.startsWith("/deals/")) return "product";
  if (pathname === "/deals") return "deals";
  if (pathname.startsWith("/collections/")) return "collection";
  if (pathname.startsWith("/blog/")) return "article";
  if (pathname === "/blog") return "blog";
  if (pathname === "/robots.txt" || pathname === "/sitemap.xml") return "crawler-metadata";
  if (pathname.startsWith("/assets/")) return "asset";
  if (pathname.startsWith("/admin")) return "admin";
  if (pathname.startsWith("/portal")) return "portal";
  if (pathname === "/api/webhooks/sheet-row-sync") return "sheet-row-webhook";
  if (pathname === "/api/public/categories") return "public-read-categories";
  if (pathname === "/api/public/social-links") return "public-read-social-links";
  if (pathname === "/api/public/products") return "public-read-products";
  if (pathname === "/api/public/products/featured") return "public-read-featured";
  if (pathname.startsWith("/api/public/products/category/")) return "public-read-category";
  if (pathname.startsWith("/api/public/")) return "public-read-other";
  if (pathname.startsWith("/api/")) return "api-other";
  return "other";
}

function percentile(sorted, fraction) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)];
}

async function main() {
  const from = Date.parse(process.argv[2]);
  const to = Date.parse(process.argv[3]);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 6 * 60 * 60 * 1000) {
    throw new Error("Expected a valid UTC FROM and TO window of six hours or less");
  }
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!token) throw new Error("CLOUDFLARE_API_TOKEN is required; no credential is printed");

  let calls = 0;
  let truncated = 0;
  let rows = 0;
  let incomplete = 0, truncatedInvocations = 0, excludedVersion = 0, excludedProbe = 0, duplicateInvocations = 0;
  const expectedVersion = process.env.EXPECTED_WORKER_VERSION || null;
  const seen = new Set();
  const groups = new Map();
  const collectHotPaths = process.argv.includes("--hot-paths");
  const collectApiPaths = process.argv.includes("--api-paths");
  const previewCohort = process.argv.includes("--preview-cohort");
  if (previewCohort && (!expectedVersion || collectHotPaths || collectApiPaths)) throw new Error("Preview cohort requires exact version and excludes hot-path enrollment planning");
  if ((collectHotPaths || collectApiPaths) && !expectedVersion) throw new Error("Path planning requires EXPECTED_WORKER_VERSION");
  const hotPaths = new Map();
  const apiPaths = new Map();

  async function collect(start, end) {
    if (++calls > MAX_ROUTE_TELEMETRY_QUERIES) throw new Error("Bounded query budget exceeded");
    const body = {
      queryId: "dealsrky-production-route-cohort",
      timeframe: { from: start, to: end },
      view: "invocations",
      parameters: {
        filters: [
          { key: "$workers.scriptName", operation: "eq", type: "string", value: SCRIPT_NAME },
          { key: "$workers.cpuTimeMs", operation: "exists", type: "number" },
        ],
        limit: 100,
      },
      ignoreSeries: true,
    };
    const response = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const payload = await response.json();
    if (!response.ok || payload.success === false) {
      throw new Error("Cloudflare route telemetry failed with HTTP " + response.status);
    }
    const invocations = payload.result?.invocations;
    if (!invocations || typeof invocations !== "object" || Array.isArray(invocations)) {
      throw new Error("Cloudflare response missing invocation groups");
    }
    const entries = Object.entries(invocations);
    if (shouldSplitTelemetryWindow(entries.length, start, end)) {
      const midpoint = Math.floor((start + end) / 2);
      await collect(start, midpoint);
      await collect(midpoint + 1, end);
      return;
    }
    if (entries.length >= 50) truncated += 1;

    for (const [invocationId, events] of entries) {
      if (seen.has(invocationId)) { duplicateInvocations++; continue; }
      seen.add(invocationId);
      const event = Array.isArray(events) ? selectInvocationSummary(events) : null;
      if (!event) { incomplete++; continue; }
      const worker = event.$workers ?? {};
      const cpuMs = worker.cpuTimeMs;
      const version = worker.scriptVersion?.id;
      if (!version) { incomplete++; continue; }
      if (expectedVersion && version !== expectedVersion) { excludedVersion++; continue; }
      const request = worker.event?.request ?? {};
      const rawPath = request.url ?? request.path ?? worker.event?.path ?? "";
      if (String(rawPath).includes("__cpuqa") ||
          String(request.headers?.["user-agent"] ?? "").includes("DealsRkyReleaseQA")) { excludedProbe++; continue; }
      if (worker.truncated) truncatedInvocations++;
      let route = classifyProductionRoute(rawPath, worker.eventType);
      if (previewCohort) {
        let url;
        // Observability may expose only request.path rather than the full URL.
        // Resolve it only against an explicitly named isolated Preview origin.
        const previewOrigin = process.env.EXPECTED_PREVIEW_ORIGIN || "https://cpu-20261130-dealsrky-bridge.rahmatullahzisan.workers.dev";
        let previewBase;
        try { previewBase = new URL(previewOrigin); } catch { throw new Error("Invalid isolated Preview origin"); }
        if (previewBase.protocol !== "https:" || previewBase.username || previewBase.password || previewBase.port ||
            previewBase.pathname !== "/" || previewBase.search || previewBase.hash ||
            !isAllowedPreviewTarget(previewBase.hostname, "", true)) throw new Error("Preview cohort requires an isolated named Preview origin");
        try { url = new URL(rawPath, previewBase.origin); } catch { excludedProbe++; continue; }
        // Invocation telemetry may use an internal routing origin. The exact
        // Preview version was checked above; do not infer it from the URL.
        if (route === "product") {
          const reasons = classifyProductPublicationEligibility(rawPath, request.method, request.headers);
          // Eligibility is NOT proof of a HIT; report it separately from bypass.
          route = reasons.includes("cache-control") || reasons.includes("pragma") ? "product-native-bypass" : reasons.includes("eligible") ? "product-eligible" : "product-other";
        }
        if (url.pathname === "/__preview/publication-tick") route = "preview-publication-tick";
      }
      const key = version + " " + route;
      const group = groups.get(key) ?? {
        version,
        route,
        values: [],
        wallValues: [],
        httpStatuses: new Map(),
        missingOutcomes: 0,
        missingResponses: 0,
        truncated: 0,
        errors: 0,
        methods: new Map(),
        bodyBytes: [],
        publicationEligibility: new Map(),
      };
      group.values.push(cpuMs);
      if (Number.isFinite(worker.wallTimeMs)) group.wallValues.push(worker.wallTimeMs);
      const status = worker.event?.response?.status;
      if (Number.isInteger(status)) group.httpStatuses.set(status, (group.httpStatuses.get(status) ?? 0) + 1);
      else if (worker.eventType === "fetch") group.missingResponses++;
      if (!worker.outcome) group.missingOutcomes++;
      if (worker.truncated) group.truncated++;
      const method = String(request.method ?? "unknown").toUpperCase();
      group.methods.set(method, (group.methods.get(method) ?? 0) + 1);
      if (route === "product" || route.startsWith("product-")) {
        const reasons = classifyProductPublicationEligibility(rawPath, method, request.headers);
        for (const reason of reasons) {
          group.publicationEligibility.set(reason, (group.publicationEligibility.get(reason) ?? 0) + 1);
        }
        // Opt-in aggregate of public document URLs only; never retain headers,
        // arbitrary queries, cookies, IP addresses or individual event IDs.
        if (collectHotPaths && reasons.length === 1 && reasons[0] === "eligible" &&
            status === 200 && worker.outcome === "ok" && !worker.truncated) {
          const url = new URL(rawPath, "https://dealsrky.com");
          if (url.origin === "https://dealsrky.com") {
            const path = url.pathname + url.search;
            const entry = hotPaths.get(path) ?? { path, requests: 0, totalCpuMs: 0 };
            entry.requests++;
            entry.totalCpuMs += cpuMs;
            hotPaths.set(path, entry);
          }
        }
      }
      if (collectApiPaths && (route.startsWith("api") || route.startsWith("public-read") || route === "sheet-row-webhook") &&
          status === 200 && worker.outcome === "ok" && !worker.truncated) {
        const safePath = classifySafeApiPath(rawPath);
        const entry = apiPaths.get(safePath) ?? { path: safePath, requests: 0, totalCpuMs: 0, errors: 0 };
        entry.requests++;
        entry.totalCpuMs += cpuMs;
        apiPaths.set(safePath, entry);
      }
      const bodyBytes = requestBodyBytes(request);
      if (bodyBytes !== null) group.bodyBytes.push(bodyBytes);
      if (worker.outcome && worker.outcome !== "ok") group.errors += 1;
      groups.set(key, group);
      rows += 1;
    }
  }

  // Cloudflare timeframe bounds are inclusive. Keep adjacent windows disjoint.
  await collect(from, to - 1);
  const results = [...groups.values()].map((group) => {
    const values = group.values.sort((left, right) => left - right);
    const totalCpuMs = values.reduce((total, value) => total + value, 0);
    const bodyBytes = group.bodyBytes.sort((left, right) => left - right);
    const wall = group.wallValues.sort((left, right) => left - right);
    return {
      version: group.version,
      route: group.route,
      requests: values.length,
      totalCpuMs,
      meanCpuMs: Number((totalCpuMs / values.length).toFixed(3)),
      p50Ms: Number(((values[Math.floor((values.length - 1) / 2)] + values[Math.ceil((values.length - 1) / 2)]) / 2).toFixed(3)),
      p95Ms: Number(percentile(values, 0.95).toFixed(3)),
      maxMs: Number(values.at(-1).toFixed(3)),
      methods: Object.fromEntries([...group.methods.entries()].sort(([left], [right]) => left.localeCompare(right))),
      publicationEligibility: (group.route === "product" || group.route.startsWith("product-"))
        ? Object.fromEntries([...group.publicationEligibility.entries()].sort(([left], [right]) => left.localeCompare(right)))
        : undefined,
      bodyBytes: bodyBytes.length ? {
        count: bodyBytes.length,
        min: bodyBytes[0],
        p50: percentile(bodyBytes, 0.5),
        max: bodyBytes.at(-1),
      } : null,
      wallMs: wall.length ? { count: wall.length, p50: percentile(wall, 0.5), p95: percentile(wall, 0.95) } : null,
      httpStatuses: Object.fromEntries(group.httpStatuses),
      missingOutcomes: group.missingOutcomes,
      missingResponses: group.missingResponses,
      truncated: group.truncated,
      errors: group.errors,
    };
  }).sort((left, right) => right.totalCpuMs - left.totalCpuMs);
  const totalCpuMs = results.reduce((total, group) => total + group.totalCpuMs, 0);
  const hotspots = new Map();
  for (const result of results) {
    const route = hotspots.get(result.route) ?? { route: result.route, requests: 0, totalCpuMs: 0, errors: 0 };
    route.requests += result.requests;
    route.totalCpuMs += result.totalCpuMs;
    route.errors += result.errors;
    hotspots.set(result.route, route);
  }
  const routeSummary = [...hotspots.values()].map((route) => ({
    ...route,
    meanCpuMs: Number((route.totalCpuMs / route.requests).toFixed(3)),
    cpuShare: Number((totalCpuMs ? route.totalCpuMs / totalCpuMs : 0).toFixed(4)),
  })).sort((left, right) => right.totalCpuMs - left.totalCpuMs);

  console.log(JSON.stringify({
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    scriptName: SCRIPT_NAME,
    calls,
    expectedVersion,
    previewCohort,
    source: "workers-observability-invocations",
    maxQueries: MAX_ROUTE_TELEMETRY_QUERIES,
    minimumWindowMs: MIN_ROUTE_TELEMETRY_WINDOW_MS,
    truncated,
    truncatedInvocations,
    incomplete,
    excludedVersion,
    excludedProbe,
    duplicateInvocations,
    rows,
    totalCpuMs,
    hotspots: routeSummary,
    results,
    ...(collectHotPaths ? { hotPaths: [...hotPaths.values()].sort((a,b) => b.requests-a.requests || b.totalCpuMs-a.totalCpuMs || a.path.localeCompare(b.path)) } : {}),
    ...(collectApiPaths ? { apiPaths: [...apiPaths.values()].sort((a,b) => b.requests-a.requests || b.totalCpuMs-a.totalCpuMs || a.path.localeCompare(b.path)) } : {}),
  }));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Cloudflare route telemetry failed");
    process.exitCode = 1;
  });
}
