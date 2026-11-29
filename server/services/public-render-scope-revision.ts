// Primary-D1 revision guard; never trust a revision from an edge cache.
const trimChars="char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279)";
export const PUBLICATION_SCAN_LIMIT = 512;
type DuePath = {path:string;dirty_token:string;current_revision:string;checked_version:string;checked_revision:string};
type ScanPath = DuePath & {next_check_at:number};
function identities(candidateSql:string) {
  return `
    WITH candidates AS MATERIALIZED (${candidateSql}),
    chosen AS MATERIALIZED (
      SELECT e.*, substr(e.path,8,10) AS asin,
        COALESCE(
          (SELECT p.id FROM products p
            WHERE p.asin=substr(e.path,8,10) AND p.is_active=1 AND p.status='active' AND p.is_adult=0
              AND substr(e.path,18)<>'' AND p.marketplace COLLATE BINARY=substr(e.path,26)
            ORDER BY p.created_at DESC,p.id DESC LIMIT 1),
          (SELECT p.id FROM products p
            WHERE p.asin=substr(e.path,8,10) AND p.is_active=1 AND p.status='active' AND p.is_adult=0
            ORDER BY p.created_at DESC,p.id DESC LIMIT 1)
        ) AS selected_id
      FROM candidates e
    ), identities AS MATERIALIZED (
      SELECT c.path,c.dirty_token,c.last_checked_at,c.next_check_at,c.checked_version,c.checked_revision,c.priority,
        CASE WHEN c.selected_id IS NULL THEN 'hidden' ELSE
          COALESCE((SELECT revision FROM public_render_scope_revision WHERE kind='global' AND scope_key=''),'0') || '-' ||
          COALESCE((SELECT revision FROM public_render_scope_revision WHERE kind='asin' AND scope_key=c.asin),'0') || '-' ||
          CASE WHEN p.category IS NULL OR trim(p.category,${trimChars})=''
            THEN COALESCE((SELECT revision FROM public_render_scope_revision WHERE kind='fallback' AND scope_key=''),'0')
            ELSE COALESCE((SELECT revision FROM public_render_scope_revision WHERE kind='category' AND scope_key=p.category),'0')
          END
        END AS current_revision
      FROM chosen c LEFT JOIN products p ON p.id=c.selected_id
    )
  `;
}
function boundedLimit(limit:number,max:number) {
  if(!Number.isFinite(limit))throw Error("Invalid publication limit");
  return Math.min(max,Math.max(1,Math.floor(limit)));
}
export function prepareDuePublicationPaths(db:D1Database,_version:string,now:number,limit:number) {
  // Limit the index scan BEFORE evaluating any product/scope revisions.
  return db.prepare(identities(`
    SELECT * FROM public_render_publication INDEXED BY idx_public_render_publication_queue
    WHERE next_check_at<=?1 ORDER BY next_check_at,priority DESC,path LIMIT ?2
  `)+`SELECT path,dirty_token,current_revision,checked_version,checked_revision FROM identities ORDER BY next_check_at,priority DESC,path`)
    .bind(now,boundedLimit(limit,64));
}
export async function listDuePublicationPaths(db:D1Database,version:string,now:number,limit:number) {
  return (await prepareDuePublicationPaths(db,version,now,limit).all<DuePath>()).results;
}

