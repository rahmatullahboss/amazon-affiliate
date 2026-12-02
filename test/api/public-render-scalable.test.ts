import { beforeAll, describe, expect, it } from "vitest";
import { publicationTestEnv as env, installPublicationTestSchema } from "../support/publication-schema";
import { syncPublicationCatalogBatch, withPublicationLease } from "../../server/services/public-render-catalog";
import { prepareDuePublicationPaths, scanPublicationChanges } from "../../server/services/public-render-scope-revision";
import { publishProductBatch, readPublishedProduct, runPublicationTick } from "../../server/services/public-render-publication";
beforeAll(installPublicationTestSchema);
const origin="https://dealsrky.com";
const path=(n:number)=>"/deals/S"+String(n).padStart(9,"0");
const req=(n:number,market="")=>new Request(origin+path(n)+market,{headers:{accept:"text/html"}});
const html=(body:string)=>new Response(body,{headers:{"content-type":"text/html"}});
describe("native scalable publication",()=>{
  it("enrolls real-size catalog and market variants without hidden rows, then scans and queues bounded windows",async()=>{
    const db=env.DB;
    await db.prepare(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<4715)
      INSERT INTO products(id,asin,title,image_url,marketplace,category,status,is_active,is_adult)
      SELECT 200000+n,printf('S%09d',n),'Scale '||n,'/favicon.svg','US',printf('Scale %03d',n),'active',1,0 FROM seq`).run();
    await db.prepare(`INSERT INTO products(id,asin,title,image_url,marketplace,category,status,is_active,is_adult)
      SELECT id+10000,asin,title,image_url,'CA',category,status,is_active,is_adult FROM products WHERE id BETWEEN 200001 AND 200058`).run();
    await db.prepare(`INSERT INTO products(id,asin,title,image_url,marketplace,status,is_active,is_adult) VALUES
      (220001,'H000000001','Hidden','/favicon.svg','US','active',1,1),
      (220002,'H000000002','Inactive','/favicon.svg','US','active',0,0),
      (220003,'H000000003','Pending','/favicon.svg','US','pending',1,0)`).run();
    const now=Date.now();
    let scans=0,total=0,enrolled=0;
    for(let i=0;i<20;i++){
      const result=await syncPublicationCatalogBatch(db,now);
      expect(result.scanned).toBeLessThanOrEqual(512);
      scans++;total+=result.scanned;enrolled+=result.enrolled;
      if(result.wrapped)break;
    }
    const count=await db.prepare("SELECT COUNT(*) AS n FROM public_render_publication WHERE path LIKE '/deals/S%'").first<{n:number}>();
    expect(count?.n).toBe(9488);
    expect(enrolled).toBe(count?.n);
    expect((await db.prepare("SELECT COUNT(*) AS n FROM public_render_publication WHERE path LIKE '/deals/H%'").first<{n:number}>())?.n).toBe(0);
    expect((await syncPublicationCatalogBatch(db,now)).scanned).toBe(0);
    const version="scale-qa";
    const queued=await prepareDuePublicationPaths(db,version,now,48).all<{path:string}>();
    expect(queued.results).toHaveLength(48);
    expect(queued.results.every(row=>!row.path.includes("?market"))).toBe(true);
    const queuedRead=queued.meta.rows_read;
    await db.prepare("UPDATE public_render_publication SET next_check_at=?,checked_version=?,checked_revision='old'").bind(now+86400000,version).run();
    const idle=await prepareDuePublicationPaths(db,version,now,48).all();
    expect(idle.results).toHaveLength(0);
    expect(idle.meta.rows_read).toBeLessThanOrEqual(10);
    let marked=0,windows=0,maxScopeRowsRead=0;
    for(let i=0;i<30;i++){
      const scan=await scanPublicationChanges(db,version,now);
      expect(scan.scanned).toBeLessThanOrEqual(512);
      expect(scan.queued).toBeLessThanOrEqual(512);
      marked+=scan.queued;windows++;maxScopeRowsRead=Math.max(maxScopeRowsRead,scan.scopeRowsRead);
      if(scan.wrapped)break;
    }
    expect(marked).toBe(9488);
    expect(windows).toBe(19);
    const due=await prepareDuePublicationPaths(db,version,now,48).all();
    expect(due.results).toHaveLength(48);
    console.log("PUBLICATION_SCALE "+JSON.stringify({catalogRows:total,enrolled:count?.n,catalogBatches:scans,scanWindows:windows,marked,maxScopeRowsRead,queuedRowsRead:queuedRead,idleRowsRead:idle.meta.rows_read}));
    // Run real R2 writes via the bounded scheduler, with non-rendering service
    // fixture HTML; the separate built-worker benchmark covers React HTML.
    const input={db,bucket:env.PUBLICATION_SNAPSHOTS,version,origin,autoEnroll:true,render:async(request:Request)=>html(new URL(request.url).pathname)};
    const first=await runPublicationTick(input);
    expect(first?.generated).toBe(48);
    expect(await (await readPublishedProduct({...input,request:req(1)}))?.text()).toBe(path(1));
    expect(await readPublishedProduct({...input,request:req(4715)})).toBeUndefined();
    // Force a high-ID page due and verify it can publish independently of the
    // rolling scan, then invalidate immediately, before any new scan.
    await db.prepare("UPDATE public_render_publication SET next_check_at=? WHERE next_check_at<=?").bind(now+86400000,now).run();
    await db.prepare("UPDATE public_render_publication SET next_check_at=0 WHERE path=?").bind(path(4715)).run();
    // Higher-priority stale windows may be queued by publishProductBatch;
    // use negative deadline for this explicit fixture priority.
    await db.prepare("UPDATE public_render_publication SET next_check_at=-1 WHERE path=?").bind(path(4715)).run();
    await publishProductBatch({...input,limit:1});
    expect(await (await readPublishedProduct({...input,request:req(4715)}))?.text()).toBe(path(4715));
    await db.prepare("UPDATE products SET title='Changed tail' WHERE id=204715").run();
    expect(await readPublishedProduct({...input,request:req(4715)})).toBeUndefined();
  },60000);
  it("bounds concurrent publication and leaves unstarted rows due after the deadline",async()=>{
    const db=env.DB,bucket=env.PUBLICATION_SNAPSHOTS,version="scale-concurrent-qa";
    const paths=[path(100),path(101),path(102),path(103)];
    const now=Date.now();
    await db.prepare("UPDATE public_render_publication SET next_check_at=?").bind(now+86400000).run();
    await db.batch(paths.map(p=>db.prepare("UPDATE public_render_publication SET next_check_at=-1 WHERE path=?").bind(p)));
    // Skip sweep requeueing for this intentionally controlled queue fixture.
    await scanPublicationChanges(db,version,now,512);
    await db.prepare("UPDATE public_render_publication SET next_check_at=?").bind(now+86400000).run();
    await db.batch(paths.map(p=>db.prepare("UPDATE public_render_publication SET next_check_at=-1 WHERE path=?").bind(p)));
    let active=0,peak=0,started=0;
    const startedTwo = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const deadline=now+5000;
    const options={
      db,bucket,version,origin,limit:4,concurrency:2,deadline,
      render:async request=>{
        active++;peak=Math.max(peak,active);started++;
        if(started===2)startedTwo.resolve();
        await release.promise;
        active--;
        return html(new URL(request.url).pathname);
      },
    };
    const run=publishProductBatch(options);
    await startedTwo.promise;
    expect(peak).toBe(2);
    // Simulate crossing the callback deadline while both in-flight rows drain.
    options.deadline=Date.now()-1;
    release.resolve();
    expect(await run).toMatchObject({checked:2,generated:2,failed:0});
    expect(started).toBe(2);
    for(const pending of paths.slice(2)){
      expect(await db.prepare("SELECT next_check_at FROM public_render_publication WHERE path=?").bind(pending).first("next_check_at")).toBe(-1);
    }
    const expired=await publishProductBatch({db,bucket,version,origin,limit:2,concurrency:2,deadline:Date.now()-1,render:async()=>{throw Error("must not render");}});
    expect(expired.checked).toBe(0);
  },15000);
  it("excludes overlapping scheduler invocations and recovers expired leases",async()=>{
    const db=env.DB;
    let release!:()=>void,started!:()=>void;
    const gate=new Promise<void>(resolve=>{release=resolve;});
    const ready=new Promise<void>(resolve=>{started=resolve;});
    const first=withPublicationLease(db,async()=>{started();await gate;return "first";});
    await ready;
    expect(await withPublicationLease(db,async()=>"overlap")).toBeUndefined();
    release();expect(await first).toBe("first");
    expect(await withPublicationLease(db,async()=>"next")).toBe("next");
    await db.prepare("UPDATE public_render_scheduler_state SET lease_token='expired',lease_until=1 WHERE id=1").run();
    expect(await withPublicationLease(db,async()=>"recovered")).toBe("recovered");
    const row=await db.prepare("SELECT lease_token,lease_until FROM public_render_scheduler_state WHERE id=1").first();
    expect(row).toMatchObject({lease_token:"",lease_until:0});
  });
  it("does not return R2 failures, corrupt headers or an object invalidated during lookup",async()=>{
    const db=env.DB,bucket=env.PUBLICATION_SNAPSHOTS,version="scale-qa";
    const input={db,bucket,version,origin,render:async()=>html("current")};
    // This fixture reuses the catalog generated by the first test in this file.
    await db.prepare("UPDATE public_render_publication SET next_check_at=-1 WHERE path=?").bind(path(1)).run();
    await publishProductBatch({...input,limit:1});
    const request=req(1);
    const makeBucket=(get:R2Bucket["get"])=>new Proxy(bucket,{get(target,key){if(key==="get")return get;const value=Reflect.get(target,key);return typeof value==="function"?value.bind(target):value;}}) as R2Bucket;
    let reads=0;
    const broken=makeBucket((async()=>{reads++;throw Error("synthetic R2 outage");}) as R2Bucket["get"]);
    expect(await readPublishedProduct({...input,bucket:broken,request})).toBeUndefined();
    expect(reads).toBe(1);
    const object=(await bucket.list({prefix:"durable/"})).objects.find(o=>o.key.includes(path(1)+"/")&&o.key.includes(version));
    expect(object).toBeDefined();
    const stored=await bucket.get(object!.key);
    expect(stored).not.toBeNull();
    const bytes=await stored!.arrayBuffer(),metadata=stored!.customMetadata!;
    await bucket.put(object!.key,bytes,{customMetadata:{...metadata,headers:JSON.stringify([["content-type","text/html"],["set-cookie","bad=1"]])}});
    expect(await readPublishedProduct({...input,request})).toBeUndefined();
    await bucket.put(object!.key,bytes,{customMetadata:metadata});
    const racing=makeBucket((async(key:string)=>{
      const result=await bucket.get(key);
      await db.prepare("UPDATE products SET title='Race mutation' WHERE id=200001").run();
      return result;
    }) as R2Bucket["get"]);
    expect(await readPublishedProduct({...input,bucket:racing,request})).toBeUndefined();
    reads=0;
    expect(await readPublishedProduct({...input,bucket:broken,request})).toBeUndefined();
    // R2-first trades a stale-slot lookup for eliminating the initial D1
    // request. The authoritative revision check still rejects stale bodies.
    expect(reads).toBe(1);
  });
});
