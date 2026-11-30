import { describe, expect, it } from "vitest";
import { publicationTestEnv as env, installPublicationTestSchema } from "../support/publication-schema";
import { planHotPaths, buildHotEnrollmentSql } from "../../scripts/publication-hot-plan.mjs";
import { listDuePublicationPaths } from "../../server/services/public-render-scope-revision";

describe("bounded release enrollment proposal",()=>{
  it("enrolls visible observed paths first without changing existing receipts or source data",async()=>{
    await installPublicationTestSchema();
    const db=env.DB;
    await db.batch([
      db.prepare("INSERT INTO products(id,asin,title,image_url,marketplace,status,is_active,is_adult) VALUES(99101,'HOTQA00001','Visible','/favicon.svg','US','active',1,0),(99102,'HOTQA00002','Hidden','/favicon.svg','US','active',1,1),(99103,'HOTQA00003','Cold','/favicon.svg','US','active',1,0)"),
      db.prepare("INSERT INTO public_render_publication(path,priority,checked_version,checked_revision,next_check_at) VALUES('/deals/HOTQA00001',1,'existing-version','existing-revision',9999999999999),('/deals/HOTQA00003',1,'','',0)")
    ]);
    const plan=planHotPaths([
      {path:"/deals/HOTQA00001",requests:4,totalCpuMs:10},
      {path:"/deals/HOTQA00001",requests:2,totalCpuMs:15},
      {path:"/deals/HOTQA00001?market=US",requests:3,totalCpuMs:12},
      {path:"/deals/HOTQA00002",requests:5,totalCpuMs:30},
    ]);
    expect(plan.map(p=>p.requests)).toEqual([6,5,3]);
    const sql=buildHotEnrollmentSql(plan);
    await db.prepare(sql).run();
    await db.prepare(sql).run();
    expect(await db.prepare("SELECT priority,checked_version,checked_revision,next_check_at FROM public_render_publication WHERE path='/deals/HOTQA00001'").first()).toEqual({priority:98,checked_version:"existing-version",checked_revision:"existing-revision",next_check_at:9999999999999});
    expect(await db.prepare("SELECT path FROM public_render_publication WHERE path='/deals/HOTQA00002'").first()).toBeNull();
    expect((await listDuePublicationPaths(db,"v",Date.now(),2)).map(r=>r.path)).toEqual(["/deals/HOTQA00001?market=US","/deals/HOTQA00003"]);
    expect(()=>planHotPaths([{path:"/deals/HOTQA00001?secret=x",requests:1,totalCpuMs:1}])).toThrow();
    expect(()=>planHotPaths([{path:"/deals/HOTQA00001",requests:-1,totalCpuMs:1}])).toThrow();
  });
});
