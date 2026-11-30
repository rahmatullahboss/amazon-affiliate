import { describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { loader } from "../../app/routes/product-detail";

describe("batched public product detail", () => {
  it("preserves marketplace selection, exact category whitespace semantics, visibility and related ordering with one detail batch", async () => {
    const db = env.DB;
    const rows = [
      [94101, "BATCHQA001", "US", "Batch A", "2026-01-01", 1, "active", 0],
      [94102, "BATCHQA001", "CA", "Batch B", "2026-01-02", 1, "active", 0],
      [94103, "BATCHQA002", "US", "\u00a0\t\ufeff", "2026-01-03", 1, "active", 0],
      [94104, "BATCHQA003", "US", null, "2026-01-04", 1, "active", 0],
      [94105, "BATCHQA004", "US", "Batch A", "2026-01-05", 1, "active", 0],
      [94106, "BATCHQA005", "US", "Batch A", "2026-01-05", 1, "active", 0],
      [94107, "BATCHQA006", "CA", "Batch B", "2026-01-06", 1, "active", 0],
      [94108, "BATCHQA007", "CA", "Batch B", "2026-01-07", 0, "active", 0],
      [94109, "BATCHQA008", "CA", "Batch B", "2026-01-08", 1, "rejected", 0],
      [94110, "BATCHQA009", "CA", "Batch B", "2026-01-09", 1, "active", 1],
      [94111, "BATCHQA010", "US", " Batch A ", "2026-01-10", 1, "active", 0],
    ] as const;
    await db.batch(rows.map(([id, asin, market, category, created, active, status, adult]) =>
      db.prepare("INSERT INTO products(id,asin,title,image_url,marketplace,category,created_at,is_active,status,is_adult) VALUES(?,?,?,'/favicon.svg',?,?,?,?,?,?)")
        .bind(id, asin, "Fixture " + id, market, category, created, active, status, adult)));
    const editorial = "Long market-specific editorial ".repeat(500);
    await db.batch([
      db.prepare("UPDATE products SET review_content=?, product_images=? WHERE id=94101").bind(editorial+"US", '["/us-gallery.webp"]'),
      db.prepare("UPDATE products SET review_content=?, product_images=? WHERE id=94102").bind(editorial+"CA", '["/ca-gallery.webp"]'),
    ]);
    const visibility = "is_active=1 AND status='active' AND is_adult=0";
    for (const [asin, market] of [
      ["BATCHQA001", "US"], ["BATCHQA001", "ca"], ["BATCHQA001", "UK"],
      ["BATCHQA001", null], ["BATCHQA002", null], ["BATCHQA003", null],
      ["BATCHQA010", null],
    ] as const) {
      const { results: matches } = await db.prepare(`SELECT id,asin,title,image_url,category,marketplace,review_content,product_images FROM products WHERE asin=? AND ${visibility} ORDER BY created_at DESC,id DESC`).bind(asin).all<{id:number;marketplace:string;category:string|null}>();
      const selected = matches.find(p => p.marketplace === market?.toUpperCase()) ?? matches[0];
      const related = selected.category?.trim()
        ? await db.prepare(`SELECT id,asin,title,image_url,category,marketplace FROM products WHERE category=? AND asin!=? AND ${visibility} ORDER BY created_at DESC LIMIT 12`).bind(selected.category, asin).all()
        : await db.prepare(`SELECT id,asin,title,image_url,category,marketplace FROM products WHERE asin!=? AND ${visibility} ORDER BY created_at DESC LIMIT 12`).bind(asin).all();
      let detailBatches = 0;
      const measuredDb = new Proxy(db, { get(target, prop) {
        if (prop === "batch") return async (statements: D1PreparedStatement[]) => { detailBatches++; const results = await target.batch<{id:number;review_content:string|null;product_images:string|null}>(statements); for (const row of results[0].results) { if (row.id !== selected.id) { expect(row.review_content).toBeNull(); expect(row.product_images).toBeNull(); } } return results; };
        const value = Reflect.get(target, prop);
        return typeof value === "function" ? value.bind(target) : value;
      } });
      const result = await loader({request:new Request("https://dealsrky.com/deals/" + asin + (market === null ? "" : "?market=" + market)), params:{asin}, context:{cloudflare:{env:{...env,DB:measuredDb},ctx:{}}}} as Parameters<typeof loader>[0]);
      expect(result.product).toEqual(selected);
      expect(result.relatedProducts).toEqual(related.results);
      expect(detailBatches).toBe(1);
    }
    await expect(loader({request:new Request("https://dealsrky.com/deals/BATCHQA009"),params:{asin:"BATCHQA009"},context:{cloudflare:{env,ctx:{}}}} as Parameters<typeof loader>[0])).rejects.toMatchObject({status:404});
  });
});
