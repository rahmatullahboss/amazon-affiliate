import {describe,it,expect} from "vitest";
import {publicationTestEnv as env,installPublicationTestSchema} from "../support/publication-schema";
import {publishProductBatch,readPublishedProduct} from "../../server/services/public-render-publication";
describe("bounded publication receipt failure isolation",()=>{
  it("leaves failed receipt due, continues the batch and retries without promoting stale content",async()=>{
    await installPublicationTestSchema();
    const db=env.DB,bucket=env.PUBLICATION_SNAPSHOTS,origin="https://dealsrky.com",version="receipt-failure";
    const paths=["/deals/F000000001","/deals/F000000002"];
    await db.batch([
      db.prepare("INSERT INTO products(id,asin,title,image_url,marketplace,category,status,is_active,is_adult) VALUES(297001,'F000000001','One','/favicon.svg','US','One','active',1,0),(297002,'F000000002','Two','/favicon.svg','US','Two','active',1,0)"),
      ...paths.map(p=>db.prepare("INSERT INTO public_render_publication(path) VALUES(?)").bind(p))
    ]);
    let fail=true;
    const failingDb=new Proxy(db,{get(target,key){
      if(key==="prepare")return (sql:string)=>{
        const statement=target.prepare(sql);
        if(fail&&sql.includes("UPDATE public_render_publication\n    SET last_checked_at")){
          fail=false;
          return new Proxy(statement,{get(s,k){
            if(k==="bind")return (..._args:unknown[])=>({run:async()=>{throw Error("synthetic queue receipt outage");}});
            const v=Reflect.get(s,k);return typeof v==="function"?v.bind(s):v;
          }});
        }
        return statement;
      };
      const v=Reflect.get(target,key);return typeof v==="function"?v.bind(target):v;
    }}) as D1Database;
    const input={db,bucket,origin,version,render:async(req:Request)=>new Response(new URL(req.url).pathname,{headers:{"content-type":"text/html"}})};
    const first=await publishProductBatch({...input,db:failingDb});
    expect(first).toEqual({checked:2,generated:1,unchanged:0,hidden:0,failed:1});
    const request=(p:string)=>new Request(origin+p,{headers:{accept:"text/html"}});
    expect(await readPublishedProduct({...input,request:request(paths[0])})).toBeUndefined();
    expect(await (await readPublishedProduct({...input,request:request(paths[1])}))?.text()).toBe(paths[1]);
    const row=await db.prepare("SELECT next_check_at,checked_version FROM public_render_publication WHERE path=?").bind(paths[0]).first();
    expect(row).toMatchObject({next_check_at:0,checked_version:""});
    expect((await publishProductBatch(input)).generated).toBe(1);
    expect(await (await readPublishedProduct({...input,request:request(paths[0])}))?.text()).toBe(paths[0]);
  });
  it("rejects a mutation immediately before the atomic post-storage receipt",async()=>{
    const db=env.DB,bucket=env.PUBLICATION_SNAPSHOTS,origin="https://dealsrky.com",version="receipt-failure";
    const path="/deals/F000000003";
    await db.batch([
      db.prepare("INSERT INTO products(id,asin,title,image_url,marketplace,category,status,is_active,is_adult) VALUES(297003,'F000000003','Before','/favicon.svg','US','Race','active',1,0)"),
      db.prepare("INSERT INTO public_render_publication(path) VALUES(?)").bind(path)
    ]);
    let race=true;
    const racingDb=new Proxy(db,{get(target,key){
      if(key==="prepare")return (sql:string)=>{
        const stmt=target.prepare(sql);
        if(race&&sql.includes("UPDATE public_render_publication\n    SET last_checked_at")){
          race=false;
          return new Proxy(stmt,{get(s,k){
            if(k==="bind")return (...args:Parameters<D1PreparedStatement["bind"]>)=>{
              const bound=s.bind(...args);
              return {run:async()=>{
                await db.prepare("UPDATE products SET title='After' WHERE id=297003").run();
                return bound.run();
              }};
            };
            const v=Reflect.get(s,k);return typeof v==="function"?v.bind(s):v;
          }});
        }
        return stmt;
      };
      const v=Reflect.get(target,key);return typeof v==="function"?v.bind(target):v;
    }}) as D1Database;
    const input={db,bucket,origin,version,render:async()=>{
      const product=await db.prepare("SELECT title FROM products WHERE id=297003").first<{title:string}>();
      return new Response(product!.title,{headers:{"content-type":"text/html"}});
    }};
    const request=new Request(origin+path,{headers:{accept:"text/html"}});
    expect(await publishProductBatch({...input,db:racingDb})).toEqual({checked:1,generated:0,unchanged:0,hidden:0,failed:1});
    expect(await readPublishedProduct({...input,request})).toBeUndefined();
    expect(await db.prepare("SELECT next_check_at,checked_version FROM public_render_publication WHERE path=?").bind(path).first()).toMatchObject({next_check_at:0,checked_version:""});
    expect((await publishProductBatch(input)).generated).toBe(1);
    expect(await (await readPublishedProduct({...input,request}))?.text()).toBe("After");
  });
});
