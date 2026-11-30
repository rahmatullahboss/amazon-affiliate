import type { Route } from "./+types/home";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ShareButtons } from "../components/ShareButtons";
import { ProductCard } from "../components/home/ProductCard";
import { AdBanner } from "../components/AdBanner";
import { BlogCard } from "../components/blog/BlogCard";
import {
  filterBlogPostsForMarketplace,
  orderBlogPostsForMarketplace,
} from "../utils/blog-personalization";
import {
  buildSeoMeta,
  toSiteBrandingMeta,
} from "../utils/seo";
import {
  resolveMarketplaceContext,
  type MarketplaceSelectionSource,
  type PublicMarketplace,
} from "../utils/marketplace";
import { PUBLIC_BLOG_CARD_COLUMNS, toPublicBlogCard, type PublicBlogCardRow } from "../../server/services/public-blog-card";
import { createAmazonAffiliateHref, getPublicProductAffiliateHrefs } from "../../server/services/public-product-affiliate";
import { getHomepageFeedRows } from "../../server/services/homepage-feed";
import { prepareAllProductRows, getLatestCollectionResult, prepareCollectionRows, LATEST_UNAVAILABLE_MESSAGE, type CollectionProductRow } from "../../server/services/collection-feed";
import {
  buildComparisonGroups,
  buildHomepageProductRows,
  getHomepageKeywordLabel,
} from "../utils/homepage";
import type { BlogCardSummary } from "../utils/blog";

export const HOMEPAGE_CONTENT_GRID_CLASS = "grid min-w-0 grid-cols-[minmax(0,1fr)] gap-8 xl:grid-cols-[minmax(0,1fr)_320px]";

interface ProductRow {
  id: number;
  asin: string;
  title: string;
  image_url: string;
  category: string | null;
  marketplace: string | null;
  public_href: string;
  direct_amazon_url: string | null;
}

interface HomeLoaderData {
  comparisonGroups: { category: string; products: ProductRow[] }[];
  allProducts: ProductRow[];
  posts: BlogCardSummary[];
  comparisonPosts: BlogCardSummary[];
  trendingProducts: ProductRow[];
  topProducts: ProductRow[];
  latestProducts: ProductRow[];
  latestAvailable: boolean;
  selectedMarketplace: PublicMarketplace;
  selectionSource: MarketplaceSelectionSource;
  detectedMarketplace: PublicMarketplace | null;
  siteBranding: {
    og_site_name: string;
    og_description: string;
    og_image_url: string;
  } | null;
}

function buildHomepageProductPath(
  agentSlug: string | null,
  marketplace: string | null,
  asin: string
): string {
  if (!agentSlug || !marketplace) {
    return `/deals/${asin}`;
  }

  return `/${agentSlug}/${marketplace.toLowerCase()}/${asin}`;
}

