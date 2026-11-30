import { PUBLIC_AFFILIATE_TAG_SQL, VALID_PROJECTED_TAG } from "./public-product-affiliate";

export interface HomepageFeedRow {
  id: number;
  asin: string;
  title: string;
  image_url: string;
  category: string | null;
  marketplace: string | null;
  created_at: string;
  agent_slug: string | null;
  agent_name: string | null;
  tracking_tag: string | null;
  resolved_tracking_tag?: string | null;
  show_on_homepage: number;
  source_type: "mapping" | "fallback";
}

// Expose the mandatory mapping read for the homepage metadata batch.
export function prepareHomepageMappingRows(
  db: D1Database,
  marketplace: string,
  limit: number,
  includeAffiliate = false
): D1PreparedStatement {
  return db.prepare(
      `SELECT
         p.id,
         p.asin,
         COALESCE(ap.custom_title, p.title) as title,
         p.image_url,
         p.category,
         p.marketplace,
         ap.created_at,
         a.slug as agent_slug,
         a.name as agent_name,
         t.tag as tracking_tag,
         ap.show_on_homepage,
         'mapping' as source_type
         ${includeAffiliate ? ", CASE WHEN " + VALID_PROJECTED_TAG + " THEN NULL ELSE " + PUBLIC_AFFILIATE_TAG_SQL + " END AS resolved_tracking_tag" : ""}
       FROM agent_products ap INDEXED BY idx_agent_products_homepage_rank
       JOIN products p ON p.id = ap.product_id
       JOIN agents a ON a.id = ap.agent_id
       JOIN tracking_ids t ON t.id = ap.tracking_id
       WHERE ap.is_active = 1
         AND ap.show_on_homepage = 1
         AND p.is_active = 1
         AND p.status = 'active'
         AND p.is_adult = 0
         AND a.is_active = 1
         AND t.is_active = 1
         AND t.marketplace = ?
         AND p.marketplace = ?
       ORDER BY COALESCE(ap.homepage_rank, 999999) ASC, ap.created_at DESC
       LIMIT ?`
    )
    .bind(marketplace, marketplace, limit);
}

export async function getHomepageFallbackRows(
  db: D1Database,
  marketplace: string,
  limit: number,
  includeAffiliate = false
): Promise<HomepageFeedRow[]> {
  const fallbackResults = await db
    .prepare(
      `SELECT
         p.id,
         p.asin,
         p.title,
         p.image_url,
         p.category,
         p.marketplace,
         p.created_at,
         NULL as agent_slug,
         NULL as agent_name,
         NULL as tracking_tag,
         0 as show_on_homepage,
         'fallback' as source_type
         ${includeAffiliate ? ", " + PUBLIC_AFFILIATE_TAG_SQL + " AS resolved_tracking_tag" : ""}
       FROM products p
       WHERE p.is_active = 1
         AND p.status = 'active'
         AND p.is_adult = 0
         AND p.marketplace = ?
       ORDER BY p.created_at DESC
       LIMIT ?`
    )
    .bind(marketplace, limit)
    .all<HomepageFeedRow>();

  return fallbackResults.results ?? [];
}

export async function getHomepageFeedRows(
  db: D1Database,
  marketplace: string,
  limit: number,
  includeAffiliate = false
): Promise<HomepageFeedRow[]> {
  const { results } = await prepareHomepageMappingRows(db, marketplace, limit, includeAffiliate).all<HomepageFeedRow>();
  return results.length ? results : getHomepageFallbackRows(db, marketplace, limit, includeAffiliate);
}
