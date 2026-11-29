# Mixed workload and sheet webhook CPU continuation — 2026-11-29

Review-only; NOT performance/merge/release-qualified. Reconciled remote master d2c24fb157abbfe116d1964b5cdd0831438da87d, previous remote review 1b0a5580414fe2d730c3e8ff4daf4bbe066ec2a5 / local 2df936d7fb7fcbbf50fd185c0820b14f862cddf6, exact prior tree bd67c587c0e87aa182430f9f095d877deed06b51. PR #29 draft, no independent review. Dirty primary workspace preserved. No production mutation or authorization. Previous publication full catalog 9488/9488 + 102 SSR contract checks and rollback evidence remain historical, not repeated.

## Actual route evidence
Current e7a05c47-690a-43b9-b1b3-6e99843e0006 at 100%, publication OFF. 13:08:31–13:38:31 UTC 34 sampled executions, P50/P95/mean 40/79/43.71 ms, 0 non-ok; product 28 P50/P95 38/79, API 4 49/51. 13:45:40–14:10:40 UTC nonoverlapping 25 sampled executions, P50/P95/mean 36/72/39.72 ms, 0 non-ok; product 23 37/72, scheduled 1/1, deals 30/30. Separate overlapping 90-minute 109-event aggregate, 12:19:03–13:49:03 UTC, 39/77/41.80 ms, 0 errors, product 93 (all eligible path shapes; 3 missing Accept telemetry values), 8 API all exact sheet-row-sync webhooks (P50/P95/mean 51/82/58.75), article 3, other 2, home 1, deals 1, scheduled 1. Public read API is NOT the observed live API bottleneck. Telemetry is sampled event evidence not full platform census. No new version deployed.

## Retained implementation
- Reuse parsed canonical request URL; skip canonical-origin parsing on non-workers.dev aliases; preserve original wrapper behavior for configured-invalid URL. Memoize only parsed publication origin by raw configured string, not data, bindings or revisions. Do not evaluate publication config for nonproduct/nonGET paths.
- Reuse parsed URL in publication reader. Remove duplicate Response/body/header wrapper on successful publication; reapply same five document policy fields. Native SSR uses existing mutable headers, with old copy/wrap fallback if immutable. No change to snapshot body buffering or post-body revision/visibility checks.
- Exact POST /api/webhooks/sheet-row-sync lazy router, original route handler, secret validation, CSRF exemption, logger, security headers, original error contract. Other methods/paths remain main router. Protected server/api.ts unchanged. Skip product tracking lookup in explicit new/different tag case, where it is unused; keep blank/last-confirmed reconciliation, write/audit/cache invalidation unchanged. Runtime-only generated synthetic credential for local tests, no production credential. Connector blocked first hardcoded test/harness draft; replaced with runtime disposable config, no guard bypass.
- Rejected alternate header-array reconstruction (failed sampled CPU gate despite correctness, pure HIT mean 5.25/5.10, original mixed mean 8.25/9.74 with large homepage outliers); reverted experiment including its own test/files. Prior rejected affiliate/product query experiments not reintroduced.
- Benchmark now includes continuous 4-round profiler and new 109-event live-shaped authenticated existing-row webhook workload. No raw URLs/ASIN/user identifiers emitted by live telemetry script; fixed API categories only.

## Matched benchmark, local sampled active CPU not actual Worker platform CPU
Historical original exact f3a5df5 baseline 77-event mix 55 HIT, 5 intended misses, 4 home, 4 public API, 3 article, 5 robots, 1 scheduler. Same fixture/SDK/order, 2944764 total response bytes each round. Original baseline P50/P95/mean 0/19.992/5.497896 and 0/17.700/4.822675. Previous failed 2df936d candidate 0/22.127/5.880026 and 6.75/19.934/5.929727. Final 0/22.118/5.328623 and 0/20.854/4.895649. 55/60 HIT both rounds, 0 errors, sampled zero is measurement artifact. Mean improves vs failed candidate ~13.4%, near original baseline (-0.9%), P95 remains higher: NOT PASS. Final native SSR 100 URL P50/P95/mean 18.130/23.163/18.14713 and 17.522/22.198/17.67247; HIT 0/12.354/4.45029 and 0/11.096/3.89364; generation 19.21874 ms/document, idle 7.746 (5 ticks). Same HTML 44103 mean bytes. Final route P50/P95/mean round 1/2: hit 0/11.063/3.00249, 0/11.105/2.61738; miss 16.664/19.004/15.2968,16.620/17.914/16.655; home 24.375/29.756/25.711,20.998/26.425/23.16675; public API 0/16.688/4.172,0/9.084/4.51925; article 14.485/21.366/16.38367,13.19/13.49/12.99667.
Continuous profiling earlier intermediate URL/response optimization: identical 77 event baseline f3a5df5 means 15.2937/15.0016/15.7791/13.9266 vs 15.9493/15.1603/10.1953/12.4594, same bytes/HIT/miss/error counts. Different profiler protocol, cannot compare numerical values to per-request profiles or platform. Top self frames get, URL, fetch, anonymous, Headers, response, route matching. Nonuniform improvement. Intermediate only, not final exact-source continuous result.

