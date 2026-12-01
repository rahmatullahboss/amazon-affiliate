// Build/release artifact verifier. Read-only against live public immutable
// assets, no Cloudflare writes. Prepares two NEW local staging directories;
// never mutates either source build or any other worktree.
import { readdirSync, lstatSync, readFileSync, mkdirSync, mkdtempSync, writeFileSync, copyFileSync, constants, realpathSync } from "node:fs";
import { resolve, join, dirname, relative, basename } from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HASHED = /^assets\/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8,}\.(?:js|css|woff2?|png|jpe?g|webp|svg|gif|avif|ico)$/;
const PUBLIC = new Set(["ads.txt","adsterra-banner.html","dealsrky-logo.svg","favicon.svg"]);
const CONTROL = ".assetsignore";
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
function assert(ok,message){if(!ok)throw Error(message)}
export function unionManifest(left,right){
  const union=new Map(left);
  for(const [name,entry] of right){
    const old=union.get(name);
    assert(!old || (old.sha256===entry.sha256&&old.size===entry.size),"Conflicting asset at "+name);
    if(!old)union.set(name,entry);
  }
  return union;
}
function gitValue(cwd,expression){
  const r=spawnSync("git",["rev-parse",expression],{cwd,encoding:"utf8",timeout:15000});
  assert(r.status===0&&!r.error,"Could not establish source identity");
  return r.stdout.trim();
}
function collect(root){
  const result=new Map();
  function walk(dir){
    for(const name of readdirSync(dir).sort()){
      const full=join(dir,name),rel=relative(root,full).split("\\").join("/");
      const stat=lstatSync(full);
      assert(!stat.isSymbolicLink(),"Unexpected asset symlink");
      if(stat.isDirectory()){assert(rel==="assets","Unexpected public build directory");walk(full);continue;}
      assert(stat.isFile() && (HASHED.test(rel)||PUBLIC.has(rel)||rel===CONTROL),"Unclassified public artifact: "+rel);
      assert(stat.size<=16*1024*1024,"Oversize public artifact");
      result.set(rel,{source:full,sha256:sha(readFileSync(full)),size:stat.size});
    }
  }
  walk(root);
  assert([...result.keys()].filter(p=>HASHED.test(p)).length>=30,"Incomplete build asset set");
  for(const name of PUBLIC)assert(result.has(name),"Missing public file: "+name);
  return result;
}
function identity(map){
  return sha(JSON.stringify([...map].sort(([a],[b])=>a.localeCompare(b)).map(([path,e])=>[path,e.sha256,e.size])));
}
function stage(root,map){
  mkdirSync(root,{mode:0o700});
  for(const [path,entry] of map){
    const dest=join(root,path);
    mkdirSync(dirname(dest),{recursive:true,mode:0o700});
    copyFileSync(entry.source,dest,constants.COPYFILE_EXCL);
  }
  const checked=collect(root);
  assert(identity(checked)===identity(map),"Staged asset bytes do not match union");
}
async function liveParity(map){
  const rows=[...map].filter(([name])=>HASHED.test(name));
  let cursor=0,matched=0;const failed=[];
  // No page requests, redirects, affiliate clicks, or credentials.
  async function lane(){
    while(cursor<rows.length){
      const [path,e]=rows[cursor++];
      try{
        const r=await fetch("https://dealsrky.com/"+path,{redirect:"manual",headers:{"accept-encoding":"identity","user-agent":"DealsRkyReleaseQA-AssetParity"},signal:AbortSignal.timeout(20000)});
        if(r.status!==200){failed.push({path,status:r.status});await r.body?.cancel();continue;}
        const reader=r.body?.getReader();
        if(!reader){failed.push({path,reason:"empty-body"});continue;}
        const digest=createHash("sha256");let length=0;
        try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>e.size){await reader.cancel();break;}digest.update(value);}}
        finally{reader.releaseLock();}
        if(length===e.size&&digest.digest("hex")===e.sha256)matched++;
        else failed.push({path,reason:"byte-mismatch"});
      }catch{failed.push({path,reason:"request-error"});}
    }
  }
  await Promise.all(Array.from({length:6},lane));
  return {expected:rows.length,matched,failed};
}
async function main(){
  // Use only the two known isolated build worktrees, not caller-provided
  // arbitrary file paths. Source identities are explicit release parameters.
  const candidate=realpathSync(process.cwd());
  assert(["dealsrky-cpu-release-e7373ff","dealsrky-pr29-acceptance-20261201"].includes(basename(candidate)),"Wrong candidate worktree");
  const old=realpathSync(resolve(candidate,"../master-ssr-cold-deploy-20261128"));
  const rollback=realpathSync(resolve(candidate,"../master-cpu-deploy-20261128"));
  const rollbackSha=gitValue(rollback,"HEAD"),rollbackTree=gitValue(rollback,"HEAD^{tree}");
  assert(rollbackSha==="4cb5c4af9980c82417606f7073cbc6cfb8ee6d58","Previous rollback source changed");
  const oldSha=gitValue(old,"HEAD"),candidateSha=gitValue(candidate,"HEAD");
  const oldTree=gitValue(old,"HEAD^{tree}"),candidateTree=gitValue(candidate,"HEAD^{tree}");
  assert(oldSha==="d2c24fb157abbfe116d1964b5cdd0831438da87d","Known-good source changed");
  assert(process.argv[2]===candidateTree,"Expected exact candidate source tree");
  const a=collect(join(old,"build/client")),b=collect(join(candidate,"build/client"));
  const prior=collect(join(rollback,"build/client"));
  const historical=unionManifest(a,prior);
  const union=unionManifest(historical,b);
  const oldLive=await liveParity(historical);
  const root=resolve(candidate,".artifacts/asset-bridge");
  mkdirSync(root,{recursive:true,mode:0o700});
  const dir=mkdtempSync(join(root,"receipt-"));
  const receipt={oldSha,oldTree,rollbackSha,rollbackTree,candidateSha,candidateTree,oldAssets:a.size,rollbackAssets:prior.size,retainedKnownAssets:historical.size,candidateAssets:b.size,unionAssets:union.size,oldLive,
    oldManifest:identity(a),rollbackManifest:identity(prior),candidateManifest:identity(b),unionManifest:identity(union),directory:dir,
    staged:false,productionMutated:false,qualification:"Local bilateral staging only; live old-code bridge version and independent approval still required"};
  if(oldLive.failed.length===0){
    stage(join(dir,"old-code-assets"),union);
    stage(join(dir,"candidate-assets"),union);
    receipt.staged=true;
  }
  writeFileSync(join(dir,"receipt.json"),JSON.stringify(receipt,null,2)+"\n",{mode:0o600,flag:"wx"});
  writeFileSync(join(dir,"asset-manifest.json"),JSON.stringify([...union].sort(([a],[b])=>a.localeCompare(b)).map(([path,e])=>({path,sha256:e.sha256,size:e.size})),null,2)+"\n",{mode:0o600,flag:"wx"});
  console.log(JSON.stringify({...receipt,oldLive:{expected:oldLive.expected,matched:oldLive.matched,failed:oldLive.failed.length}}));
  if(!receipt.staged)process.exitCode=1;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try{await main()}catch(error){console.error(error instanceof Error?error.message:"Asset bridge QA failed");process.exitCode=1;}
}
