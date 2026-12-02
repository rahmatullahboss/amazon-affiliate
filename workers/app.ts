import type { Bindings } from "../server/utils/types";

// Wrangler-generated bindings omit deployment secrets; the API still needs
// the complete declared application binding contract for typed handler calls.
type PublicationBindings = {
  PUBLIC_RENDER_PUBLICATION?: string;
  PUBLICATION_CATALOG_SYNC?: string;
  PUBLICATION_SNAPSHOTS?: R2Bucket;
  PUBLICATION_VERSION?: { id: string };
  PREVIEW_PUBLISHER_AUTH?: string;
};
type Env = Cloudflare.Env & Bindings & PublicationBindings;
import { shouldRedirectParsedPublicAppUrl } from "../server/utils/url";
import { isPublicReadApiRequest, isSheetRowWebhookRequest } from "../server/utils/public-read-route";
import { applyPreviewNoIndex, applyPreviewVersion, isAuthorizedPreviewPublicationTick, previewRobotsTxt, publicationOriginSetting } from "../server/utils/preview-runtime";

declare module "react-router" {
  export interface AppLoadContext {
    cloudflare: {
      env: Env;
      ctx: ExecutionContext;
      publicRenderFill?: boolean;
    };
  }
}

// API and tracked redirects do not import the React Router framework.
// Cache the immutable document handler per isolate, never per-request context.
let documentRenderer: typeof import("./document-renderer").renderDocument | undefined;
async function requestHandler(request: Request, context: import("react-router").AppLoadContext) {
  if (!documentRenderer) {
    const module = await import("./document-renderer");
    documentRenderer ??= module.renderDocument;
  }
  return documentRenderer(request, context);
}

const PUBLIC_SITE_URL = "https://dealsrky.com";
const XML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

interface SitemapEntry {
  path: string;
  lastModified?: string | null;
}

function isCommonBotProbe(pathname: string): boolean {
  return (
    pathname === "/.env" ||
    pathname === "/xmlrpc.php" ||
    pathname === "/wordpress" ||
    pathname.endsWith("/wlwmanifest.xml") ||
    pathname.includes("/wp-admin/") ||
    pathname.includes("/wp-includes/") ||
    pathname.startsWith("/wordpress/")
  );
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => XML_ESCAPE_MAP[character] ?? character);
}

function formatSitemapDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const parsed = new Date(normalized);

  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return parsed.toISOString();
}