// A single primary-D1 statement verifies the *current* scope and enrollment
// token and advances the receipt. This is stronger than a separate post-PUT
// read followed by an UPDATE: no mutation can occur between verification and
// receipt advancement. The same selection logic as the bounded queue is used.
export async function advancePublicationReceipt(db:D1Database,input:{
  path:string;dirtyToken:string;revision:string;version:string;checked:number;nextCheckAt:number;
}):Promise<boolean>{
  const statement=db.prepare(identities(`
    SELECT * FROM public_render_publication WHERE path=?1
  `)+`UPDATE public_render_publication
    SET last_checked_at=?4,next_check_at=?5,checked_version=?6,checked_revision=?3
    WHERE path=?1 AND dirty_token=?2 AND EXISTS(
      SELECT 1 FROM identities WHERE path=?1 AND dirty_token=?2 AND current_revision=?3
    )`);
  const result=await statement.bind(input.path,input.dirtyToken,input.revision,input.checked,input.nextCheckAt,input.version).run();
  return result.meta.changes===1;
}
// A rolling keyset sweep queues stale revisions without scanning the entire
// catalog every callback or fan-out writes on the catalog mutation path.
export async function scanPublicationChanges(db:D1Database,version:string,now:number,limit=PUBLICATION_SCAN_LIMIT,skipIdle=false) {
  limit=boundedLimit(limit,PUBLICATION_SCAN_LIMIT);
  // All application product/mapping changes already bump fallback; shared
  // tracking/settings changes bump global. Never add a write to every mutation.
  // Periodic reconciliation still covers direct scope/queue repairs.
  const state=await db.prepare(`SELECT scan_after,scan_signal,scan_version,scanned_signal,scanned_version,scanned_at,
    COALESCE((SELECT revision FROM public_render_scope_revision WHERE kind='fallback' AND scope_key=''),'0') || ':' ||
    COALESCE((SELECT revision FROM public_render_scope_revision WHERE kind='global' AND scope_key=''),'0') AS signal
    FROM public_render_scheduler_state WHERE id=1`).first<{scan_after:string;scan_signal:string;scan_version:string;scanned_signal:string;scanned_version:string;scanned_at:number;signal:string}>();
  if(!state)throw Error("Missing publication scheduler state");
  if(skipIdle&&!state.scan_after&&state.scanned_version===version&&state.scanned_signal===state.signal
    &&now-state.scanned_at>=0&&now-state.scanned_at<15*60*1000)
    return {scanned:0,queued:0,wrapped:true,scopeRowsRead:0};
  const cursor=state.scan_version===version?state.scan_after:"";
  const signal=cursor?state.scan_signal:state.signal;
  const scan=await db.prepare(identities(`
    SELECT * FROM public_render_publication WHERE path>?1 ORDER BY path LIMIT ?2
  `)+`SELECT path,dirty_token,current_revision,checked_version,checked_revision,next_check_at FROM identities ORDER BY path`)
    .bind(cursor,limit).all<ScanPath>();
  const {results}=scan;
  const changed=results.filter(row=>row.next_check_at>now&&(row.checked_version!==version||row.checked_revision!==row.current_revision));
  const statements:D1PreparedStatement[]=[];
  for(let i=0;i<changed.length;i+=80){
    const paths=changed.slice(i,i+80).map(row=>row.path);
    statements.push(db.prepare(`UPDATE public_render_publication SET next_check_at=0
      WHERE next_check_at>? AND path IN (${paths.map(()=>"?").join(",")})`).bind(now,...paths));
  }
  const next=results.length===limit?results.at(-1)!.path:"";
  // Record the signal from the START of a sweep, not its end. If a
  // mutation happened behind the cursor, a further sweep remains necessary.
  statements.push(db.prepare(`UPDATE public_render_scheduler_state SET scan_after=?,scan_signal=?,scan_version=?,
    scanned_signal=CASE WHEN ?='' THEN ? ELSE scanned_signal END,
    scanned_version=CASE WHEN ?='' THEN ? ELSE scanned_version END,
    scanned_at=CASE WHEN ?='' THEN ? ELSE scanned_at END
    WHERE id=1 AND scan_after=? AND scan_version=? AND scan_signal=?`)
    .bind(next,signal,version,next,signal,next,version,next,now,state.scan_after,state.scan_version,state.scan_signal));
  if(statements.length)await db.batch(statements);
  return {scanned:results.length,queued:changed.length,wrapped:next==="",scopeRowsRead:scan.meta.rows_read};
}
export async function readPublicationState(db:D1Database,request:Request,url=new URL(request.url)):Promise<{revision:string;checkedVersion:string;checkedRevision:string}|null>{
  const asin=url.pathname.split("/").at(-1);
  if(!asin||!/^[A-Z0-9]{10}$/.test(asin))return null;
  const market=url.searchParams.get("market")?.toUpperCase()??null;
  const row=await db.prepare(`
  SELECT
    COALESCE((SELECT revision FROM public_render_scope_revision WHERE kind='global' AND scope_key=''),'0') AS shared_revision,
    COALESCE((SELECT revision FROM public_render_scope_revision WHERE kind='asin' AND scope_key=?1),'0') AS asin_revision,
    CASE WHEN selected.category IS NULL OR trim(selected.category,${trimChars})=''
      THEN COALESCE((SELECT revision FROM public_render_scope_revision WHERE kind='fallback' AND scope_key=''),'0')
      ELSE COALESCE((SELECT revision FROM public_render_scope_revision WHERE kind='category' AND scope_key=selected.category),'0')
    END AS related_revision
    , e.checked_version, e.checked_revision
  FROM public_render_publication e CROSS JOIN products selected
  WHERE e.path=?3 AND selected.id=COALESCE(
    (SELECT id FROM products WHERE ?2 IS NOT NULL AND asin=?1
      AND marketplace COLLATE BINARY=?2 AND is_active=1 AND status='active' AND is_adult=0
      ORDER BY created_at DESC,id DESC LIMIT 1),
    (SELECT id FROM products WHERE asin=?1 AND is_active=1 AND status='active' AND is_adult=0
      ORDER BY created_at DESC,id DESC LIMIT 1)
  )
  `).bind(asin,market,url.pathname+url.search).first<{shared_revision:string;asin_revision:string;related_revision:string;checked_version:string;checked_revision:string}>();
  if(!row)return null;
  const parts=[row.shared_revision,row.asin_revision,row.related_revision];
  return parts.every(x=>/^(?:0|[a-f0-9]{32})$/.test(x))?{revision:parts.join("-"),checkedVersion:row.checked_version,checkedRevision:row.checked_revision}:null;
}
export async function readScopedRenderRevision(db:D1Database,request:Request):Promise<string|null>{
  return (await readPublicationState(db,request))?.revision??null;
}
