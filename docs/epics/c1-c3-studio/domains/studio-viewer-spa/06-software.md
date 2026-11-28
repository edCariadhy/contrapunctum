# 06. Software Implementation Summary — `studio-viewer-spa` (`c1-c3-studio`)

> **Stage 5 (`6_SWE_And_Review`) · Domain:** `studio-viewer-spa` (`packages/viewer`, `@contrapunctum/viewer`)  
> **Owner:** `swe-agent`  
> **Upstream Contracts:** [`05a-trd-ii.md`](./05a-trd-ii.md), [`05b-tasks.md`](./05b-tasks.md), [`03a-wireframe.md`](../../03a-wireframe.md), [`03b-design.md`](../../03b-design.md), [`03c-test-fixtures.md`](../../03c-test-fixtures.md), [`04a-trd-i-c4.md`](../../04a-trd-i-c4.md), [`04b-arch-amendment.md`](../../04b-arch-amendment.md)

---

## 1. Implemented Modules & Domain Patterns (`packages/viewer`)

### 1.1 Package Scaffold & Strict CSP (`T1`)
- `packages/viewer/package.json`, `packages/viewer/tsconfig.json`, `packages/viewer/vite.config.ts`, `packages/viewer/index.html`, `packages/viewer/src/index.ts`, `packages/viewer/src/testing.ts`, `packages/viewer/src/vite-env.d.ts`.
- Declares `@contrapunctum/core` (`workspace:*`) and `@contrapunctum/svg` (`workspace:*`) alongside `react`, `react-dom`, `@likec4/diagram`, and `dompurify`.
- `index.html` and `dist/index.html` embed the strict CSP directive from `04a` §7.2 and Amendment `A2`:
  `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://api.github.com; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'`.

### 1.2 Pure Domain Core (`packages/viewer/src/domain/`, `T2`–`T5`)
Zero imports of `react`, `react-dom`, `@likec4/diagram`, `dompurify`, `window`, `document`, `localStorage`, `sessionStorage`, `fetch`, `Worker`, or `node:*` (all files `<= 458` LOC):
- **`ports.ts`:** Consumer-owned ISP ports (`<= 4` methods each): `WorkerPipelinePort` (3), `CredentialVaultPort` (4), `ContentSanitizerPort` (2), `LayoutBundleLoaderPort` (2), `ViewportCameraPort` (3), `ReviewSubmissionPort` (1), plus protocol and view-model schemas.
- **`value-objects.ts`:** Immutable value objects with domain behavior: `RequestToken` (`next`, `matches`, `isSupersededBy`), `BreadcrumbViewportStack` (`root`, `push`, `pop`, `popToIndex`, `withCurrentViewport`), `NodeGeometry` (`bounds`, `center`, `overlaps`, `nudgeAwayFrom`, `computeUnionBounds`), `RateLimitWindow` (`remainingSeconds`, `isExpired`, `formatCountdown`), `StudioTargetDescriptor`.
- **`canvas-projection.ts`:** `DeltaOneHopProjectionPolicy`, `FullViewPinnedProjectionPolicy` (exact `base` `json0` `(x, y)` coordinate pinning for `unchanged`/`modified`/`renamed`/`removed` nodes + 1-hop neighbor centroid placement and deterministic AABB `nudgeAwayFrom` collision resolution for `added` nodes), and `DynamicSpotlightPolicy` (`1.0` active vs `0.2` dimmed opacity + `activeBounds` with zero coordinate mutation).
- **`tour-controller.ts`:** `TourController` entity & `KeyboardDispatchSpec` (`ArrowRight`/`ArrowLeft`/`Space`/`Escape` in `guided-tour`, `Backspace` in `pr-review`, strict `[0, steps.length - 1]` clamping, `<input>`/`<textarea>`/`<select>`/`contentEditable` suppression, `prefersReducedMotion` `0ms` camera duration, `aria-live` announcements, and auto-derived fallback tours).
- **`diff-hunks.ts` & `review-tray.ts`:** Unified diff hunk parser (`parseUnifiedDiffHunks`, `isDraftInsideHunk`), `StagedDraftEntity`, `ReviewSubmitReadinessSpec`, and `ReviewTrayAggregate` (`Inline Thread` vs. `Summary-Attached` deterministic partitioning, `[C4: <fqn> @ https://github.com/{owner}/{repo}/blob/{headSha}/{path}#L{line}]` formatting, multi-line `start_line`/`start_side`, summary-only support, `200`/`201` draft clear, `422`/`401` 100% draft retention + `shouldClearPat: true` on `401`).
- **`studio-session-types.ts` & `studio-session.ts`:** `StudioSessionAggregate` root reducer enforcing monotonic `requestId` gating on both `worker-event` AND `hydrate-bundle` (`fetch-bundle` carries `requestId`), `KeyboardDispatchSpec.isSatisfiedBy()` input-focus guard for both `guided-tour` and `pr-review` (`Backspace`), mode switching, breadcrumb drill-down/pop, and review submission orchestration.

