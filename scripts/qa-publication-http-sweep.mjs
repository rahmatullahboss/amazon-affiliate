// Read-only HTTP acceptance of an already prewarmed synthetic full-catalog fixture.
// Requires the local full-catalog Worker; refuses external hosts and real ASINs.
import {mkdirSync,writeFileSync} from "node:fs";
const port=Number(process.argv[2]??5184);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error("Invalid local port");
const base="http://127.0.0.1:"+port;
const path=n=>"/deals/S"+String(n).padStart(9,"0");
const paths=[];
for(let n=1;n<=4715;n++){
 paths.push([path(n),n<=58?"CA":"US",n],[path(n)+"?market=US","US",n]);
 if(n<=58)paths.push([path(n)+"?market=CA","CA",n]);
}
mkdirSync(".ai-bridge",{recursive:true});
const file=".ai-bridge/publication-http-sweep-"+Date.now()+".json";
let hits=0,parity=0,bytes=0,processed=0,errors=0;
const failures=[];
const start=Date.now();
const receipt=(pass)=>writeFileSync(file,JSON.stringify({localOnly:true,pass,expected:paths.length,processed,hits,misses:processed-hits,parity,errors,bytes,elapsedMs:Date.now()-start,failures:failures.slice(0,10)},null,2)+"\n",{mode:0o600});
async function get(url,extra={}){
 const r=await fetch(base+url,{headers:{accept:"text/html","user-agent":"DealsRkyFullCatalogLocalQA",...extra},redirect:"manual",signal:AbortSignal.timeout(20000)});
 return {status:r.status,hit:r.headers.get("x-publication-render")==="HIT",headers:r.headers,body:await r.text()};
}
function contract(doc,market,n){
 if(doc.status!==200||!doc.body.includes("Scale "+market+" "+n)||
 !doc.headers.get("cache-control")?.includes("no-store")||
 doc.headers.get("x-frame-options")!=="DENY"||doc.headers.get("x-content-type-options")!=="nosniff")throw Error("status, identity or security mismatch");
 const title=doc.body.match(/<title>(.*?)<\/title>/s)?.[1],canon=doc.body.match(/<link\b[^>]*rel="canonical"[^>]*>/)?.[0];
 const heading=doc.body.match(/<h1\b[^>]*>(.*?)<\/h1>/s)?.[1];
 const links=[...doc.body.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(x=>x[1]);
 if(!title||!canon||!heading||!links.some(h=>h.includes("qa-scale-"+market.toLowerCase()+"-20")))throw Error("SEO/affiliate mismatch");
 return JSON.stringify({title,canon,heading,links});
}
try{
 const probe=await get(path(4715)+"?market=US");if(!probe.hit)throw Error("Expected synthetic prewarmed tail HIT");contract(probe,"US",4715);
 for(let i=0;i<paths.length;i+=12){
  await Promise.all(paths.slice(i,i+12).map(async([url,market,n])=>{
   try{
    const doc=await get(url);
    if(!doc.hit)throw Error("snapshot miss");
    const c=contract(doc,market,n);hits++;bytes+=Buffer.byteLength(doc.body);
    if(n===1||n===58||n===4715||n%100===0){
     const ordinary=await get(url,{"cache-control":"no-cache"});
     if(ordinary.hit||contract(ordinary,market,n)!==c)throw Error("SSR contract mismatch");
     parity++;
    }
   }catch(e){errors++;failures.push({url,error:e instanceof Error?e.message:"unknown"});}
   finally{processed++;}
  }));
  if(i%600===0)receipt(false);
 }
 const hidden=await get("/deals/H000000001");if(hidden.status!==302||hidden.hit){errors++;failures.push({error:"hidden product acceptance"});}
 receipt(errors===0&&hits===paths.length);
 console.log(JSON.stringify({receipt:file,expected:paths.length,processed,hits,parity,errors,bytes,elapsedMs:Date.now()-start}));
 if(errors||hits!==paths.length)process.exitCode=1;
}catch(e){errors++;failures.push({error:e instanceof Error?e.message:"unknown"});receipt(false);throw e;}
