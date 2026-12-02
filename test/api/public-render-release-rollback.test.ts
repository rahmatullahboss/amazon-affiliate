import { describe,it,expect } from "vitest";
import { publicationTestEnv as env,installPublicationTestSchema } from "../support/publication-schema";
import { publishProductBatch,readPublishedProduct } from "../../server/services/public-render-publication";
import rollbackSql from "../../pilot/publication/rollback/remove-publication-schema.sql?raw";

const origin="https://dealsrky.com",version="rollback-qa";
const path="/deals/R000000001",request=new Request(origin+path,{headers:{accept:"text/html"}});
const applyRollback=async()=>{
  const statements=rollbackSql.split("\n").filter(line=>!line.trim().startsWith("--")).join("\n")
    .split(";").map(sql=>sql.trim()).filter(Boolean);
  await env.DB.batch(statements.map(sql=>env.DB.prepare(sql)));
};
describe("publication release admission and rollback (disposable D1)",()=>{
  it("preserves all original schema and source records after rollback; permits fresh admission",async()=>{
    const db=env.DB;
    await db.batch([
      db.prepare("INSERT INTO products(id,asin,title,image_url,marketplace,category,status,is_active,is_adult) VALUES(280001,'R000000001','Rollback fixture','/favicon.svg','US','Rollback QA','active',1,0)"),
      db.prepare("INSERT INTO agents(id,slug,name) VALUES(280001,'rollback-qa','Rollback QA')"),
      db.prepare("INSERT INTO tracking_ids(id,agent_id,tag,marketplace) VALUES(280001,280001,'rollback-qa-20','US')"),
      db.prepare("INSERT INTO agent_products(agent_id,product_id,tracking_id) VALUES(280001,280001,280001)")
    ]);
    const source=async()=>Promise.all([
      db.prepare("SELECT * FROM products WHERE id=280001").first(),
      db.prepare("SELECT * FROM agents WHERE id=280001").first(),
      db.prepare("SELECT * FROM tracking_ids WHERE id=280001").first(),
      db.prepare("SELECT * FROM agent_products WHERE product_id=280001").first(),
      db.prepare("SELECT * FROM social_links_settings WHERE id=1").first()
    ]);
    const schema=async()=>(await db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master ORDER BY type,name").all()).results;
    const originalSchema=await schema(),originalSource=await source();
    await installPublicationTestSchema();
    await db.prepare("INSERT INTO public_render_publication(path) VALUES(?)").bind(path).run();
    const input={db,bucket:env.PUBLICATION_SNAPSHOTS,origin,version,render:async()=>new Response("Rollback QA HTML",{headers:{"content-type":"text/html"}})};
    expect((await publishProductBatch(input)).generated).toBe(1);
    expect(await (await readPublishedProduct({...input,request}))?.text()).toBe("Rollback QA HTML");
    await applyRollback();
    expect(await schema()).toEqual(originalSchema);
    expect(await source()).toEqual(originalSource);
    // Even with the old R2 object still present, missing schema is fail-closed.
    expect(await readPublishedProduct({...input,request})).toBeUndefined();
    await db.prepare("UPDATE products SET title='Fresh catalog title' WHERE id=280001").run();
    await applyRollback();
    expect(await schema()).toEqual(originalSchema);
    await installPublicationTestSchema();
    await db.prepare("INSERT INTO public_render_publication(path) VALUES(?)").bind(path).run();
    expect(await readPublishedProduct({...input,request})).toBeUndefined();
    expect((await publishProductBatch({...input,version:"rollback-qa-fresh",render:async()=>new Response("Fresh HTML",{headers:{"content-type":"text/html"}})})).generated).toBe(1);
    expect(await (await readPublishedProduct({...input,version:"rollback-qa-fresh",request}))?.text()).toBe("Fresh HTML");
    expect((await db.prepare("SELECT title FROM products WHERE id=280001").first<{title:string}>())?.title).toBe("Fresh catalog title");
  });
});
