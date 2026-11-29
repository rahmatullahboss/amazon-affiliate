import { describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { apiApp } from "../../server/api";
import { publicReadApi } from "../../server/public-read-api";
import { isPublicReadApiRequest } from "../../server/utils/public-read-route";
const origin="https://dealsrky.com";
describe("exact public GET fast path",()=>{
  it("admits only existing public read routes, never admin, redirect, auth or writes",()=>{
    for(const path of ["/api/public/products","/api/public/products/featured","/api/public/products/category/test-category","/api/public/categories","/api/public/social-links"]){
      expect(isPublicReadApiRequest("GET",path)).toBe(true);
      for(const method of ["POST","PUT","DELETE","PATCH","HEAD","OPTIONS"])expect(isPublicReadApiRequest(method,path)).toBe(false);
    }
    for(const path of ["/api/products","/api/public/products/","/api/public/products/category/a%2Fb","/api/public/products/category/../admin","/api/public/products/featured/extra","/api/public/telegram","/api/public/blog-images/a","/api/public/downloads/agent-app.apk","/api/auth/login","/go/test/ASIN","/api/webhooks","/api/portal/products","/api/public/social-links/"])expect(isPublicReadApiRequest("GET",path)).toBe(false);
  });
  it("matches the original API body, status and complete response headers",async()=>{
    const paths=["/api/public/products?page=1&limit=12","/api/public/products?page=9999&limit=1","/api/public/products?page=bad","/api/public/products/featured","/api/public/products/category/missing","/api/public/categories","/api/public/social-links"];
    for(const path of paths){
      const headers={accept:"application/json",origin:"https://other.invalid","sec-fetch-site":"cross-site"};
      const original=await apiApp.request(origin+path,{headers},env);
      const fast=await publicReadApi.request(origin+path,{headers},env);
      expect(fast.status,path).toBe(original.status);
      expect([...fast.headers.entries()],path).toEqual([...original.headers.entries()]);
      expect(await fast.text(),path).toBe(await original.text());
    }
  });
});
