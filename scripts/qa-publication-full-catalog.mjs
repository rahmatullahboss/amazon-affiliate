// Actual compiled Worker, isolated synthetic D1/R2 and real scheduled callbacks.
// Never uses remote resources. Full-size workload mirrors visible catalog counts.
import {mkdtempSync,rmSync,readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {spawn,spawnSync} from "node:child_process";
const config="test/support/wrangler.publication-cron-qa.json";
const cfg=JSON.parse(readFileSync(config,"utf8"));
if(cfg.name!=="dealsrky-publication-local-cron-qa"||cfg.vars?.ENVIRONMENT!=="test"||
 cfg.d1_databases?.length!==1||cfg.d1_databases[0].database_id!=="00000000-0000-4000-8000-000000000071"||
 cfg.r2_buckets?.length!==2||cfg.r2_buckets.some(b=>!b.bucket_name.startsWith("local-qa-")))
 throw Error("Refusing non-synthetic configuration");
const size=Number(process.argv[2]??4715);
// Persist only synthetic aggregate evidence so a connector timeout cannot
// destroy the final receipt. No credentials, paths, or raw request data.
const receiptId=new Date().toISOString().replace(/[^0-9]/g,"");
mkdirSync(".ai-bridge",{recursive:true});
const receiptPath=".ai-bridge/publication-scale-"+receiptId+".json";
const receipt=(data)=>writeFileSync(receiptPath,JSON.stringify({localOnly:true,...data},null,2)+"\n",{mode:0o600});
if(!Number.isInteger(size)||size<100||size>4715)throw Error("Invalid fixture size");
const extra=Math.min(58,size),expected=size*2+extra;
const root=mkdtempSync("/tmp/dealsrky-full-catalog-"),persist=join(root,"state");
const env={...process.env,CI:"1",NODE_OPTIONS:"--require="+join(process.cwd(),"test/support/loopback-network.cjs")};
const port=Number(process.argv[3]??5185);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error("Invalid local port");
const base="http://127.0.0.1:"+port;
try{await fetch(base+"/robots.txt",{signal:AbortSignal.timeout(1000)});throw Error("Local QA port already in use");}
catch(error){if(!(error instanceof TypeError)||error.cause?.code!=="ECONNREFUSED")throw error;}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const qa=(ok,label)=>{if(!ok)throw Error(label)};
let worker,logs="",pending="",markers=[];
function run(args){
 const r=spawnSync("npx",["--no-install",...args,"--config",config],{env,encoding:"utf8",timeout:60000,maxBuffer:8*1024*1024});
 if(r.error||r.status!==0)throw Error("Local fixture failed: "+(r.error?.message??r.stderr?.slice(-1500)));
 return r.stdout;
}
const mutate=sql=>run(["wrangler","d1","execute","dealsrky-db","--local","--persist-to",persist,"--command",sql]);
const quote=v=>"'"+v.replace(/'/g,"''")+"'";
const path=n=>"/deals/S"+String(n).padStart(9,"0");
async function get(path,extraHeaders={}){
 const r=await fetch(base+path,{headers:{accept:"text/html","user-agent":"DealsRkyFullCatalogLocalQA",...extraHeaders},redirect:"manual",signal:AbortSignal.timeout(30000)});
 return {status:r.status,hit:r.headers.get("x-publication-render")==="HIT",body:await r.text(),headers:r.headers};
}
async function tick(){
 const prior=markers.length,begin=performance.now();
 const r=await fetch(base+"/cdn-cgi/handler/scheduled?cron="+encodeURIComponent("* * * * *"),{signal:AbortSignal.timeout(60000)});
 const body=await r.text();
 qa(r.ok,"Scheduled HTTP "+r.status+" "+body.slice(0,300));
 for(let i=0;i<300&&markers.length===prior;i++)await sleep(100);
 qa(markers.length===prior+1,"Missing/duplicate scheduled receipt "+logs.slice(-2000));
 const x=markers.at(-1);
 qa(x.checked<=48&&x.failed===0&&x.hidden===0,"Unexpected scheduled result "+JSON.stringify(x));
 return {...x,wallMs:performance.now()-begin};
}
function contract(doc,market){
 qa(doc.status===200,"HTML status");
 qa(doc.headers.get("cache-control")?.includes("no-store")&&doc.headers.get("x-frame-options")==="DENY"&&doc.headers.get("x-content-type-options")==="nosniff","HTML security policy");
 const title=doc.body.match(/<title>(.*?)<\/title>/s)?.[1],canon=doc.body.match(/<link\b[^>]*rel="canonical"[^>]*>/)?.[0];
 const heading=doc.body.match(/<h1\b[^>]*>(.*?)<\/h1>/s)?.[1];
 const links=[...doc.body.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(x=>x[1]);
 qa(title&&canon&&heading&&links.some(h=>h.includes("qa-scale-"+market.toLowerCase()+"-20")),"SEO/affiliate contract");
 return JSON.stringify({title,canon,heading,links});
}
try{
 run(["wrangler","d1","migrations","apply","dealsrky-db","--local","--persist-to",persist]);
 for(const file of ["0034_public_render_scope_revision.sql","0035_public_render_publication.sql","0037_public_render_scalable_queue.sql","0038_public_render_scan_checkpoint.sql","0039_public_render_enrolled_scope_optimization.sql"])
  run(["wrangler","d1","execute","dealsrky-db","--local","--persist-to",persist,"--file","pilot/publication/migrations/"+file]);
 const review="Overview: "+("Synthetic buyer guidance about controls and safety limits. ".repeat(8))+"\n\nDetails: "+("Check retailer pricing, specifications and availability. ".repeat(8));
 const images=JSON.stringify(Array.from({length:8},(_,i)=>"https://example.invalid/scale-"+i+".webp"));
 mutate(`INSERT INTO agents(id,slug,name) VALUES(83001,'scale-qa','Scale QA');
 INSERT INTO tracking_ids(id,agent_id,tag,marketplace) VALUES(83001,83001,'qa-scale-us-20','US'),(83002,83001,'qa-scale-ca-20','CA');
 WITH RECURSIVE seq(n) AS(SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<${size})
 INSERT INTO products(id,asin,title,image_url,marketplace,category,status,is_active,is_adult,review_content,product_images,created_at)
 SELECT 200000+n,printf('S%09d',n),'Scale US '||n,'/favicon.svg','US',printf('Scale category %03d',(n-1)%47),'active',1,0,${quote(review)},${quote(images)},'2026-11-02' FROM seq;
 INSERT INTO products(id,asin,title,image_url,marketplace,category,status,is_active,is_adult,review_content,product_images,created_at)
 SELECT id+10000,asin,'Scale CA '||(id-200000),image_url,'CA',category,status,is_active,is_adult,review_content,product_images,'2026-11-03' FROM products WHERE id BETWEEN 200001 AND ${200000+extra};
 INSERT INTO agent_products(agent_id,product_id,tracking_id,custom_title,is_active,updated_at)
 SELECT 83001,id,CASE marketplace WHEN 'US' THEN 83001 ELSE 83002 END,title,1,'2026-11-03' FROM products WHERE id BETWEEN 200001 AND 215000;
 INSERT INTO products(id,asin,title,image_url,marketplace,status,is_active,is_adult) VALUES (220001,'H000000001','Hidden','/favicon.svg','US','active',1,1);`);
 worker=spawn("npx",["--no-install","wrangler","dev","--config",config,"--local","--persist-to",persist,"--ip","127.0.0.1","--port",String(port),"--inspector-port","0","--test-scheduled","--var","PUBLIC_RENDER_PUBLICATION:on","--var","PUBLICATION_CATALOG_SYNC:on","--var","PUBLIC_APP_URL:"+base],{env,stdio:["ignore","pipe","pipe"],detached:true});
 for(const stream of [worker.stdout,worker.stderr])stream.on("data",chunk=>{
  const s=chunk.toString();logs=(logs+s).slice(-10000);pending+=s;
  const lines=pending.split("\n");pending=lines.pop()??"";
  for(const line of lines){const match=line.match(/\[PUBLICATION_RENDER\]\s+(\{.*\})/);if(match){try{markers.push(JSON.parse(match[1]))}catch{}}}
 });
 let ready=false;
 for(let i=0;i<120;i++){try{const r=await fetch(base+"/robots.txt",{signal:AbortSignal.timeout(1000)});if(r.ok){ready=true;break}}catch{}if(worker.exitCode!==null)break;await sleep(200)}
 qa(ready,"Local Worker readiness "+logs.slice(-1000));
 const initial=await get(path(size)+"?market=US");
 qa(initial.status===200&&!initial.hit,"cold catalog SSR");
 const started=performance.now();let generated=0,checked=0,batches=0,enrolled=0,wall=[];
 for(let i=0;i<Math.ceil(expected/48)+40&&generated<expected;i++){
  const x=await tick();generated+=x.generated;checked+=x.checked;enrolled+=x.catalog?.enrolled??0;batches++;wall.push(x.wallMs);
  if(batches%25===0){const progress={phase:"generation-progress",batches,generated,expected};receipt(progress);console.log(JSON.stringify(progress));}
 }
 qa(generated===expected&&enrolled===expected,"Full prewarm "+JSON.stringify({generated,enrolled,expected}));
 const generationMs=performance.now()-started;
 receipt({phase:"generation-complete",size,expected,enrolled,generated,checked,batches,generationMs:Math.round(generationMs)});
 const idle=await tick();qa(idle.checked===0&&idle.generated===0,"idle queue");
 const paths=[];
 for(let n=1;n<=size;n++){paths.push([path(n),n<=extra?"CA":"US",n]);paths.push([path(n)+"?market=US","US",n]);if(n<=extra)paths.push([path(n)+"?market=CA","CA",n]);}
 let hits=0,bytes=0,parity=0;const verifyStart=performance.now();
 // Every URL is requested after prewarming, with bounded concurrent HTTP reads.
 for(let i=0;i<paths.length;i+=8){
 await Promise.all(paths.slice(i,i+8).map(async([url,market,n])=>{
  const doc=await get(url);qa(doc.hit,"Missing hit "+url);
  const c=contract(doc,market);qa(doc.body.includes("Scale "+market+" "+n),"Wrong market/product "+url);
  hits++;bytes+=Buffer.byteLength(doc.body);
  if(n===1||n===extra||n===size||n%100===0){
   const ordinary=await get(url,{"cache-control":"no-cache"});
   qa(!ordinary.hit&&contract(ordinary,market)===c,"Native SSR contract parity "+url);
   parity++;
  }
 }));
  if(i%600===0)receipt({phase:"http-verification-progress",size,expected,generated,enrolled,hits,parity,bytes});
 }
 const hidden=await get("/deals/H000000001");qa(hidden.status===302&&!hidden.hit,"hidden product");
 const q=p=>wall.slice().sort((a,b)=>a-b)[Math.ceil(wall.length*p)-1];
 const result={pass:true,localOnly:true,size,marketVariants:extra,expected,enrolled,generated,checked,batches,hits,misses:expected-hits,parity,errors:0,meanBytes:bytes/hits,generationMs:Math.round(generationMs),verificationMs:Math.round(performance.now()-verifyStart),batchWallP50:Math.round(q(.5)),batchWallP95:Math.round(q(.95)),idleChecked:idle.checked};
 receipt(result);console.log(JSON.stringify(result));
}catch(error){
 receipt({pass:false,phase:"failed",size,expected,error:error instanceof Error?error.message.slice(0,200):"Unknown error"});
 throw error;
}finally{
 if(worker?.pid){try{process.kill(-worker.pid,"SIGTERM")}catch{}await sleep(500)}
 rmSync(root,{recursive:true,force:true});
}
