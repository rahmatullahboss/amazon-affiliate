import { describe,it,expect } from "vitest";
import { publicationTestEnv as env,installPublicationTestSchema } from "../support/publication-schema";
import { publishProductBatch,readPublishedProduct } from "../../server/services/public-render-publication";

describe("publication operation budget",()=>{
  it("reduces generation reads and verifies existing slot keys for every supported market",async()=>{
    await installPublicationTestSchema();
    const db=env.DB,bucket=env.PUBLICATION_SNAPSHOTS,origin="https://dealsrky.com",version="op-budget-qa";
    const path="/deals/V000000001";
    const markets=["US","CA","UK","DE","IT","FR","ES"];
    await db.prepare("INSERT INTO products(id,asin,title,image_url,marketplace,category,status,is_active,is_adult) VALUES(290001,'V000000001','Fixture','/favicon.svg','US','Operation QA','active',1,0)").run();
    const paths=[path,...markets.map(m=>path+"?market="+m)];
    await db.batch(paths.map(p=>db.prepare("INSERT INTO public_render_publication(path) VALUES(?)").bind(p)));
    let revisionReads=0,receiptWrites=0,heads=0,renders=0;
    const measuredDb=new Proxy(db,{get(target,key){
      if(key==="prepare")return (sql:string)=>{
        if(sql.includes("FROM public_render_publication e CROSS JOIN products selected"))revisionReads++;
        if(sql.includes("UPDATE public_render_publication\n    SET last_checked_at"))receiptWrites++;
        return target.prepare(sql);
      };
      const value=Reflect.get(target,key);
      return typeof value==="function"?value.bind(target):value;
    }}) as D1Database;
    const measuredBucket=new Proxy(bucket,{get(target,key){
      if(key==="head")return (name:string)=>{heads++;return target.head(name);};
      const value=Reflect.get(target,key);
      return typeof value==="function"?value.bind(target):value;
    }}) as R2Bucket;
    const input={db:measuredDb,bucket:measuredBucket,origin,version,render:async(request:Request)=>{
      renders++;const url=new URL(request.url);
      return new Response(url.pathname+url.search,{headers:{"content-type":"text/html"}});
    }};
    expect((await publishProductBatch(input)).generated).toBe(8);
    expect(revisionReads).toBe(8);expect(receiptWrites).toBe(8);expect(heads).toBe(0);expect(renders).toBe(8);
    revisionReads=0;
    for(const p of paths){
      expect(await (await readPublishedProduct({...input,request:new Request(origin+p,{headers:{accept:"text/html"}})}))?.text()).toBe(p);
    }
    expect(revisionReads).toBe(8);
    await db.prepare("UPDATE public_render_publication SET next_check_at=0").run();
    revisionReads=0;receiptWrites=0;heads=0;
    expect((await publishProductBatch(input)).unchanged).toBe(8);
    expect(revisionReads).toBe(0);expect(receiptWrites).toBe(8);expect(heads).toBe(8);expect(renders).toBe(8);
    await db.prepare("UPDATE products SET title='changed' WHERE id=290001").run();
    revisionReads=0;receiptWrites=0;heads=0;
    expect((await publishProductBatch(input)).generated).toBe(8);
    expect(revisionReads).toBe(8);expect(receiptWrites).toBe(8);expect(heads).toBe(0);
    console.log("PUBLICATION_OPERATION_BUDGET "+JSON.stringify({paths:8,newRevisionReadsPerGeneration:1,newHeadPerGeneration:0,newRevisionReadsPerUnchanged:0,headPerUnchanged:1,atomicReceiptPerChecked:1,revisionReadsPerHit:1}));
  });
});
