# 05b. Implementation Task DAG — `studio-viewer-spa` (`packages/viewer`)

> **Stage 4 (`5_Domain_TRD2`) · Domain:** `studio-viewer-spa` (`@contrapunctum/viewer`)  
> **Owner:** `tech-lead-domain`  
> **Companion Design:** [`05a-trd-ii.md`](./05a-trd-ii.md)  
> **Upstream Contracts:** [`03a-wireframe.md`](../../03a-wireframe.md), [`03b-design.md`](../../03b-design.md), [`03c-test-fixtures.md`](../../03c-test-fixtures.md), [`04a-trd-i-c4.md`](../../04a-trd-i-c4.md), [`04b-arch-amendment.md`](../../04b-arch-amendment.md)  
> **Strict Domain Blast Radius:** Exclusively `packages/viewer/**` and `tests/viewer/**` (zero edits to sibling packages `packages/core`, `packages/workspace`, `packages/svg`, `packages/cli`, or `.github/`).

---

## Dependency Order Summary (DAG)

- **Wave 1 (Scaffold & Pure Domain Foundation):** `T1` -> `T2`
- **Wave 2 (Pure Domain Policies & Aggregates — Parallelizable after `T2`):** `T3` (Canvas Projection & Spotlight), `T4` (Tour Controller & Keyboard Spec), `T5` (Review Tray & Studio Session Aggregate)
- **Wave 3 (Adapters & Security Infrastructure — Parallelizable after `T5`):** `T6` (Worker Pipeline, Bundle Hydration & Route Parser), `T7` (PAT Vault, DOMPurify/SVG Sanitizer & Strict CSP Vite Build)
- **Wave 4 (UI Surfaces & Design System — Parallelizable after `T6`, `T7`):** `T8` (Design Tokens, `StudioCanvas`, `TopChromeBar`, `TourHUD`, `ScreenStates`), `T9` (`PanelHost`, `InspectorPanel`, `DiffHunkViewer`, `ReviewTray`, `PatModal`)
- **Wave 5 (End-to-End Integration & Full Verification):** `T10`

---

## Tasks (`T1..T10`)

### `T1` — Package Scaffold, Strict TypeScript & Vite/Vitest jsdom Configuration
- **deps:** `[]`
- **blast_radius:**
  - `packages/viewer/package.json`
  - `packages/viewer/tsconfig.json`
  - `packages/viewer/vite.config.ts`
  - `packages/viewer/index.html`
  - `packages/viewer/src/index.ts`
- **oracle:** `pnpm --filter @contrapunctum/viewer exec tsc --noEmit && pnpm run lint`
- **done_when:**
  - `packages/viewer/package.json` declares `@contrapunctum/viewer` with workspace deps (`@contrapunctum/core`, `@contrapunctum/workspace`, `@contrapunctum/svg`), `react`, `react-dom`, `@likec4/diagram`, `dompurify`, and dev deps (`vite`, `@vitejs/plugin-react`, `@testing-library/react`, `jsdom`).
  - `packages/viewer/index.html` ships the exact strict CSP meta directive from `04a` §7.2 & Amendment `A2`: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://api.github.com; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'`.
  - Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) and Biome lint pass cleanly.

### `T2` — Consumer-Owned ISP Ports & Immutable Viewer Value Objects
- **deps:** `["T1"]`
- **blast_radius:**
  - `packages/viewer/src/domain/ports.ts`
  - `packages/viewer/src/domain/value-objects.ts`
  - `tests/viewer/domain-value-objects.test.ts`
- **oracle:** `pnpm exec vitest run tests/viewer/domain-value-objects.test.ts`
- **done_when:**
  - `packages/viewer/src/domain/ports.ts` exports `WorkerPipelinePort` (3 methods), `CredentialVaultPort` (4 methods), `ContentSanitizerPort` (2 methods), `LayoutBundleLoaderPort` (2 methods), and `ViewportCameraPort` (3 methods), plus protocol types (`WorkerRequest`, `WorkerEvent`, `LayoutBundleV1`, `StudioRouteTarget`, `PanelTabId`). Every interface has `<= 4` methods.
  - `packages/viewer/src/domain/value-objects.ts` implements rich immutable value objects (`RequestToken`, `BreadcrumbViewportStack`, `NodeGeometry`, `RateLimitWindow`) with methods (`next()`, `matches()`, `push()`, `popToIndex()`, `overlaps()`, `nudgeAwayFrom()`, `remainingSeconds()`, `formatCountdown()`).
  - Zero `react`, DOM, `window`, `fetch`, `Worker`, or `node:*` imports exist under `packages/viewer/src/domain/`.

