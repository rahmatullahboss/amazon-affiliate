import { describe, expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { apiApp } from "../../server/api";
import { webhookApi } from "../../server/webhook-api";
import { isSheetRowWebhookRequest } from "../../server/utils/public-read-route";

const path="/api/webhooks/sheet-row-sync";
const origin="https://dealsrky.com";
describe("exact sheet row webhook dispatch",()=>{
  it("admits only the existing POST route",()=>{
    expect(isSheetRowWebhookRequest("POST",path)).toBe(true);
    for(const method of ["GET","HEAD","PUT","PATCH","DELETE","OPTIONS"])expect(isSheetRowWebhookRequest(method,path)).toBe(false);
    for(const value of [path+"/",path+"/other","/api/webhooks/sheet-sync","/api/auth/login","/api/products","/api/webhooks/sheet-row%2Dsync","/api/webhooks/sheet-row-sync/../../products"])expect(isSheetRowWebhookRequest("POST",value)).toBe(false);
  });
  it("preserves secret validation, payload errors, status, body, security headers and existing-row writes",async()=>{
    const db=env.DB;
    const credential=crypto.randomUUID();
    const localEnv={...env,SHEET_WEBHOOK_SECRET:credential,PUBLIC_APP_URL:origin};
    const req=(provided:string|undefined,payload:unknown)=>new Request(origin+path,{
      method:"POST",headers:{"content-type":"application/json","origin":"https://external.invalid","sec-fetch-site":"cross-site",...(provided===undefined?{}:{"x-webhook-secret":provided})},body:JSON.stringify(payload)
    });
    for(const [provided,payload,expected] of [
      [undefined,{rows:[]},401],[crypto.randomUUID(),{rows:[]},401],[credential,{rows:[]},400],
      [credential,{rows:Array(101).fill({})},400]
    ] as const){
      const original=await apiApp.fetch(req(provided,payload),localEnv);
      const fast=await webhookApi.fetch(req(provided,payload),localEnv);
      expect(original.status).toBe(expected);
      expect(fast.status).toBe(original.status);
      expect([...fast.headers.entries()]).toEqual([...original.headers.entries()]);
      expect(await fast.text()).toBe(await original.text());
    }
    const unavailable={...localEnv,SHEET_WEBHOOK_SECRET:undefined};
    const a=await apiApp.fetch(req(credential,{rows:[]}),unavailable);
    const b=await webhookApi.fetch(req(credential,{rows:[]}),unavailable);
    expect(b.status).toBe(503);expect(await b.text()).toBe(await a.text());
    await db.batch([
      db.prepare("INSERT INTO agents(id,slug,name,is_active) VALUES(295001,'webhook-parity','Webhook parity',1)"),
      db.prepare("INSERT INTO tracking_ids(id,agent_id,tag,marketplace,is_active,is_site_primary) VALUES(295001,295001,'webhook-parity-20','US',1,0)"),
      db.prepare("INSERT INTO products(id,asin,title,image_url,marketplace,status,is_active,is_adult) VALUES(295001,'B0WEBHK001','Webhook parity fixture','/favicon.svg','US','active',1,0),(295002,'B0WEBHK002','Webhook parity fixture','/favicon.svg','US','active',1,0)")
    ]);
    const payload=(asin:string)=>({rows:[{rowNumber:2,asin,marketplace:"US",trackingTag:"webhook-parity-20",customTitle:""}]});
    const original=await apiApp.fetch(req(credential,payload("B0WEBHK001")),localEnv);
    const fast=await webhookApi.fetch(req(credential,payload("B0WEBHK002")),localEnv);
    expect(original.status).toBe(200);expect(fast.status).toBe(200);
    expect([...fast.headers.entries()]).toEqual([...original.headers.entries()]);
    const normalize=(value:string)=>value.replace(/B0WEBHK00[12]/g,"ASIN").replace(/"syncedAt":"[^"]*"/g,'"syncedAt":"TIME"');
    const x=await original.text(),y=await fast.text();
    expect(normalize(y)).toBe(normalize(x));
    expect(JSON.parse(y)).toMatchObject({status:"ok",results:[{resolvedTrackingTag:"webhook-parity-20",status:"existing"}]});
    const mappings=await db.prepare("SELECT product_id,agent_id,tracking_id,is_active FROM agent_products WHERE product_id IN (295001,295002) ORDER BY product_id").all();
    expect(mappings.results).toEqual([{product_id:295001,agent_id:295001,tracking_id:295001,is_active:1},{product_id:295002,agent_id:295001,tracking_id:295001,is_active:1}]);
  });
});
