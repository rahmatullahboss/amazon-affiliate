import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const GRAPHQL_ENDPOINT = "https://api.cloudflare.com/client/v4/graphql";
const DEFAULT_ACCOUNT_TAG = "474078d5f990169d7dadf4e1df83214a";
const DEFAULT_SCRIPT_NAME = "dealsrky-bridge";
const MAX_WINDOW_MS = 6 * 60 * 60 * 1000;

const WORKERS_QUERY = `
query GetWorkersAnalytics($accountTag: string, $datetimeStart: string, $datetimeEnd: string, $scriptName: string, $expectedVersion: string) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      workersInvocationsAdaptive(
        limit: 100
        filter: {
          scriptName: $scriptName
          datetime_geq: $datetimeStart
          datetime_lt: $datetimeEnd
          isPreview: 0
          scriptVersion: $expectedVersion
        }
      ) {
        sum {
          requests
          errors
        }
        quantiles {
          cpuTimeP50
          cpuTimeP95
          cpuTimeP99
        }
        dimensions {
          scriptVersion
          previewSlug
        }
      }
    }
  }
}`;

const PREVIEW_WORKERS_QUERY = `
query GetPreviewWorkersAnalytics($accountTag: string, $datetimeStart: string, $datetimeEnd: string, $scriptName: string, $expectedVersion: string, $previewSlug: string) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      workersInvocationsAdaptive(
        limit: 100
        filter: {
          scriptName: $scriptName
          datetime_geq: $datetimeStart
          datetime_lt: $datetimeEnd
          isPreview: 1
          previewSlug: $previewSlug
          scriptVersion: $expectedVersion
        }
      ) {
        sum { requests errors }
        quantiles { cpuTimeP50 cpuTimeP95 cpuTimeP99 }
        dimensions { scriptVersion previewSlug }
      }
    }
  }
}`;

export function buildAnalyticsQuery(isPreview) {
  return isPreview ? PREVIEW_WORKERS_QUERY : WORKERS_QUERY;
}

export function parseObservationWindows(args) {
  if (!Array.isArray(args) || args.length < 4 || args.length % 2 !== 0) {
    throw new Error("Provide at least two observation windows as FROM TO pairs");
  }

  const windows = [];
  for (let index = 0; index < args.length; index += 2) {
    const fromMs = Date.parse(args[index]);
    const toMs = Date.parse(args[index + 1]);
    if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) {
      throw new Error("Every observation window must use valid ISO timestamps");
    }
    if (toMs <= fromMs) {
      throw new Error("Each observation window end must be after its start");
    }
    if (toMs - fromMs > MAX_WINDOW_MS) {
      throw new Error("Each observation window must be six hours or shorter");
    }
    const previous = windows.at(-1);
    if (previous && fromMs < previous.toMs) {
      throw new Error("Observation windows must be sorted and must not overlap");
    }
    windows.push({
      from: new Date(fromMs).toISOString(),
      to: new Date(toMs).toISOString(),
      fromMs,
      toMs,
    });
  }
  return windows;
}

function finiteMetric(value, label) {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(number) || number < 0) {
    throw new Error("Cloudflare response has an invalid " + label);
  }
  return number;
}

export function selectExactVersionRows(rows, expectedVersion, previewSlug = null) {
  if (typeof expectedVersion !== "string" || !expectedVersion.trim()) throw new Error("Cloudflare Analytics requires an exact Worker version");
  if (!Array.isArray(rows)) return [];
  return rows.filter(row => row?.dimensions?.scriptVersion === expectedVersion && (!previewSlug || row?.dimensions?.previewSlug === previewSlug));
}

export function summarizeVersionRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error("No rows returned from Cloudflare Workers Analytics");
  }

  const versions = rows.map((row) => {
    const version = row?.dimensions?.scriptVersion;
    if (typeof version !== "string" || !version.trim()) {
      throw new Error("Cloudflare response is missing the script version identity");
    }
    const requests = finiteMetric(row?.sum?.requests, "request count");
    const errors = finiteMetric(row?.sum?.errors, "error count");
    if (!Number.isInteger(requests) || requests <= 0) {
      throw new Error("Every version row must have a positive request count");
    }
    if (!Number.isInteger(errors) || errors > requests) {
      throw new Error("Cloudflare response has an invalid error count");
    }
    const p50Us = finiteMetric(row?.quantiles?.cpuTimeP50, "CPU P50 quantile");
    const p95Us = finiteMetric(row?.quantiles?.cpuTimeP95, "CPU P95 quantile");
    const p99Us = finiteMetric(row?.quantiles?.cpuTimeP99, "CPU P99 quantile");
    if (p50Us > p95Us || p95Us > p99Us) {
      throw new Error("Cloudflare CPU quantiles are not monotonic");
    }
    return {
      version: version.trim(),
      requests,
      errors,
      p50Ms: Number((p50Us / 1000).toFixed(3)),
      p95Ms: Number((p95Us / 1000).toFixed(3)),
      p99Ms: Number((p99Us / 1000).toFixed(3)),
    };
  }).sort((left, right) => left.version.localeCompare(right.version));

  const seen = new Set();
  for (const row of versions) {
    if (seen.has(row.version)) {
      throw new Error("Cloudflare returned duplicate rows for one script version; aggregate is ambiguous");
    }
    seen.add(row.version);
  }

  const requests = versions.reduce((total, row) => total + row.requests, 0);
  const errors = versions.reduce((total, row) => total + row.errors, 0);
  return {
    requests,
    errors,
    versions,
    // A median cannot be reconstructed from per-version medians. The current
    // Production deployment is single-version; fail closed if that changes.
    aggregate: versions.length === 1 ? versions[0] : null,
  };
}