### `T3` — Pure Canvas Projection (`Full-View Diff` Base Pinning, Centroid Nudging) & `dynamic view` Spotlight Policy
- **deps:** `["T2"]`
- **blast_radius:**
  - `packages/viewer/src/domain/canvas-projection.ts`
  - `tests/viewer/canvas-navigation.test.ts`
- **oracle:** `pnpm exec vitest run tests/viewer/canvas-navigation.test.ts`
- **done_when:**
  - `FullViewPinnedProjectionPolicy` preserves exact `base` `json0` `(x, y)` coordinates (`delta === 0`) for all `unchanged`, `modified`, `renamed`, and `removed` nodes (`AC-5`, `M5.1`).
  - Added nodes sharing identical neighbor centroids (e.g., `FIX-AC5-CANVAS` `c3.workerA`, `c3.workerB`) resolve deterministically to non-overlapping AABB coordinates (`M5.2`).
  - `DynamicSpotlightPolicy` preserves all node `(x, y)` coordinates across `dynamic view` steps, outputs `opacity: 1` for active source/target/edge and `opacity: 0.2` for inactive elements, and computes exact `activeBounds` for `fitBounds` (`AC-5`).
  - `BreadcrumbViewportStack` drill-down (`C1 -> C2 -> C3`) and pop (`C1`) pass all `FIX-AC5-CANVAS` assertions.

### `T4` — Pure `TourController`, Config/Auto-Derived Tours & `KeyboardDispatchSpec`
- **deps:** `["T2"]`
- **blast_radius:**
  - `packages/viewer/src/domain/tour-controller.ts`
  - `tests/viewer/tour-controller.test.ts`
- **oracle:** `pnpm exec vitest run tests/viewer/tour-controller.test.ts`
- **done_when:**
  - Supports both declarative `tours` from `contrapunctum.config.json` (`FIX-AC6-TOUR`) and deterministic auto-derived fallback tours from `C1 → C3` + `dynamic view` sequences.
  - Clamps `ArrowLeft` at index `0` and `ArrowRight` at `steps.length - 1` without wraparound or `undefined` step access (`M6.1`).
  - `KeyboardDispatchSpec.isSatisfiedBy()` rejects keyboard shortcuts whenever focus is inside `<input>`, `<textarea>`, `<select>`, or `contentEditable` (`M6.2`).
  - Emits exact C3 drawer sync targets (`targetFqn` -> `metadata.source`), `aria-live="polite"` step announcements, and `0ms` transition durations under `prefers-reduced-motion` (`AC-6`).

### `T5` — `ReviewTrayAggregate` & `StudioSessionAggregate` (Pure State Machine)
- **deps:** `["T3", "T4"]`
- **blast_radius:**
  - `packages/viewer/src/domain/review-tray.ts`
  - `packages/viewer/src/domain/studio-session.ts`
  - `tests/viewer/studio-session.test.ts`
- **oracle:** `pnpm exec vitest run tests/viewer/studio-session.test.ts`
- **done_when:**
  - `StudioSessionAggregate.dispatch()` enforces monotonic `requestId` gating (silently discarding any `WorkerEvent` with `requestId !== activeRequestId`, `M4.1`), handles `<150ms` bundle hydration + async Worker verification, transitions cleanly to `Empty`/`Error(rate-limit|auth-401|dsl-drift)`/`Ready`, and preserves mounted canvas + breadcrumb state across `PR Delta Review` <-> `Guided Tour` mode toggles.
  - `ReviewTrayAggregate` delegates hunk classification to `@contrapunctum/core`'s `partitionReviewDrafts` (`Inline Thread` vs. `Summary-Attached`), formats `[C4: <fqn> @ https://github.com/{owner}/{repo}/blob/{headSha}/{path}#L{line}]`, supports multi-line `start_line`/`start_side` (`M8.1`) and summary-only reviews (`M8.3`), clears drafts on `200`/`201`, and retains 100% of drafts on `422`/`401` while flagging `shouldClearPat: true` on `401` (`M8.2`).

