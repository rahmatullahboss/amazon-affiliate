# Active Context — DealsRky Bridge (2026-12-01)

## Assignment
Continue complete DealsRky Bridge Production CPU optimization, canonical PR #29 integration, independent acceptance, and guarded Production release. Owner's binding goal: actual Cloudflare Production Workers Analytics execution CPU median continuously below 10 ms, while preserving SEO, affiliate tracking, product data/freshness, webhook behavior, rendering, security, and tenant isolation. The owner explicitly authorized the guarded release after mandatory gates; that authorization does not waive independent review or safety gates.

## Current truth — not complete
- Production Worker: dealsrky-bridge.
- Latest deployment readback: version e7a05c47-690a-43b9-b1b3-6e99843e0006 at 100% traffic.
- Production publication remains OFF. No Production D1 migration, asset bridge activation, traffic change, or deployment occurred in this continuation.
- Latest exact-version Workers Analytics:
  - 04:30–05:00 UTC: 118 requests, P50 16.772 ms, P95 64.654 ms, P99 85.757 ms, 0 errors.
  - 05:00–05:30 UTC: 101 requests, P50 32.342 ms, P95 75.518 ms, P99 119.909 ms, 0 errors.
- Latest 05:00–05:30 UTC route cohort: 102 events; no truncation/incomplete/duplicate/excluded versions. Product 89 requests / 87.49% CPU share / P50-P95-max 34/66/132 ms. Sheet webhook 4 requests / 7.78% CPU share / P50-P95 59.5/78 ms. Collection 1/75 ms; Article 1/35 ms; other 4; scheduled 1. API classifier named only the webhook path; do not guess other API paths.
- Product Detail is the primary optimization target. Webhook remains the next material hotspot.

## Git and canonical PR
- Repository: rahmatullahboss/amazon-affiliate.
- Remote Main: d2c24fb157abbfe116d1964b5cdd0831438da87d.
- Canonical PR #29: https://github.com/rahmatullahboss/amazon-affiliate/pull/29
- PR branch: review/dealsrky-publication-cpu-20261129.
- Latest remote PR HEAD: 926deed92cd0375a2690d311e518fdd5cc7a550a; Draft, unmerged, no independent reviews.
- Local continuation branch: task/dealsrky-representative-preview-20261201.
- Local HEAD: 390bf40ae8519224ba60a1d8df916228a6752d41; tree 54136984d6381311ebf667313a32c2c232a3f0a6, byte-identical to last remote PR tree.
- Current source/test/docs changes are uncommitted. Local direct git push previously failed due missing HTTPS credential prompt. Use authenticated GitHub connector and byte-exact blob/tree comparison, then non-force update_ref with expected SHA. Do not force push.
- Numerous unrelated historical worktrees exist; preserve them. The current task worktree is .worktrees/dealsrky-pr29-acceptance-20261201. Do not clean other worktrees.

## Preview
- Isolated Preview D1: dealsrky-cpu-preview-20261130; exact database ID guarded by scripts/qa-seed-preview-realistic-catalog.mjs.
- Isolated Preview R2: dealsrky-cpu-preview-snapshots-20261130; isolated KV.
- Last deployed Preview version: da7e98b7-cecf-4141-938e-d271044816a1. The latest API provenance code has not yet been deployed.
- Preview synthetic catalog fixture is now seeded and all aggregate checks pass: 5,154 products; title avg/max 126.072/346; editorial avg/max 895.322/1,092; description 4,246 rows / avg 659.039 / max 2,000; gallery avg/max 500.930/961; market distribution US 3,826, UK 287, IT 53, FR 97, ES 128, DE 583, CA 180; 5,203 affiliate mappings (5,108 active, 95 inactive); 15 active tags, 9 active agents; 100/100 synthetic P-ASINs have active US mappings.
- Pre-seed Preview SQL export and post-seed receipt are in ignored .artifacts/preview-cpu. Never commit backups or credentials.
- The old Preview CPU rows (HIT 1.203 ms, native 6.788 ms, MISS 7.769 ms, mixed 1.200 ms) are not representative because the previous fixture had very short titles/editorial and empty descriptions/galleries. Remeasure after deploying the new candidate and regenerating snapshots.

## Current source changes
- workers/app.ts adds Preview-only exact deployment provenance to public-read JSON API responses; Production response body/status unchanged.
- server/utils/preview-cpu-profile.mjs and scripts/qa-preview-cpu-profile.mjs support public JSON API workload and weighted mixed route traffic.
- scripts/qa-production-route-cohort.mjs safely classifies API route patterns without leaking query/body/user values.
- Added deterministic synthetic Preview catalog SQL fixture and fail-closed seed wrapper.
- docs/dealsrky-preview-acceptance-20261201.md updated with current evidence and measurement corrections.
- Full plan/spec: docs/superpowers/specs/2026-12-01-dealsrky-production-cpu-optimization-spec.md and docs/superpowers/plans/2026-12-01-dealsrky-production-cpu-optimization-plan.md.

## Regression
- Unit: 47 files / 227 tests PASS.
- API: 46 files / 157 tests PASS.
- Browser: 9 PASS / 1 expected desktop skip.
- TypeScript, clean build, focused route/harness tests PASS.
- Existing evidence remains: 194/194 historical asset byte parity, 220-file bilateral staging, 78,428-row disposable D1 restore/rollback rehearsal, zero FK violations. No Production asset activation/migration.

## Mandatory measurement correction
For 64 matched 25-row webhook requests: payload/response 5,977/11,669 bytes; profiler sampled CPU P50/P95/max 1.808/3.369/4.006 ms; raw active CPU P50/P95/mean 9.609/15.006/9.166 ms; wall P50/P95 20.147/26.142 ms; D1 batches 2; failures 0. Sampling gaps/clamping mean sampled CPU is not true execution CPU. Raw active CPU and wall time are not authoritative Cloudflare Analytics CPU. The 173.851 ms sampled outlier remains unexplained until proven.

## Next execution steps
1. Commit current source, harness, fixture, regression and evidence; update PR #29 byte-exactly without force.
2. Deploy new exact Preview candidate with PUBLIC_RENDER_PUBLICATION=on and PUBLICATION_CATALOG_SYNC=on, exact version headers and isolated resources.
3. Run authenticated scheduler ticks, enroll all 5,154 products, verify all 100 synthetic P paths have exact-version snapshots, and validate R2 revision/body integrity.
4. Run realistic cold/warm native SSR, HIT/MISS, homepage, article, collection, public JSON API, 25-row webhook, scheduler and mixed traffic. Require >=95% Analytics coverage; collect valid remote profiles for attribution only.
5. Optimize measured Product Detail, related D1 reads, SSR/encoding/GC, webhook and scheduler hot paths with output/security/affiliate parity.
6. Resolve authorized independent reviewer access. Previous OpenCode gateway missing CLOUDFLARE_GATEWAY_ID; gateway listing 403/10000; Workers AI unauthorized 10000. GitHub PR currently has no reviews. Do not self-approve.
7. Only after all gates, activate bilateral asset bridge, apply any required forward-only migration, canary, guarded rollout and authenticated live verification.
8. Require multiple consecutive separate 30-minute Production Analytics windows on the exact deployed version with P50 <10 ms each and overall representative P50 <10 ms. Continue iterations otherwise.