New 109-event synthetic live-shaped workload: 88 product hits, 5 intentional nonenrolled market misses, 8 authenticated single existing-row webhooks (disposable D1/KV), 3 article, 2 robots, 1 home, 1 deals, 1 scheduler. Actual HTTP/scheduled callbacks, same bytes 4261644, no errors. Exact f3a5df5 baseline same harness: cold webhook sampled 79.761 ms, 20 warm P50/P95/mean 11.159/18.773/11.2374. Final cold 38.018, warm 0/7.938/3.603; zero artifact and single cold sample, repeat before attributing stable improvement. Intermediate before unused lookup removal cold 52.959, warm 13.275/20.880/12.011.
- Baseline mixed P50/P95/mean 0/15.597/4.89108 and 0/13.307/4.68635. Final 0/16.898/4.60326 and 0/16.502/4.00846 (mean avg ~10.1% lower, P95 higher, NOT PASS). 88/93 product hits, 5 misses, 0 errors both rounds.
- Final route P50/P95/mean round 1/2: HIT 0/9.053/2.81310,0/9.929/2.41869; miss 16.611/22.549/17.5682,16.522/16.715/16.3944; webhook 1.125/16.898/6.39863,8.834/15.566/8.51063; article 15.412/20.976/16.92833,15.359/18.753/12.84533; home single 35.121/21.129; deals single 20.327/14.355; scheduler single 8.939/0. All small cohorts are noisy.
- 100 product URL native baseline P50/P95/mean 17.707/22.192/17.50892,15.706/19.826/16.21499 -> final 16.597/22.061/16.07657,15.732/19.071/15.88162. HIT baseline 6.797/12.330/5.19607,6.726/10.188/5.0178 -> final 0/12.165/4.59204,0/10.144/3.67995. Generation 18.10667 ->17.51287, idle 0->11.4 (sampling artifact/variance, not stable improvement). 200/200 HIT in both, same HTML size and contract.
- Native 30-request/8 warmup baseline f3a5df5 P50/P95/mean -> final: home 18.8/29.698/19.98927 ->21.897/27.605/21.34083; collection 18.764/24.302/18.15077 ->18.813/26.667/19.46493; API 0/11.281/3.84293 ->6.623/11.059/5.26267; product 14.642/19.783/13.07747 ->15.680/23.212/16.37677. Cold public API single 39.74 ->13.326, cannot infer stability. Same contract hashes and bytes, 0 errors. Native route gate remains unresolved.

## Final QA and release
Unit 205/205, API 148/148, TypeScript, clean CI build, Wrangler dry-run PASS. New webhook tests exact route/method, invalid/missing secret, malformed/oversized payload, 503 unconfigured, response body/status/security header parity, real D1 existing-product mapping parity. Tracking unit+webhook focused 23/23 PASS. Final compiled 100 URL SSR/publication, 200 HIT, desktop/mobile hydration and affiliate navigation, mutation/visibility/R2 fallback PASS. Full original catalog acceptance and rollback preserved, targeted revalidation only. No production schema/bucket/config/traffic changes; prior release preflight plan still required. No independent reviewer receipt. Keep PR draft; mixed P95 and native CPU gates unresolved. No claim sustained actual production median <10 ms. No deployment without explicit authorization.

## 2026-11-30 continuation — fresh production windows and matched profiles

### Actual Production Cloudflare Analytics

The active Worker remains version `e7a05c47-690a-43b9-b1b3-6e99843e0006` (version 329) at 100%. The version metadata says blog generation OFF and publication pilot OFF. Seven additional non-overlapping version-matched windows were read from the official Cloudflare Workers Analytics GraphQL source; every window had zero reported errors, but every P50 failed the <10 ms acceptance gate:

