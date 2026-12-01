# Progress Ledger — DealsRky Production CPU Optimization

## Completed this iteration
- [x] Reconciled remote Main, PR #29, local branch, historical worktrees, Production version/allocation and existing Preview resources.
- [x] Kept PR #29 canonical and preserved unrelated worktrees.
- [x] Added Preview-only exact deployment provenance to public-read API responses; Production response body/status unchanged.
- [x] Added public JSON API workload generation and weighted route mix to Preview CPU harness.
- [x] Added redacted API route cohort classification.
- [x] Created isolated Preview-only realistic catalog fixture and fail-closed D1 seed wrapper.
- [x] Exported pre-seed Preview D1 and retained hash/receipt in ignored .artifacts.
- [x] Seeded 5,154 realistic synthetic product rows, seven marketplaces, 5,203 affiliate mappings, 15 active tracking tags, nine active agents and 100 active synthetic product mappings.
- [x] Verified aggregate data shape and all seed invariants.
- [x] TypeScript and clean build PASS.
- [x] Unit 227/227, API 157/157, browser 9 PASS / 1 expected skip.
- [x] Updated evidence docs, spec, plan, project map, status, decisions, open questions and active-context.

## Current external truth
- Production Worker remains e7a05c47-690a-43b9-b1b3-6e99843e0006 at 100%.
- Production Analytics 04:30–05:00 UTC: 118 requests, P50 16.772 ms, P95 64.654 ms, zero errors.
- Production Analytics 05:00–05:30 UTC: 101 requests, P50 32.342 ms, P95 75.518 ms, zero errors.
- Production route cohort: Product 89 requests / 87.49% CPU share / P50-P95-max 34/66/132 ms; webhook 4 / 7.78% / P50-P95 59.5/78 ms.
- PR #29 remote HEAD 926deed92cd0375a2690d311e518fdd5cc7a550a, Draft, unmerged, no reviews.
- Current local HEAD 390bf40ae8519224ba60a1d8df916228a6752d41, tree 54136984d6381311ebf667313a32c2c232a3f0a6; current changes uncommitted.
- Preview Worker still da7e98b7-cecf-4141-938e-d271044816a1; new source not yet deployed.

## In progress / next
- [ ] Commit current source and QA changes.
- [ ] Update PR #29 byte-exactly via GitHub connector with expected-SHA non-force update.
- [ ] Deploy new exact Preview candidate with PUBLIC_RENDER_PUBLICATION=on and PUBLICATION_CATALOG_SYNC=on.
- [ ] Run authenticated scheduler ticks and enroll all 5,154 products.
- [ ] Verify 100 synthetic Product Detail snapshots under exact candidate version.
- [ ] Run realistic cold/warm Native SSR, HIT/MISS, homepage, article, collection, API, 25-row webhook, scheduler and weighted mixed cohorts.
- [ ] Obtain >=95% exact-version Analytics coverage per acceptance cohort.
- [ ] Capture valid remote flamegraphs; sampled values remain attribution-only.
- [ ] Optimize actual hot routes with SEO/affiliate/webhook/security/data parity.
- [ ] Obtain authorized independent review; no self-approval.
- [ ] Complete asset bridge compatibility, migration/backup/rollback, guarded canary and full Production rollout only after gates.
- [ ] Achieve multiple consecutive separate 30-minute Production Analytics windows P50 <10 ms and overall representative P50 <10 ms.

## Known blockers
- Independent review access failed through configured OpenCode/Cloudflare Workers AI paths; GitHub PR has no reviews.
- Production CPU target remains unmet.
- Production publication is OFF; asset bridge is staged but not activated.
