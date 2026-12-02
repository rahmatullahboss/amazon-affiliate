function acceptsHtml(accept: string | null): boolean {
  if (accept === null) return true;
  return accept.split(",").some((range) => {
    const [mediaType, ...parameters] = range.split(";");
    const qualityParameter = parameters.find((parameter) => /^q\s*=/i.test(parameter.trim()));
    const quality = qualityParameter ? Number(qualityParameter.split("=", 2)[1]?.trim()) : 1;
    if (!(quality > 0)) return false;
    const normalized = mediaType.trim().toLowerCase();
    return normalized === "text/html" || normalized === "text/*" || normalized === "*/*";
  });
}

export function isPublicProductRenderEligible(request: Request, url = new URL(request.url)): boolean {
  return request.method === "GET" && /^\/deals\/[A-Z0-9]{10}$/.test(url.pathname)
    && (!url.search || /^\?market=(US|CA|UK|DE|IT|FR|ES)$/.test(url.search))
    && acceptsHtml(request.headers.get("accept"))
    && (!request.headers.has("sec-fetch-dest") || request.headers.get("sec-fetch-dest") === "document")
    && !["cookie", "authorization", "cf-access-jwt-assertion", "range", "if-none-match", "if-modified-since", "if-match", "if-unmodified-since", "if-range", "pragma"].some((header) => request.headers.has(header))
    && !/no-cache|no-store|max-age\s*=\s*0/i.test(request.headers.get("cache-control") ?? "");
}

export function createPublicRenderKey(request: Request, version: string, revision: string): Request {
  const url = new URL(request.url);
  url.searchParams.append("__render_version", version);
  url.searchParams.append("__render_revision", revision);
  return new Request(url);
}
