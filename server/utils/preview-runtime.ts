export type PreviewRuntimeEnvironment = {
  ENVIRONMENT?: string;
  PREVIEW_PUBLISHER_AUTH?: string;
  PUBLICATION_VERSION?: { id: string };
};

export function isAuthorizedPreviewPublicationTick(
  env: PreviewRuntimeEnvironment,
  request: Request,
): boolean {
  const expectedAuth = env.PREVIEW_PUBLISHER_AUTH;
  return env.ENVIRONMENT === "preview" &&
    request.method === "POST" &&
    typeof expectedAuth === "string" &&
    expectedAuth.length >= 32 &&
    request.headers.get("x-dealsrky-preview-auth") === expectedAuth;
}

// Preview publication must use an explicitly configured HTTPS origin, never
// the Production fallback or an origin derived from incoming request headers.
export function publicationOriginSetting(environment: string | undefined, configured: string | undefined, productionOrigin: string): string | null {
  if (environment !== "preview") return configured || productionOrigin;
  if (!configured?.trim()) return null;
  try {
    const url = new URL(configured);
    const production = new URL(productionOrigin);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.hostname.endsWith(".") ||
        url.pathname !== "/" || url.search || url.hash ||
        url.hostname === production.hostname ||
        url.hostname.endsWith("." + production.hostname) ||
        production.hostname.endsWith("." + url.hostname)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

// Attach provenance only on the isolated Preview, never Production.
export function applyPreviewVersion(headers: Headers, env: PreviewRuntimeEnvironment): Headers {
  if (env.ENVIRONMENT === "preview" && env.PUBLICATION_VERSION?.id) {
    headers.set("X-DealsRky-Preview-Version", env.PUBLICATION_VERSION.id);
  }
  return headers;
}

export function previewRobotsTxt(environment?: string): string | null {
  return environment === "preview" ? "User-agent: *\nDisallow: /\n" : null;
}

export function applyPreviewNoIndex(headers: Headers, environment?: string): Headers {
  if (environment === "preview") {
    headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  }
  return headers;
}
