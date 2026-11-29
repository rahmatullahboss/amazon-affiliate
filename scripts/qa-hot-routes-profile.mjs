// Local-only matched profile of public non-publication hot paths.
import {mkdtempSync,rmSync} from "node:fs";
import {join} from "node:path";
import {spawn,spawnSync} from "node:child_process";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";
const require=createRequire(join(process.cwd(),"package.json"));
const root=mkdtempSync("/tmp/dealsrky-hot-route-"),persist=join(root,"state");
const env={...process.env,CI:"1",NODE_OPTIONS:"--require="+join(process.cwd(),"test/support/loopback-network.cjs")};
const base="http://127.0.0.1:5182",inspector=9242;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let worker,ws,logs="";
function run(args){const r=spawnSync("npx",["--no-install",...args],{env,encoding:"utf8",timeout:60000,maxBuffer:8*1024*1024});if(r.status!==0||r.error)throw Error("Local fixture failed: "+(r.error?.message??r.stderr?.slice(-1000)))}
async function poll(url){for(let i=0;i<100;i++){try{const r=await fetch(url,{signal:AbortSignal.timeout(1000)});if(r.ok)return r}catch{}if(worker?.exitCode!==null)throw Error("Worker stopped: "+logs.slice(-1000));await sleep(200)}throw Error("Worker not ready")}
try{
 run(["wrangler","d1","migrations","apply","dealsrky-db","--local","--persist-to",persist]);
 run(["wrangler","d1","execute","dealsrky-db","--local","--persist-to",persist,"--file","test/support/catalog-browser-fixture.sql"]);
 run(["wrangler","d1","execute","dealsrky-db","--local","--persist-to",persist,"--command",`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<4700)
 INSERT INTO products(id,asin,title,image_url,marketplace,category,status,is_active,is_adult,created_at,updated_at)
 SELECT 100000+n,printf('T%09d',n),'Synthetic catalog '||n,'/favicon.svg','US','QA Catalog','active',1,0,'2026-11-02','2026-11-02' FROM seq;
 INSERT INTO agent_products(agent_id,product_id,tracking_id,custom_title,is_active,show_on_homepage,homepage_rank,created_at,updated_at)
 SELECT 82001,id,82001,title,1,1,id,'2026-11-29','2026-11-29' FROM products WHERE id BETWEEN 100001 AND 100030;`]);
 worker=spawn("npx",["--no-install","wrangler","dev","--config","build/server/wrangler.json","--local","--persist-to",persist,"--ip","127.0.0.1","--port","5182","--inspector-port",String(inspector)],{env,stdio:["ignore","pipe","pipe"],detached:true});
 for(const s of [worker.stdout,worker.stderr])s.on("data",b=>{logs=(logs+b.toString()).slice(-8000)});
 await poll(base+"/robots.txt");
 const list=await (await poll("http://127.0.0.1:"+inspector+"/json/list")).json();
 const target=list.find(x=>x.webSocketDebuggerUrl&&x.type==="node")??list.find(x=>x.webSocketDebuggerUrl);
 const address=new URL(target.webSocketDebuggerUrl);if(!["localhost","127.0.0.1","[::1]"].includes(address.hostname))throw Error("Nonlocal inspector");
 address.hostname="127.0.0.1";address.port=String(inspector);
 const WS=require("ws");ws=new WS(address,{origin:"http://127.0.0.1:"+inspector});await new Promise((resolve,reject)=>{ws.once("open",resolve);ws.once("error",reject)});
 let seq=0;const pending=new Map();
 ws.on("message",e=>{const x=JSON.parse(e.toString());if(pending.has(x.id)){const [resolve,reject]=pending.get(x.id);pending.delete(x.id);x.error?reject(Error(x.error.message)):resolve(x.result)}});
 const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,[resolve,reject]);ws.send(JSON.stringify({id,method,params}))});
 await call("Profiler.enable");await call("Profiler.setSamplingInterval",{interval:1000});
 const paths=["/?market=US","/collections/featured?market=US","/api/public/products?page=1&limit=12","/deals/Q000000001?market=US"];
 async function get(path){
  const r=await fetch(base+path,{headers:{accept:path.startsWith("/api/")?"application/json":"text/html","user-agent":"Mozilla/5.0 DealsRkyLocalHotRouteQA"},redirect:"manual",signal:AbortSignal.timeout(10000)});
  const body=await r.text();if(r.status!==200||/Unexpected Server Error|Application Error/.test(body))throw Error("Bad route "+path+" "+r.status);
  const contract=path.startsWith("/api/")?JSON.stringify(JSON.parse(body)):JSON.stringify({title:body.match(/<title>(.*?)<\/title>/s)?.[1],canonical:body.match(/<link[^>]*rel="canonical"[^>]*>/)?.[0],headings:[...body.matchAll(/<h[12]\b[^>]*>(.*?)<\/h[12]>/gs)].map(x=>x[1]),links:[...body.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(x=>x[1])});
  return {bytes:Buffer.byteLength(body),contract:createHash("sha256").update(contract).digest("hex")};
 }
 const active=profile=>{const frames=new Map(profile.nodes.map(n=>[n.id,n.callFrame?.functionName]));return (profile.samples??[]).reduce((sum,id,i)=>sum+(["(idle)","(root)","(program)"].includes(frames.get(id))?0:(profile.timeDeltas?.[i]??1000)),0)/1000};
 if(process.argv.includes("--api-first")){
  const path=paths[2];
  await call("Profiler.start");const doc=await get(path);const {profile}=await call("Profiler.stop");
  console.log(JSON.stringify({phase:"cold-api-first",path,sampledCpuMs:active(profile),...doc}));
 }
 for(const path of paths){
  for(let i=0;i<8;i++)await get(path);
  const samples=[],contracts=new Set();let bytes=0;
  for(let i=0;i<30;i++){await call("Profiler.start");const doc=await get(path);const {profile}=await call("Profiler.stop");samples.push(active(profile));bytes+=doc.bytes;contracts.add(doc.contract);}
  const sorted=samples.slice().sort((a,b)=>a-b),q=p=>sorted[Math.ceil(sorted.length*p)-1];
  console.log(JSON.stringify({path,requests:samples.length,p50:q(.5),p95:q(.95),mean:samples.reduce((a,b)=>a+b,0)/samples.length,under10:samples.filter(x=>x<10).length,meanBytes:bytes/samples.length,contracts:[...contracts],errors:0}));
 }
 await call("Profiler.disable");
}finally{ws?.close();if(worker?.pid){try{process.kill(-worker.pid,"SIGTERM")}catch{}await sleep(400)}rmSync(root,{recursive:true,force:true})}