### 1.3 Adapters & Security Infrastructure (`packages/viewer/src/adapters/`, `T6`–`T7`, all `<= 379` LOC)
- **`worker-c4-pipeline.ts` & `compile.worker.ts`:** Dedicated Module Web Worker pipeline (`fetching -> parsing -> diffing -> layout -> ready`), origin guard (`'self'`, `127.0.0.1`, `https://api.github.com`), warm `(repoKey, baseSha, headSha)` comparison cache, non-crashing `.c4` syntax diagnostics (`dsl-drift`), `403`/`429` 0-retry rate-limit handling, and `401` auth handling. Delegates semantic diffing (including Pass-2 `metadata.source` rename matching) and 1-hop blast radius to `@contrapunctum/core` (`ArchSnapshot`, `SemanticDiffer`, `BlastRadiusExtractor`) and escapes/sanitizes `deltaSvg` via `@contrapunctum/svg` (`escapeXml`, `SvgSanitizer`).
- **`worker-pipeline-adapter.ts` & `layout-bundle-adapter.ts`:** Worker transport + `<150ms` `layout-bundle.json` hydration supporting both viewer `LayoutBundleV1` and `@contrapunctum/svg` `EnrichedLayoutBundleV1` schemas, plus LRU comparison cache.
- **`github-review-adapter.ts`:** Implements `ReviewSubmissionPort` (`POST /repos/{owner}/{repo}/pulls/{pr}/reviews`), isolating raw `fetch()` calls outside React UI components.
- **`route-parser.ts`:** Safe parser/formatter for `/gh/:owner/:repo/pull/:pr`, `/gh/:owner/:repo/compare/:base...:head`, and `/local/:base...:head`.
- **`pat-vault-adapter.ts`:** Volatile-memory-first PAT vault; writes to `sessionStorage` ONLY on explicit `persistSession: true` opt-in; zero `localStorage`, URL, or `console.*` references; clears immediately on logout or HTTP `401`.
- **`dompurify-sanitizer-adapter.ts` & `camera-adapter.ts`:** `DOMPurify` + defense-in-depth post-pass neutralizing `<script>`, `<foreignObject>`, mixed-case `on*` attributes, and entity/control-char obfuscated URIs; `ViewportCameraPort` honoring `prefers-reduced-motion: reduce`.

### 1.4 React Presentation Layer & Design System (`packages/viewer/src/ui/`, `T8`–`T9`)
- **`styles/tokens.css`:** `03b-design.md` Light/Dark tokens, Okabe-Ito WCAG AA diff palette, `44×44px` primary buttons, `24×24px` diff-hunk gutter triggers, `2px` `--cp-focus-ring`, `.cp-spotlight-active`/`.cp-spotlight-dim`, and `@media (prefers-reduced-motion: reduce)`.
- **`TopChromeBar.tsx`, `StudioCanvas.tsx`, `TourHUD.tsx`, `ScreenStates.tsx`:** Single-mounted interactive C1–C3 canvas, breadcrumbs, mode/scope/theme toggles, sanitized HTML rendering (`dangerouslySetInnerHTML` on DOMPurify output so `'Auth & Billing'` renders cleanly without `&amp;` entity corruption), Tour HUD with `aria-live="polite"`, and Loading/Empty/Rate-Limit/Diagnostics screen states.
- **`PanelHost.tsx`, `InspectorPanel.tsx`, `DiffHunkViewer.tsx`, `ReviewTray.tsx`, `PatModal.tsx`, `App.tsx`, `main.tsx`:** Responsive `PanelHostProps` drawer seam (`360–520px` desktop), matched C3 source hunk viewer with `Shift+Click` range selection, deterministic `Inline Thread` / `Summary-Attached` tray badges, commit-pinned review submission via `ReviewSubmissionPort`, offline mode CTA hiding, and PAT modal.

