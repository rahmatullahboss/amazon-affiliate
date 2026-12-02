import { Hono } from "hono";
import { logger } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";
import { HTTPException } from "hono/http-exception";
import type { AppEnv } from "./utils/types";
import webhooks from "./routes/webhooks";

// Exact POST dispatch in the Worker, with the same webhook CSRF exemption
// as the original API. The original handlers retain secret validation,
// input validation, ingestion, tracking and audit/write behavior.
const app=new Hono<AppEnv>();
app.use("*",logger());
app.use("*",secureHeaders());
app.route("/api/webhooks",webhooks);
app.onError((err,c)=>{
  if(err instanceof HTTPException){
    if(err.status>=500)console.error(`[ERROR] ${err.message}`,err.stack);
    return c.json({error:err.message,status:err.status},err.status);
  }
  console.error(`[ERROR] ${err.message}`,err.stack);
  return c.json({error:"Internal Server Error",status:500},500);
});
export const webhookApi=app;