function buildSitemapXml(entries: SitemapEntry[]): string {
  const urls = entries
    .map((entry) => {
      const loc = escapeXml(new URL(entry.path, PUBLIC_SITE_URL).toString());
      const lastmod = formatSitemapDate(entry.lastModified);

      return [
        "  <url>",
        `    <loc>${loc}</loc>`,
        lastmod ? `    <lastmod>${lastmod}</lastmod>` : null,
        "  </url>",
      ]
        .filter((line): line is string => Boolean(line))
        .join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    "</urlset>",
  ].join("\n");
}

async function buildSitemapResponse(env: Env): Promise<Response> {
  const staticEntries: SitemapEntry[] = [
    { path: "/" },
    { path: "/deals" },
    { path: "/blog" },
    { path: "/about" },
    { path: "/contact" },
    { path: "/disclosure" },
    { path: "/privacy" },
  ];

  // Independent read-only queries; preserve freshness after any publication/reset.
  const [
    { results: categoryResults },
    { results: productResults },
    { results: blogResults },
  ] = await Promise.all([
    env.DB.prepare(
      `SELECT slug, created_at
       FROM categories
       WHERE is_active = 1
       ORDER BY display_order ASC, id ASC`
    ).all<{ slug: string; created_at: string | null }>(),
    env.DB.prepare(
      `SELECT asin, COALESCE(updated_at, created_at) AS last_modified
       FROM products
       WHERE is_active = 1 AND status = 'active'
       ORDER BY created_at DESC`
    ).all<{ asin: string; last_modified: string | null }>(),
    env.DB.prepare(
      `SELECT slug, COALESCE(updated_at, published_at, created_at) AS last_modified
       FROM blog_posts
       WHERE is_deleted = 0 AND status = 'published'
       ORDER BY published_at DESC, created_at DESC`
    ).all<{ slug: string; last_modified: string | null }>(),
  ]);

  const dynamicEntries: SitemapEntry[] = [
    ...(categoryResults ?? []).map((category) => ({
      path: `/category/${category.slug}`,
      lastModified: category.created_at,
    })),
    ...(productResults ?? []).map((product) => ({
      path: `/deals/${product.asin}`,
      lastModified: product.last_modified,
    })),
    ...(blogResults ?? []).map((post) => ({
      path: `/blog/${post.slug}`,
      lastModified: post.last_modified,
    })),
  ];

  return new Response(buildSitemapXml([...staticEntries, ...dynamicEntries]), {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

// The parsed origin is immutable for the configured string. Never cache
// request, tenant, database revision or binding objects in this memo.
let publicationOriginMemo:{configured:string;origin:string|null}|undefined;
// Optional prototype bindings; no production resources are provisioned here.
function publicationConfig(env: Env) {
  const options: PublicationBindings = env;
  if (options.PUBLIC_RENDER_PUBLICATION !== "on" ||
      !options.PUBLICATION_SNAPSHOTS || !options.PUBLICATION_VERSION?.id) return null;
  const configured=publicationOriginSetting(env.ENVIRONMENT, env.PUBLIC_APP_URL, PUBLIC_SITE_URL);
  if (!configured) return null;
  if(publicationOriginMemo?.configured!==configured){
    let origin:string|null=null;
    try{origin=new URL(configured).origin;}catch{}
    publicationOriginMemo={configured,origin};
  }
  const origin=publicationOriginMemo.origin;
  return origin?{db:env.DB,bucket:options.PUBLICATION_SNAPSHOTS,version:options.PUBLICATION_VERSION.id,origin}:null;
}

function applyDocumentPolicy(headers:Headers, env:Env){
  headers.set("Cache-Control","no-store, no-cache, must-revalidate");
  headers.set("X-Frame-Options","DENY");
  headers.set("X-Content-Type-Options","nosniff");
  headers.set("Referrer-Policy","strict-origin-when-cross-origin");
  headers.set("Permissions-Policy","camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  applyPreviewNoIndex(headers, env.ENVIRONMENT);
  applyPreviewVersion(headers, env);
}

async function runPublicationTickForEnvironment(env:Env, ctx:ExecutionContext){
  const publication=publicationConfig(env);
  if(!publication)return null;
  const {runPublicationTick}=await import("../server/services/public-render-publication");
  const options:PublicationBindings=env;
  return runPublicationTick({
    ...publication,
    autoEnroll:options.PUBLICATION_CATALOG_SYNC==="on",
    render:request=>requestHandler(request,{cloudflare:{env,ctx,publicRenderFill:true}}),
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/__preview/publication-tick") {
      if (!isAuthorizedPreviewPublicationTick(env, request)) {
        return new Response("Not Found", {
          status: 404,
          headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow, noarchive" },
        });
      }
      const result = await runPublicationTickForEnvironment(env, ctx);
      const headers = applyPreviewVersion(new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow, noarchive" }), env);
      if (result === null) {
        return new Response(JSON.stringify({ error: "Preview publication is not enabled" }), { status: 503, headers });
      }
      return new Response(JSON.stringify(result ?? { skipped: "lease-held" }), { status: 200, headers });
    }
    const acceptsHtml = (request.headers.get("accept") || "").includes("text/html");
    const canonicalUrl = String(env.ENVIRONMENT)==="preview"
      ? shouldRedirectParsedPublicAppUrl(url,{PUBLIC_APP_URL:publicationOriginSetting(env.ENVIRONMENT,env.PUBLIC_APP_URL,PUBLIC_SITE_URL) ?? undefined})
      : shouldRedirectParsedPublicAppUrl(url, env);

    if (canonicalUrl && (request.method === "GET" || request.method === "HEAD")) {
      return Response.redirect(canonicalUrl, 301);
    }

    if (url.pathname === "/favicon.ico" || url.pathname === "/favicon.png") {
      return Response.redirect(`${url.origin}/favicon.svg`, 302);
    }

    if (url.pathname === "/robots.txt") {
      const previewRobots = previewRobotsTxt(env.ENVIRONMENT);
      if (previewRobots) {
        return new Response(previewRobots, {
          status: 200,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Robots-Tag": "noindex, nofollow, noarchive",
          },
        });
      }
      return new Response(
        [
          "User-agent: *",
          "Allow: /",
          "Disallow: /api/",
          "Disallow: /admin/",
          "Disallow: /portal/",
          "Disallow: /go/",
          "Disallow: /t/",
          `Sitemap: ${PUBLIC_SITE_URL}/sitemap.xml`,
        ].join("\n"),
        {
          status: 200,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
          },
        }
      );
    }

    if (url.pathname === "/sitemap.xml") {
      if (String(env.ENVIRONMENT) === "preview") {
        return new Response("Not Found", {
          status: 404,
          headers: {
            "Cache-Control": "no-store",
            "X-Robots-Tag": "noindex, nofollow, noarchive",
          },
        });
      }
      return buildSitemapResponse(env);
    }

    if (isCommonBotProbe(url.pathname)) {
      return new Response("Not Found", {
        status: 404,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=300",
        },
      });
    }

    // Fast-path: Redirect engine (/go/:agentSlug/:asin) — sub-ms with KV
    if (url.pathname.startsWith("/api/public/blog-images/")) {
      const { serveCachedPublicImage } = await import("../server/services/public-image-cache");
      return serveCachedPublicImage(request, ctx, async () => {
        const { createBlogImageResponse } = await import("../server/services/blog");
        return createBlogImageResponse(env, url.pathname);
      });
    }

    // The exact public GET cohort does not need the admin/auth/ingestion
    // module graph. All other methods and paths retain original dispatch.
    if(isPublicReadApiRequest(request.method,url.pathname)){
      const {publicReadApi}=await import("../server/public-read-api");
      if(String(env.ENVIRONMENT)!=="preview") return publicReadApi.fetch(request,env,ctx);
      const response=await publicReadApi.fetch(request,env,ctx);
      applyPreviewVersion(response.headers,env);
      return response;
    }
    // Measured live webhook cohort does not require admin/auth/blog routers.
    if(isSheetRowWebhookRequest(request.method,url.pathname)){
      const {webhookApi}=await import("../server/webhook-api");
      if (String(env.ENVIRONMENT) !== "preview") return webhookApi.fetch(request,env,ctx);
      const response = await webhookApi.fetch(request,env,ctx);
      applyPreviewVersion(response.headers, env);
      return response;
    }
    // Load Hono only for API and tracked redirects, not document/robots requests.
    if (url.pathname.startsWith("/go/") || url.pathname.startsWith("/api/")) {
      const { apiApp } = await import("../server/api");
      return apiApp.fetch(request, env, ctx);
    }

    // Publication mode is opt-in; request handling never generates or writes HTML.
    const publication = request.method==="GET" && /^\/deals\/[A-Z0-9]{10}$/.test(url.pathname) ? publicationConfig(env) : null;
    if (publication) {
      const { readPublishedProduct } = await import("../server/services/public-render-reader");
      const published = await readPublishedProduct({ ...publication, request, url });
      if(published){
        // The snapshot store constructed this response with mutable headers.
        // Reapply the exact document policy without a second body wrapper.
        applyDocumentPolicy(published.headers, env);
        return published;
      }
    }
    const response = await requestHandler(request, {
      cloudflare: { env, ctx },
    });

    if (
      response.status === 404 &&
      acceptsHtml &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      return Response.redirect(`${url.origin}/`, 302);
    }

    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("text/html")) {
      // Native SSR produces a mutable Response. Avoid wrapping the stream
      // and cloning its headers again. Preserve immutable-response fallback.
      try{
        applyDocumentPolicy(response.headers, env);
        return response;
      }catch{
        const headers=new Headers(response.headers);
        applyDocumentPolicy(headers, env);
        return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
      }
    }

    return response;
  },
  async scheduled(event, env, ctx) {
    if (event.cron === "*/5 * * * *" || event.cron === "* * * * *") {
      const result = await runPublicationTickForEnvironment(env, ctx);
      if (result !== null) console.log("[PUBLICATION_RENDER]", JSON.stringify(result ?? { skipped: "lease-held" }));
      return;
    }
    if (event.cron !== "0 * * * *") return;
    try {
      const { generateScheduledBlogDraft, publishDueScheduledBlogPosts } = await import("../server/services/blog-generation");
      await publishDueScheduledBlogPosts(env.DB);
      // Owner-approved pause: only an explicit release flag can resume AI
      // draft generation. Existing Admin scheduled publication remains active.
      const blogEnv: { BLOG_AUTO_GENERATION?: string } = env;
      if (blogEnv.BLOG_AUTO_GENERATION === "on") {
        ctx.waitUntil(generateScheduledBlogDraft(env).catch((error) => {
          const message = error instanceof Error ? error.message : "Unknown scheduled blog error";
          console.error(`[BLOG_SCHEDULE] Scheduled blog generation failed: ${message}`, error);
        }));
      }

    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown scheduled task error";
      ctx.waitUntil(Promise.resolve(console.error(`[SCHEDULE] Task failed: ${message}`, error)));
    }
  },
} satisfies ExportedHandler<Env>;
