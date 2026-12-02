// Owner-local recovery rehearsal. Production is read-only; restore/migration/rollback
// execute only against a fresh disposable SQLite database. Never print source rows.
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, statSync, rmSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";

const database = "dealsrky-db";
const migrations = [
  "0034_public_render_scope_revision.sql",
  "0035_public_render_publication.sql",
  "0037_public_render_scalable_queue.sql",
  "0038_public_render_scan_checkpoint.sql",
  "0039_public_render_enrolled_scope_optimization.sql",
];
const rollback = "pilot/publication/rollback/remove-publication-schema.sql";
const sha = value => createHash("sha256").update(value).digest("hex");
const quote = value => '"' + value.replaceAll('"', '""') + '"';
const fail = message => { throw new Error(message); };
function runWrangler(args) {
  const result = spawnSync(resolve("node_modules/.bin/wrangler"), args, {
    encoding: "utf8", maxBuffer: 2 * 1024 * 1024, timeout: 300000,
    env: { ...process.env, CI: "1" },
  });
  if (result.status !== 0 || result.error) fail("Wrangler read-only recovery command failed; exit=" + result.status);
  return result.stdout;
}
function inventory(db) {
  const schema = db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all();
  const tables = schema.filter(row => row.type === "table").map(row => row.name);
  const hash = createHash("sha256");
  const counts = {};
  for (const table of tables) {
    const columns = db.prepare("PRAGMA table_info(" + quote(table) + ")").all();
    if (!columns.length) fail("Missing table columns");
    const order = columns.map(column => quote(column.name)).join(",");
    const query = db.prepare("SELECT * FROM " + quote(table) + " ORDER BY " + order);
    query.setReadBigInts(true);
    let count = 0;
    hash.update(JSON.stringify(table));
    for (const row of query.iterate()) {
      const encoded = JSON.stringify(row, (_, value) => typeof value === "bigint" ? { integer: String(value) } : value instanceof Uint8Array ? { bytes: Buffer.from(value).toString("base64") } : value);
      hash.update(encoded).update("\n");
      count++;
    }
    counts[table] = count;
  }
  return { schemaHash: sha(JSON.stringify(schema)), dataHash: hash.digest("hex"), tableCount: tables.length, objectCount: schema.length, counts };
}
function integrity(db) {
  const check = db.prepare("PRAGMA integrity_check").all();
  if (check.length !== 1 || Object.values(check[0])[0] !== "ok") fail("SQLite integrity check failed");
  const violations = db.prepare("PRAGMA foreign_key_check").all().length;
  return violations;
}
function apply(db, sql) {
  db.exec("BEGIN");
  try { db.exec(sql); db.exec("COMMIT"); }
  catch (error) { db.exec("ROLLBACK"); throw error; }
}
process.umask(0o077);
const root = resolve(".artifacts", "production-recovery");
mkdirSync(root, { recursive: true, mode: 0o700 });
chmodSync(root, 0o700);
const directory = mkdtempSync(join(root, "d1-"));
chmodSync(directory, 0o700);
const backup = join(directory, "production-export.sql");
const restore = join(directory, "disposable-restore.sqlite");
let db;
let phase = "bookmark";
try {
  const point = JSON.parse(runWrangler(["d1", "time-travel", "info", database, "--json"]));
  if (!point.bookmark) fail("Missing D1 recovery bookmark");
  phase = "export";
  runWrangler(["d1", "export", database, "--remote", "--output", backup]);
  chmodSync(backup, 0o600);
  const bytes = readFileSync(backup);
  if (!bytes.length) fail("Empty export");
  phase = "restore";
  db = new DatabaseSync(restore);
  db.exec("PRAGMA foreign_keys=OFF");
  db.exec(bytes.toString("utf8"));
  const original = inventory(db);
  const fkBefore = integrity(db);
  if (original.tableCount < 10 || !original.counts.products || !original.counts.agent_products) fail("Unexpected restored schema/catalog");
  if (Object.keys(original.counts).some(name => name.startsWith("public_render_"))) fail("Export already contains held publication schema");
  phase = "held-admission";
  const receipts = [];
  for (const file of migrations) {
    const sql = readFileSync("pilot/publication/migrations/" + file);
    apply(db, sql.toString("utf8"));
    receipts.push({ file, sha256: sha(sql) });
  }
  const admittedObjects = db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name LIKE 'public_render_%' OR name LIKE 'idx_public_render_%'").get().n;
  const scheduler = db.prepare("SELECT COUNT(*) AS n FROM public_render_scheduler_state WHERE id=1").get().n;
  if (admittedObjects < 10 || scheduler !== 1) fail("Incomplete held schema admission");
  phase = "rollback";
  const rollbackSql = readFileSync(rollback);
  apply(db, rollbackSql.toString("utf8"));
  apply(db, rollbackSql.toString("utf8"));
  const after = inventory(db);
  const fkAfter = integrity(db);
  if (original.schemaHash !== after.schemaHash || original.dataHash !== after.dataHash || fkBefore !== fkAfter) fail("Rollback changed source schema/data or FK state");
  const receipt = {
    pass: true, scope: "owner-local SQLite restored production export; no production writes",
    bookmarkBeforeExport: point.bookmark, backupPath: backup,
    backupBytes: statSync(backup).size, backupSha256: sha(bytes),
    schemaObjects: original.objectCount, tables: original.tableCount,
    sourceRows: Object.values(original.counts).reduce((a,b)=>a+b,0),
    catalogRows: original.counts.products, mappingRows: original.counts.agent_products,
    integrityCheck: "ok", foreignKeyViolationsBefore: fkBefore, foreignKeyViolationsAfter: fkAfter,
    admittedObjects, migrationReceipts: receipts, rollbackSha256: sha(rollbackSql),
    exactLogicalSourceSchemaAndDataPreserved: true, sourceSchemaSha256: original.schemaHash,
    sourceDataSha256: original.dataHash, rollbackRepeated: true,
    productionDatabaseMutated: false,
  };
  writeFileSync(join(directory, "receipt.json"), JSON.stringify(receipt,null,2)+"\n", {mode:0o600});
  console.log(JSON.stringify(receipt));
} catch {
  // SQL parser errors may contain source data: never emit them.
  console.error(JSON.stringify({pass:false, phase, exportRetained:backup, productionDatabaseMutated:false}));
  process.exitCode = 1;
} finally {
  db?.close();
  // Only this run's disposable restore, never remove the retained backup.
  rmSync(restore, {force:true});
  rmSync(restore+"-wal", {force:true});
  rmSync(restore+"-shm", {force:true});
}
