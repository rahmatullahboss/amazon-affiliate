// Read-only aggregate Cloudflare telemetry. No URLs, ASINs or user identifiers emitted.
const end=Date.now(), start=end-Number(process.argv[2]??60)*60000;
if(!Number.isFinite(start)||end-start>3*3600000||end<=start)throw Error("Use a 1–180 minute window");
const endpoint="https://api.cloudflare.com/client/v4/accounts/474078d5f990169d7dadf4e1df83214a/workers/observability/telemetry/query";
const headers={Authorization:"Bearer "+process.env.CLOUDFLARE_API_TOKEN,"Content-Type":"application/json"};
let calls=0,truncated=0;const groups=new Map(),versions=new Map(),paths=new Map(),asins=new Set(),seen=new Set(),apiKinds=new Map();
let productRequests=0,eligibleShape=0,exactMarket=0,otherQuery=0,credentialed=0,missingAccept=0;
function record(map,key,cpu,outcome){const a=map.get(key)??{values:[],errors:0,unknown:0};a.values.push(cpu);if(outcome&&outcome!=="ok")a.errors++;if(!outcome)a.unknown++;map.set(key,a);}
async function collect(from,to){
  if(++calls>48)throw Error("Telemetry query budget exceeded");
  const body={queryId:"dealsrky-publication-coverage-readonly",timeframe:{from,to},view:"events",parameters:{filters:[{key:"$workers.scriptName",operation:"eq",type:"string",value:"dealsrky-bridge"},{key:"$workers.cpuTimeMs",operation:"exists",type:"number"}],limit:100},ignoreSeries:true};
  const r=await fetch(endpoint,{method:"POST",headers,body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  const j=await r.json();if(!r.ok||j.success===false)throw Error("Telemetry HTTP "+r.status);
  const events=j.result?.events?.events??[];
  if(events.length>=50&&to-from>60000){const m=Math.floor((from+to)/2);await collect(from,m);await collect(m+1,to);return;}
  if(events.length>=50)truncated++;
  for(const e of events){
    const w=e.$workers??{},request=w.event?.request??{},cpu=w.cpuTimeMs;
    if(!Number.isFinite(cpu))continue;
    const id=e.$metadata?.id??request.cf?.rayId;if(id&&seen.has(id))continue;if(id)seen.add(id);
    const raw=request.url??request.path??e.$metadata?.requestUrl??"";
    let u;try{u=new URL(raw,"https://dealsrky.com")}catch{continue}
    if(u.searchParams.has("__cpuqa"))continue;
    const p=u.pathname, route=w.eventType==="scheduled"?"scheduled":!raw?"unknown":p==="/"?"home":p==="/deals"?"deals":p.startsWith("/deals/")?"product":p.startsWith("/collections/")?"collection":p.startsWith("/api/")?"api":p.startsWith("/go/")?"redirect":p.startsWith("/blog/")?"article":p==="/blog"?"blog":p.startsWith("/admin")?"admin":p.startsWith("/portal")?"portal":"other";
    const version=w.scriptVersion?.id??"unknown";
    record(versions,version,cpu,w.outcome);record(groups,version+" "+route,cpu,w.outcome);
    if(route==="api"){
      // Fixed categories only; never expose raw paths, identifiers, headers or URLs.
      const kind=/^\/api\/public\/products(?:\/featured|\/category\/[^/]+)?$/.test(p)?"public-products":
        p==="/api/public/categories"||p==="/api/public/social-links"?"public-metadata":
        p.startsWith("/api/public/blog-images/")?"public-image":
        p.startsWith("/api/auth/")?"auth":
        p.startsWith("/api/admin/")?"admin":
        p.startsWith("/api/portal/")?"portal":
        p==="/api/webhooks/sheet-row-sync"?"webhook-row-sync":
        p==="/api/webhooks/sheet-sync"?"webhook-sheet-sync":
        p.startsWith("/api/webhooks/")?"other-webhook":"other-api";
      record(apiKinds,version+" "+kind,cpu,w.outcome);
    }
    if(route!=="product")continue;
    productRequests++;const h=request.headers??{};const header=name=>Object.entries(h).find(([k])=>k.toLowerCase()===name)?.[1];const method=request.method;
    if(!header("accept"))missingAccept++;
    const auth=["cookie","authorization","cf-access-jwt-assertion"].some(k=>Boolean(header(k)));if(auth)credentialed++;
    const shape=/^\/deals\/[A-Z0-9]{10}$/.test(p)&&(!u.search||/^\?market=(US|CA|UK|DE|IT|FR|ES)$/.test(u.search));
    if(u.search&&/^\?market=/.test(u.search))exactMarket++;else if(u.search)otherQuery++;
    if(shape&&(!method||method==="GET")&&!auth){eligibleShape++;paths.set(p+u.search,(paths.get(p+u.search)??0)+1);asins.add(p);}
  }
}
await collect(start,end);
function summarize(map){return [...map].map(([key,a])=>{const x=a.values.sort((a,b)=>a-b);const q=p=>x[Math.ceil(p*x.length)-1];return {key,n:x.length,p50:q(.5),p95:q(.95),mean:x.reduce((sum,v)=>sum+v,0)/x.length,under10:x.filter(v=>v<10).length,nonOk:a.errors,unknownOutcome:a.unknown}}).sort((a,b)=>b.n-a.n)}
const counts=[...paths.values()].sort((a,b)=>b-a);
console.log(JSON.stringify({start:new Date(start).toISOString(),end:new Date(end).toISOString(),calls,truncated,versions:summarize(versions),routes:summarize(groups),apiKinds:summarize(apiKinds),productRequests,eligibleShape,distinctEligiblePaths:paths.size,distinctAsins:asins.size,top100Requests:counts.slice(0,100).reduce((a,b)=>a+b,0),exactMarket,otherQuery,credentialed,missingAccept}));
