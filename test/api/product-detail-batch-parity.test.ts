import { describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { loader } from "../../app/routes/product-detail";
import { getPublicProductAffiliateHrefs } from "../../server/services/public-product-affiliate";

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
    // Invalid, cross-market, inactive and competing mappings must retain
    // the exact original resolver semantics, including primary fallback.
    await db.batch([
      db.prepare("INSERT INTO agents(id,slug,name,is_active) VALUES (94101,'detail-qa-a','A',1),(94102,'detail-qa-b','B',1),(94103,'detail-qa-c','C',0),(94104,'detail-qa-d','D',1)"),
      db.prepare("INSERT INTO tracking_ids(id,agent_id,tag,marketplace,is_active,is_site_primary) VALUES(94101,94101,'bad tag','US',1,0),(94102,94102,'detail-valid-20','US',1,0),(94103,94103,'detail-inactive-20','US',1,0),(94104,94104,'detail-primary-20','US',1,1),(94105,94104,'detail-ca-20','CA',1,1)"),
      db.prepare("INSERT INTO agent_products(agent_id,product_id,tracking_id,is_active,show_on_homepage,homepage_rank) VALUES(94101,94101,94101,1,1,1),(94102,94101,94102,1,1,2),(94103,94101,94103,1,1,0),(94104,94101,94105,1,1,0),(94101,94105,94101,1,1,1)"),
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
      let detailBatches = 0, prepared = 0;
      const originalLinks = await getPublicProductAffiliateHrefs(db, [...matches, ...related.results] as Parameters<typeof getPublicProductAffiliateHrefs>[1]);
      const measuredDb = new Proxy(db, { get(target, prop) {
        if (prop === "batch") return async (statements: D1PreparedStatement[]) => { detailBatches++; const results = await target.batch<{id:number;review_content:string|null;product_images:string|null}>(statements); for (const row of results[0].results) { if (row.id !== selected.id) { expect(row.review_content).toBeNull(); expect(row.product_images).toBeNull(); } } return results; };
        if (prop === "prepare") return (sql: string) => { prepared++; return target.prepare(sql); };
        const value = Reflect.get(target, prop);
        return typeof value === "function" ? value.bind(target) : value;
      } });
      const result = await loader({request:new Request("https://dealsrky.com/deals/" + asin + (market === null ? "" : "?market=" + market)), params:{asin}, context:{cloudflare:{env:{...env,DB:measuredDb},ctx:{}}}} as Parameters<typeof loader>[0]);
      expect(result.product).toEqual(selected);
      expect(result.relatedProducts).toEqual(related.results);
      expect(detailBatches).toBe(1);
      expect(prepared).toBe(2);
      expect(result.amazonUrlsByMarketplace).toEqual(Object.fromEntries(matches.flatMap(p => originalLinks.has(p.id) ? [[p.marketplace, originalLinks.get(p.id)]] : [])));
      expect(result.relatedAmazonUrls).toEqual(Object.fromEntries((related.results as Array<{id:number}>).flatMap(p => originalLinks.has(p.id) ? [[p.id, originalLinks.get(p.id)]] : [])));
      expect(result.product).not.toHaveProperty("tracking_tag");
    }
    await expect(loader({request:new Request("https://dealsrky.com/deals/BATCHQA009"),params:{asin:"BATCHQA009"},context:{cloudflare:{env,ctx:{}}}} as Parameters<typeof loader>[0])).rejects.toMatchObject({status:404});
  });
});
