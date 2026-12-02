import { Hono } from "hono";
import { logger } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import type { AppEnv } from "./utils/types";
import publicRoutes from "./routes/public";

// Narrow GET-only dispatch. Reuse the original public handlers and preserve
// the main API's middleware/error contract. No protected or write route is
// admitted by this exact allowlist; everything else uses the main router.
const app=new Hono<AppEnv>();
app.use("*",logger());
app.use("*",secureHeaders());
app.use("*",csrf());
app.route("/api/public",publicRoutes);
app.onError((err,c)=>{
  if(err instanceof HTTPException){
    if(err.status>=500)console.error(`[ERROR] ${err.message}`,err.stack);
    return c.json({error:err.message,status:err.status},err.status);
  }
  console.error(`[ERROR] ${err.message}`,err.stack);
  return c.json({error:"Internal Server Error",status:500},500);
});
export const publicReadApi=app;
