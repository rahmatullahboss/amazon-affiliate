import { describe, expect, it } from "vitest";
import {
  classifyProductionRoute,
  classifyProductPublicationEligibility,
  requestBodyBytes,
} from "../../scripts/qa-production-route-cohort.mjs";

describe("production route cohort classifier", () => {
  it("separates the live sheet webhook from public read API routes", () => {
    expect(classifyProductionRoute("/api/webhooks/sheet-row-sync", "fetch")).toBe("sheet-row-webhook");
    expect(classifyProductionRoute("/api/public/categories", "fetch")).toBe("public-read-categories");
    expect(classifyProductionRoute("/api/public/social-links?source=header", "fetch")).toBe("public-read-social-links");
    expect(classifyProductionRoute("/api/public/products/featured", "fetch")).toBe("public-read-featured");
    expect(classifyProductionRoute("/api/public/products/category/electronics?market=US", "fetch")).toBe("public-read-category");
    expect(classifyProductionRoute("/api/public/unlisted", "fetch")).toBe("public-read-other");
    expect(classifyProductionRoute("/api/internal/write", "fetch")).toBe("api-other");
  });

  it("matches the production snapshot eligibility contract without retaining header values", () => {
    expect(classifyProductPublicationEligibility(
      "/deals/B012345678?market=US",
      "GET",
      { accept: "text/html", "sec-fetch-dest": "document" }
    )).toEqual(["eligible"]);
    expect(classifyProductPublicationEligibility(
      "/deals/B012345678",
      "GET",
      { accept: "text/html", cookie: "session=secret" }
    )).toEqual(["cookie"]);
    expect(classifyProductPublicationEligibility(
      "/deals/B012345678?market=US&affiliate=private",
      "GET",
      { accept: "text/html" }
    )).toEqual(["query"]);
    expect(classifyProductPublicationEligibility(
      "/deals/B012345678",
      "HEAD",
      { accept: "text/html", range: "bytes=0-1" }
    )).toEqual(["method", "range"]);
    expect(classifyProductPublicationEligibility(
      "/deals/B012345678",
      "GET",
      {}
    )).toEqual(["eligible"]);
    expect(classifyProductPublicationEligibility(
      "/deals/B012345678",
      "GET",
      { accept: "*/*" }
    )).toEqual(["eligible"]);
    expect(classifyProductPublicationEligibility(
      "/deals/B012345678",
      "GET",
      { accept: "TEXT/*" }
    )).toEqual(["eligible"]);
    expect(classifyProductPublicationEligibility(
      "/deals/B012345678",
      "GET",
      { accept: "text/html;q=0" }
    )).toEqual(["accept"]);
    expect(classifyProductPublicationEligibility(
      "/deals/B012345678",
      "GET",
      undefined
    )).toEqual(["headers-unavailable"]);
  });

  it("reports only safe request body-size metadata", () => {
    expect(requestBodyBytes({ headers: { "content-length": "128" } })).toBe(128);
    expect(requestBodyBytes({ bodySize: 256 })).toBe(256);
    expect(requestBodyBytes({ headers: { "content-length": "unknown" } })).toBeNull();
    expect(requestBodyBytes({ headers: {} })).toBeNull();
  });

  it("normalizes product, document, crawler, and scheduled routes without exposing query strings", () => {
    expect(classifyProductionRoute("/deals/B012345678?market=US&affiliate=x", "fetch")).toBe("product");
    expect(classifyProductionRoute("https://dealsrky.com/blog/post-one?secret=never-output", "fetch")).toBe("article");
    expect(classifyProductionRoute("/robots.txt?probe=1", "fetch")).toBe("crawler-metadata");
    expect(classifyProductionRoute("/", "scheduled")).toBe("scheduled");
    expect(classifyProductionRoute("/unknown?token=secret", "fetch")).toBe("other");
  });
});
