import {describe,it,expect} from "vitest";
import {env} from "cloudflare:workers";
import {getCollectionRows,COLLECTION_KINDS} from "../../server/services/collection-feed";
import {loader as collectionLoader} from "../../app/routes/collection";
import {getPublicProductAffiliateHrefs} from "../../server/services/public-product-affiliate";
import {apiApp} from "../../server/api";
describe("batched public collection and API parity",()=>{
  it("preserves all collection order, visibility, invalid-tag fallback and marketplace attribution",async()=>{
    const db=env.DB;
    await db.batch([
      db.prepare("INSERT INTO agents(id,slug,name) VALUES (98101,'batch-a','A'),(98102,'batch-b','B'),(98103,'batch-c','C')"),
      db.prepare("INSERT INTO tracking_ids(id,agent_id,tag,marketplace,is_active,is_site_primary) VALUES (98101,98101,'bad tag','US',1,0),(98102,98102,'valid-us-20','US',1,1),(98103,98103,'valid-ca-20','CA',1,1)"),
      db.prepare("INSERT INTO products(id,asin,title,image_url,marketplace,status,is_active,is_adult,updated_at) VALUES (98201,'A000000001','A','/favicon.svg','US','active',1,0,datetime('now')),(98202,'A000000002','B','/favicon.svg','US','active',1,0,datetime('now')),(98203,'A000000003','C','/favicon.svg','CA','active',1,0,datetime('now')),(98204,'A000000004','D','/favicon.svg','US','active',1,1,datetime('now'))"),
      db.prepare("INSERT INTO agent_products(agent_id,product_id,tracking_id,is_active,show_on_homepage,homepage_rank,created_at) VALUES (98101,98201,98101,1,1,1,datetime('now')),(98102,98201,98102,1,1,2,datetime('now')),(98101,98202,98101,1,1,3,datetime('now')),(98103,98203,98103,1,1,1,datetime('now')),(98102,98204,98102,1,1,1,datetime('now'))"),
      db.prepare("INSERT INTO clicks(agent_id,product_id,tracking_tag,clicked_at) VALUES (98102,98201,'valid-us-20',datetime('now')),(98102,98202,'valid-us-20',datetime('now')),(98103,98203,'valid-ca-20',datetime('now')),(98102,98204,'valid-us-20',datetime('now'))"),
      db.prepare("CREATE TABLE sheet_listing_activity(asin TEXT,marketplace TEXT,is_present INTEGER,row_status TEXT,published_revision INTEGER,revision INTEGER,published_at TEXT)"),
      db.prepare("CREATE INDEX idx_sheet_listing_activity_latest ON sheet_listing_activity(marketplace,published_at DESC) WHERE is_present=1 AND row_status='active'"),
    ]);
    try{
      const read=(market:string,kind:string)=>collectionLoader({request:new Request("https://dealsrky.com/collections/"+kind+"?market="+market),params:{kind},context:{cloudflare:{env,ctx:{}}}} as Parameters<typeof collectionLoader>[0]);
      for(const market of ["US","CA","UK"])for(const kind of COLLECTION_KINDS){
        const rows=await getCollectionRows(db,market,kind);
        if(kind==="featured"){
          // Compare against the original wide-row aggregate and ordering.
          const old=await db.prepare(`SELECT p.id,p.asin,p.title,p.image_url,p.category,p.marketplace
            FROM agent_products ap JOIN products p ON p.id=ap.product_id
            JOIN agents a ON a.id=ap.agent_id JOIN tracking_ids t ON t.id=ap.tracking_id
            WHERE p.is_active=1 AND p.status='active' AND p.is_adult=0 AND p.marketplace=?
              AND ap.is_active=1 AND ap.show_on_homepage=1 AND a.is_active=1 AND t.is_active=1
              AND ap.created_at >= datetime('now','-72 hours')
            GROUP BY p.id ORDER BY MIN(COALESCE(ap.homepage_rank,999999)),MAX(ap.created_at) DESC LIMIT 30`).bind(market).all();
          expect(rows).toEqual(old.results);
        }
        const hrefs=await getPublicProductAffiliateHrefs(db,rows);
        expect(await read(market,kind)).toEqual({kind,marketplace:market,available:true,products:rows.map(row=>({id:row.id,asin:row.asin,title:row.title,image_url:row.image_url,category:row.category,marketplace:row.marketplace,amazonHref:hrefs.get(row.id)??null}))});
      }
      const us=await read("US","featured");
      expect(us.products.map(row=>row.amazonHref)).toEqual(["https://www.amazon.com/dp/A000000001?tag=valid-us-20","https://www.amazon.com/dp/A000000002?tag=valid-us-20"]);
    }finally{await db.prepare("DROP TABLE sheet_listing_activity").run();}
  });
  it("returns the unchanged public pagination projection and excludes hidden products",async()=>{
    const db=env.DB;
    const original=await db.prepare("SELECT id,asin,title,image_url,category,price,original_price,rating,description FROM products WHERE is_active=1 AND status='active' AND is_adult=0 ORDER BY created_at DESC LIMIT 1 OFFSET 1").all();
    const count=await db.prepare("SELECT COUNT(*) AS total FROM products WHERE is_active=1 AND status='active' AND is_adult=0").first<{total:number}>();
    const response=await apiApp.request("https://dealsrky.com/api/public/products?page=2&limit=1",{},env);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({data:original.results,pagination:{page:2,limit:1,total:count?.total??0,totalPages:count?.total??0}});
  });
});