export function meta({ data }: Route.MetaArgs) {
  const branding = toSiteBrandingMeta(
    (data as HomeLoaderData | undefined)?.siteBranding ?? undefined
  );

  return buildSeoMeta({
    title: branding.ogSiteName,
    description: branding.ogDescription,
    path: "/",
    imageUrl: branding.ogImageUrl,
  });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const env = context.cloudflare.env;
  const url = new URL(request.url);
  const marketplaceContext = resolveMarketplaceContext({
    searchParams: url.searchParams,
    cookieHeader: request.headers.get("cookie"),
    countryHeader: request.headers.get("cf-ipcountry"),
  });
  const selectedMarketplace = marketplaceContext.marketplace;

  // Batch mandatory metadata and collection previews without mixing in the optional
  // provenance query, whose missing-table behavior must remain independent.
  const metadata = env.DB.batch([
    env.DB.prepare(
      `SELECT ${PUBLIC_BLOG_CARD_COLUMNS}
       FROM blog_posts
       WHERE is_deleted = 0 AND status = 'published'
       ORDER BY is_featured DESC, published_at DESC, updated_at DESC
       LIMIT 7`
    ),
    env.DB.prepare(
      `SELECT ${PUBLIC_BLOG_CARD_COLUMNS} FROM blog_posts
       WHERE is_deleted = 0 AND status = 'published'
         AND generation_topic = 'automated_comparison' AND generation_marketplace = ?
       ORDER BY published_at DESC, id DESC LIMIT 2`
    ).bind(selectedMarketplace),
    env.DB.prepare(
      `SELECT og_site_name, og_description, og_image_url
       FROM site_branding_settings
       WHERE id = 1
       LIMIT 1`
    ),
    prepareAllProductRows(env.DB, selectedMarketplace, 6),
    prepareCollectionRows(env.DB, selectedMarketplace, "top-10", 6),
  ]);
  const [productsResult, metadataResults, { rows: latestRows, available: latestAvailable }] = await Promise.all([
    getHomepageFeedRows(env.DB, selectedMarketplace, 30),
    metadata,
    getLatestCollectionResult(env.DB, selectedMarketplace, 6),
  ]);
  const allRows = (metadataResults[3] as D1Result<CollectionProductRow>).results ?? [];
  const topRows = (metadataResults[4] as D1Result<CollectionProductRow>).results ?? [];
  const postsResult = metadataResults[0] as D1Result<PublicBlogCardRow>;
  const comparisonResult = metadataResults[1] as D1Result<PublicBlogCardRow>;
  const siteBranding = (metadataResults[2]?.results?.[0] ?? null) as HomeLoaderData["siteBranding"];

  const posts = orderBlogPostsForMarketplace(
    filterBlogPostsForMarketplace(postsResult.results ?? [], selectedMarketplace),
    selectedMarketplace
  ).map(row => toPublicBlogCard(env, row));

  // Preserve the existing first-30 comparison selection. The other feed rows
  // are not rendered anywhere; avoid resolving or serializing those products.
  const comparisonGroups = buildComparisonGroups(productsResult.slice(0, 30));
  const comparisonProducts = comparisonGroups.flatMap(group => group.products);
  const visibleTopRows = topRows.slice(0, 6);
  // Comparison rows already carry the approved mapping selected by the
  // homepage feed. Only resolve fallback links for those without a valid
  // direct URL; collection rows still need their independent resolver.
  const comparisonDirectHrefs = new Map(comparisonProducts.map(product => [
    product, createAmazonAffiliateHref(product.asin, product.marketplace, product.tracking_tag),
  ]));
  const productAffiliateHrefs = await getPublicProductAffiliateHrefs(
    env.DB, [
      ...comparisonProducts.filter(product => !comparisonDirectHrefs.get(product)),
      ...allRows, ...visibleTopRows, ...latestRows,
    ]
  );

  function toPublicCollectionRows(rows: CollectionProductRow[]): ProductRow[] {
    return rows.map((row) => ({
      id: row.id, asin: row.asin, title: row.title, image_url: row.image_url,
      category: row.category, marketplace: row.marketplace,
      public_href: `/deals/${row.asin}`,
      direct_amazon_url: productAffiliateHrefs.get(row.id) ?? null,
    }));
  }

  // Both sections intentionally use the same six ranked rows. Share their
  // immutable loader objects so React Router can serialize references once.
  const rankedProducts = toPublicCollectionRows(visibleTopRows);
  return {
    allProducts: toPublicCollectionRows(allRows),
    trendingProducts: rankedProducts,
    topProducts: rankedProducts,
    latestProducts: toPublicCollectionRows(latestRows),
    latestAvailable,
    comparisonGroups: comparisonGroups.map(group => ({
      category: group.category,
      products: group.products.map(product => ({
        id: product.id, asin: product.asin, title: product.title, image_url: product.image_url,
        category: product.category, marketplace: product.marketplace,
        public_href: product.agent_slug
          ? buildHomepageProductPath(product.agent_slug, product.marketplace, product.asin)
          : `/deals/${product.asin}`,
        direct_amazon_url: comparisonDirectHrefs.get(product) ?? productAffiliateHrefs.get(product.id) ?? null,
      })),
    })),
    posts,
    comparisonPosts: (comparisonResult.results || []).map((row) => toPublicBlogCard(env, row)),
    selectedMarketplace,
    selectionSource: marketplaceContext.source,
    detectedMarketplace: marketplaceContext.detectedMarketplace,
    siteBranding,
  } satisfies HomeLoaderData;
}

