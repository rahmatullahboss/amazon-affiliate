const VALID_PATH = /^\/deals\/[A-Z0-9]{10}(?:\?market=(?:US|CA|UK|DE|IT|FR|ES))?$/;
export function planHotPaths(rows, cap=96) {
  if(!Number.isInteger(cap)||cap<1||cap>96)throw Error("Invalid hot-plan cap");
  const unique=new Map();
  for(const row of rows){
    if(!VALID_PATH.test(row.path)||!Number.isSafeInteger(row.requests)||row.requests<1||
       !Number.isFinite(row.totalCpuMs)||row.totalCpuMs<0)throw Error("Invalid public path aggregate");
    const old=unique.get(row.path)??{path:row.path,requests:0,totalCpuMs:0};
    old.requests+=row.requests;old.totalCpuMs+=row.totalCpuMs;unique.set(row.path,old);
  }
  return [...unique.values()].sort((a,b)=>b.requests-a.requests||b.totalCpuMs-a.totalCpuMs||a.path.localeCompare(b.path))
    .slice(0,cap).map((row,i)=>({...row,priority:cap+2-i}));
}
export function buildHotEnrollmentSql(plan) {
  if(plan.length>96||new Set(plan.map(row=>row.path)).size!==plan.length)throw Error("Invalid plan size");
  if(!plan.length)return "-- No eligible public documents.\n";
  const values=plan.map(row=>{
    if(!VALID_PATH.test(row.path)||!Number.isInteger(row.priority)||row.priority<2||row.priority>98)throw Error("Invalid enrollment row");
    return "('"+row.path+"',"+row.priority+")";
  }).join(",\n");
  // Existing receipt/revision/next-check fields remain untouched. A hidden or
  // removed product is not enrolled, even if earlier telemetry showed a 200.
  return `WITH hot(path,priority) AS (VALUES ${values})
INSERT INTO public_render_publication(path,priority)
SELECT h.path,h.priority FROM hot h
WHERE EXISTS(SELECT 1 FROM products p WHERE p.asin=substr(h.path,8,10)
  AND p.is_active=1 AND p.status='active' AND p.is_adult=0)
ON CONFLICT(path) DO UPDATE SET priority=MAX(public_render_publication.priority,excluded.priority);
`;
}
