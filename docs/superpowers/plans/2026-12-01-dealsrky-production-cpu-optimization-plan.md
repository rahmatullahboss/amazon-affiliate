# DealsRky Production CPU Optimization Implementation Plan

> **For agentic workers:** Execute task-by-task in the current isolated worktree. Preserve the canonical PR #29 path and maintain the evidence ledger.

**Goal:** Achieve sustained exact-version Production Cloudflare Analytics median execution CPU below 10 ms without changing customer-visible behavior or weakening security.

**Architecture:** Optimize the highest-CPU read/render paths first, keep publication snapshot serving read-only and fail-open to the existing renderer, and keep catalog synchronization in the authenticated scheduler. Use exact-version Preview deployments and synthetic production-shaped D1 data before any guarded Production release.

**Tech Stack:** Cloudflare Workers, D1, R2, KV, Wrangler, React SSR, Vitest, browser QA, Workers Analytics, GitHub PR #29.

**Spec:** `docs/superpowers/specs/2026-12-01-dealsrky-production-cpu-optimization-spec.md`

## Global Constraints
- Cloudflare Production Analytics execution CPU is the only authoritative CPU metric.
- Sampled profiler CPU, raw active CPU, wall time, and D1 latency are reported separately.
- Preserve SEO/canonical metadata, affiliate attribution, product freshness, webhook behavior, security, and tenant isolation.
- Preview D1/KV/R2 are isolated; only deterministic synthetic data may be written.
- PR #29 is canonical; never force-push or discard concurrent work.
- No Production mutation before independent review, security/compatibility gates, backup, and rollback readiness.
- Final CPU acceptance requires multiple consecutive separate 30-minute exact-version Production windows with P50 <10 ms.

## Review Focus
- Snapshot identity, revision freshness, invalidation, visibility, and safe native fallback on HIT/MISS.
- Canonical URLs, structured data, metadata, SSR HTML parity, and market query behavior.
- Affiliate tags and active mappings across all seven marketplaces, including unmapped/duplicate cases.
- Webhook auth, replay/idempotency, 25-row processing, response parity, and D1 atomicity.
- Preview/Production binding separation, tenant isolation, and unauthorized scheduler/webhook requests.
- Scheduler lease/cursor correctness, catalog sync progress, overlapping ticks, and D1 batch pressure.
- Analytics request coverage, exact version association, and P95/outlier attribution.
- Bilateral asset bridge, migration forward-compatibility, rollback, and traffic allocation.

---

### Task 1: Representative Preview dataset and exact-version route coverage

**Files:**
- Modify: `workers/app.ts`
- Modify: `server/utils/preview-cpu-profile.mjs`
- Modify: `scripts/qa-preview-cpu-profile.mjs`
- Modify: `scripts/qa-production-route-cohort.mjs`
- Modify: `test/api/worker-fast-paths.test.ts`
- Modify: `test/unit/production-route-cohort.test.ts`
- Create: `scripts/fixtures/preview-realistic-catalog-20261201.sql`
- Create: `scripts/qa-seed-preview-realistic-catalog.mjs`
- Create: `scripts/qa-preview-cpu-profile.test.mjs`

**Interfaces:**
- `applyPreviewVersion(headers, env)` attaches exact deployment provenance only to Preview.
- `createRouteRequest(route, ...)` supports the public JSON API route.
- `classifySafeApiPath(path)` returns redacted, bounded API route classes.
- `qa-seed-preview-realistic-catalog.mjs --apply` refuses any D1 binding except the exact isolated Preview database.

- [x] Seed realistic synthetic title, editorial, description, gallery, marketplace, agent, and affiliate mapping distributions; verify exact aggregate parity and keep a pre-seed Preview SQL export.
- [x] Add Preview-only exact version headers to public-read API responses and test body/status parity against Production behavior.
- [x] Add API route coverage to mixed workload and safe API route cohort reporting.
- [x] Run TypeScript, clean build, full unit/API regression, and browser regression.

Expected verified Preview fixture: 5,154 products; title avg/max 126.07/346; editorial avg/max 895.32/1,092; description rows/avg/max 4,246/659.04/2,000; gallery avg/max 500.93/961; 5,203 mappings (5,108 active, 95 inactive); 7-market tags 15 active, 9 active agents; 100/100 synthetic P-ASINs actively mapped.

### Task 2: Exact candidate Preview deployment and publication qualification

**Files:**
- Modify: `scripts/qa-preview-publication-tick.mjs` only if observed scheduler response requires a tested contract correction.
- Evidence: `.artifacts/preview-cpu/`