### `T6` — Dedicated Module Web Worker, Warm `(repo, sha)` Cache, Bundle Hydration & Route Parser
- **deps:** `["T5"]`
- **blast_radius:**
  - `packages/viewer/src/adapters/compile.worker.ts`
  - `packages/viewer/src/adapters/worker-pipeline-adapter.ts`
  - `packages/viewer/src/adapters/layout-bundle-adapter.ts`
  - `packages/viewer/src/adapters/route-parser.ts`
  - `tests/viewer/worker-compiler.test.ts`
- **oracle:** `pnpm exec vitest run tests/viewer/worker-compiler.test.ts`
- **done_when:**
  - Dedicated Module Web Worker compiles both `base` and `head` models using `@contrapunctum/workspace` (browser entry) + `@contrapunctum/svg`, emitting structured `fetching -> parsing -> diffing -> layout -> ready` progress events with zero requests outside `'self'` and `https://api.github.com` (`AC-4`).
  - Warm reload of cached `(acme/widget, base_sha, head_sha)` completes in `<1s`, and pre-computed `layout-bundle.json` hydrates in `<150ms` asynchronously (`AC-4`).
  - `M4.1` (out-of-order `requestId: 1` resolving 200ms after `requestId: 2` discarded silently) and `M4.2` (malformed `.c4` in `head` surfaces structured error banner without crashing Worker) pass under `FIX-AC4-PR42`.
  - Route parser cleanly handles `/gh/:owner/:repo/pull/:pr`, `/gh/:owner/:repo/compare/:base...:head`, and offline `/local/:base...:head`.

### `T7` — Volatile-First PAT Vault, DOMPurify + SVG Sanitizer & AppSec Hygiene Suite
- **deps:** `["T5"]`
- **blast_radius:**
  - `packages/viewer/src/adapters/pat-vault-adapter.ts`
  - `packages/viewer/src/adapters/dompurify-sanitizer-adapter.ts`
  - `tests/viewer/security-hygiene.test.ts`
- **oracle:** `pnpm exec vitest run tests/viewer/security-hygiene.test.ts`
- **done_when:**
  - Default PAT entry keeps `localStorage.length === 0`, `sessionStorage.length === 0`, zero PAT presence in URL or `console.*` spies (`AC-10`, `M10.2`).
  - Explicit `"Remember in sessionStorage"` opt-in writes exclusively to `sessionStorage` (never `localStorage`) and wipes both memory and `sessionStorage` immediately on logout or HTTP `401` (`AC-10`).
  - Static check verifies `packages/viewer/index.html` CSP contains `default-src 'self'`, `script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self' https://api.github.com`, `object-src 'none'`, and `frame-ancestors 'none'`.
  - All 4 `FIX-AC10-XSS` payloads (`<script>`, `<foreignObject>`, mixed-case `OnErRoR=`, control-char `java&#x09;script:`) are stripped/neutralized by `DomPurifySanitizerAdapter` (`M10.1`).

### `T8` — Design System (`tokens.css`), Single-Mounted `StudioCanvas`, `TopChromeBar`, `TourHUD` & Screen States
- **deps:** `["T6", "T7"]`
- **blast_radius:**
  - `packages/viewer/src/ui/styles/tokens.css`
  - `packages/viewer/src/adapters/camera-adapter.ts`
  - `packages/viewer/src/ui/TopChromeBar.tsx`
  - `packages/viewer/src/ui/StudioCanvas.tsx`
  - `packages/viewer/src/ui/TourHUD.tsx`
  - `packages/viewer/src/ui/ScreenStates.tsx`
  - `tests/viewer/guided-tour.test.ts`
