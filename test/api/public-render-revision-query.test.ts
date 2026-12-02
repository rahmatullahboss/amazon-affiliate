import {describe,it,expect} from "vitest";
import {publicationTestEnv as env,installPublicationTestSchema} from "../support/publication-schema";
import {readPublicationState} from "../../server/services/public-render-scope-revision";
const origin="https://dealsrky.com";
const trimChars="char(9,10,11,12,13,32,160,5760,8192,8193,8194,8195,8196,8197,8198,8199,8200,8201,8202,8232,8233,8239,8287,12288,65279)";
describe("indexed publication revision selection",()=>{
  it("matches the prior CASE-ordered selection and reports native D1 read budget",async()=>{
    await installPublicationTestSchema();
    const db=env.DB;
    const asin="M000000001";
    const variants=[
      [298001,"US","A","2026-11-01",1,"active",0],
      [298002,"CA","B","2026-11-02",1,"active",0],
      [298003,"UK","\u00a0\t\ufeff","2026-11-03",1,"active",0],
      [298004,"DE","C","2026-11-04",0,"active",0],
      [298005,"FR","D","2026-11-05",1,"pending",0],
      [298006,"IT","E","2026-11-06",1,"active",1],
      [298007,"ES",null,"2026-11-07",1,"active",0],
      [298008,"us","Lower","2026-11-08",1,"active",0]
    ] as const;
    await db.batch(variants.map(([id,market,category,created,active,status,adult])=>db.prepare(
      "INSERT INTO products(id,asin,title,image_url,marketplace,category,created_at,is_active,status,is_adult) VALUES(?,?,'Fixture','/favicon.svg',?,?,?,?,?,?)"
    ).bind(id,asin,market,category,created,active,status,adult)));
    const markets=[null,"US","CA","UK","DE","FR","IT","ES"];
    const paths=markets.map(m=>"/deals/"+asin+(m?"?market="+m:""));
    await db.batch(paths.map(p=>db.prepare("INSERT INTO public_render_publication(path,checked_version,checked_revision) VALUES(?,'qa','old')").bind(p)));
    let newRead=0,oldRead=0;
    const measured=new Proxy(db,{get(target,key){
      if(key==="prepare")return (sql:string)=>{
        const stmt=target.prepare(sql);
        return new Proxy(stmt,{get(s,k){
          if(k==="bind")return (...args:Parameters<D1PreparedStatement["bind"]>)=>{
            const bound=s.bind(...args);
            return {first:async()=>{
              const result=await bound.all();
              newRead+=result.meta.rows_read??0;
              return result.results[0]??null;
            }};
          };
          const value=Reflect.get(s,k);return typeof value==="function"?value.bind(s):value;
        }});
      };
      const value=Reflect.get(target,key);return typeof value==="function"?value.bind(target):value;
    }}) as D1Database;
    for(let i=0;i<markets.length;i++){
      const old=await db.prepare(`
        WITH selected AS MATERIALIZED (
          SELECT category FROM products
          WHERE asin=?1 AND is_active=1 AND status='active' AND is_adult=0
          AND EXISTS(SELECT 1 FROM public_render_publication WHERE path=?3)
          ORDER BY CASE WHEN marketplace COLLATE BINARY=?2 THEN 0 ELSE 1 END,created_at DESC,id DESC LIMIT 1
        )
        SELECT COALESCE((SELECT revision FROM public_render_scope_revision WHERE kind='global' AND scope_key=''),'0') shared_revision,
          COALESCE((SELECT revision FROM public_render_scope_revision WHERE kind='asin' AND scope_key=?1),'0') asin_revision,
          CASE WHEN selected.category IS NULL OR trim(selected.category,${trimChars})=''
            THEN COALESCE((SELECT revision FROM public_render_scope_revision WHERE kind='fallback' AND scope_key=''),'0')
            ELSE COALESCE((SELECT revision FROM public_render_scope_revision WHERE kind='category' AND scope_key=selected.category),'0')
          END related_revision,e.checked_version,e.checked_revision
        FROM selected CROSS JOIN public_render_publication e WHERE e.path=?3
      `).bind(asin,markets[i],paths[i]).all<{shared_revision:string;asin_revision:string;related_revision:string;checked_version:string;checked_revision:string}>();
      oldRead+=old.meta.rows_read??0;
      const row=old.results[0];
      expect(await readPublicationState(measured,new Request(origin+paths[i]))).toEqual({
        revision:[row.shared_revision,row.asin_revision,row.related_revision].join("-"),checkedVersion:row.checked_version,checkedRevision:row.checked_revision
      });
    }
    console.log("PUBLICATION_REVISION_READS "+JSON.stringify({cases:markets.length,oldRead,newRead}));
    expect(await readPublicationState(db,new Request(origin+"/deals/M000000002"))).toBeNull();
    await db.prepare("DELETE FROM public_render_publication WHERE path=?").bind(paths[0]).run();
    expect(await readPublicationState(db,new Request(origin+paths[0]))).toBeNull();
    await db.prepare("UPDATE products SET is_active=0 WHERE asin=?").bind(asin).run();
    expect(await readPublicationState(db,new Request(origin+paths[1]))).toBeNull();
  });
  it("seeds revision scopes only when a public product path is enrolled",async()=>{
    const db=env.DB,asin="N000000001",path="/deals/"+asin;
    await db.prepare("INSERT INTO products(id,asin,title,image_url,marketplace,category,status,is_active,is_adult) VALUES(299001,?,'Before','/favicon.svg','US','Enrollment QA','active',1,0)").bind(asin).run();
    expect(await db.prepare("SELECT revision FROM public_render_scope_revision WHERE kind='asin' AND scope_key=?").bind(asin).first()).toBeNull();
    await db.prepare("INSERT INTO public_render_publication(path) VALUES(?)").bind(path).run();
    const scopes=await db.prepare("SELECT kind,scope_key FROM public_render_scope_revision WHERE (kind='asin' AND scope_key=?) OR (kind='category' AND scope_key='Enrollment QA') ORDER BY kind").bind(asin).all<{kind:string;scope_key:string}>();
    expect(scopes.results).toEqual([{kind:"asin",scope_key:asin},{kind:"category",scope_key:"Enrollment QA"}]);
    const request=new Request(origin+path),before=await readPublicationState(db,request);
    await db.prepare("UPDATE products SET title='After' WHERE id=299001").run();
    const after=await readPublicationState(db,request);
    expect(after?.revision).not.toBe(before?.revision);
  });
});