| UTC window | Requests | P50 CPU | P95 CPU |
|---|---:|---:|---:|
| 20:30–21:00 | 78 | 20.443 ms | 64.123 ms |
| 21:00–21:30 | 107 | 14.936 ms | 67.103 ms |
| 21:30–22:00 | 35 | 34.722 ms | 69.872 ms |
| 22:00–22:30 | 26 | 45.591 ms | 83.387 ms |
| 22:30–22:45 | 45 | 12.196 ms | 51.840 ms |
| 22:45–23:00 | 18 | 37.993 ms | 74.518 ms |
| 23:00–23:15 | 11 | 35.308 ms | 110.956 ms |

Do not mathematically combine these window medians; they are separate observation windows. None is a passing window.

The 20:30–22:30 route cohort contained 222 sampled rows and was marked truncated by the Analytics events API. Product detail accounted for 4,311 of 6,592 sampled CPU ms (65.4%): 127 GETs, mean 33.945 ms, P50 32 ms, P95 69 ms, zero errors. Homepage was 11 requests at P50/P95 50/91 ms; sheet-row webhook was 8 requests at 53.5/67 ms. After aligning telemetry classification with the HTML snapshot contract, 120/127 product requests are publication-eligible; 7 explicitly no-cache and 6 pragma requests remain bypassed. This is a reclassification of the same telemetry, not a new deployment or runtime measurement.

The live version has no `PUBLICATION_SNAPSHOTS` R2 binding, `PUBLICATION_VERSION` metadata binding, or publication flags; remote D1 has no `public_render_*` tables. The private R2 bucket `dealsrky-public-render-snapshots-private-production` was created at 2026-11-29 16:34:09 UTC during earlier release preparation. It is not bound to the active Worker. No remote D1 migration or snapshot object write was performed in this continuation; bucket object inventory was not checked. Do not delete the bucket without explicit owner authorization.

### Fresh matched local benchmarks

The pinned `f3a5df5` baseline and candidate used the same 77-event and 109-event built-Worker harnesses. These are local V8 profiler diagnostics, not Cloudflare Production CPU.

- 77-event per-request rounds: baseline mean 5.14/5.78 ms and P95 23.13/19.815 ms; candidate mean 8.86/4.78 ms and P95 26.31/16.44 ms. Mixed result; first-round P95 regressed and mean did not improve consistently.
- 77-event continuous four-round mean: baseline 12.70/12.80/9.80/9.70 ms; candidate 11.01/10.82/11.75/10.89 ms. Only a marginal aggregate improvement; not a performance pass.
- 109-event per-request rounds: baseline mean 10.83/11.54 ms and P95 74.4/85.5 ms; candidate mean 6.62/6.95 ms and P95 39.5/40.5 ms. Authenticated existing-row webhook mean reduced from 87.8/89.4 ms to 48.3/48.7 ms. No synthetic request errors.
- 109-event continuous four-round mean: baseline 32.97/41.05/29.21/30.90 ms; candidate 26.99/24.25/20.65/20.09 ms. Continuous and per-request profiles are separate protocols and must not be mixed.

The 109-event improvement is material local evidence, but the 77-event result remains mixed and neither local protocol establishes the actual Production median gate.

### Additional product snapshot eligibility correction

`isPublicProductRenderEligible` now follows HTTP Accept semantics: absent Accept, `*/*`, `text/*`, case-insensitive `text/html`, and positive q-values may use the same published HTML; explicit non-HTML or q=0 remains a bypass. Cookies, authorization, range/conditional requests, pragma and explicit no-cache/no-store still bypass. The route-cohort classifier mirrors this contract. Tests cover absent/wildcard/non-HTML negotiation and spaced q parameters.

### Verification after this continuation

- Unit suite: 46 files / 219 tests PASS.
- API suite: 45 files / 152 tests PASS.
- Focused publication/webhook/telemetry suite: 15 files / 50 tests PASS (overlaps the full unit/API suites; do not add counts).
- Added a regression case for reactivating a disabled tracking owner with an unchanged product mapping. It exposed that the no-op KV-invalidation optimization could leave stale public cache entries; owner-resolution attempts now retain invalidation, while unchanged active rows still skip it.
- TypeScript typecheck PASS; clean CI build and Wrangler dry-run PASS.
- Isolated catalog browser acceptance: 7 PASS, 1 pre-existing desktop-only skip; mobile product CTA, homepage navigation, category pagination and affiliate path checks passed.
- Default storefront Playwright attempt could not start its dev server because the container returned `uv_interface_addresses` system error 97. This is an environment startup failure, not an application assertion failure.
- A single all-tests Vitest invocation was terminated by the environment with SIGTERM; running unit and API suites separately completed successfully.
- PR #29 remains Draft with no independent review receipt. No merge, Production deployment, D1 migration, flag change or canary was performed.
