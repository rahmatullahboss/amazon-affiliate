// Seed representative, synthetic product payloads only in the dedicated Preview D1.
// Requires --apply and validates both the exact database name and immutable ID.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
const CONFIG_PATH = resolve("wrangler.cpu-preview.json");
const FIXTURE_PATH = resolve("scripts/fixtures/preview-realistic-catalog-20261201.sql");
const RECEIPT_PATH = resolve(".artifacts/preview-cpu/realistic-catalog-20261201.json");
const EXPECTED_DB = "dealsrky-cpu-preview-20261130";
const EXPECTED_DB_ID = "3f2a7b3b-d67f-4885-8ade-b42040abdc50";
const EXPECTED_BUCKET = "dealsrky-cpu-preview-snapshots-20261130";
if (!process.argv.includes("--apply")) throw new Error("Refusing to write Preview D1 without explicit --apply");
if (existsSync(RECEIPT_PATH)) throw new Error("Refusing to overwrite an existing Preview seed receipt");
const config = JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
const db = (config.d1_databases ?? []).find(item => item.binding === "DB");
const bucket = (config.r2_buckets ?? []).find(item => item.binding === "PUBLICATION_SNAPSHOTS");
if (config.vars?.ENVIRONMENT !== "preview" || db?.database_name !== EXPECTED_DB || db?.database_id !== EXPECTED_DB_ID ||
    bucket?.bucket_name !== EXPECTED_BUCKET || config.d1_databases?.length !== 1) {
  throw new Error("Preview-only binding guard failed; no D1 write was attempted");
}
const sql = readFileSync(FIXTURE_PATH, "utf8");
if (!sql.includes("Synthetic Preview") || /dealsrky-db|hms-prod|customer_export|private_customer|raw_email/i.test(sql)) {
  throw new Error("Synthetic-only fixture validation failed");
}
function parseLastJson(output) {
  const text = output.trim();
  const startCandidates = [text.lastIndexOf("\n["), text.lastIndexOf("\n{")].filter(index => index >= 0);
  const start = startCandidates.length ? Math.max(...startCandidates) + 1 : Math.min(...["[","{"].map(char => {
    const index = text.indexOf(char);
    return index < 0 ? Number.POSITIVE_INFINITY : index;
  }));
  if (!Number.isFinite(start)) throw new Error("Wrangler did not return JSON");
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index++) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{" || char === "[") depth++;
    else if (char === "}" || char === "]") {
      depth--;
      if (depth === 0) return JSON.parse(text.slice(start, index + 1));
    }
  }
  throw new Error("Wrangler JSON payload was incomplete");
}
const run = (args) => {
  const result = spawnSync("npm", ["exec", "--offline", "--", "wrangler", "d1", "execute", EXPECTED_DB,
    "--remote", "--yes", "--config", CONFIG_PATH, ...args], {
      encoding: "utf8", maxBuffer: 16 * 1024 * 1024
    });
  if (result.error || result.status !== 0) throw new Error("Preview D1 operation failed: " + (result.stderr || result.error?.message || result.status));
  return parseLastJson(result.stdout);
};
const appliedResult = run(["--file", FIXTURE_PATH, "--json"]);
const applied = Array.isArray(appliedResult) ? appliedResult : [appliedResult];
if (!applied.length || applied.some(item => item.success !== true)) throw new Error("Preview D1 seed did not return successful statement receipts");
const query = [
  "SELECT COUNT(*) AS products,AVG(length(title)) AS avg_title_chars,MAX(length(title)) AS max_title_chars,AVG(length(review_content)) AS avg_review_chars,MAX(length(review_content)) AS max_review_chars,COUNT(description) AS description_rows,AVG(length(description)) AS avg_description_chars,MAX(length(description)) AS max_description_chars,AVG(length(product_images)) AS avg_gallery_chars,MAX(length(product_images)) AS max_gallery_chars FROM products",
  "SELECT marketplace,COUNT(*) AS products FROM products GROUP BY marketplace ORDER BY marketplace",
  "SELECT COUNT(*) AS mapping_rows,COUNT(DISTINCT product_id) AS mapped_products,SUM(is_active=1) AS active_rows,SUM(is_active=0) AS inactive_rows FROM agent_products",
  "SELECT t.marketplace,COUNT(*) AS active_tags,COUNT(DISTINCT t.agent_id) AS active_agents,SUM(t.is_site_primary) AS site_primary_tags FROM tracking_ids t JOIN agents a ON a.id=t.agent_id AND a.is_active=1 WHERE t.is_active=1 GROUP BY t.marketplace ORDER BY t.marketplace",
  "SELECT COUNT(*) AS total_agents,SUM(is_active=1) AS active_agents,(SELECT COUNT(DISTINCT t.agent_id) FROM tracking_ids t JOIN agents a ON a.id=t.agent_id AND a.is_active=1 WHERE t.is_active=1) AS active_tag_agents FROM agents",
  "SELECT COUNT(*) AS mapped_synthetic FROM products p JOIN agent_products ap ON ap.product_id=p.id AND ap.is_active=1 WHERE p.asin GLOB 'P[0-9]*' AND p.marketplace='US'"
].join("; ");
const verified = run(["--command", query, "--json"]);
if (!Array.isArray(verified) || verified.length !== 6 || verified.some(item => item.success !== true)) throw new Error("Preview D1 aggregate verification failed");
const product = verified[0].results?.[0];
const markets = Object.fromEntries((verified[1].results ?? []).map(row => [row.marketplace, row.products]));
const mapping = verified[2].results?.[0];
const tags = Object.fromEntries((verified[3].results ?? []).map(row => [row.marketplace, {active:row.active_tags,activeAgents:row.active_agents,sitePrimary:row.site_primary_tags}]));
const agents = verified[4].results?.[0];
const synthetic = verified[5].results?.[0]?.mapped_synthetic;
const checks = {
  products: product?.products === 5154,
  titleShape: product?.avg_title_chars >= 124 && product?.avg_title_chars <= 130 && product?.max_title_chars === 346,
  reviewShape: product?.avg_review_chars >= 890 && product?.avg_review_chars <= 900 && product?.max_review_chars === 1092,
  descriptionShape: product?.description_rows >= 4200 && product?.description_rows <= 4300 && product?.avg_description_chars >= 650 && product?.avg_description_chars <= 680 && product?.max_description_chars === 2000,
  galleryShape: product?.avg_gallery_chars >= 480 && product?.avg_gallery_chars <= 510 && product?.max_gallery_chars >= 900,
  marketplaceMix: JSON.stringify(markets) === JSON.stringify({CA:180,DE:583,ES:128,FR:97,IT:53,UK:287,US:3826}),
  mappingShape: mapping?.mapping_rows === 5203 && mapping?.mapped_products === 5154 && mapping?.active_rows === 5108 && mapping?.inactive_rows === 95,
  trackingShape: JSON.stringify(tags) === JSON.stringify({CA:{active:2,activeAgents:2,sitePrimary:0},DE:{active:2,activeAgents:2,sitePrimary:0},ES:{active:2,activeAgents:2,sitePrimary:0},FR:{active:2,activeAgents:2,sitePrimary:0},IT:{active:2,activeAgents:2,sitePrimary:0},UK:{active:2,activeAgents:2,sitePrimary:0},US:{active:3,activeAgents:3,sitePrimary:0}}),
  agentsShape: agents?.total_agents === 15 && agents?.active_agents === 9 && agents?.active_tag_agents === 9,
  syntheticAffiliateCoverage: synthetic === 100
};
const report = {
  environment: "isolated-preview-only",
  database: EXPECTED_DB,
  databaseId: EXPECTED_DB_ID,
  fixtureSha256: createHash("sha256").update(sql).digest("hex"),
  appliedStatements: applied.length,
  product, markets, mapping, tags, agents, syntheticAffiliateCoverage: synthetic,
  checks,
  pass: Object.values(checks).every(Boolean)
};
if (!report.pass) throw new Error("Preview seed completed but representative data parity checks failed: " + JSON.stringify(report));
mkdirSync(resolve(".artifacts/preview-cpu"), {recursive:true});
writeFileSync(RECEIPT_PATH, JSON.stringify(report,null,2)+"\n", {mode:0o600,flag:"wx"});
process.stdout.write(JSON.stringify(report,null,2)+"\n");
