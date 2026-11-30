/** @typedef {{ method?: string, headers?: Record<string, string>, body?: string }} PreviewRequestInit */
/** @typedef {{ url: string, init: PreviewRequestInit }} PreviewRouteRequest */

/** @param {"home" | "product" | "article" | "collection" | "webhook"} route @param {string} baseUrl @param {number} sequence @param {string} webhookSecret @param {"native-ssr" | "snapshot-miss" | "snapshot-hit" | "mixed"} mode @param {string} productPath @returns {PreviewRouteRequest} */
export function createRouteRequest(route, baseUrl, sequence, webhookSecret, mode, productPath) {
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
 * rowNumber: number, asin: string, marketplace: "US", trackingTag: "qa-fixture-us-20",
 * previousResolvedTrackingTag: "qa-fixture-us-20", previousAgentSlug: "qa-catalog-agent",
 * customTitle: "", forceUpdateExisting: false
 * }} PreviewWebhookRow
 */

/** @returns {PreviewWebhookRow[]} */
export function buildWebhookRows(count = 25) {
  return Array.from({ length: count }, (_, index) => ({
    rowNumber: index + 2,
    asin: `BQA${String(index + 1).padStart(7, "0")}`,
    marketplace: "US",
    trackingTag: "qa-fixture-us-20",
    previousResolvedTrackingTag: "qa-fixture-us-20",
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
