// Read-only Cloudflare diagnostics plus a LOCAL, reviewable enrollment proposal.
// Never applies SQL, changes a binding, or triggers the publication scheduler.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve, join } from "node:path";
import { mkdirSync, mkdtempSync, chmodSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";

import { planHotPaths, buildHotEnrollmentSql } from "./publication-hot-plan.mjs";

function coverage(rows,plan) {
  const paths=new Set(plan.map(row=>row.path));
  const eligible=rows.reduce((n,row)=>n+row.requests,0);
  const planned=rows.filter(row=>paths.has(row.path)).reduce((n,row)=>n+row.requests,0);
  return {eligible,planned,share:eligible?planned/eligible:null,distinct:rows.length};
}
function collect(from,to,version){
  const tool=fileURLToPath(new URL("./qa-production-route-cohort.mjs",import.meta.url));
  const r=spawnSync(process.execPath,[tool,from,to,"--hot-paths"],{
    env:{...process.env,EXPECTED_WORKER_VERSION:version},encoding:"utf8",timeout:180000,maxBuffer:8*1024*1024,
  });
  if(r.status!==0||r.error)throw Error("Read-only route collection failed");
  const result=JSON.parse(r.stdout);
  if(result.expectedVersion!==version||!Array.isArray(result.hotPaths)||result.truncated||result.truncatedInvocations||result.incomplete)
    throw Error("Incomplete route telemetry; no enrollment proposal");
  return result;
}
function main(){
  const [from,split,to]=process.argv.slice(2,5);
  const version=process.env.EXPECTED_WORKER_VERSION;
  if(!version||!([from,split,to].every(x=>Number.isFinite(Date.parse(x))))||
    !(Date.parse(from)<Date.parse(split)&&Date.parse(split)<Date.parse(to)))throw Error("Expected exact version and three ordered UTC boundaries");
  const train=collect(from,split,version),holdout=collect(split,to,version);
  const plan=planHotPaths(train.hotPaths);
  const trainCoverage=coverage(train.hotPaths,plan),holdoutCoverage=coverage(holdout.hotPaths,plan);
  // A training fit alone is not useful for a long-tail product catalog.
  // Keep the proposal ineligible until independent holdout has material overlap.
  const qualified=trainCoverage.eligible>=30&&holdoutCoverage.eligible>=30&&holdoutCoverage.share>=0.5;
  const sql=qualified?buildHotEnrollmentSql(plan):"-- REJECTED: insufficient independent hot-path holdout coverage. No enrollment SQL.\n";
  process.umask(0o077);
  const root=resolve(".artifacts","publication-hot-plan");
  mkdirSync(root,{recursive:true,mode:0o700});chmodSync(root,0o700);
  const directory=mkdtempSync(join(root,"plan-"));
  chmodSync(directory,0o700);
  const receipt={version,from,split,to,train:trainCoverage,holdout:holdoutCoverage,qualified,
    trainRows:train.rows,holdoutRows:holdout.rows,planRows:plan.length,
    sqlSha256:createHash("sha256").update(sql).digest("hex"),directory,
    productionMutated:false,qualification:"Planning only: projected path overlap, NOT observed snapshot HIT or CPU reduction"};
  writeFileSync(join(directory,"enroll.sql"),sql,{mode:0o600});
  writeFileSync(join(directory,"receipt.json"),JSON.stringify(receipt,null,2)+"\n",{mode:0o600});
  console.log(JSON.stringify(receipt));
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{main()}catch(error){console.error(error instanceof Error?error.message:"Hot-plan failure");process.exitCode=1;}
}
