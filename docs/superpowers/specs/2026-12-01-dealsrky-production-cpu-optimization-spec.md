# DealsRky Bridge Production CPU Optimization — Spec

Date: 2026-12-01
Repository: rahmatullahboss/amazon-affiliate
Worker: dealsrky-bridge
Canonical integration: GitHub PR #29

## Goal
Reduce actual Cloudflare Production Workers Analytics execution CPU to a sustained median below 10 ms, while preserving existing SEO, affiliate attribution, product freshness, rendering, webhook correctness, security, tenant isolation, and business behavior.

## Binding acceptance
- Only exact deployed Worker version rows from Cloudflare Workers Analytics are authoritative CPU evidence.
- Sampled profiler CPU, raw active CPU, wall time, D1 latency, and D1 batch counts are separate diagnostic measures, never substitutes for Analytics execution CPU.
- Require multiple consecutive, separate 30-minute Production Analytics windows on the exact deployed version, each P50 <10 ms, plus the overall representative traffic P50 <10 ms. Publish request count, P50, P95, errors, and version per window.
- Do not claim acceptance from Preview, a single favorable window, a weighted average, HTTP success, or profiler samples.
- Preserve all prior implementation and evidence; no force-push, no unrelated worktree cleanup, no production mutation before all release gates and independent authorization.
- PR #29 remains the canonical integration path.
- Preview uses only its isolated Worker, D1, KV, and R2. Never copy Production customer data or credentials into Preview. Use deterministic synthetic data.
- Release must include independent review, backup and rollback readiness, asset bridge compatibility, migrations if required, canary, full rollout, and authenticated live route verification.
- Existing SEO/canonical metadata, affiliate tracking across US/CA/UK/DE/IT/FR/ES, webhook semantics, D1 behavior, and tenant isolation must remain intact.

## Required workload coverage
Product Detail (native SSR and snapshot HIT/MISS), Homepage, Article, Collection, public-read JSON API, Sheet Webhook with representative 25-row payloads, publication scheduler/catalog sync, and realistic mixed traffic including cold/warm behavior and P95 outliers.

## Measurement correction
For 64 matched 25-row webhook requests, historical profiler sampled CPU P50/P95/max was 1.808/3.369/4.006 ms; raw active CPU P50/P95/mean was 9.609/15.006/9.166 ms; wall P50/P95 was 20.147/26.142 ms; payload/response 5,977/11,669 bytes; D1 batches 2; failures 0. Sampling gaps and clamped samples mean none of the profiler/raw/wall values is authoritative Cloudflare execution CPU. The 173.851 ms sampled outlier remains unexplained until proven otherwise.

## Release rule
Do not merge/deploy if independent review, security, compatibility, or rollback gates fail. Continue all safe engineering and qualification. Completion is only achieved after sustained Production Analytics acceptance and functional parity.
