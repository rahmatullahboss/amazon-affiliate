import { isPublicProductRenderEligible } from "./public-product-render-cache";
import { readPublicationState } from "./public-render-scope-revision";
import { readVerifiedDurableSnapshot } from "./public-render-snapshot-store";

// Keep the visitor's read-only path separate from scheduler enrollment,
// queue scanning, leases and rendering. A cold visitor never initializes
// the publisher's module graph merely to look up an immutable snapshot.
export type PublicationInput = {
  db: D1Database;
  bucket: R2Bucket;
  version: string;
  origin: string;
};

export const validPublicationVersion = (version: string) => /^[a-zA-Z0-9_-]{1,100}$/.test(version);

export async function readPublishedProduct(input: PublicationInput & { request: Request; url?: URL }): Promise<Response | undefined> {
  const url = input.url ?? new URL(input.request.url);
  if (!validPublicationVersion(input.version) || !isPublicProductRenderEligible(input.request, url) ||
      url.origin !== input.origin) return undefined;
  try {
    const saved = await readVerifiedDurableSnapshot(input.bucket, url, input.version, async () => {
      const state = await readPublicationState(input.db, input.request, url);
      if (!state || !state.checkedVersion) return null;
      if (state.checkedVersion === input.version && state.checkedRevision !== state.revision) return null;
      return state.revision;
    });
    if (!saved) return undefined;
    saved.headers.set("X-Publication-Render", "HIT");
    return saved;
  } catch {
    return undefined;
  }
}
