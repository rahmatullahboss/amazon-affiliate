// Keep this predicate import-free so unrelated API traffic never initializes Hono.
// Only the measured webhook route is admitted. No other method, sibling,
// prefix or protected path may escape the original API dispatcher.
export function isSheetRowWebhookRequest(method:string,path:string):boolean {
  return method==="POST"&&path==="/api/webhooks/sheet-row-sync";
}

export function isPublicReadApiRequest(method:string,path:string):boolean {
  return method==="GET" && /^\/api\/public\/(?:categories|social-links|products(?:\/featured|\/category\/[A-Za-z0-9_-]+)?)$/.test(path);
}
