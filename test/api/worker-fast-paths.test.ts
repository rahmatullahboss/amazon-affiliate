import { describe, it, expect } from "vitest";
import { env } from "cloudflare:workers";
import worker from "../../workers/app";

describe("Worker optimized dispatch", () => {
  it("serves robots and Hono health through the original Worker entrypoint", async () => {
    const ctx = {waitUntil: () => undefined} as never;
    const robots = await worker.fetch(new Request("https://dealsrky.com/robots.txt"), env as never, ctx);
    expect(robots.status).toBe(200);
    expect(await robots.text()).toContain("Sitemap: https://dealsrky.com/sitemap.xml");
    const health = await worker.fetch(new Request("https://dealsrky.com/api/health"), env as never, ctx);
    expect(health.status).toBe(200);
    expect(await health.json()).toHaveProperty("status");
  },15000);
  it("preserves the unauthorized webhook response and labels only Preview", async () => {
    const ctx = {waitUntil: () => undefined} as never;
    const url = "https://preview.invalid/api/webhooks/sheet-row-sync";
    const req = () => new Request(url,{method:"POST",headers:{"content-type":"application/json"},body:"{}"});
    const version = {id:"preview-version-qa"};
    const original = await worker.fetch(req(),{...env,ENVIRONMENT:"production",PUBLICATION_VERSION:version} as never,ctx);
    const preview = await worker.fetch(req(),{...env,ENVIRONMENT:"preview",PUBLICATION_VERSION:version} as never,ctx);
    expect(original.status).not.toBe(200);
    expect(preview.status).toBe(original.status);
    expect(await preview.text()).toBe(await original.text());
    expect(original.headers.get("x-dealsrky-preview-version")).toBeNull();
    expect(preview.headers.get("x-dealsrky-preview-version")).toBe(version.id);
  });
  it("labels exact-version Preview public-read API responses without changing Production", async () => {
    const ctx = {waitUntil: () => undefined} as never;
    const req = () => new Request("https://preview.invalid/api/public/products/featured",{headers:{accept:"application/json"}});
    const version = {id:"preview-version-qa"};
    const production = await worker.fetch(req(),{...env,ENVIRONMENT:"production",PUBLICATION_VERSION:version} as never,ctx);
    const preview = await worker.fetch(req(),{...env,ENVIRONMENT:"preview",PUBLICATION_VERSION:version} as never,ctx);
    const productionBody = await production.text();
    const previewBody = await preview.text();
    expect(production.status).toBe(200);
    expect(preview.status).toBe(production.status);
    expect(previewBody).toBe(productionBody);
    expect(Array.isArray(JSON.parse(previewBody))).toBe(true);
    expect(production.headers.get("x-dealsrky-preview-version")).toBeNull();
    expect(preview.headers.get("x-dealsrky-preview-version")).toBe(version.id);
  });
  it("distinguishes unauthorized and disabled publication ticks without exposing a Production route", async () => {
    const ctx = {waitUntil: () => undefined} as never;
    const auth = ["preview","test","0123456789","abcdefghijklmnop"].join("-");
    const req = () => new Request("https://preview.invalid/__preview/publication-tick",{method:"POST",headers:{"x-dealsrky-preview-auth":auth}});
    const bindings = {...env,PUBLIC_RENDER_PUBLICATION:"off",PREVIEW_PUBLISHER_AUTH:auth,PUBLICATION_VERSION:{id:"preview-version-qa"}};
    const prod = await worker.fetch(req(),{...bindings,ENVIRONMENT:"production"} as never,ctx);
    expect(prod.status).toBe(404);
    const disabled = await worker.fetch(req(),{...bindings,ENVIRONMENT:"preview"} as never,ctx);
    expect(disabled.status).toBe(503);
    expect(disabled.headers.get("x-dealsrky-preview-version")).toBe("preview-version-qa");
    expect(await disabled.json()).toEqual({error:"Preview publication is not enabled"});
  });
  it("reads public R2 image bytes and caches only the versioned image", async () => {
    const key = "perf-test-1760000000000-abcdef123456.webp";
    const bytes = new Uint8Array([1,2,3,4]);
    await env.BLOG_IMAGES.put(key, bytes, {httpMetadata:{contentType:"image/webp"}});
    const tasks: Promise<unknown>[] = [];
    const ctx = {waitUntil: (p: Promise<unknown>) => tasks.push(p)} as never;
    const url = "https://dealsrky.com/api/public/blog-images/"+key;
    try {
      const first = await worker.fetch(new Request(url),env as never,ctx);
      expect(first.status).toBe(200);
      expect(new Uint8Array(await first.arrayBuffer())).toEqual(bytes);
      await Promise.all(tasks);
      const hit = await worker.fetch(new Request(url),env as never,ctx);
      expect(hit.status).toBe(200);
      expect(new Uint8Array(await hit.arrayBuffer())).toEqual(bytes);
      expect(hit.headers.get("cache-control")).toBe("public, max-age=300");
      const bypass = await worker.fetch(new Request(url,{headers:{cookie:"preferred_marketplace=US"}}),env as never,ctx);
      expect(bypass.headers.get("cache-control")).toContain("immutable");
      await bypass.arrayBuffer();
    } finally {
      await env.BLOG_IMAGES.delete(key);
      await (await caches.open("dealsrky-public-images-v1")).delete(new Request(url));
    }
  });
});
