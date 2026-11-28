# 06. Software Implementation Summary — `studio-viewer-spa` (`c1-c3-studio`)

> **Stage 5 (`6_SWE_And_Review`) · Domain:** `studio-viewer-spa` (`packages/viewer`, `@contrapunctum/viewer`)  
> **Owner:** `swe-agent`  
> **Upstream Contracts:** [`05a-trd-ii.md`](./05a-trd-ii.md), [`05b-tasks.md`](./05b-tasks.md), [`03a-wireframe.md`](../../03a-wireframe.md), [`03b-design.md`](../../03b-design.md), [`03c-test-fixtures.md`](../../03c-test-fixtures.md), [`04a-trd-i-c4.md`](../../04a-trd-i-c4.md), [`04b-arch-amendment.md`](../../04b-arch-amendment.md)

---

## 1. Implemented Modules & Domain Patterns (`packages/viewer`)

### 1.1 Package Scaffold & Strict CSP (`T1`)
- `packages/viewer/package.json`, `packages/viewer/tsconfig.json`, `packages/viewer/vite.config.ts`, `packages/viewer/index.html`, `packages/viewer/src/index.ts`, `packages/viewer/src/testing.ts`.
- `index.html` and `dist/index.html` embed the strict CSP directive from `04a` §7.2 and Amendment `A2`:
  `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://api.github.com; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'`.

### 1.2 Pure Domain Core (`packages/viewer/src/domain/`, `T2`–`T5`)
Zero imports of `react`, `react-dom`, `@likec4/diagram`, `dompurify`, `window`, `document`, `localStorage`, `sessionStorage`, `fetch`, `Worker`, or `node:*`:
- **`ports.ts`:** Consumer-owned ISP ports (`<= 4` methods each): `WorkerPipelinePort` (3), `CredentialVaultPort` (4), `ContentSanitizerPort` (2), `LayoutBundleLoaderPort` (2), `ViewportCameraPort` (3), plus protocol and view-model schemas.
- **`value-objects.ts`:** Immutable value objects with domain behavior: `RequestToken` (`next`, `matches`, `isSupersededBy`), `BreadcrumbViewportStack` (`root`, `push`, `pop`, `popToIndex`, `withCurrentViewport`), `NodeGeometry` (`bounds`, `center`, `overlaps`, `nudgeAwayFrom`, `computeUnionBounds`), `RateLimitWindow` (`remainingSeconds`, `isExpired`, `formatCountdown`), `StudioTargetDescriptor`.
- **`canvas-projection.ts`:** `DeltaOneHopProjectionPolicy`, `FullViewPinnedProjectionPolicy` (exact `base` `json0` `(x, y)` coordinate pinning for `unchanged`/`modified`/`renamed`/`removed` nodes + 1-hop neighbor centroid placement and deterministic AABB `nudgeAwayFrom` collision resolution for `added` nodes), and `DynamicSpotlightPolicy` (`1.0` active vs `0.2` dimmed opacity + `activeBounds` with zero coordinate mutation).
- **`tour-controller.ts`:** `TourController` entity & `KeyboardDispatchSpec` (`ArrowRight`/`ArrowLeft`/`Space`/`Escape`, strict `[0, steps.length - 1]` clamping, `<input>`/`<textarea>`/`<select>`/`contentEditable` suppression, `prefersReducedMotion` `0ms` camera duration, `aria-live` announcements, and auto-derived fallback tours).
- **`diff-hunks.ts` & `review-tray.ts`:** Unified diff hunk parser (`parseUnifiedDiffHunks`, `isDraftInsideHunk`), `StagedDraftEntity`, `ReviewSubmitReadinessSpec`, and `ReviewTrayAggregate` (`Inline Thread` vs. `Summary-Attached` deterministic partitioning, `[C4: <fqn> @ https://github.com/{owner}/{repo}/blob/{headSha}/{path}#L{line}]` formatting, multi-line `start_line`/`start_side`, summary-only support, `200`/`201` draft clear, `422`/`401` 100% draft retention + `shouldClearPat: true` on `401`).
- **`studio-session-types.ts` & `studio-session.ts`:** `StudioSessionAggregate` root reducer enforcing monotonic `requestId` gating, cold bundle hydration + async Worker verification, single-navigation-spine mode switching (`PR Delta Review` <-> `Guided Tour`), breadcrumb drill-down/pop, and review submission orchestration.

