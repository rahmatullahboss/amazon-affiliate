import { createPublicRenderKey, isPublicProductRenderEligible } from "./public-product-render-cache";
import { advancePublicationReceipt, listDuePublicationPaths, readPublicationState, readScopedRenderRevision, scanPublicationChanges } from "./public-render-scope-revision";
import { syncPublicationCatalogBatch, withPublicationLease } from "./public-render-catalog";
import { createRenderSnapshotStore, readVerifiedDurableSnapshot } from "./public-render-snapshot-store";

type PublicationInput = {
  db: D1Database;
  bucket: R2Bucket;
  version: string;
  origin: string;
};
const validVersion = (version: string) => /^[a-zA-Z0-9_-]{1,100}$/.test(version);
const validPath = (path: string) => /^\/deals\/[A-Z0-9]{10}(?:\?market=(?:US|CA|UK|DE|IT|FR|ES))?$/.test(path);
const requestFor = (origin: string, path: string) => new Request(new URL(path, origin), { headers: { accept: "text/html" } });

// Visitor path: read-only. Never create a snapshot or schedule regeneration.
// The current primary-D1 revision also verifies eligibility and enrollment.
export async function readPublishedProduct(input: PublicationInput & { request: Request; url?:URL }): Promise<Response | undefined> {
  const url=input.url??new URL(input.request.url);
  if (!validVersion(input.version) || !isPublicProductRenderEligible(input.request,url) ||
      url.origin !== input.origin) return undefined;
  try {
    const saved=await readVerifiedDurableSnapshot(input.bucket,url,input.version,async()=>{
        const state=await readPublicationState(input.db,input.request,url);
        if(!state||!state.checkedVersion)return null;
        if(state.checkedVersion===input.version&&state.checkedRevision!==state.revision)return null;
        return state.revision;
      });
    if(!saved)return undefined;
    saved.headers.set("X-Publication-Render","HIT");
    return saved;
  } catch {
    return undefined;
  }
}

const RECONCILE_MS = 24 * 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;

// Bounded scheduled publication, independent of visitor demand.
// Bounded indexed queue, with rolling scope discovery; never scan all enrolled paths at once.
// Unchanged documents reuse their stored revision without invoking React.
export async function publishProductBatch(input: PublicationInput & {
  render: (request: Request) => Promise<Response>;
  limit?: number;
  skipIdleScan?: boolean;
  deadline?: number;
  concurrency?: number;
}) {
  const result = { checked: 0, generated: 0, unchanged: 0, hidden: 0, failed: 0 };
  if (!validVersion(input.version)) return result;
  const limit = Math.min(48, Math.max(1, Math.floor(input.limit ?? 8)));
  if (!Number.isFinite(limit)) throw new Error("Invalid publication batch size");
  // Each lane has independent render/receipt state. At most two documents
  // render concurrently; this bounds streams, memory and D1/R2 connections.
  // The lease and per-row revision CAS remain authoritative.
  const concurrency = input.concurrency ?? 1;
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 2)
    throw new Error("Invalid publication concurrency");
  if(input.deadline!==undefined&&Date.now()>=input.deadline)return result;
  const now = Date.now();
  await scanPublicationChanges(input.db,input.version,now,undefined,input.skipIdleScan);
  const results = await listDuePublicationPaths(input.db,input.version,now,limit);
  const store = createRenderSnapshotStore(input.bucket, { durable: true });
  async function publishOne({ path, dirty_token, current_revision, checked_version, checked_revision }: typeof results[number]) {
    result.checked++;
    let outcome:"generated"|"unchanged"|"hidden"|"failed"="failed";
    let delay = RETRY_MS;
    try {
      if (!validPath(path)) { outcome="failed"; return; }
      const request = requestFor(input.origin, path);
      // The bounded due query already read the primary database revision.
      // Never promote it without the post-render/post-storage checks below.
      if (current_revision === "hidden") { outcome="hidden"; delay = RECONCILE_MS; return; }
      if (!/^(?:0|[a-f0-9]{32})(?:-(?:0|[a-f0-9]{32})){2}$/.test(current_revision)) { outcome="failed"; return; }
      const revision = current_revision;
      const key = createPublicRenderKey(request, input.version, revision);
      // Refresh before expiry so the reconciliation interval cannot
      // leave a valid unchanged page without a snapshot until the next check.
      // First generation or changed revision cannot reuse the prior receipt.
      if (checked_version===input.version && checked_revision===revision &&
          await store.has(key, RECONCILE_MS + 15 * 60 * 1000)) {
        outcome="unchanged";
        delay = RECONCILE_MS;
        return;
      }
      const response = await input.render(request);
      if (response.status !== 200 || !response.body ||
          !/^text\/html(?:;|$)/i.test(response.headers.get("content-type") ?? "") ||
          ["set-cookie", "vary", "location"].some(name => response.headers.has(name))) {
        await response.body?.cancel();
        outcome="failed";
        return;
      }
      if (await readScopedRenderRevision(input.db, request) !== revision) {
        await response.body.cancel();
        outcome="failed";
        return;
      }
      if (!await store.put(key, response)) { outcome="failed"; return; }
      // The atomic post-storage revision/receipt check in finally decides
      // whether this completed R2 write can be counted as published.
      outcome="generated";
      delay = RECONCILE_MS;
    } catch {
      outcome="failed";
    } finally {
      // A concurrent mutation remains due because the persisted revision
      // is the one selected before generation, never a newer revision.
      // Enrollment CAS also protects remove/re-enroll races.
      try {
        const checked=Date.now();
        if(!validPath(path)||!await advancePublicationReceipt(input.db,{
          path,dirtyToken:dirty_token,revision:current_revision,version:input.version,
          checked,nextCheckAt:checked+delay
        }))outcome="failed";
      } catch {
        // A transient D1 failure must leave this row due, not abort the rest
        // of the bounded batch or pretend that its queue receipt was saved.
        outcome="failed";
      }
      result[outcome]++;
    }
  }
  let cursor = 0;
  async function drain() {
    while (cursor < results.length) {
      if (input.deadline !== undefined && Date.now() >= input.deadline) return;
      const row = results[cursor++];
      await publishOne(row);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, results.length) }, drain));
  return result;
}

// Only scheduled execution may enroll/generate. Publication is still opt-in;
// a failed or overlapping tick must not affect visitor SSR.
export async function runPublicationTick(input: PublicationInput & {
  render: (request: Request) => Promise<Response>;
  autoEnroll: boolean;
}) {
  return withPublicationLease(input.db,async()=>{
    const deadline=Date.now()+45_000;
    const catalog=input.autoEnroll?await syncPublicationCatalogBatch(input.db):undefined;
    const result=await publishProductBatch({...input,limit:input.autoEnroll?48:8,skipIdleScan:true,deadline,concurrency:input.autoEnroll?2:1});
    return {...result,...(catalog?{catalog}:{})};
  });
}
