import {beforeAll,describe,it,expect} from "vitest";
import {publicationTestEnv as env,installPublicationTestSchema} from "../support/publication-schema";
import {scanPublicationChanges} from "../../server/services/public-render-scope-revision";
import {publishProductBatch,readPublishedProduct,runPublicationTick} from "../../server/services/public-render-publication";
beforeAll(installPublicationTestSchema);
const origin="https://dealsrky.com",version="checkpoint-qa";
const path=(n:number)=>"/deals/E"+String(n).padStart(9,"0");
const request=(n:number)=>new Request(origin+path(n),{headers:{accept:"text/html"}});
const html=()=>new Response("fixture HTML",{headers:{"content-type":"text/html"}});
describe("publication scheduler checkpoint and body failure",()=>{
 it("skips unchanged sweeps, and repeats after a mutation behind an in-progress cursor",async()=>{
  const db=env.DB,now=Date.now();
  await db.prepare(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<3)
   INSERT INTO products(id,asin,title,image_url,marketplace,category,status,is_active,is_adult)
   SELECT 260000+n,printf('E%09d',n),'Epoch '||n,'/favicon.svg','US','Epoch '||n,'active',1,0 FROM seq`).run();
  await db.prepare("INSERT INTO public_render_publication(path) SELECT '/deals/'||asin FROM products WHERE id BETWEEN 260001 AND 260003").run();
  const input={db,bucket:env.PUBLICATION_SNAPSHOTS,origin,version,render:async()=>html(),autoEnroll:false};
  expect((await runPublicationTick(input))?.generated).toBe(3);
  expect((await scanPublicationChanges(db,version,Date.now(),512,true)).scanned).toBe(0);
  await db.prepare("UPDATE products SET title='Dirty last' WHERE id=260003").run();
  expect((await scanPublicationChanges(db,version,Date.now(),1,true)).scanned).toBe(1);
  await db.prepare("UPDATE products SET title='Dirty behind cursor' WHERE id=260001").run();
  expect((await scanPublicationChanges(db,version,Date.now(),1,true)).scanned).toBe(1);
  expect((await scanPublicationChanges(db,version,Date.now(),1,true)).scanned).toBe(1);
  expect((await scanPublicationChanges(db,version,Date.now(),1,true)).wrapped).toBe(true);
  expect(await readPublishedProduct({...input,request:request(1)})).toBeUndefined();
  const rescan=await scanPublicationChanges(db,version,Date.now(),512,true);
  expect(rescan.scanned).toBe(3);
  expect(rescan.queued).toBe(1);
  expect((await runPublicationTick(input))?.generated).toBe(2);
  expect((await scanPublicationChanges(db,version,Date.now(),512,true)).scanned).toBe(0);
  expect((await scanPublicationChanges(db,version,now+16*60000,512,true)).scanned).toBe(3);
  expect((await scanPublicationChanges(db,"new-version",now+16*60000,512,true)).queued).toBe(3);
 });
 it("fails closed on an R2 stream failure and leaves unstarted documents due",async()=>{
  const db=env.DB,bucket=env.PUBLICATION_SNAPSHOTS;
  const input={db,bucket,origin,version,render:async()=>html()};
  await publishProductBatch(input);
  expect(await (await readPublishedProduct({...input,request:request(1)}))?.text()).toBe("fixture HTML");
  const proxy=new Proxy(bucket,{get(target,key){
   if(key==="get")return async(name:string)=>{
    const obj=await target.get(name);
    if(!obj)return null;
    return new Proxy(obj,{get(object,field){
     if(field==="arrayBuffer")return async()=>{throw Error("synthetic interrupted body");};
     const value=Reflect.get(object,field);return typeof value==="function"?value.bind(object):value;
    }});
   };
   const value=Reflect.get(target,key);return typeof value==="function"?value.bind(target):value;
  }}) as R2Bucket;
  expect(await readPublishedProduct({...input,bucket:proxy,request:request(1)})).toBeUndefined();
  expect(await (await readPublishedProduct({...input,request:request(1)}))?.text()).toBe("fixture HTML");
  let dbReads=0;
  const measured=new Proxy(db,{get(target,key){
    if(key==="prepare")return (sql:string)=>{dbReads++;return target.prepare(sql);};
    const value=Reflect.get(target,key);return typeof value==="function"?value.bind(target):value;
  }}) as D1Database;
  expect(await readPublishedProduct({...input,db:measured,request:request(99)})).toBeUndefined();
  expect(dbReads).toBe(0);
  expect(await readPublishedProduct({...input,db:measured,bucket:proxy,request:request(1)})).toBeUndefined();
  expect(dbReads).toBe(0);
  expect(await (await readPublishedProduct({...input,db:measured,request:request(1)}))?.text()).toBe("fixture HTML");
  expect(dbReads).toBe(1);
  const duringBody=new Proxy(bucket,{get(target,key){
   if(key==="get")return async(name:string)=>{
    const obj=await target.get(name);
    if(!obj)return null;
    return new Proxy(obj,{get(object,field){
     if(field==="arrayBuffer")return async()=>{
       const bytes=await object.arrayBuffer();
       await db.prepare("UPDATE products SET title='Body transfer mutation' WHERE id=260001").run();
       return bytes;
     };
     const value=Reflect.get(object,field);return typeof value==="function"?value.bind(object):value;
    }});
   };
   const value=Reflect.get(target,key);return typeof value==="function"?value.bind(target):value;
  }}) as R2Bucket;
  expect(await readPublishedProduct({...input,bucket:duringBody,request:request(1)})).toBeUndefined();
  await db.prepare("UPDATE public_render_publication SET next_check_at=0").run();
  expect((await publishProductBatch({...input,deadline:Date.now()-1})).checked).toBe(0);
  expect((await db.prepare("SELECT COUNT(*) AS n FROM public_render_publication WHERE next_check_at=0").first<{n:number}>())?.n).toBe(3);
  expect((await publishProductBatch(input)).checked).toBe(3);
 });
});