**Interfaces:**
- Use exact `PUBLICATION_VERSION.id` from deployment readback.
- Use isolated Preview origin, D1, KV, R2, and preview-only webhook/publisher credentials.

- [ ] Build and deploy exact source SHA with `ENVIRONMENT=preview`, publication reader ON, catalog sync ON, and exact Preview provenance.
- [ ] Verify root, product, public-read API, webhook, scheduler, and redirects carry exact version identity where applicable; Production responses must not.
- [ ] Run authenticated scheduler ticks, verify cursor/lease, complete 5,154-product catalog enrollment, and verify all 100 synthetic P paths are published under the exact version.
- [ ] Verify snapshot HIT, deliberate valid MISS, native SSR, and R2 body/revision integrity.
- [ ] Capture exact-version Analytics with request coverage >=95% for each cohort; keep HTTP counts and Analytics counts separate.

### Task 3: Route-wide remote profiling and substantial CPU optimization

**Files:**
- Product path: `app/routes/product-detail.tsx`, product projections, `server/services/public-render-reader.ts`, `server/services/public-product-render-cache.ts`.
- Homepage: `app/routes/_index.tsx`, homepage projections and cache.
- API: `server/public-read-api.ts` and read projections.
- Article/Collection: corresponding route modules and read helpers.
- Webhook: `server/api.ts` / Sheet sync handler and D1 batching helpers.
- Scheduler: `server/services/public-render-publication.ts`, `public-render-catalog.ts`, `public-render-scope-revision.ts`.

- [ ] Capture valid remote CPU profiles for Product Native SSR, HIT, MISS, Homepage, Article, Collection, public JSON API, 25-row webhook, scheduler, and mixed workload.
- [ ] Attribute profile samples to exact deployment version; distinguish profiler samples from Analytics CPU.
- [ ] Optimize measured hot functions only; add parity/regression tests before each behavior change.
- [ ] Measure cold/warm and MISS cohorts separately, include P95 outliers, and verify HTML/JSON output parity, affiliate hrefs, SEO, and D1 batch counts/latency.
- [ ] Re-run relevant route regressions and clean build after each optimization.

### Task 4: Security, data isolation, affiliate, webhook, and asset acceptance

**Files:**
- Existing security, webhook, affiliate, publication, migration, and asset tests; `scripts/qa-bilateral-asset-bridge.mjs`.

- [ ] Verify all seven marketplace affiliate tags, active mapping priority, missing mappings, duplicate inactive mappings, and click attribution.
- [ ] Verify 25-row webhook auth, replay/idempotency, payload/response bytes, no cross-tenant access, and D1 atomicity.
- [ ] Verify Preview/Production bindings and secrets never cross; verify unauthorized webhook and scheduler requests.
- [ ] Reuse the existing 78,428-row backup/restore and migration/rollback rehearsal; refresh only if migration/asset changes make the prior evidence stale.
- [ ] Verify 194/194 historical asset byte parity and 220-file bilateral staging; do not activate Production bridge until old-code and candidate compatibility is proven.

### Task 5: Independent review and canonical PR #29 integration

**Files:**
- PR #29 and source/evidence docs.

- [ ] Resolve authorized independent reviewer access using GitHub collaborator/reviewer permissions; do not fabricate or self-approve.
- [ ] Review exact candidate SHA/tree, complete diff, security, functionality, migrations, asset bridge, Preview evidence, and rollback.
- [ ] Fix Critical/Important findings with RED→GREEN tests and a full relevant suite.
- [ ] Update PR #29 incrementally with byte-identical source tree; no force-push.
- [ ] Merge only after independent approval and all mandatory gates are satisfied.

### Task 6: Guarded Production release and sustained CPU acceptance

**Files:**
- Production Worker, D1 migrations if required, asset bridge, deployment and rollback receipts.

- [ ] Re-read actual Main, PR, Production version allocation, backups, asset bridge, D1 migrations, and rollback readiness.
- [ ] Apply only forward-compatible/non-destructive required migrations after authorization.
- [ ] Deploy canary, verify exact version, live SEO/product/API/webhook/scheduler routes, errors, and Analytics CPU.
- [ ] Increase traffic in guarded steps only after each step passes; preserve rollback to the prior 100%-traffic version.
- [ ] Run multiple consecutive separate 30-minute Production Analytics windows on the exact deployed version; each P50 must be <10 ms, and the overall representative P50 must be <10 ms.
- [ ] If any window fails or traffic coverage is insufficient, continue the next substantial optimization iteration; do not declare completion.
