import { describe, expect, it } from "vitest";
import {
  applyPreviewNoIndex,
  applyPreviewVersion,
  isAuthorizedPreviewPublicationTick,
  previewRobotsTxt,
  publicationOriginSetting,
} from "../../server/utils/preview-runtime";

const token = ["cpu-preview", "test", "token", "0123456789", "abcdefghijklmnop"].join("-");

describe("isolated Worker Preview runtime guards", () => {
  it("requires an explicitly configured non-production HTTPS Preview origin", () => {
    const production = "https://dealsrky.com";
    for (const value of [undefined, "", " ", "invalid", "http://preview.invalid", production,
      "https://www.dealsrky.com", "https://dealsrky.com.", "https://preview.invalid:8443", "https://preview.invalid/path",
      "https://preview.invalid?q=1", "https://preview.invalid/#hash",
      "https://user@preview.invalid"]) {
      expect(publicationOriginSetting("preview", value, production)).toBeNull();
    }
    expect(publicationOriginSetting("preview", "https://preview.invalid/", production)).toBe("https://preview.invalid");
    expect(publicationOriginSetting("production", "", production)).toBe(production);
    expect(publicationOriginSetting("production", production, production)).toBe(production);
  });
  it("authorizes only a Preview POST with the exact Preview-only secret", () => {
    const request = new Request("https://preview.invalid/__preview/publication-tick", {
      method: "POST",
      headers: { "x-dealsrky-preview-auth": token },
    });
    expect(isAuthorizedPreviewPublicationTick({ ENVIRONMENT: "preview", PREVIEW_PUBLISHER_AUTH: token }, request)).toBe(true);
    expect(isAuthorizedPreviewPublicationTick({ ENVIRONMENT: "production", PREVIEW_PUBLISHER_AUTH: token }, request)).toBe(false);
    expect(isAuthorizedPreviewPublicationTick({ ENVIRONMENT: "preview" }, request)).toBe(false);
    expect(isAuthorizedPreviewPublicationTick({ ENVIRONMENT: "preview", PREVIEW_PUBLISHER_AUTH: "short" }, request)).toBe(false);
    expect(isAuthorizedPreviewPublicationTick({ ENVIRONMENT: "preview", PREVIEW_PUBLISHER_AUTH: token }, new Request(request.url, { method: "GET", headers: request.headers }))).toBe(false);
    expect(isAuthorizedPreviewPublicationTick({ ENVIRONMENT: "preview", PREVIEW_PUBLISHER_AUTH: token }, new Request(request.url, { method: "POST", headers: { "x-dealsrky-preview-auth": "wrong-token" } }))).toBe(false);
  });

  it("attaches exact deployment provenance only to Preview responses", () => {
    const version = { id: "preview-version-qa" };
    expect(applyPreviewVersion(new Headers(), { ENVIRONMENT: "preview", PUBLICATION_VERSION: version }).get("X-DealsRky-Preview-Version")).toBe(version.id);
    expect(applyPreviewVersion(new Headers(), { ENVIRONMENT: "preview" }).has("X-DealsRky-Preview-Version")).toBe(false);
    expect(applyPreviewVersion(new Headers(), { ENVIRONMENT: "production", PUBLICATION_VERSION: version }).has("X-DealsRky-Preview-Version")).toBe(false);
  });

  it("blocks all crawler paths and omits the production sitemap on Preview only", () => {
    expect(previewRobotsTxt("preview")).toBe("User-agent: *\nDisallow: /\n");
    expect(previewRobotsTxt("production")).toBeNull();
    expect(previewRobotsTxt(undefined)).toBeNull();
  });

  it("adds no-index response policy only in Preview", () => {
    const previewHeaders = applyPreviewNoIndex(new Headers(), "preview");
    expect(previewHeaders.get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");
    const productionHeaders = applyPreviewNoIndex(new Headers(), "production");
    expect(productionHeaders.has("X-Robots-Tag")).toBe(false);
  });
});
