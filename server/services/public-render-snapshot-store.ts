// Local experiment: immutable revision-keyed snapshots in shared object storage.
export const PUBLICATION_SNAPSHOT_TTL_MS = 72 * 60 * 60 * 1000;
type RenderStore = Pick<Cache,"match"> & {
  has(input:RequestInfo|URL,minRemainingMs?:number):Promise<boolean>;
  put(input:RequestInfo|URL,response:Response):Promise<boolean>;
};
function objectKey(input:RequestInfo|URL):string {
  const url=new URL(input instanceof Request?input.url:String(input));
  return "public-render-v1/"+encodeURIComponent(url.origin)+url.pathname+"/"+encodeURIComponent(url.search);
}
// Durable mode keeps one slot per deployment and canonical document URL. The full
// revision identity is stored alongside the body; old or competing writes can only miss.
function snapshotIdentity(input:RequestInfo|URL,durable:boolean):{key:string;identity:string}|null {
  const identity=objectKey(input);
  if(!durable)return {key:identity,identity};
  const url=new URL(input instanceof Request?input.url:String(input));
  const version=url.searchParams.get('__render_version'),revision=url.searchParams.get('__render_revision');
  if(!version||!/^[a-zA-Z0-9_-]{1,100}$/.test(version)||!revision||!(/^(?:0|[a-f0-9]{32})(?:-(?:0|[a-f0-9]{32})){2}$/).test(revision))return null;
  url.searchParams.delete('__render_revision');
  return {key:'durable/'+objectKey(url),identity};
}
function safeHtmlHeaders(headers:Headers):boolean {
  return /^text\/html(?:;|$)/i.test(headers.get("content-type")??"")
    && !["set-cookie","vary","location","content-range"].some(name=>headers.has(name));
}
// A durable slot already identifies the deployment and exact document URL.
// Verify the complete buffered body, then compare its stored identity to one
// authoritative primary-D1 revision read. No D1 query on absent/failed R2 reads.
export async function readVerifiedDurableSnapshot(
  bucket:R2Bucket, url:URL, version:string, currentRevision:()=>Promise<string|null>
):Promise<Response|undefined>{
  // Keep the existing storage format without constructing dummy Requests.
  if(!/^[a-zA-Z0-9_-]{1,100}$/.test(version)||
     !/^\/deals\/[A-Z0-9]{10}$/.test(url.pathname)||
     (url.search&&!/^\?market=(US|CA|UK|DE|IT|FR|ES)$/.test(url.search)))return undefined;
  const identityPrefix="public-render-v1/"+encodeURIComponent(url.origin)+url.pathname+"/"+
    encodeURIComponent(url.search+(url.search?"&":"?")+"__render_version="+version);
  const key="durable/"+identityPrefix;
  const revisionPrefix=identityPrefix+"%26__render_revision%3D";
  const object=await bucket.get(key);
  if(!object)return undefined;
  try{
    const metadata=object.customMetadata;
    const expires=Number(metadata?.expiresAt);
    if(!Number.isFinite(expires)||expires<=Date.now()||!metadata?.headers||!metadata.identity||
       !metadata.identity.startsWith(revisionPrefix)||
       object.size>512*1024)return undefined;
    const headers=new Headers(JSON.parse(metadata.headers));
    if(!safeHtmlHeaders(headers))return undefined;
    const bytes=await object.arrayBuffer();
    if(bytes.byteLength!==object.size)return undefined;
    const current=await currentRevision();
    // This is deliberately AFTER the complete storage read. A mutation
    // during transfer cannot turn an obsolete snapshot into a valid response.
    if(!current||revisionPrefix+current!==metadata.identity||expires<=Date.now())return undefined;
    headers.set("Cache-Control","no-store, no-cache, must-revalidate");
    return new Response(bytes,{status:200,headers});
  }finally{
    if(!object.bodyUsed)await object.body.cancel().catch(()=>undefined);
  }
}
export function createRenderSnapshotStore(bucket:R2Bucket,options:{durable?:boolean}={}):RenderStore {
  const durable=options.durable===true;
  return {
    // A scheduled publisher only needs existence and current metadata here.
    // Avoid downloading/canceling an entire HTML body for every unchanged slot.
    async has(input,minRemainingMs=0){
      const slot=snapshotIdentity(input,durable);
      if(!slot)return false;
      const object=await bucket.head(slot.key);
      const metadata=object?.customMetadata;
      if(!metadata?.expiresAt||!Number.isFinite(Number(metadata.expiresAt))||Number(metadata.expiresAt)<=Date.now()+minRemainingMs||!metadata.headers||(durable&&metadata.identity!==slot.identity))return false;
      try{
        const headers=new Headers(JSON.parse(metadata.headers));
        return safeHtmlHeaders(headers);
      }catch{return false}
    },
    async match(input){
      const slot=snapshotIdentity(input,durable);
      if(!slot)return undefined;
      const object=await bucket.get(slot.key);
      if(!object)return undefined;
      const metadata=object.customMetadata;
      if(!metadata?.expiresAt||!Number.isFinite(Number(metadata.expiresAt))||Number(metadata.expiresAt)<=Date.now()||!metadata.headers||(durable&&metadata.identity!==slot.identity)){
        await object.body.cancel().catch(()=>undefined);
        return undefined;
      }
      try{
        const headers=new Headers(JSON.parse(metadata.headers));
        if(!safeHtmlHeaders(headers)){await object.body.cancel().catch(()=>undefined);return undefined;}
        if(!durable)return new Response(object.body,{status:200,headers});
        // Complete the bounded R2 read before committing an HTTP response.
        // A mid-stream storage failure must fall back to SSR, not a broken 200.
        if(object.size>512*1024){await object.body.cancel().catch(()=>undefined);return undefined;}
        const bytes=await object.arrayBuffer();
        if(bytes.byteLength!==object.size||Number(metadata.expiresAt)<=Date.now())return undefined;
        headers.set('Cache-Control',"no-store, no-cache, must-revalidate");
        return new Response(bytes,{status:200,headers});
      }
      catch{await object.body.cancel().catch(()=>undefined);return undefined}
    },
    async put(input,response){
      const slot=snapshotIdentity(input,durable);
      if(!slot||response.status!==200||!response.body||!safeHtmlHeaders(response.headers)){await response.body?.cancel().catch(()=>undefined);return false;}
      const headers=JSON.stringify([...response.headers.entries()]);
      const metadata={headers,expiresAt:String(Date.now()+(durable?PUBLICATION_SNAPSHOT_TTL_MS:300000)),...(durable?{identity:slot.identity}:{})};
      // Keep combined metadata bounded; unknown/oversized documents use ordinary SSR.
      if(new TextEncoder().encode(JSON.stringify(metadata)).length>1800){await response.body.cancel().catch(()=>undefined);return false;}
      // R2 requires a known-length body. Bound buffering for oversized HTML.
      const reader=response.body.getReader(),chunks:Uint8Array[]=[];
      let size=0;
      try{
        for(;;){
          const {done,value}=await reader.read();
          if(done)break;
          size+=value.byteLength;
          if(size>512*1024){await reader.cancel();return false;}
          chunks.push(value);
        }
      }finally{reader.releaseLock()}
      const bytes=new Uint8Array(size);let offset=0;
      for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
      const stored=await bucket.put(slot.key,bytes,{
        httpMetadata:{contentType:"text/html"},
        customMetadata:metadata
      });
      // Successful R2 PUT is the storage receipt. No redundant HEAD request.
      return stored!==null&&stored.size===bytes.byteLength;
    }
  };
}
