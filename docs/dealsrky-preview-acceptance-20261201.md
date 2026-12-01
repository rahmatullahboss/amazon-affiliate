# DealsRky exact-version Preview qualification — 2026-12-01

Status: engineering evidence; not independent acceptance or Production release authorization.
Runtime source e00d407050ff9369b4458b35b7331132df3a0e49 (tree 0edd276ab9fb35a32e3c5d7996c99472ffa6ea22); baseline master d2c24fb157abbfe116d1964b5cdd0831438da87d; previous canonical PR #29 HEAD 03ae6bddc2c47371e699a7ab44fcc72775dd9192. Subsequent harness and evidence changes do not change runtime source.
Preview deployment da7e98b7-cecf-4141-938e-d271044816a1; isolated D1/KV/R2 and synthetic data. Production unchanged.

## Verification
Unit: 47 files / 226 tests passed. API: all 46 files / 156 tests passed in three chunks after monolithic runner termination. Focused tests 38/38 (overlap). Harness and asset tests 5/5. Browser 9 passed, 1 expected desktop skip. TypeScript, clean build and Wrangler dry-run passed. Runtime reader split from publisher; primary revision/body/visibility checks preserved. Preview-only exact version response headers for webhook and authorized scheduler. Profile receipts require nonzero decoded CPU samples and never overwrite artifacts.

## Remote observations
Initial Product native profile failed 10393 despite 244 successful requests; retained empty failed artifact. Exact stable alias version association and subsequent captures succeeded. Provider-side cause of intermittent 10393 not established.
Valid profiles: product native 441 HTTP/1602 samples; HIT 341/274; home 328/1236; article 360/891; collection 349/1236; 25-row webhook 368/190; scheduler 4 ticks/13 samples (limited). Native profile inclusive renderElement 49.38%, LinkWithRef 8.49%; self GC 15.23%, stringToChunk 9.43%, encode 4.12%, writeChunk 2.06%. Profile samples are not invocation CPU quantiles.
100 enrolled synthetic products generated, 100 exact-version receipts, zero due/failures. HIT sweep 185/185 HTTP across all 100 unique paths; native 239/239 across all 100; intentional un-enrolled market MISS 174/174. Weighted mixed 381/381 HTTP: product 349 (315 HIT/34 MISS), homepage 12, article 10, webhook 10. The mix reflects high-share routes from the 03:00–04:00 UTC Production sample (142/5/4/4); excludes 20 lower-share rows out of 175 and uses an assumed 10% MISS stress ratio, not observed Production HIT ratio.

Actual Cloudflare Preview execution CPU, exact deployment above, UTC windows:
| Window | Workload | HTTP / Analytics requests | P50 ms | P95 ms | P99 ms | errors |
|---|---|---|---:|---:|---:|---:|
|04:37:29.205–04:37:45.409|HIT|185/181|1.203|2.139|6.264|0|
|04:38:03.102–04:38:15.327|MISS|174/170|7.769|20.453|56.420|0|
|04:38:24.459–04:38:36.595|native|239/230|6.788|14.355|16.909|0|
|04:39:02.137–04:39:26.371|weighted mix|381/377|1.200|10.301|17.007|0|
Mixed first readback 113 rows was provisional; later 377 rows supersede it. Remaining count differences not conclusively attributed. These short synthetic warm cohorts are not matched cold Production cohorts or sustained acceptance. Existing baseline evidence retained. Local private profiles/receipts: .artifacts/preview-cpu/.

## Production and release readiness
Live allocation unchanged: e7a05c47-690a-43b9-b1b3-6e99843e0006 100%; ff485906-3a68-47d4-9cf3-2fef33f8e82d 0%; publication OFF.
Fresh exact-version Production Analytics:
| UTC | Requests | P50 | P95 | errors |
|---|---:|---:|---:|---:|
|03:00–04:00|183|35.257|78.184|0|
|04:00–04:40|164|11.102|75.653|0|
Both fail strict <10 ms target. Sampled 03:00–04:00 route cohort: 175 rows, no truncated/incomplete/duplicate/excluded rows; Product 142, 86.51% CPU share, P50/P95 37/83 ms; Home 5, 4.83%, 59/78; webhook 4, 3.53%, 58/64; article 4, 3.31%, 59/68. Other/crawler/deals/scheduler retained in report. Product+home 91.34% CPU share.

Recovery rehearsal: fresh read-only production export 44,435,410 bytes, SHA256 3361d7e9fc4ce5575d46f2b8d4577b7b0799b3e02b973e5c29a9a87cd4153a14. Private backup and receipt .artifacts/production-recovery/d1-9i5PZS/. Disposable restore 30 tables, 97 objects, 78,428 rows; 5,207 catalog and 5,256 mapping rows; integrity OK, zero FK violations. Four held migrations and twice-applied rollback preserved logical schema/data hashes; 21 publication objects tested. Production untouched.
Migration SHA256:
- 0034 c44b04a27fa9e818a9285120609f1ecc4cd7781094e0acea441f1c3d18c66f36
- 0035 1816b84efec4c4671c35bbcb99a87e687f60caeac0fa1404841ae27a7f225703
- 0037 5e58de16f4fefc866a95fc03b1b8cbc73081329134eabe63d7528d102f352b44
- 0038 55290b3714c2d98a6a3e6057f5f83d413d69f1f07d826014230de972569eef0b
- rollback 635a6116d006624c9a5805e421497924da017d12adda50acc5c4cd259c76690f

Bilateral staging receipt .artifacts/asset-bridge/receipt-ctPbYo: live historical assets 194/194 byte parity; union 220 files; candidate manifest 7d8caebb685d9590b8152d4eac1153d772050f672bcc21ff53694728a9ee9e18; union d613921b2c8ef866c56dddd459f96d7977f371a00810a4d9ffa7e6ad70fbae50; both old-code and candidate Wrangler dry-run passed. Old-code bridge not activated. Live bilateral compatibility and full production catalog coverage not yet established.

Independent review: existing OpenCode gateway path failed missing CLOUDFLARE_GATEWAY_ID; gateway listing returned 403/10000; existing Workers AI path unauthorized 10000. GitHub CLI unauthenticated; connected GitHub PR readback works, no independent review received. No self approval or permission bypass. Keep draft canonical PR, master and Production unchanged until required independent and performance/rollout gates pass. Do not transfer backup or private credentials to Preview or Git.
