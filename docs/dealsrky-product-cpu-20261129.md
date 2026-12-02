# Product CPU reduction — 2026-11-29

## Scope and source
Base: exact remote master d2c24fb157abbfe116d1964b5cdd0831438da87d. Isolated branch perf/dealsrky-product-read-cpu-20261129; existing dirty workspace preserved. No production changes, deployment, held migration admission, publication activation or bot blocking. Repository AGENTS.md requires explicit deployment instruction.

## Read-only production baseline
Dashboard supplied by owner: e7a05c47 median 34.06 ms, error rate 0%, previous version ff485906 median 36.34 ms. Cloudflare read-only route telemetry from 2026-11-29T00:00Z: latest 50 events returned, e7a05c47 product detail 41 samples, P50 32 ms, P95 74 ms, max 96 ms; home 3/P50 34; API 2/P50 45; collection 1/P50 20; other 1/P50 8. Not a traffic census.

## Implemented
Product detail and related results are read in a single D1 batch, with an explicit market selection subquery, indexed category/global branches, ECMAScript whitespace semantics and zero limit for the unused branch. Original full product projection, narrow related projection, ordering/limit, visibility, affiliate mapping/primary fallback and UI preserved. No schema/config change. Added real D1 parity test over seven marketplace/category cases, including null, Unicode whitespace, exact category string, ties and hidden products; confirms one batch. Red on original code, green on candidate. Updated publication benchmark to reject non-synthetic configs and support repeated per-request distributions.

## Matched native SSR benchmark
Existing local harness from workspace scripts: node ../../scripts/qa-local-render-profile.mjs --product --distinct --realistic-payload, actual built Worker, fresh disposable D1, 60 distinct market=US URLs, synthetic editorial 951 chars and gallery JSON 441 chars, identical input. Sampled mean active CPU: baseline 20.5753 ms, initial batched candidate 18.2875 ms, exact final candidate repeat 19.8987 ms. All mean response sizes 50,019 bytes. Initial ~11.1% reduction, final repeat ~3.3% below baseline; noise precludes a stable magnitude claim. Baseline categories 11.68 other, 6.82 rendering, 2.08 route matching; final 11.81, 6.92, 1.17. This is not Cloudflare CPU telemetry or a per-request median.

## Local publication-first path
Existing dormant pilot tested via improved node scripts/qa-publication-built-worker.mjs --distribution on same build before final equivalent trim predicate hardening. Same 100 distinct fixture canonical URLs, 2 rounds each, no request-time generation, actual scheduled callbacks. Ordinary SSR means 15.97775/17.17452 ms, sampled P50 16.814/17.508 ms, sampled P95 23.2/24.111 ms. Prepublished snapshot hits 100/100 per round, means 4.23855/2.8325 ms, P95 11.813/7.917 ms, sampled under 10 ms 90/100 and 99/100. P50 was zero because sampling misses short active spans: not a true CPU time measurement. HTML mean 44,103 bytes both ways; 100/100 title/canonical/heading/affiliate/security header parity; cookie/no-cache/nonenrolled SSR fallback; title, affiliate and visibility mutation invalidation PASS. Scheduled generation 100 pages in 13 batches, sampled mean 23.653 ms/document, idle scheduler 1.1354 ms/callback (5 callbacks). Production real-traffic coverage and amortized cost are unproven; pilot cap remains 100 exact paths, production bindings/flag/held schema unchanged. No claim of under-10-ms live median. Separate explicit authorization, scalable coverage/cost verification and matched production canary are needed before pilot activation.

## Regression
- Full unit: 205/205.
- API full: 134/135, one 5-second timeout in worker-fast-paths; isolated retry 2/2 PASS. All 135 tests have passed at least once, not one clean full API run.
- Exact final focused 31/31 PASS including batch parity, detail projection, affiliate mapping, redirect and worker fast-paths.
- TypeScript PASS before final equivalent SQL trim tweak; final clean build and Wrangler dry-run PASS.
- Built-worker desktop/mobile catalog: 7 PASS, one expected desktop skip; pagination, original affiliate tags, aliases and homepage social navigation.
- Initial whole combined run interrupted; no false PASS claimed.
- Existing local fixture lacks sheet_listing_activity; established fallback remains.
- Production target NOT VERIFIED. Native SSR still above 10 ms local; publication pilot is promising but not release-qualified for production traffic.