---

## 2. Tech Lead Revision Defect Resolutions

1. **Input-focus guard bypass (`studio-session.ts`):** `StudioSessionAggregate.handleKeyboard()` now validates `KeyboardDispatchSpec.isSatisfiedBy({ ...ctx, mode: this.state.mode })` before dispatching `Backspace` in `pr-review` mode, preventing breadcrumb pops while typing in `<textarea>`, `<input>`, `<select>`, or `contentEditable` (`tests/viewer/studio-session.test.ts`).
2. **Adapter leak & stale bundle race (`App.tsx`, `ports.ts`, `github-review-adapter.ts`, `studio-session.ts`):** Extracted `defaultSubmitReview()` out of `App.tsx` into `GitHubReviewAdapter` behind the 1-method `ReviewSubmissionPort` (zero `fetch()` in `packages/viewer/src/ui/**`), and tagged `fetch-bundle` / `hydrate-bundle` with monotonic `requestId` validated by `StudioSessionAggregate.hydrateFromBundle()` (`tests/viewer/studio-session.test.ts`, `tests/viewer/viewer-domain-boundaries.test.ts`).
3. **Unescaped SVG & core/svg wiring (`compile.worker.ts`, `worker-c4-pipeline.ts`, `package.json`):** Declared `@contrapunctum/core` and `@contrapunctum/svg` in `packages/viewer/package.json`, delegated diffing and 1-hop blast-radius extraction to `@contrapunctum/core`'s `SemanticDiffer` (Pass-2 `metadata.source` rename matching) and `BlastRadiusExtractor`, escaped/sanitized fallback SVGs via `@contrapunctum/svg`'s `escapeXml` + `SvgSanitizer`, and split `compile.worker.ts` (`379` LOC) + `worker-c4-pipeline.ts` (`359` LOC) under the `500` LOC ceiling (`tests/viewer/worker-compiler.test.ts`).
4. **HTML-entity corruption (`StudioCanvas.tsx`, `TourHUD.tsx`):** Rendered DOMPurify-sanitized output consistently via `dangerouslySetInnerHTML` instead of JSX text interpolation so strings like `'Auth & Billing'` display `'Auth & Billing'` (zero literal `&amp;`) while stripping `<script>` and `on*` payloads (`tests/viewer/guided-tour.test.ts`, `tests/viewer/review-submit.test.ts`).

---

## 3. Verification Results

- `pnpm exec biome check packages/viewer tests/viewer`: **Passed** (`44` files checked, `0` errors).
- `pnpm --filter @contrapunctum/viewer exec tsc --noEmit`: **Passed** (`0` errors).
- `pnpm --filter @contrapunctum/viewer build`: **Passed** (`vite build` in `167ms`; `83` modules transformed; `dist/index.html`, `compile.worker-*.js`, CSS, and JS emitted with strict CSP).
- `pnpm exec vitest run tests/viewer/`: **Passed** (`9` test files, `38/38` tests passed):
  - `tests/viewer/domain-value-objects.test.ts`: 8/8 passed
  - `tests/viewer/canvas-navigation.test.ts`: 5/5 passed
  - `tests/viewer/tour-controller.test.ts`: 3/3 passed
  - `tests/viewer/studio-session.test.ts`: 3/3 passed (includes `Backspace` editable-focus guard & stale `hydrate-bundle` `requestId` regressions)
  - `tests/viewer/worker-compiler.test.ts`: 6/6 passed (includes `@contrapunctum/core` Pass-2 rename matching & `@contrapunctum/svg` SVG XSS escaping/sanitization)
  - `tests/viewer/security-hygiene.test.ts`: 4/4 passed
  - `tests/viewer/guided-tour.test.ts`: 2/2 passed (includes `'Auth & Billing <script>...'` rendering without `&amp;`)
  - `tests/viewer/review-submit.test.ts`: 4/4 passed (includes `StudioCanvas` `'Auth & Billing <script>...'` rendering without `&amp;`)
  - `tests/viewer/viewer-domain-boundaries.test.ts`: 3/3 passed (pure domain purity, `<= 4` ISP ports including `ReviewSubmissionPort`, `<= 500` LOC across domain + adapters, zero `fetch()` in `ui/`)
- `bizwf oss-check --json`: **Passed** (`ok: true`, `199` files scanned, `4` workflows scanned, `0` airgap/workflow findings).