const editorialHighlights = [
  {
    title: "Curated Expert Picks",
    description:
      "Every product we feature is hand-selected and reviewed for fit, quality, and buying context before it appears in our catalog.",
  },
  {
    title: "Transparent Shopping",
    description:
      "Clear specifications, direct retailer handoff, and visible affiliate disclosures help you understand exactly how each page works.",
  },
  {
    title: "Retailer Checkout Clarity",
    description: "When you find a product you like, the final retailer page shows live pricing, shipping, and checkout details.",
  },
];

const marketplaceLabels = ["US", "CA", "UK", "DE", "IT", "FR", "ES"];

const quickAccessLinks = [
  { label: "Trending Deals", to: "/collections/trending" },
  { label: "Latest Deals", to: "/collections/latest" },
  { label: "Top 10 Deals", to: "/collections/top-10" },
  { label: "Featured", to: "/collections/featured" },
];

const HOMEPAGE_GUIDE_SKIP_KEY = "homepage-guide-skipped";

function getMarketplaceStatusCopy(
  source: MarketplaceSelectionSource,
  selectedMarketplace: PublicMarketplace,
  detectedMarketplace: PublicMarketplace | null
) {
  if (source === "query") {
    return `Showing ${selectedMarketplace} because you selected it on this page.`;
  }

  if (source === "cookie") {
    return `Showing ${selectedMarketplace} from your last saved marketplace choice.`;
  }

  if (source === "geo" && detectedMarketplace) {
    return `We detected ${detectedMarketplace} from your location and selected it automatically.`;
  }

  return `Showing ${selectedMarketplace} as the default marketplace for this visit.`;
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const { comparisonGroups, allProducts, posts, comparisonPosts, selectedMarketplace, selectionSource, detectedMarketplace, trendingProducts, topProducts, latestProducts, latestAvailable } =
    loaderData as HomeLoaderData;
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [isGuideSkipped, setIsGuideSkipped] = useState(false);
  const featuredPost = posts[0] ?? null;
  const supportingPosts = posts.slice(1, 4);
  const productRows = buildHomepageProductRows({
    allProducts,
    trendingProducts,
    latestProducts,
    topProducts,
    marketplace: selectedMarketplace,
  });
  const statusCopy = getMarketplaceStatusCopy(
    selectionSource,
    selectedMarketplace,
    detectedMarketplace
  );

  useEffect(() => {
    const skipped = window.localStorage.getItem(HOMEPAGE_GUIDE_SKIP_KEY) === "1";
    setIsGuideSkipped(skipped);
  }, []);

  function handleGuideSkip() {
    window.localStorage.setItem(HOMEPAGE_GUIDE_SKIP_KEY, "1");
    setIsGuideSkipped(true);
    setIsGuideOpen(false);
  }

  function handleGuideOpen() {
    setIsGuideOpen(true);
  }

  return (
    <div className="min-h-screen bg-[linear-gradient(180deg,#f6f8f8_0%,#ffffff_34%,#f4f6f6_100%)]">
      <section className="border-b border-gray-200 bg-white px-3 py-4 sm:px-6 sm:py-6">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-black text-gray-950 sm:text-3xl">Fresh product picks and comparisons</h1>
              <p className="mt-1 text-xs text-gray-600 sm:text-sm">Explore genuine product details and check current prices on Amazon.</p>
            </div>
            <Link to="/blog" className="rounded-full border border-gray-200 px-3 py-2 text-xs font-bold text-primary hover:border-primary">Buying guides</Link>
          </div>
          <nav aria-label="Choose country" className="mt-4 flex items-center gap-2 overflow-x-auto whitespace-nowrap border-t border-gray-100 pt-3">
            <span className="mr-1 text-xs font-bold text-gray-500">Country</span>
            {marketplaceLabels.map((market) => (
              <Link key={market} to={`/?market=${market}`}
                className={`rounded-full px-3 py-1.5 text-xs font-bold ${market === selectedMarketplace ? "bg-primary text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}
              >{market}</Link>
            ))}
          </nav>
          <nav aria-label="Explore collections" className="mt-3 flex gap-2 overflow-x-auto whitespace-nowrap pb-1">
            {quickAccessLinks.map((link) => (
              <Link key={link.label} to={`${link.to}?market=${selectedMarketplace}`} className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:border-primary hover:text-primary">{link.label}</Link>
            ))}
          </nav>
        </div>
      </section>
      <AdBanner placement="home-after-categories" />

      <section className="mx-auto max-w-7xl px-4 pb-14 lg:px-6">
        <div className={HOMEPAGE_CONTENT_GRID_CLASS}>
          <div className="min-w-0">
            <div className="mt-8 min-w-0 space-y-8">
              {productRows.map((row, rowIndex) => (
                <div key={row.key}>
                <section aria-labelledby={`home-row-${row.key}`}>
                  <div className="flex items-center justify-between gap-3 border-b border-gray-200 pb-3">
                    <div className="min-w-0">
                      <h2 id={`home-row-${row.key}`} className="text-xl font-black text-gray-950 sm:text-2xl">
                        {row.title}
                      </h2>
                      <p className="mt-1 text-xs text-gray-600 sm:text-sm">{row.description}</p>
                    </div>
                    <Link
                      to={row.seeAllHref}
                      className="shrink-0 rounded-lg border border-primary/30 px-3 py-2 text-xs font-bold text-primary hover:bg-primary/5 sm:text-sm"
                      aria-label={`See all ${row.title}`}
                    >
                      See all
                    </Link>
                  </div>
                  {row.products.length > 0 ? (
                    <div
                      className="mt-4 flex snap-x snap-mandatory gap-2 overflow-x-auto pb-3 sm:gap-3"
                      aria-label={`Scroll ${row.title} products`}
                    >
                      {row.products.map((product) => (
                        <div
                          key={`${row.key}-${product.id}`}
                          className="min-w-0 shrink-0 basis-[calc((100%-1.5rem)/4)] snap-start sm:basis-[calc((100%-2.25rem)/4)] xl:basis-[calc((100%-3.75rem)/6)]"
                        >
                          <ProductCard
                            item={product}
                            href={`/deals/${product.asin}?market=${selectedMarketplace}`}
                            primaryHref={product.direct_amazon_url ?? undefined}
                            variant="homepageCompact"
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-4 rounded-xl border border-dashed border-gray-200 bg-white p-5 text-sm text-gray-600">
                      {row.key === "latest" && !latestAvailable ? LATEST_UNAVAILABLE_MESSAGE : row.emptyMessage}
                    </p>
                  )}
                </section>
                {rowIndex === 0 ? <AdBanner placement="home-after-first-row" /> : null}
                </div>
              ))}
            </div>

            <div className="mt-8 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm md:p-6">
              <div className="flex items-end justify-between gap-4 border-b border-gray-200 pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.3em] text-primary">
                    Quick Comparisons
                  </p>
                  <h2 className="mt-2 text-3xl font-black text-gray-950">
                    Compare similar picks before you choose one
                  </h2>
                </div>
                <Link
                  to="/comparisons"
                  className="text-sm font-bold text-primary transition-colors hover:text-primary-hover"
                >
                  View all comparisons
                </Link>
              </div>

              {comparisonPosts.length > 0 ? (
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  {comparisonPosts.map((post) => (
                    <div key={post.id} className="relative">
                      <BlogCard post={post} />
                      <Link to={`/blog/${post.slug}`} className="absolute bottom-3 right-4 text-xs font-bold text-primary">Read Comparison</Link>
                    </div>
                  ))}
                </div>
              ) : null}

              {comparisonGroups.length > 0 ? (
                <div className="mt-6 grid gap-6">
                  {comparisonGroups.map((group) => (
                    <div key={group.category} className="overflow-hidden rounded-[1.5rem] border border-gray-200">
                      <div className="border-b border-gray-200 bg-gray-50 px-5 py-4">
                        <p className="text-xs font-bold uppercase tracking-[0.28em] text-primary">
                          Comparison Table
                        </p>
                        <h3 className="mt-2 text-xl font-bold text-gray-900">
                          Related {group.category} products
                        </h3>
                      </div>
                      <div className="divide-y divide-gray-200">
                        {group.products.map((product, index) => (
                          <div
                            key={`${group.category}-${product.asin}`}
                            className="grid gap-4 px-5 py-4 md:grid-cols-[88px_minmax(0,1fr)_auto]"
                          >
                            <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-[#f5f8f8] p-3">
                              <img
                                src={product.image_url}
                                alt={product.title || product.asin}
                                className="max-h-full max-w-full object-contain mix-blend-multiply"
                                loading="lazy"
                              />
                            </div>
                            <div>
                              <p className="text-xs font-bold uppercase tracking-[0.22em] text-gray-400">
                                Product Image
                              </p>
                              <h4 className="mt-2 text-base font-semibold text-gray-900">
                                {product.title}
                              </h4>
                              <p className="mt-2 text-sm leading-6 text-gray-600">
                                {getHomepageKeywordLabel(product.category, product.title || product.asin, index)}
                              </p>
                            </div>
                            <div className="flex items-center">
                              <Link
                                to={product.direct_amazon_url || product.public_href}
                                className="inline-flex items-center justify-center rounded-full bg-primary px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-primary-hover"
                              >
                                View on Amazon
                              </Link>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-6 rounded-2xl border border-dashed border-gray-300 bg-gray-50 p-6 text-sm text-gray-600">
                  Comparison tables will appear automatically when enough related products are available in the same category.
                </div>
              )}
            </div>

            <section className="mt-14">
              <div className="flex items-end justify-between gap-4 border-b border-gray-200 pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.3em] text-primary">
                    Fresh Articles
                  </p>
                  <h2 className="mt-2 text-3xl font-black text-gray-950">
                    Helpful buying guides with featured images
                  </h2>
                </div>
                <Link
                  to="/blog"
                  className="text-sm font-bold text-primary transition-colors hover:text-primary-hover"
                >
                  Visit the blog
                </Link>
              </div>

              {featuredPost ? (
                <div className="mt-8 grid gap-6">
                  <div className="grid gap-8 overflow-hidden rounded-[2rem] border border-gray-200 bg-white shadow-sm lg:grid-cols-[1.05fr_0.95fr]">
                    <Link to={`/blog/${featuredPost.slug}`} className="block h-full bg-[#edf5f5]">
                      {featuredPost.cover_image_url ? (
                        <img
                          src={featuredPost.cover_image_url}
                          alt={featuredPost.cover_image_alt || featuredPost.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full min-h-[280px] items-center justify-center bg-[linear-gradient(135deg,#103737_0%,#185757_100%)] text-white">
                          <span className="text-xs font-bold uppercase tracking-[0.35em] text-white/75">
                            Featured article
                          </span>
                        </div>
                      )}
                    </Link>

                    <div className="p-8">
                      <p className="text-xs font-bold uppercase tracking-[0.3em] text-primary">
                        Featured article
                      </p>
                      <h3 className="mt-4 text-3xl font-black leading-tight text-gray-950">
                        <Link to={`/blog/${featuredPost.slug}`} className="transition-colors hover:text-primary">
                          {featuredPost.title}
                        </Link>
                      </h3>
                      <p className="mt-4 text-base leading-8 text-gray-600">
                        {featuredPost.excerpt_text || featuredPost.excerpt || ""}
                      </p>
                      <Link
                        to={`/blog/${featuredPost.slug}`}
                        className="mt-8 inline-flex items-center justify-center rounded-full bg-primary px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-primary-hover"
                      >
                        Read featured article
                      </Link>
                    </div>
                  </div>

                  <div className="grid gap-4 md:grid-cols-3">
                    {supportingPosts.length > 0
                      ? supportingPosts.map((post) => <BlogCard key={post.id} post={post} />)
                      : editorialHighlights.map((item) => (
                          <article
                            key={item.title}
                            className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm"
                          >
                            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-primary">
                              Our Promise
                            </p>
                            <h3 className="mt-4 text-2xl font-bold text-gray-900">
                              {item.title}
                            </h3>
                            <p className="mt-3 text-sm leading-6 text-gray-600">
                              {item.description}
                            </p>
                          </article>
                        ))}
                  </div>
                </div>
              ) : (
                <div className="mt-8 rounded-3xl border border-dashed border-gray-300 bg-white p-12 text-center">
                  <h3 className="text-lg font-bold text-gray-900">Blog articles are coming soon</h3>
                  <p className="mt-2 text-sm text-gray-600">
                    We are preparing comparison posts, buying guides, and deeper product research pieces.
                  </p>
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-6 xl:sticky xl:top-24 xl:self-start">
            <div className="rounded-[1.75rem] border border-gray-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-[0.3em] text-primary">
                Email Subscription
              </p>
              <h3 className="mt-3 text-2xl font-bold text-gray-900">
                Get the best deals in your inbox
              </h3>
              <p className="mt-3 text-sm leading-7 text-gray-600">
                Join the list for fresh product finds, trending picks, and daily deal updates designed for serious Amazon shoppers.
              </p>
              <div className="mt-5 flex flex-col gap-3">
                <Link
                  to="/contact"
                  className="inline-flex items-center justify-center rounded-full bg-primary px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-primary-hover"
                >
                  Join Free Email Alerts
                </Link>
                <Link
                  to="/contact"
                  className="text-sm font-semibold text-primary transition-colors hover:text-primary-hover"
                >
                  Get Telegram / WhatsApp updates
                </Link>
              </div>
            </div>

            <div className="rounded-[1.75rem] border border-gray-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-[0.3em] text-primary">
                Share DealsRky
              </p>
              <h3 className="mt-3 text-2xl font-bold text-gray-900">
                Share this page with other shoppers
              </h3>
              <p className="mt-3 text-sm leading-7 text-gray-600">
                Send the latest deals page to Facebook, X, WhatsApp, Telegram, or copy the direct link.
              </p>
              <div className="mt-5">
                <ShareButtons title="DealsRky Latest Deals" url="/" />
              </div>
            </div>

            <div className="rounded-[1.75rem] border border-gray-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-[0.3em] text-primary">
                Marketplace Scope
              </p>
              <p className="mt-3 text-sm leading-7 text-gray-600">
                Built for shoppers in the USA, Canada, and Europe. We avoid fixed price mentions so product recommendations stay useful across multiple Amazon marketplaces.
              </p>
            </div>

          </aside>
        </div>
      </section>

      <div className="fixed bottom-5 right-4 z-40 flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
        {!isGuideSkipped ? (
          <div className="rounded-full bg-primary px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-white shadow-lg">
            Details available
          </div>
        ) : null}
        <button
          type="button"
          onClick={handleGuideOpen}
          className="inline-flex items-center gap-2 rounded-full bg-gray-950 px-5 py-3 text-sm font-bold text-white shadow-[0_18px_40px_-20px_rgba(0,0,0,0.45)] transition hover:bg-primary"
        >
          <span className="inline-flex h-2.5 w-2.5 rounded-full bg-primary" />
          View details
        </button>
      </div>

      {isGuideOpen ? (
        <div className="fixed inset-0 z-50 flex items-end bg-gray-950/45 p-3 sm:items-center sm:justify-center sm:p-6">
          <div className="w-full max-w-3xl rounded-[2rem] bg-white p-6 shadow-2xl sm:p-8">
            <div className="flex items-start justify-between gap-4 border-b border-gray-200 pb-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.3em] text-primary">
                  Marketplace Guide
                </p>
                <h2 className="mt-2 text-2xl font-black text-gray-950">
                  See details or skip if you do not need them
                </h2>
                <p className="mt-3 text-sm leading-6 text-gray-600">
                  {statusCopy}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsGuideOpen(false)}
                className="rounded-full border border-gray-200 px-3 py-2 text-sm font-semibold text-gray-600 transition hover:border-primary hover:text-primary"
              >
                Close
              </button>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {marketplaceLabels.map((label) => (
                <Link
                  key={label}
                  to={`/?market=${label}`}
                  onClick={() => {
                    document.cookie = `preferred_marketplace=${encodeURIComponent(label)}; Path=/; Max-Age=31536000; SameSite=Lax`;
                    setIsGuideOpen(false);
                  }}
                  className={`group rounded-2xl border p-4 transition-all ${
                    label === selectedMarketplace
                      ? "border-primary bg-primary/10 shadow-[0_18px_45px_-28px_rgba(255,153,0,0.45)]"
                      : "border-gray-200 bg-gray-50 hover:border-primary hover:bg-primary/5"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-[0.25em] text-gray-400">
                        Marketplace
                      </p>
                      <p className="mt-2 text-xl font-bold text-gray-950">{label}</p>
                    </div>
                    {label === selectedMarketplace ? (
                      <span className="rounded-full bg-primary px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.15em] text-white">
                        Selected
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-3 text-sm text-gray-600">
                    {label === selectedMarketplace
                      ? "This marketplace is active for your homepage feed."
                      : "Switch to this country to see matching storefront picks."}
                  </p>
                  {detectedMarketplace === label && label !== selectedMarketplace ? (
                    <div className="mt-3 inline-flex rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.15em] text-sky-700">
                      Suggested for your location
                    </div>
                  ) : null}
                  {detectedMarketplace === label && label === selectedMarketplace && selectionSource === "geo" ? (
                    <div className="mt-3 inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.15em] text-emerald-700">
                      Auto-selected for you
                    </div>
                  ) : null}
                </Link>
              ))}
            </div>

            <div className="mt-6 flex flex-col gap-3 border-t border-gray-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm leading-6 text-gray-600">
                Open this guide anytime from the corner button if you want marketplace details later.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleGuideSkip}
                  className="rounded-full border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:border-primary hover:text-primary"
                >
                  Skip
                </button>
                <button
                  type="button"
                  onClick={() => setIsGuideOpen(false)}
                  className="rounded-full bg-primary px-5 py-2 text-sm font-bold text-white transition-colors hover:bg-primary-hover"
                >
                  Continue browsing
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <section className="border-t border-gray-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-16 lg:px-6 lg:py-24">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.3em] text-primary">
              Original Content
            </p>
            <h2 className="mt-3 text-3xl font-black text-gray-950 md:text-5xl">
              Why Trust DealsRky? Our Methodology & Compliance
            </h2>
            <p className="mt-6 text-lg leading-8 text-gray-600">
              DealsRky is built to help you research products before you continue to Amazon. We summarize relevant details,
              compare marketplace coverage, and keep our public pages focused on clear editorial guidance instead of urgency-led sales copy.
            </p>
          </div>

          <div className="mt-16 grid gap-8 md:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-[2rem] bg-gray-50 p-8">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="mt-6 text-xl font-bold text-gray-900">Independent Research</h3>
              <p className="mt-3 text-sm leading-7 text-gray-600">
                We independently research and curate all products. We do not accept payment to feature specific items in our regular catalog, ensuring unbiased recommendations.
              </p>
            </div>
            
            <div className="rounded-[2rem] bg-gray-50 p-8">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="mt-6 text-xl font-bold text-gray-900">Affiliate Disclosure</h3>
              <p className="mt-3 text-sm leading-7 text-gray-600">
                As an Amazon Associate, we earn from qualifying purchases. This means if you click on a retailer link and make a purchase, we may earn a small commission at no additional cost to you.
              </p>
            </div>

            <div className="rounded-[2rem] bg-gray-50 p-8">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                </svg>
              </div>
              <h3 className="mt-6 text-xl font-bold text-gray-900">Live Retailer Pricing</h3>
              <p className="mt-3 text-sm leading-7 text-gray-600">
                Prices fluctuate constantly. To avoid confusion, we link directly to the retailer's checkout page so you can see the guaranteed live price and shipping details.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-16 lg:px-6">
        <div className="flex items-end justify-between gap-4 border-b border-gray-200 pb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.3em] text-primary">
              Fresh Articles
            </p>
            <h2 className="mt-2 text-3xl font-black text-gray-950">
              Research-driven buying advice
            </h2>
          </div>
          <Link
            to="/blog"
            className="text-sm font-bold text-primary transition-colors hover:text-primary-hover"
          >
            Visit the blog
          </Link>
        </div>

        {posts.length > 0 ? (
          <div className="mt-8 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {posts.map((post) => (
              <BlogCard key={post.id} post={post} />
            ))}
          </div>
        ) : (
          <div className="mt-8 rounded-3xl border border-dashed border-gray-300 bg-white p-12 text-center">
            <h3 className="text-lg font-bold text-gray-900">Blog articles are coming soon</h3>
            <p className="mt-2 text-sm text-gray-600">
              We are preparing comparison posts, buying guides, and deeper product research pieces.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}

interface HeroFeaturedProductProps {
  product: ProductRow;
  marketplace: string;
}

function HeroFeaturedProduct({ product, marketplace }: HeroFeaturedProductProps) {
  const label = getHomepageKeywordLabel(product.category, product.title, 0);
  return (
    <aside
      aria-label="Featured product"
      className="relative w-full max-w-[420px] justify-self-center rounded-[2rem] border border-gray-200 bg-gradient-to-br from-white via-white to-[#f3f9f9] p-5 shadow-[0_30px_80px_-40px_rgba(11,128,128,0.45)] lg:justify-self-end"
    >
      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.22em] text-gray-400">
        <span>Featured today</span>
        <span className="rounded-full bg-primary/10 px-3 py-1 text-primary">
          {marketplace}
        </span>
      </div>

      <Link to={product.public_href} className="mt-4 block">
        <div className="flex aspect-square w-full items-center justify-center rounded-[1.5rem] bg-white p-6">
          <img
            src={product.image_url}
            alt={product.title}
            className="max-h-full max-w-full object-contain mix-blend-multiply"
            loading="eager"
          />
        </div>
      </Link>

      <span className="mt-4 block text-[11px] uppercase tracking-[0.22em] text-gray-500">
        {product.category || "General pick"}
      </span>
      <h3 className="mt-2 line-clamp-2 text-lg font-semibold leading-6 text-gray-900">
        {label}
      </h3>

      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <Link
          to={product.public_href}
          className="inline-flex flex-1 items-center justify-center rounded-full border border-gray-300 px-4 py-2.5 text-sm font-bold text-gray-700 transition hover:border-primary hover:text-primary"
        >
          View details
        </Link>
        {product.direct_amazon_url ? (
          <a
            href={product.direct_amazon_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex flex-1 items-center justify-center rounded-full bg-primary px-4 py-2.5 text-sm font-bold text-white transition hover:bg-primary-hover"
          >
            Check on Amazon
          </a>
        ) : (
          <Link
            to={product.public_href}
            className="inline-flex flex-1 items-center justify-center rounded-full bg-primary px-4 py-2.5 text-sm font-bold text-white transition hover:bg-primary-hover"
          >
            See price
          </Link>
        )}
      </div>
    </aside>
  );
}
