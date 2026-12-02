// Decode the standard pprof protobuf wire format for diagnostic CPU profiles.
// No credentials, no remote actions. Sample totals are not invocation CPU.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
function fields(buf){
  let pos=0;
  const read=()=>{let n=0n,shift=0n;for(let j=0;j<10;j++){if(pos>=buf.length)throw Error("Truncated varint");const b=buf[pos++];n|=BigInt(b&127)<<shift;if(!(b&128))return n;shift+=7n;}throw Error("Oversized varint");};
  const result=[];
  while(pos<buf.length){
    const tag=Number(read()),id=tag>>3,wire=tag&7;
    if(wire===0)result.push([id,read()]);
    else if(wire===2){const len=Number(read());if(pos+len>buf.length)throw Error("Truncated bytes");result.push([id,buf.subarray(pos,pos+len)]);pos+=len;}
    else if(wire===1||wire===5){const len=wire===1?8:4;if(pos+len>buf.length)throw Error("Truncated fixed field");pos+=len;}
    else throw Error("Unsupported wire type");
  }
  return result;
}
const many=(f,id)=>f.filter(([k])=>k===id).map(([,v])=>v);
const one=(f,id)=>many(f,id)[0]??0n;
function packed(value){
  if(typeof value==="bigint")return [value];
  let n=0n,shift=0n;const out=[];
  for(const b of value){n|=BigInt(b&127)<<shift;if(b&128){shift+=7n;if(shift>63n)throw Error("Oversized packed integer");}else{out.push(n);n=0n;shift=0n;}}
  if(shift!==0n)throw Error("Truncated packed integer");return out;
}
const raw=readFileSync(process.argv[2]);
const data=raw[0]===31&&raw[1]===139?gunzipSync(raw):raw;
const f=fields(data),strings=many(f,6).map(b=>b.toString("utf8"));
const str=x=>strings[Number(x)]??"";
const types=many(f,1).map(b=>{const x=fields(b);return {type:str(one(x,1)),unit:str(one(x,2))};});
const funcs=new Map(many(f,5).map(b=>{const x=fields(b);return [one(x,1),{name:str(one(x,2)),file:str(one(x,4))}];}));
const locs=new Map(many(f,4).map(b=>{const x=fields(b);return [one(x,1),many(x,4).map(b=>{const y=fields(b);return {...funcs.get(one(y,1)),line:Number(one(y,2))};})];}));
const idx=types.findIndex(t=>t.type==="cpu"||t.unit==="nanoseconds");if(idx<0)throw Error("No CPU sample value");
const table=new Map();let total=0,samples=0;
for(const b of many(f,2)){
 const x=fields(b),locations=many(x,1).flatMap(packed),values=many(x,2).flatMap(packed);const value=Number(values[idx]??0n);if(value<0||!Number.isFinite(value))throw Error("Invalid sample");
 total+=value;samples++;
 const stack=locations.flatMap(id=>locs.get(id)??[]);
 const seen=new Set();
 for(const [i,frame] of stack.entries()){
   const name=frame.name||"(unknown)",file=frame.file||"",key=name+"\n"+file;
   const row=table.get(key)??{name,file,self:0,total:0};
   if(i===0)row.self+=value;if(!seen.has(key)){row.total+=value;seen.add(key);}table.set(key,row);
 }
}
const fmt=r=>({...r,selfPercent:total?+(r.self/total*100).toFixed(2):0,totalPercent:total?+(r.total/total*100).toFixed(2):0});
console.log(JSON.stringify({sha256:createHash("sha256").update(raw).digest("hex"),bytes:raw.length,types,sampleRecords:samples,totalSampleValue:total,unit:types[idx].unit,durationNs:String(one(f,10)),topSelf:[...table.values()].sort((a,b)=>b.self-a.self).slice(0,20).map(fmt),topTotal:[...table.values()].sort((a,b)=>b.total-a.total).slice(0,20).map(fmt)},null,2));
