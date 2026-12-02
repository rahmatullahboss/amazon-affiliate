// Bounded, restartable discovery of eligible catalog paths. No visitor writes.
export const PUBLICATION_CATALOG_BATCH = 512;
const CATALOG_RESCAN_MS = 60 * 60 * 1000;
export async function syncPublicationCatalogBatch(db:D1Database,now=Date.now()) {
  const state=await db.prepare("SELECT catalog_after,catalog_next_at FROM public_render_scheduler_state WHERE id=1").first<{catalog_after:number;catalog_next_at:number}>();
  if(!state)throw Error("Missing publication scheduler state");
  if(state.catalog_next_at>now)return {scanned:0,enrolled:0,wrapped:false};
  const {results}=await db.prepare("SELECT id FROM products WHERE id>? ORDER BY id LIMIT ?")
    .bind(state.catalog_after,PUBLICATION_CATALOG_BATCH).all<{id:number}>();
  const last=results.at(-1)?.id??state.catalog_after;
  const wrapped=results.length<PUBLICATION_CATALOG_BATCH;
  const next=wrapped?0:last;
  // Enroll canonical URLs first, plus existing supported market variants. Use
  // current visibility in the INSERT itself, not a stale JS projection.
  const visible=`id>?1 AND id<=?2 AND is_active=1 AND status='active' AND is_adult=0
    AND length(asin)=10 AND asin NOT GLOB '*[^A-Z0-9]*'`;
  const statements=[
    db.prepare(`INSERT OR IGNORE INTO public_render_publication(path,priority)
      SELECT '/deals/'||asin,1 FROM products WHERE ${visible} RETURNING path`).bind(state.catalog_after,last),
    db.prepare(`INSERT OR IGNORE INTO public_render_publication(path,priority)
      SELECT '/deals/'||asin||'?market='||marketplace,0 FROM products WHERE ${visible}
      AND marketplace COLLATE BINARY IN ('US','CA','UK','DE','IT','FR','ES') RETURNING path`).bind(state.catalog_after,last),
    db.prepare(`UPDATE public_render_scheduler_state SET catalog_after=?,catalog_next_at=?
      WHERE id=1 AND catalog_after=? AND catalog_next_at=?`)
      .bind(next,wrapped?now+CATALOG_RESCAN_MS:now,state.catalog_after,state.catalog_next_at),
  ];
  const [canonical,market]=await db.batch(statements);
  // D1 meta.changes includes trigger side effects; RETURNING counts only
  // publication rows inserted by these statements.
  return {scanned:results.length,enrolled:(canonical.results?.length??0)+(market.results?.length??0),wrapped};
}
// One active tick at a time, with expiry for interruption/crash recovery.
// A token-qualified release cannot clear a newer invocation's lease.
export async function withPublicationLease<T>(db:D1Database,run:()=>Promise<T>,now=Date.now()):Promise<T|undefined>{
  const token=crypto.randomUUID();
  const claim=await db.prepare(`UPDATE public_render_scheduler_state SET lease_token=?,lease_until=?
    WHERE id=1 AND lease_until<=?`).bind(token,now+4*60*1000,now).run();
  if(claim.meta.changes!==1)return undefined;
  try{return await run();}
  finally{await db.prepare("UPDATE public_render_scheduler_state SET lease_token='',lease_until=0 WHERE id=1 AND lease_token=?").bind(token).run();}
}
