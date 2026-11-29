# Active Context — Amazon Affiliate

> Updated: 2026-07-13
> CodexPro reads this on every `workspace_summary` call. Keep current.

## Current task

Continue the DealsRky production CPU acceptance work in isolated branch perf/dealsrky-product-read-cpu-20261129. Target: actual aggregate Cloudflare Workers Production Median CPU below 10 ms across multiple version-matched, non-overlapping windows, without correctness, SEO, affiliate, security or error regressions. PR #29 is Draft and must remain Draft pending independent review. No Production migration, binding/flag change, canary, merge or deployment without independent review and explicit owner authorization.

## 2026-08-24 — Public page ad scripts

- Implemented on isolated branch `codex/public-page-ad-scripts-20260824` in `.worktrees/public-page-ad-scripts-20260824`.
- Public web pages load the exact supplied popunder, native banner, and bottom-of-body scripts through `app/components/PublicAds.tsx` and `app/routes/public-layout.tsx`.
- Native Capacitor, admin, portal, tracking/bridge redirect, and affiliate CTA flows remain outside the ad boundary.
- Focused unit test: 2/2 passed. Full unit suite: 52 files / 275 tests passed. Browser ad boundary: desktop + mobile 2/2 passed.
- Typecheck is blocked by pre-existing `workers/app.ts` `Env`/`JWT_SECRET` mismatch. Build passed. Existing storefront E2E has 4 pass, 1 skip, 1 unrelated local-data CTA failure.
- No production deployment, push, DNS, remote D1 mutation, or affiliate tracking change was performed.

## Branch / worktree

- Active candidate branch: perf/dealsrky-product-read-cpu-20261129. Check git rev-parse HEAD for the current local commit; source/test/evidence changes were committed and published to PR #29 by safe fast-forward commits.
- PR #29 remote branch: review/dealsrky-publication-cpu-20261129. Check the live GitHub PR head before continuing; local and remote commit IDs may differ while the source tree matches. Never force-push. PR remains Draft.
- Separate publication worktree .worktrees/dealsrky-pr29-publish-20261130 is an older detached local cherry-pick from the first publication and is not authoritative; preserve unless explicitly authorized to remove.
- Configured parent workspace remains an unrelated dirty release/dealsrky-blog-analytics-20261109 worktree. Preserve it.
- Generated Playwright report/test-results changes remain unstaged in the candidate worktree; do not include them in commits.
- No Production deployment was performed; deploy only after explicit owner authorization.

## Files touched this session

- `server/services/admin-sheet-row-sync.ts`
  - Supports switching to existing tags, creating new tags, and reactivating inactive agents/tags from Admin Sheet input.
  - Preserves the previous global tracking tag instead of renaming it.
  - Keeps the website mapping authoritative when the sheet value has not intentionally changed.
  - Writes safe audit-log entries for auto-created agents and tracking tags.
- `test/unit/admin-sheet-row-sync.test.ts`
  - Added coverage for auto-created agents/tags, existing-agent tag creation, and same-agent mapping reconciliation.
  - Fixed a test fixture that incorrectly created a second active site-primary US tag, violating the unique marketplace constraint.
- `docs/superpowers/specs/2026-06-25-admin-sheet-row-sync-design.md`
  - Updated the synchronization behavior documentation.
- `active-context.md`
  - Updated session state and verification evidence.

## Product-page disclosure request

- `app/routes/product-detail.tsx` already renders the Amazon affiliate disclosure inside the shared highlighted destination/pricing callout and does not render a second disclosure below the `View on Amazon` CTA.
- Because the shared `/deals/:asin` route is used for dynamic product pages, the existing source already applies this placement to all product pages.

## Verification

- Initial full test run exposed one invalid test fixture: a second active `is_site_primary = 1` US tag violated `idx_tracking_ids_site_primary_marketplace`.
- Targeted test: `test/unit/admin-sheet-row-sync.test.ts` — 11/11 passed.
- Full test suite: 44 files, 245 tests passed.
- `npm run typecheck` passed.
- `npm run build` passed.
- `git diff --check` passed.

## Git result

- Feature commit: `2687ac1` — `feat: sync and create tracking tags from admin sheet`.
- Pushed successfully to `origin/master`.

## Pending decisions / next concrete step

- Finish read-only review of the current CPU candidate, commit only source/tests/docs (exclude generated Playwright artifacts), and publish to PR #29 without rewriting remote history.
- Obtain an independent review receipt; none is currently recorded.
- Production Analytics remains above target in every recent window. Publication snapshot pilot is OFF and its D1 tables/bindings are absent from the active Worker; no rollout is authorized.
- Confirm Production migration/binding/flag/canary authorization with the owner after independent review. Do not deploy without explicit instruction.

## Operational reminders

- CodexPro MCP is live at `https://aff.online-bazar.top/mcp?codexpro_token=[REDACTED_SECRET]`
- Profile: `~/.codexpro/profiles/05ebc342a8080fb254121b0d.json`. Mode `agent`, write `workspace`, bash `full`, auth on.
- Local MCP: `http://127.0.0.1:8790/mcp`.
- Daily use: `cd "/Users/rahmatullahzisan/Desktop/Dev/Amazon affiliate" && codexpro start`.

## 2026-11-30 — CPU continuation evidence

- Production Worker version e7a05c47-690a-43b9-b1b3-6e99843e0006 (v329) remains at 100%; publication and blog generation OFF.
- Seven additional non-overlapping Production windows (20:30–23:15 UTC) all had zero errors but P50 CPU 12.196–45.591 ms; the <10 ms gate failed every time.
- Route cohort 20:30–22:30 UTC: 127 product requests consumed 65.4% of sampled route CPU (P50/P95 32/69 ms). Revised Accept handling makes 120/127 eligible for the public HTML snapshot path; 7 no-cache and 6 pragma requests bypass.
- Local matched benchmarks: 109-event candidate materially improved vs baseline; 77-event candidate remained mixed. Neither substitutes for Production analytics.
- Verification: unit 46 files/219 tests PASS; API 45 files/152 tests PASS; focused 15 files/50 tests PASS; typecheck, clean build, Wrangler dry-run PASS; isolated catalog browser 7 PASS/1 skip. Default storefront E2E could not start due container uv_interface_addresses error 97. A combined Vitest run was SIGTERM; unit and API suites passed separately.
- Admin Sheet no-op invalidation was reviewed for inactive-owner reactivation. A new test reproduced stale-cache risk; the implementation now invalidates when owner resolution/reactivation is attempted even if product/mapping writes report no changes.
- Remote D1 has no public_render_* tables. Active Worker has no snapshot/version binding or publication flags. A private R2 snapshot bucket was created during earlier prep but is not bound to the active Worker; object inventory not checked.
- Generated Playwright report/test-results files are dirty; do not stage them with code changes.
- PR #29 has no requested reviewers, reviews or inline review threads. No merge, Production migration, binding/flag/traffic change, canary or deployment.

> This file is updated by the agent at the end of every turn so the next session has fresh state.