### 1.3 Adapters & Security Infrastructure (`packages/viewer/src/adapters/`, `T6`–`T7`)
- **`compile.worker.ts` & `worker-pipeline-adapter.ts`:** Dedicated Module Web Worker pipeline (`fetching -> parsing -> diffing -> layout -> ready`), origin guard (`'self'`, `127.0.0.1`, `https://api.github.com`), warm `(repoKey, baseSha, headSha)` comparison cache, non-crashing `.c4` syntax diagnostics (`dsl-drift`), `403`/`429` 0-retry rate-limit handling, and `401` auth handling.
- **`layout-bundle-adapter.ts`:** `<150ms` `layout-bundle.json` hydration supporting both viewer `LayoutBundleV1` and `@contrapunctum/svg` `EnrichedLayoutBundleV1` schemas, plus LRU comparison cache.
- **`route-parser.ts`:** Safe parser/formatter for `/gh/:owner/:repo/pull/:pr`, `/gh/:owner/:repo/compare/:base...:head`, and `/local/:base...:head`.
- **`pat-vault-adapter.ts`:** Volatile-memory-first PAT vault; writes to `sessionStorage` ONLY on explicit `persistSession: true` opt-in; zero `localStorage`, URL, or `console.*` references; clears immediately on logout or HTTP `401`.
- **`dompurify-sanitizer-adapter.ts`:** `DOMPurify` + defense-in-depth post-pass neutralizing `<script>`, `<foreignObject>`, mixed-case `on*` event attributes, and entity/control-char obfuscated `javascript:`/`vbscript:`/`data:text/html` URIs.
- **`camera-adapter.ts`:** `ViewportCameraPort` honoring `prefers-reduced-motion: reduce` (`0ms` duration).

### 1.4 React Presentation Layer & Design System (`packages/viewer/src/ui/`, `T8`–`T9`)
- **`styles/tokens.css`:** `03b-design.md` Light/Dark tokens, Okabe-Ito WCAG AA diff palette, `44×44px` primary buttons, `24×24px` diff-hunk gutter triggers, `2px` `--cp-focus-ring`, `.cp-spotlight-active`/`.cp-spotlight-dim`, and `@media (prefers-reduced-motion: reduce)`.
- **`TopChromeBar.tsx`, `StudioCanvas.tsx`, `TourHUD.tsx`, `ScreenStates.tsx`:** Single-mounted interactive C1–C3 canvas, breadcrumbs, mode/scope/theme toggles, Tour HUD with `aria-live="polite"`, and Loading/Empty/Rate-Limit/Diagnostics screen states.
- **`PanelHost.tsx`, `InspectorPanel.tsx`, `DiffHunkViewer.tsx`, `ReviewTray.tsx`, `PatModal.tsx`, `App.tsx`, `main.tsx`:** Responsive `PanelHostProps` drawer seam (`360–520px` desktop), matched C3 source hunk viewer with `Shift+Click` range selection, deterministic `Inline Thread` / `Summary-Attached` tray badges, commit-pinned review submission, offline mode CTA hiding, and PAT modal.

---

## 2. Verification Results

- `pnpm exec biome check --write packages/viewer tests/viewer`: **Passed** (41 files checked, 0 errors).
- `pnpm --filter @contrapunctum/viewer exec tsc --noEmit`: **Passed** (0 errors under `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
- `pnpm --filter @contrapunctum/viewer build`: **Passed** (`vite build` built in `88ms`; `packages/viewer/dist/index.html`, `compile.worker-*.js`, CSS, and JS emitted with strict CSP).
- `pnpm exec vitest run tests/viewer/`: **Passed** (9 test files, 35/35 tests passed):
  - `tests/viewer/domain-value-objects.test.ts`: 8/8 passed
  - `tests/viewer/canvas-navigation.test.ts`: 5/5 passed (`FIX-AC5-CANVAS`, `M5.1`, `M5.2`)
  - `tests/viewer/tour-controller.test.ts`: 3/3 passed (`FIX-AC6-TOUR`, `M6.1`, `M6.2`)
  - `tests/viewer/studio-session.test.ts`: 3/3 passed (`FIX-AC7-PATCH`, `M7.1`, `M7.2`, `M8.1`–`M8.3`, `M4.1`)
  - `tests/viewer/worker-compiler.test.ts`: 5/5 passed (`FIX-AC4-PR42`, `M4.1`, `M4.2`)
  - `tests/viewer/security-hygiene.test.ts`: 4/4 passed (`FIX-AC10-XSS`, `M10.1`, `M10.2`, CSP static check)
  - `tests/viewer/guided-tour.test.ts`: 1/1 passed (`TourHUD` `aria-live` & speaker notes)
  - `tests/viewer/review-submit.test.ts`: 3/3 passed (`FIX-AC8-REVIEW`, `422`/`401` retention + PAT wipe, offline parity)
  - `tests/viewer/viewer-domain-boundaries.test.ts`: 3/3 passed (pure domain AST boundary check, `<= 4` ISP ports, `<= 500` LOC)
- Repo-wide `pnpm run lint` (`biome check .`): **Passed** (131 files checked, 0 errors).
- Repo-wide `pnpm run typecheck` (`tsc --noEmit`): **0 errors** in `packages/viewer` and `tests/viewer` (sibling domains `tests/cli/reducers-and-specs.test.ts` and `tests/svg/wasm-graphviz-adapter.test.ts` currently have 5 type errors outside `studio-viewer-spa`'s blast radius).
