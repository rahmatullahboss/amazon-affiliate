// Smooth weighted round-robin preserves each route's declared count in a cycle,
// without clustering all products or all webhooks at one end of the window.
/** @param {string} value @returns {string[]} */
export function parseRouteMix(value) {
  const allowed = new Set(["product", "api", "home", "article", "collection", "webhook"]);
  const seen = new Set();
  /** @type {Array<{route:string,weight:number,credit:number}>} */
  const entries = value.split(",").map(item => {
    const match = /^([a-z]+):([1-9][0-9]*)$/.exec(item);
    if (!match || !allowed.has(match[1]) || seen.has(match[1])) throw new Error("Invalid or duplicate mixed route weight");
    seen.add(match[1]);
    return { route: match[1], weight: Number(match[2]), credit: 0 };
  });
  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  if (!Number.isSafeInteger(total) || total < 2 || total > 512 || entries.length < 2) throw new Error("Mixed route cycle must contain 2-512 requests across at least two routes");
  const routes = [];
  for (let i = 0; i < total; i++) {
    for (const entry of entries) entry.credit += entry.weight;
    const next = entries.reduce((best, entry) => entry.credit > best.credit ? entry : best);
    next.credit -= total;
    routes.push(next.route);
  }
  return routes;
}

/** @param {number} index @param {number} productCount @param {number} [missEvery] @returns {string} */
export function createMixedProductPath(index, productCount, missEvery = 0) {
  if (!Number.isInteger(index) || index < 0 || !Number.isInteger(productCount) || productCount < 1 || productCount > 100 ||
      !Number.isInteger(missEvery) || missEvery < 0 || missEvery === 1) {
    throw new Error("Invalid mixed product sequence");
  }
  const path = `/deals/P${String(index % productCount + 1).padStart(9, "0")}`;
  // P-ASINs in the deterministic Preview fixture are US-only. UK remains a
  // valid eligible URL but has no enrolled snapshot, so it is a genuine MISS.
  return missEvery && (index + 1) % missEvery === 0 ? path + "?market=UK" : path;
}

/** @typedef {{ method?: string, headers?: Record<string, string>, body?: string }} PreviewRequestInit */
/** @typedef {{ url: string, init: PreviewRequestInit }} PreviewRouteRequest */

/** @param {"home" | "product" | "api" | "article" | "collection" | "webhook" | "scheduler"} route @param {string} baseUrl @param {number} sequence @param {string} webhookSecret @param {"native-ssr" | "snapshot-miss" | "snapshot-hit" | "mixed" | "publication-tick"} mode @param {string} productPath @param {string} [publisherAuth] @returns {PreviewRouteRequest} */
export function createRouteRequest(route, baseUrl, sequence, webhookSecret, mode, productPath, publisherAuth = "") {
  const url = new URL(baseUrl);
  /** @type {Record<string, string>} */
  const commonHeaders = {
    accept: "text/html,application/json,*/*",
    "user-agent": "DealsRky-CPU-Preview-QA/1.0",
  };
  // Only native SSR deliberately bypasses the publication read path. Snapshot
  // MISS uses an eligible synthetic product without a durable snapshot; HIT and
  // mixed traffic retain stable cacheable URLs and headers.
  if (mode === "native-ssr") {
    commonHeaders["cache-control"] = "no-cache";
    commonHeaders.pragma = "no-cache";
  }

  if (route === "scheduler") {
    url.pathname = "/__preview/publication-tick";
    url.search = "";
    return { url: url.toString(), init: { method: "POST", headers: { ...commonHeaders, "x-dealsrky-preview-auth": publisherAuth } } };
  }
  if (route === "webhook") {
    url.pathname = "/api/webhooks/sheet-row-sync";
    url.search = "";
    return {
      url: url.toString(),
      init: {
        method: "POST",
        headers: {
          ...commonHeaders,
          "content-type": "application/json",
          "x-webhook-secret": webhookSecret,
          origin: "https://external.invalid",
          "sec-fetch-site": "cross-site",
        },
        body: JSON.stringify({ rows: buildWebhookRows(25) }),
      },
    };
  }

  /** @type {Record<string, string>} */
  if (route === "api") {
    url.pathname = "/api/public/products/featured";
    url.search = "";
    return { url: url.toString(), init: { method: "GET", headers: { ...commonHeaders, accept: "application/json" } } };
  }
  const paths = {
    home: "/",
    product: productPath,
    article: "/blog/cpu-preview-article",
    collection: "/collections/featured",
  };
  if (!paths[route]) throw new Error(`Unsupported route: ${route}`);
  const target = new URL(paths[route], url.origin);
  url.pathname = target.pathname;
  url.search = target.search;
  if (!url.searchParams.has("market") && (route !== "product" || mode === "native-ssr")) url.searchParams.set("market", "US");
  // Do not encode the sequence into the URL: doing so would defeat snapshot HIT.
  void sequence;
  return { url: url.toString(), init: { method: "GET", headers: commonHeaders } };
}

/** @typedef {{
 * rowNumber: number, asin: string, marketplace: "CA", trackingTag: "qa-fixture-ca-20",
 * previousResolvedTrackingTag: "qa-fixture-ca-20", previousAgentSlug: "qa-catalog-agent",
 * customTitle: "", forceUpdateExisting: false
 * }} PreviewWebhookRow
 */

/** @returns {PreviewWebhookRow[]} */
export function buildWebhookRows(count = 25) {
  return Array.from({ length: count }, (_, index) => ({
    rowNumber: index + 2,
    asin: `BQA${String(index + 1).padStart(7, "0")}`,
    marketplace: "CA",
    trackingTag: "qa-fixture-ca-20",
    previousResolvedTrackingTag: "qa-fixture-ca-20",
    previousAgentSlug: "qa-catalog-agent",
    customTitle: "",
    forceUpdateExisting: false,
  }));
}

/** @param {number[]} values @param {number} percent */
export function percentile(values, percent) {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const rank = Math.max(1, Math.ceil((percent / 100) * sorted.length));
  return sorted[Math.min(sorted.length - 1, rank - 1)];
}

/** @param {string} hostname @param {string} deploymentId @param {boolean} stableOrigin */
export function isAllowedPreviewTarget(hostname, deploymentId, stableOrigin) {
  if (stableOrigin) {
    return new Set([
      "cpu-20261201-r3-dealsrky-bridge.rahmatullahzisan.workers.dev",
      "cpu-20261130-dealsrky-bridge.rahmatullahzisan.workers.dev",
    ]).has(hostname);
  }
  return hostname === `${deploymentId.slice(0, 8)}-dealsrky-bridge.rahmatullahzisan.workers.dev`;
}

/** @param {number[]} values */
export function summarizeMeasurements(values) {
  if (!values.length) return { count: 0, p50: null, p95: null, mean: null };
  /** @param {number | null} value */
  const round = value => value === null ? null : Math.round(value * 1000) / 1000;
  return {
    count: values.length,
    p50: round(percentile(values, 50)),
    p95: round(percentile(values, 95)),
    mean: round(values.reduce((sum, value) => sum + value, 0) / values.length),
  };
}
