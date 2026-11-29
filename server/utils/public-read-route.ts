// Keep this predicate import-free so unrelated API traffic never initializes Hono.
export function isPublicReadApiRequest(method:string,path:string):boolean {
  return method==="GET" && /^\/api\/public\/(?:categories|social-links|products(?:\/featured|\/category\/[A-Za-z0-9_-]+)?)$/.test(path);
}
