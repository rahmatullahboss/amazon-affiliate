import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAnalyticsQuery, selectExactVersionRows, summarizeVersionRows } from "./qa-production-cpu-analytics.mjs";

const row = (version, slug, requests) => ({
  dimensions: { scriptVersion: version, previewSlug: slug },
  sum: { requests, errors: 0 },
  quantiles: { cpuTimeP50: 8400, cpuTimeP95: 19000, cpuTimeP99: 32000 },
});

test("Preview Analytics rows are selected by exact Worker version and optional previewSlug", () => {
  const rows = [row("candidate-r3", "cpu-20261201-r3", 250), row("old-preview", "cpu-20261130", 100)];
  const selected = selectExactVersionRows(rows, "candidate-r3");
  assert.equal(selected.length, 1);
  assert.equal(selected[0].dimensions.scriptVersion, "candidate-r3");
  assert.equal(summarizeVersionRows(selected).aggregate.p50Ms, 8.4);
  assert.equal(selectExactVersionRows(rows, "candidate-r3", "cpu-20261201-r3").length, 1);
  assert.equal(selectExactVersionRows(rows, "candidate-r3", "missing-preview").length, 0);
});

test("a missing exact Preview version fails closed instead of mixing other Preview deployments", () => {
  const rows = [row("candidate-r3", "cpu-20261201-r3", 250), row("old-preview", "cpu-20261130", 100)];
  assert.equal(selectExactVersionRows(rows, "missing-version").length, 0);
  assert.throws(() => summarizeVersionRows(selectExactVersionRows(rows, "missing-version")), /No rows returned/);
});

test("duplicate rows for one exact Preview version fail closed", () => {
  const rows = [row("candidate-r3", "cpu-20261201-r3", 250), row("candidate-r3", "other-slug", 10)];
  assert.throws(() => summarizeVersionRows(selectExactVersionRows(rows, "candidate-r3")), /duplicate rows/);
});

test("both Production and Preview Analytics queries filter to the exact Worker version", () => {
  const production = buildAnalyticsQuery(false);
  assert.match(production, /isPreview:\s*0/);
  assert.match(production, /scriptVersion:\s*\$expectedVersion/);
  const preview = buildAnalyticsQuery(true);
  assert.match(preview, /isPreview:\s*1/);
  assert.match(preview, /previewSlug:\s*\$previewSlug/);
  assert.match(preview, /scriptVersion:\s*\$expectedVersion/);
});