- **oracle:** `pnpm exec vitest run tests/viewer/guided-tour.test.ts tests/viewer/canvas-navigation.test.ts`
- **done_when:**
  - `tokens.css` mirrors 100% of `03b-design.md` Light/Dark tokens, Okabe-Ito WCAG AA (`>= 4.5:1`) diff colors paired with `+`/`-`/`~`/`→` glyphs, `>= 44×44px` primary / `>= 24×24px` gutter hit targets, `2px` `--cp-focus-ring`, and `@media (prefers-reduced-motion: reduce)`.
  - `StudioCanvas` renders a single mounted `<LikeC4View />` canvas with `C1 > C2 > C3` breadcrumbs, `1-Hop Delta` / `Full-View Diff` toggle, and single-layout `dynamic view` CSS spotlighting (`AC-5`).
  - `TourHUD` passes all `FIX-AC6-TOUR` tests (`ArrowRight`/`ArrowLeft`/`Space`/`Esc`, clamping `M6.1`, textarea/input focus guard `M6.2`, synced C3 drawer, `aria-live="polite"`, and `0ms` reduced-motion transitions).
  - `ScreenStates` renders Loading stepper, Empty state card, `403`/`429` rate-limit countdown (0 retries) + `Enter PAT` CTA, and sorted `file:line:code` diagnostics.

### `T9` — Responsive `PanelHost` Seam, `InspectorPanel`, `DiffHunkViewer`, `ReviewTray` & `PatModal`
- **deps:** `["T7", "T8"]`
- **blast_radius:**
  - `packages/viewer/src/ui/PanelHost.tsx`
  - `packages/viewer/src/ui/InspectorPanel.tsx`
  - `packages/viewer/src/ui/DiffHunkViewer.tsx`
  - `packages/viewer/src/ui/ReviewTray.tsx`
  - `packages/viewer/src/ui/PatModal.tsx`
  - `packages/viewer/src/ui/App.tsx`
  - `packages/viewer/src/main.tsx`
  - `tests/viewer/review-submit.test.ts`
- **oracle:** `pnpm exec vitest run tests/viewer/review-submit.test.ts`
- **done_when:**
  - `PanelHost` exposes the `v0.2`-swappable `PanelHostProps` seam (`360–520px` right drawer on `>= 1024×640` leaving `>= 60%` canvas; `role="tablist"` / `role="tab"` / `role="tabpanel"`).
  - `DiffHunkViewer` renders matched C3 `metadata.source` hunks with clickable + `Shift+Click` line-range comment composers (`AC-7`).
  - `ReviewTray` displays deterministic `Inline Thread` vs. `Summary-Attached` badges (`03b` §1.3) and submits a single `POST /repos/{owner}/{repo}/pulls/{pr}/reviews` pinned to `commit_id: head.sha` (`FIX-AC8-REVIEW`).
  - Multi-line range `start_line`/`start_side` (`M8.1`), HTTP `422`/`401` draft retention + `401` PAT wipe (`M8.2`), and summary-only review submission (`M8.3`) all pass.
  - Offline `LocalGitFS` sessions cleanly disable/hide the GitHub `Submit Review` action (`US-7`, `AC-12`).

### `T10` — Production Static Bundle Build, Pure-Domain Boundary Audit & Full Verification
- **deps:** `["T8", "T9"]`
- **blast_radius:**
  - `tests/viewer/viewer-domain-boundaries.test.ts`
  - `packages/viewer/dist/**` (build output verification, gitignored)
- **oracle:** `pnpm --filter @contrapunctum/viewer build && pnpm exec vitest run tests/viewer/ && pnpm run verify`
- **done_when:**
  - `tests/viewer/viewer-domain-boundaries.test.ts` statically asserts zero React/DOM/`fetch`/`Worker`/`localStorage`/`sessionStorage`/`node:*` imports in `packages/viewer/src/domain/**/*.ts` and `<= 4` methods on every interface in `packages/viewer/src/domain/ports.ts`.
  - `pnpm --filter @contrapunctum/viewer build` produces a clean static SPA bundle with strict CSP in `dist/index.html` and zero TypeScript/Vite warnings.
  - All `03c-test-fixtures.md` viewer suites (`worker-compiler.test.ts`, `canvas-navigation.test.ts`, `guided-tour.test.ts`, `review-submit.test.ts`, `security-hygiene.test.ts`) and `pnpm run verify` (`biome check . && tsc --noEmit && vitest run`) exit with code `0`.
