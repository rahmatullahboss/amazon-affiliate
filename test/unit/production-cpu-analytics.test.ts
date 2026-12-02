import { describe, expect, it } from "vitest";
import { buildAnalyticsQuery, parseObservationWindows, selectExactVersionRows, summarizeVersionRows } from "../../scripts/qa-production-cpu-analytics.mjs";

describe("production CPU analytics", () => {
  it("accepts multiple sorted, non-overlapping observation windows", () => {
    expect(parseObservationWindows([
      "2026-11-29T13:00:00Z", "2026-11-29T13:30:00Z",
      "2026-11-29T13:30:00Z", "2026-11-29T14:00:00Z",
    ])).toEqual([
      { from: "2026-11-29T13:00:00.000Z", to: "2026-11-29T13:30:00.000Z", fromMs: 1795957200000, toMs: 1795959000000 },
      { from: "2026-11-29T13:30:00.000Z", to: "2026-11-29T14:00:00.000Z", fromMs: 1795959000000, toMs: 1795960800000 },
    ]);
  });

  it("rejects overlapping, reversed, invalid, or single observation windows", () => {
    expect(() => parseObservationWindows(["2026-11-29T13:00:00Z", "2026-11-29T13:30:00Z"])).toThrow(/at least two/i);
    expect(() => parseObservationWindows([
      "2026-11-29T13:00:00Z", "2026-11-29T13:40:00Z",
      "2026-11-29T13:30:00Z", "2026-11-29T14:00:00Z",
    ])).toThrow(/overlap/i);
    expect(() => parseObservationWindows([
      "2026-11-29T13:30:00Z", "2026-11-29T13:00:00Z",
      "2026-11-29T14:00:00Z", "2026-11-29T14:30:00Z",
    ])).toThrow(/after/i);
    expect(() => parseObservationWindows([
      "not-a-date", "2026-11-29T13:30:00Z",
      "2026-11-29T14:00:00Z", "2026-11-29T14:30:00Z",
    ])).toThrow(/valid/i);
  });

  it("converts Cloudflare CPU quantiles from microseconds to milliseconds for one version", () => {
    expect(summarizeVersionRows([{
      dimensions: { scriptVersion: "e7a05c47-690a-43b9-b1b3-6e99843e0006" },
      sum: { requests: 120, errors: 0 },
      quantiles: { cpuTimeP50: 9500, cpuTimeP95: 42000, cpuTimeP99: 76000 },
    }])).toEqual({
      requests: 120,
      errors: 0,
      versions: [{
        version: "e7a05c47-690a-43b9-b1b3-6e99843e0006",
        requests: 120,
        errors: 0,
        p50Ms: 9.5,
        p95Ms: 42,
        p99Ms: 76,
      }],
      aggregate: {
        version: "e7a05c47-690a-43b9-b1b3-6e99843e0006",
        requests: 120,
        errors: 0,
        p50Ms: 9.5,
        p95Ms: 42,
        p99Ms: 76,
      },
    });
  });

  it("does not invent an aggregate median across multiple versions", () => {
    const result = summarizeVersionRows([
      { dimensions: { scriptVersion: "v1" }, sum: { requests: 100, errors: 0 }, quantiles: { cpuTimeP50: 8000, cpuTimeP95: 20000, cpuTimeP99: 30000 } },
      { dimensions: { scriptVersion: "v2" }, sum: { requests: 20, errors: 1 }, quantiles: { cpuTimeP50: 12000, cpuTimeP95: 50000, cpuTimeP99: 90000 } },
    ]);
    expect(result.requests).toBe(120);
    expect(result.errors).toBe(1);
    expect(result.aggregate).toBeNull();
    expect(result.versions).toHaveLength(2);
  });

  it("fails closed on missing rows, version identity, counts, or quantiles", () => {
    expect(() => summarizeVersionRows([])).toThrow(/no rows/i);
    expect(() => summarizeVersionRows([{
      sum: { requests: 10, errors: 0 },
      quantiles: { cpuTimeP50: 9000, cpuTimeP95: 20000, cpuTimeP99: 30000 },
    }])).toThrow(/version/i);
    expect(() => summarizeVersionRows([{
      dimensions: { scriptVersion: "v1" },
      sum: { requests: 0, errors: 0 },
      quantiles: { cpuTimeP50: 9000, cpuTimeP95: 20000, cpuTimeP99: 30000 },
    }])).toThrow(/positive request/i);
    expect(() => summarizeVersionRows([{
      dimensions: { scriptVersion: "v1" },
      sum: { requests: 10, errors: 0 },
      quantiles: { cpuTimeP50: 9000, cpuTimeP95: null, cpuTimeP99: 30000 },
    }])).toThrow(/quantile/i);
  });

  it("filters Analytics rows to the exact deployed version and Preview slug", () => {
    const rows = [
      { dimensions: { scriptVersion: "candidate", previewSlug: "cpu-r3" }, sum: { requests: 250, errors: 0 }, quantiles: { cpuTimeP50: 8400, cpuTimeP95: 19000, cpuTimeP99: 32000 } },
      { dimensions: { scriptVersion: "other", previewSlug: "cpu-r3" }, sum: { requests: 100, errors: 0 }, quantiles: { cpuTimeP50: 3000, cpuTimeP95: 5000, cpuTimeP99: 8000 } },
      { dimensions: { scriptVersion: "candidate", previewSlug: "old-preview" }, sum: { requests: 75, errors: 0 }, quantiles: { cpuTimeP50: 2000, cpuTimeP95: 4000, cpuTimeP99: 6000 } },
    ];
    const selected = selectExactVersionRows(rows, "candidate", "cpu-r3");
    expect(selected).toHaveLength(1);
    expect(summarizeVersionRows(selected).aggregate?.p50Ms).toBe(8.4);
    expect(selectExactVersionRows(rows, "candidate")).toHaveLength(2);
    expect(selectExactVersionRows(rows, "missing")).toEqual([]);
  });

  it("filters both Production and Preview Analytics queries to the exact Worker version", () => {
    const production = buildAnalyticsQuery(false);
    expect(production).toMatch(/isPreview:\s*0/);
    expect(production).toMatch(/scriptVersion:\s*\$expectedVersion/);
    const preview = buildAnalyticsQuery(true);
    expect(preview).toMatch(/isPreview:\s*1/);
    expect(preview).toMatch(/previewSlug:\s*\$previewSlug/);
    expect(preview).toMatch(/scriptVersion:\s*\$expectedVersion/);
  });
});
