# Publication scale continuation — 2026-11-29

Base b43aa4cb676127dc24f2d913e14cdc4d76eacd2a, ancestor 497c4a5 and exact remote master d2c24fb157abbfe116d1964b5cdd0831438da87d. No production deploy, migration, binding or traffic changes. Primary dirty workspace preserved.

## Current live telemetry (read-only)
Active e7a05c47-690a-43b9-b1b3-6e99843e0006 at 100%. Publication OFF. 10:59:50–11:59:50 UTC: 242 sampled executions, P50 9, P95 57 ms, 0 non-ok, three capped slices; product 71/P50 35/P95 59. 11:59:59–12:29:59 UTC: 43 sampled executions, P50 40/P95 82 ms, 0 non-ok, no capped slices; product 29/P50 40/P95 66, API 4/P50 64, home 3/P50 94. Neither is a full platform request census; sustained production target NOT achieved.

## Implementation
Held migration 0038: reuse existing fallback/global mutation signals to skip idle revision sweeps; bounded full sweep retains start signal and periodically reconciles; no extra mutation trigger. Scheduled cooperative 45s deadline prevents starting new rows once elapsed (not hard cancellation of an in-flight operation). Durable R2 body buffered <=512KiB prior to response commitment; corrupt/failed body falls back to SSR. Remove redundant R2 HEAD and duplicate post-PUT D1 read; use successful size-checked PUT receipt; reuse mutable response headers. Preserve request-time revision recheck, version, visibility, lease, retry and SSR. Revert previously speculative collection SQL (no demonstrated stable improvement), retain API page/count atomic batch. Cold API lazy split attempted but protected-edit guard blocked server/api.ts; uncommitted experiment removed, no bypass. No claim of homepage/API/fallback CPU closure.

## Full catalog evidence
Disposable actual compiled Worker, synthetic 4715 ASINs + 58 extra CA variants. 298 URL smoke: 298 generated/298 HTTP HIT, zero errors, 10 native SSR contract matches. Full-size run exceeded connector response lifetime but remote process continued within this assignment. Independent read-only local SQLite/R2 verification before process cleanup: enrolled 9488, 9488 successful 24h generation receipts, zero 5-minute retry or pending rows, 9488 R2 objects, 417596897 bytes, all 9488 unique path/version/revision identities, actual HTML bytes/SEO title/canonical/market/affiliate markers and security metadata valid, zero verification failures. Independent 18/18 HTTP HITs spanning first/middle/tail and markets. Full HTTP sweep terminal receipt unavailable; do not claim 9488 HTTP hits. Full generation preceded final response-header reuse and collection revert. Harness now persists aggregate progress/final receipt under task .ai-bridge (receipt enhancement not yet full-scale rerun). Original runner no longer running.

## Matched local profiles
Actual built Worker 100 canonical documents, two runs each, same fixture and 44103 mean HTML bytes; asset-enabled local browser SDK, sampled V8 CPU, not Cloudflare CPU. Final native P50/P95/mean 17.528/23.429/16.7359 and 16.542/22.131/16.53307 ms. Final HIT P50/P95/mean 6.756/11.142/5.54269 and 5.632/12.303/4.78756; 86/82 under 10, 200/200 hits, 100% contract parity. Prior intermediate body-safe run HIT P50/P95/mean 5.490/12.470/4.94327 and 6.782/12.327/5.73507; both desktop/mobile published HIT and hydrated navigation/affiliate zero page errors in both runs. Final idle scheduler sampled mean 6.2214 ms vs intermediate 2.6606 and previous 11.117; final generation mean 19.4986 ms/document vs previous 27.37969 (local different SDK caveat); safety buffering costs CPU relative to original streaming pilot.

Identical --api-first hot route fixture, 30 measured requests and 8 warmups/route before and after collection revert, sampled P50/P95/mean ms:
home 21.33/26.619/20.9041 -> 21.788/28.734/20.7851
collection 19.87/24.76/18.3636 -> 17.774/29.711/17.5709
public API 6.709/11.106/5.2412 -> 6.704/12.117/5.3855
product fallback 16.397/24.372/15.4819 -> 16.578/23.147/17.0737
Cold single API 51.461 -> 76.177; no stable improvement. All response byte counts/contract hashes unchanged and no observed errors. Sampling variability and small cohorts prevent stronger claims.

## Verification / release
Final source unit 205/205, API 142/142, TypeScript PASS, clean CI build and Wrangler dry-run PASS, final compiled publication desktop/mobile hydration and contract/security tests PASS. Full scale storage PASS as scoped above; full HTTP sweep and live canary NOT verified. No production release authorization. Need real catalog change-rate and scheduler/resource limit evaluation, production R2 binding and lifecycle cleanup, retained assets and rollback qualification, exact-SHA review, live canary authorization, repeated representative CPU p50 <10 ms and P95/error/visibility/affiliate/SEO acceptance. Native homepage/API cold/fallback remains a bottleneck; do not label production goal complete.