async function queryWindow(window, options) {
  const response = await fetch(GRAPHQL_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + options.token,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query: buildAnalyticsQuery(options.isPreview),
      variables: {
        accountTag: options.accountTag,
        datetimeStart: window.from,
        datetimeEnd: window.to,
        scriptName: options.scriptName,
        expectedVersion: options.expectedVersion,
        ...(options.isPreview ? { previewSlug: options.previewSlug } : {}),
      },
    }),
    signal: AbortSignal.timeout(20000),
  });

  const payload = await response.json();
  if (!response.ok || (Array.isArray(payload.errors) && payload.errors.length)) {
    const detail = Array.isArray(payload.errors)
      ? String(payload.errors[0]?.message ?? "GraphQL error").slice(0, 240)
      : "HTTP " + response.status;
    throw new Error("Cloudflare Workers Analytics query failed: " + detail);
  }

  const account = payload.data?.viewer?.accounts?.[0];
  if (!account) throw new Error("Cloudflare Analytics returned no matching account");
  const rawRows = account.workersInvocationsAdaptive;
  const rows = selectExactVersionRows(rawRows, options.expectedVersion, options.isPreview ? options.previewSlug : null);
  if (rows.length === 0) {
    const versions = [...new Set((rawRows ?? []).map(row => row?.dimensions?.scriptVersion).filter(Boolean))];
    const slugs = [...new Set((rawRows ?? []).map(row => row?.dimensions?.previewSlug).filter(Boolean))];
    throw new Error("No Cloudflare Analytics rows for exact version " + options.expectedVersion + "; returned versions: " + versions.join(", ") + "; preview slugs: " + slugs.join(", "));
  }
  const summary = summarizeVersionRows(rows);
  const expectedVersion = options.expectedVersion || null;
  const expectedVersionMetrics = expectedVersion === null ? null : summary.versions.find(row => row.version === expectedVersion) ?? null;
  return {
    from: window.from,
    to: window.to,
    scriptName: options.scriptName,
    isPreview: Boolean(options.isPreview),
    previewSlug: options.previewSlug ?? rows[0]?.dimensions?.previewSlug ?? null,
    ...summary,
    expectedVersion,
    expectedVersionMetrics,
    expectedVersionMatch: expectedVersion === null ? null : expectedVersionMetrics !== null,
    singleVersionDeployment: summary.versions.length === 1,
    aggregateMedianBelow10Ms: summary.aggregate ? summary.aggregate.p50Ms < 10 : false,
  };
}

async function main() {
  const windows = parseObservationWindows(process.argv.slice(2));
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!token) throw new Error("CLOUDFLARE_API_TOKEN is required; no credential is printed");
  const previewSlug = process.env.EXPECTED_PREVIEW_SLUG || null;
  if (previewSlug && !/^[a-z0-9_-]{1,63}$/.test(previewSlug)) throw new Error('Invalid Preview slug');
  const isPreview = process.env.EXPECTED_PREVIEW === "1" || Boolean(previewSlug);
  const expectedVersion = process.env.EXPECTED_WORKER_VERSION || null;
  if (!expectedVersion) throw new Error('EXPECTED_WORKER_VERSION is required for exact-version Analytics');
  if (isPreview && !previewSlug) throw new Error('Preview Analytics requires EXPECTED_PREVIEW_SLUG');
  const options = {
    token,
    previewSlug,
    isPreview,
    accountTag: process.env.CLOUDFLARE_ACCOUNT_ID || DEFAULT_ACCOUNT_TAG,
    scriptName: process.env.CLOUDFLARE_WORKER_NAME || DEFAULT_SCRIPT_NAME,
    expectedVersion,
  };
  for (const window of windows) {
    const result = await queryWindow(window, options);
    console.log(JSON.stringify(result));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Cloudflare Analytics query failed");
    process.exitCode = 1;
  });
}
