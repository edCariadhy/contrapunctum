# 05a. TRD II — Domain & Essential Complexity Design (`studio-viewer-spa`)

> **Stage 4 (`5_Domain_TRD2`) · Domain:** `studio-viewer-spa` (`packages/viewer`, `@contrapunctum/viewer`)  
> **Owner:** `tech-lead-domain`  
> **Upstream Gates Verified:** [`04a-trd-i-c4.md`](../../04a-trd-i-c4.md) (`approved` by `human`), [`04b-arch-amendment.md`](../../04b-arch-amendment.md) (`approved` by `human`), [`02b-epic-prd.md`](../../02b-epic-prd.md) (`approved` by `human`, `state_diagram_needed: true`), [`03a-wireframe.md`](../../03a-wireframe.md), [`03b-design.md`](../../03b-design.md), [`03c-test-fixtures.md`](../../03c-test-fixtures.md)  
> **Workflow Flag:** `state_diagram_needed: true`  
> **AC / Story Traceability:** `AC-4`, `AC-5`, `AC-6`, `AC-7` (UI/drawer), `AC-8`, `AC-10`, `AC-12` (offline SPA preview) · `US-2`, `US-3`, `US-4`, `US-5`, `US-7`  
> **Companion Task DAG:** [`05b-tasks.md`](./05b-tasks.md)

---

## 1. First-Principles Domain Invariants

`studio-viewer-spa` is the browser presentation, interactive `C1 → C3` navigation, and native GitHub PR review studio for **Contrapunctum v0.1**. Before selecting React components, Vite plugins, or XYFlow wrappers, seven irreducible domain invariants govern every state transition in `packages/viewer`:

1. **Monotonic Request Supremacy (`AC-4`, `M4.1`):** Every target load (`LoadTarget` for `/gh/:owner/:repo/pull/:pr`, `/gh/:owner/:repo/compare/:base...:head`, or offline `LocalGitFS`) allocates a strictly increasing `requestId: number` (`activeRequestId = previous + 1`). Any `WorkerEvent` whose `requestId !== activeRequestId` MUST be dropped silently with zero state mutation.
2. **Coordinate Pinning & Zero-Reshuffle Stability (`AC-5`, `M5.1`, `M5.2`):**
   - In **Full-View Diff Mode**, every `unchanged`, `modified`, `renamed`, and `removed` node MUST retain its exact `base` `json0` `(x, y)` coordinates (`deltaX === 0 && deltaY === 0`).
   - Every `added` node MUST be placed at the arithmetic centroid of its 1-hop neighbors (fallback: canvas origin grid when isolated) and separated via deterministic AABB collision nudging so no two `added` nodes share overlapping bounding boxes.
   - In **`dynamic view` stepping**, Graphviz layout runs **once** on view entry; advancing or rewinding steps MUST NOT mutate node `(x, y)` coordinates and may ONLY update spotlight opacity (`1.0` active source/target/edge vs. `0.2` inactive) and camera `fitBounds`.
3. **Single-Navigation-Spine Mode Invariance (`AC-5`, `AC-6`):** **PR Delta Review** and **Guided Tour** share a single mounted `<LikeC4View />` canvas, one `BreadcrumbViewportStack` (`C1 > C2 > C3`), and one `PanelHost` C3 source drawer. Switching modes toggles only overlays (*Diff Controls + Comment Staging* vs. *Tour HUD + Spotlight*), never unmounting the canvas or discarding navigation state.
4. **Bounded Keyboard Choreography & Focus Isolation (`AC-6`, `M6.1`, `M6.2`):**
   - Tour navigation clamps strictly to `[0, steps.length - 1]` (`ArrowLeft` at `0` stays `0`; `ArrowRight` at `length - 1` stays `length - 1`; zero wraparound, zero out-of-bounds access).
   - Keyboard shortcuts (`ArrowLeft`, `ArrowRight`, `Space`, `Escape`, `Backspace`) MUST be suppressed whenever focus is inside an editable element (`<input>`, `<textarea>`, `<select>`, or `isContentEditable`).
   - Camera transitions honor `prefers-reduced-motion` (`durationMs = 0`) and announce loading phases and step changes via `aria-live="polite"`.
5. **Deterministic Comment Partitioning & Atomic Review Submission (`AC-7`, `AC-8`, `M8.1`–`M8.3`):**
   - Every staged draft MUST be classified through `@contrapunctum/core`'s pure `partitionReviewDrafts` against PR unified diff hunks into `Inline Thread` (`path`, `line`, `side`, optional `startLine`/`startSide`) or `Summary-Attached` (`[C4: <fqn> @ https://github.com/{owner}/{repo}/blob/{headSha}/{path}#L{line}]`) before rendering in `ReviewTray` and before submission.
   - Submission executes a single `POST /repos/{owner}/{repo}/pulls/{pr}/reviews` pinned to `commit_id: head.sha` (supporting multi-line `start_line`/`start_side` and summary-only reviews with empty `comments`).
   - On HTTP `200`/`201`, staged drafts clear and the published `html_url` is displayed. On HTTP `422` or `401`, **all staged drafts remain intact**; HTTP `401` additionally wipes the PAT vault immediately.
6. **Volatile-First Credential Hygiene & XSS/SVG Defense-in-Depth (`AC-10`, `M10.1`, `M10.2`, Amendment `A2`):**
   - BYO Fine-Grained PATs reside strictly in volatile JS closure memory by default, persist to `sessionStorage` ONLY when the user explicitly checks `"Remember in sessionStorage"`, NEVER touch `localStorage`, URL query/hash, or `console.*`/telemetry, and clear immediately on logout or any HTTP `401`.
   - Every `.c4` description, speaker note, and SVG string MUST pass through `ContentSanitizerPort` (`DOMPurify` + SVG allowlist) stripping `<script>`, `<foreignObject>`, mixed-case `on*` event attributes, and `javascript:` (including entity/control-char obfuscated `java&#x09;script:`) URIs before DOM insertion.
   - Static bundle ships strict CSP: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://api.github.com; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'`.
7. **Responsive `PanelHost` Seam & Dual-Runtime Parity (`US-7`, `AC-12`):**
   - Desktop baseline `>= 1024×640` allocates `>= 60%` width to `<LikeC4View />` and `360–520px` to the `PanelHost` right drawer; `PanelHost` isolates all three tabs (`inspector`, `diff-hunks`, `review-tray`) so `v0.2` can swap `<768px` to a swipeable bottom-sheet with zero store or canvas edits.
   - Offline `LocalGitFS` sessions (`contrapunctum view`) execute the exact same reducer and canvas with GitHub network review submission cleanly disabled/hidden.

### Pure Reducer State Machine ($\text{State}_t \times \text{Command} \rightarrow \text{State}_{t+1} \cup \text{Error}$)

![05a studio-viewer-spa Pure Reducer State Machine](../../diagrams/05a-studio-viewer-spa-state.excalidraw.svg)

> **Excalidraw Diagram Artifacts (`SD-1..SD-3`):**  
> - **Editable Source:** [`../../diagrams/05a-studio-viewer-spa-state.excalidraw`](../../diagrams/05a-studio-viewer-spa-state.excalidraw)  
> - **Rendered Preview:** [`../../diagrams/05a-studio-viewer-spa-state.excalidraw.svg`](../../diagrams/05a-studio-viewer-spa-state.excalidraw.svg)

| Current State | Command / Event | Guard / Invariant | Next State | Side-Effect Descriptor (`Effect[]`) |
|---|---|---|---|---|
| `Idle` / any | `LoadTarget(target, bundleUrl?)` | Allocates `nextReqId = activeRequestId + 1` | `HydratedFromBundle` (if bundle loaded `<150ms`) else `LoadingWorker('fetching')` | `DispatchWorker(nextReqId, target)` + optional `FetchBundle(bundleUrl)` |
| `HydratedFromBundle` / `LoadingWorker` | `WorkerProgress(reqId, phase)` | `reqId === activeRequestId` (else No-Op) | `LoadingWorker(phase)` (or stays `HydratedFromBundle` with phase pill) | Announce `aria-live="polite"` phase message |
| `HydratedFromBundle` / `LoadingWorker` | `WorkerSucceeded(reqId, result)` | `reqId === activeRequestId` | `Ready` (`deltaCount > 0`) or `Empty` (`deltaCount === 0`) | Hydrate `<LikeC4View />` & cache `(repo, baseSha, headSha)` |
| `HydratedFromBundle` / `LoadingWorker` | `WorkerFailed(reqId, err)` | `reqId === activeRequestId` | `Error(err.kind)` (`rate-limit` \| `auth-401` \| `dsl-drift` \| `network`) | If `rate-limit`: 0 retries + reset countdown; if `auth-401`: `ClearPatVault` |
| `Empty` | `SetViewScope('full-diff')` | Model has `elements.length > 0` | `Ready` (`viewScope: 'full-diff'`) | Project pinned `Full-View Diff` coordinates |
| `Ready` | `ToggleMode(mode)` | Preserves mounted canvas & `BreadcrumbViewportStack` | `Ready` (`mode: 'pr-review' \| 'guided-tour'`) | Sync Tour HUD or PR diff overlay |
| `Ready` | `DrillDown(fqn, tier, viewport)` | `tier` in `{C2, C3}` | `Ready` (pushes frame onto `BreadcrumbViewportStack`) | `CameraTransition(durationMs = reducedMotion ? 0 : 250)` |
| `Ready` | `PopBreadcrumb(index)` | `0 <= index < stack.length` | `Ready` (truncates stack & restores saved viewport) | `CameraTransition(durationMs = reducedMotion ? 0 : 200)` |
| `Ready` (Tour) | `TourStep(delta)` / `TourTogglePlay` / `TourExit` | `KeyboardDispatchSpec` passes; index clamped `[0..N-1]` | `Ready` (updates `stepIndex` or exits to `'pr-review'`) | Apply `100%/20%` CSS spotlight + `fitBounds` + sync C3 drawer + `aria-live` |
| `Ready` | `StageDraft(draft)` / `UpdateDraft` / `RemoveDraft` | Pure `partitionReviewDrafts` runs deterministically | `Ready` (updates `ReviewTrayAggregate`) | None (pure state) |
| `Ready` | `SubmitReview(verdict)` | Online GitHub PR target, PAT present, `drafts.length > 0 \|\| body.trim().length > 0` | `SubmittingReview` | `PublishReview(commit_id = head.sha, event, body, comments[])` |
| `SubmittingReview` | `ReviewSubmitSucceeded(receipt)` | HTTP `200`/`201` | `Ready` (clears drafts, records `lastPublishedReceipt`) | Render clickable `receipt.htmlUrl` |
| `SubmittingReview` | `ReviewSubmitFailed(status, message)` | HTTP `422` or `401` or network error | `Ready` (retains 100% of drafts, records actionable error) | If `status === 401`: `ClearPatVault` + open PAT modal |

---

## 2. Essential Complexity (Pure Domain Core)

Although `packages/viewer` is the SPA composition root, its behavioral complexity MUST NOT be scattered across React `useEffect` hooks or mutated inside components. All viewer business rules live in **`packages/viewer/src/domain/`**, a pure TypeScript sub-package with **zero imports** of `react`, `react-dom`, `@likec4/diagram`, `dompurify`, `window`, `document`, `localStorage`, `sessionStorage`, `Worker`, or `fetch`:

| Module Path | Pure Responsibility & Exported Symbols |
|---|---|
| `packages/viewer/src/domain/ports.ts` | Consumer-owned SOLID ISP port interfaces (`<= 4` methods each): `WorkerPipelinePort`, `CredentialVaultPort`, `ContentSanitizerPort`, `LayoutBundleLoaderPort`, `ViewportCameraPort`. |
| `packages/viewer/src/domain/value-objects.ts` | Immutable Value Objects with domain methods: `RequestToken`, `BreadcrumbViewportStack`, `NodeGeometry` (with `overlaps()` and `nudgeAwayFrom()`), `RateLimitWindow` (with `remainingSeconds(nowMs)` and `formatCountdown(nowMs)`), `StudioRouteTarget`. |
| `packages/viewer/src/domain/canvas-projection.ts` | `CanvasProjectionStrategy` implementations: `DeltaOneHopProjectionPolicy` and `FullViewPinnedProjectionPolicy` (enforcing `delta === 0` on `base` coordinates for `unchanged`/`modified`/`renamed`/`removed` nodes + deterministic neighbor centroid placement & AABB collision nudging for `added` nodes), plus `DynamicSpotlightPolicy` (`1.0` / `0.2` opacity & `activeBounds` with zero coordinate mutation). |
| `packages/viewer/src/domain/tour-controller.ts` | `TourController` entity & `KeyboardDispatchSpec` specification: auto-derives fallback tours from `C1 → C3` + `dynamic view` when `contrapunctum.config.json` omits `tours`, clamps `stepIndex` to `[0, N-1]`, handles `ArrowRight`/`ArrowLeft`/`Space`/`Esc`, suppresses shortcuts on editable focus targets, and emits `aria-live` announcements + C3 drawer sync targets. |
| `packages/viewer/src/domain/review-tray.ts` | `ReviewTrayAggregate` & `StagedDraftEntity`: delegates deterministic hunk classification to `@contrapunctum/core`'s `partitionReviewDrafts`, formats commit-pinned `[C4: <fqn> @ https://github.com/{owner}/{repo}/blob/{headSha}/{path}#L{line}]` summary lines, builds single-request `SubmittedReviewPayload` (including multi-line `start_line`/`start_side` and summary-only reviews), and enforces atomic `422`/`401` draft retention. |
| `packages/viewer/src/domain/studio-session.ts` | `StudioSessionAggregate` (Aggregate Root): pure `dispatch(command)` state machine returning `{ nextState, effects }` covering Worker `requestId` gating, `<150ms` `layout-bundle.json` hydration, screen state transitions (`Loading`/`Empty`/`Error`/`Ready`), mode switching, navigation stack, tour state, and review submission orchestration. |

**Cross-Domain Pure Imports Allowed inside `packages/viewer/src/domain/`:** ONLY type/function imports from `@contrapunctum/core` (`ArchSnapshot`, `SemanticDiffResult`, `BlastRadiusSubgraph`, `PullRequestFilePatch`, `DraftComment`, `partitionReviewDrafts`, `SubmittedReviewPayload`, `PublishedReviewReceipt`, `ReviewPublisher`).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All browser APIs, Web Workers, React rendering, styling, and third-party libraries are isolated strictly under `packages/viewer/src/adapters/` and `packages/viewer/src/ui/`:

### 3.1 Runtime & Security Adapters (`packages/viewer/src/adapters/`)
- **`compile.worker.ts` & `worker-pipeline-adapter.ts` (`WorkerPipelinePort`):**
  - Dedicated ES Module Web Worker (`new Worker(new URL('./compile.worker.ts', import.meta.url), { type: 'module' })`).
  - Worker imports `@contrapunctum/core`, `@contrapunctum/workspace/browser` (`GitHubAPIFS`, `LocalHttpRefFS`, `LikeC4CompilerAdapter`), and `@contrapunctum/svg` (`GraphvizWasmLayoutEngine` cached singleton).
  - Maintains a `(repo, baseSha, headSha)` comparison cache (in-memory LRU + optional IndexedDB fallback) so warm reloads resolve in `<1s` (`AC-4`).
  - Catches Langium syntax errors and `RateLimitError`/`AuthError` inside the Worker and posts structured `WorkerEvent { phase: 'error', ... }` without throwing uncaught exceptions or wedging the Worker (`M4.2`).
- **`pat-vault-adapter.ts` (`CredentialVaultPort`):**
  - Stores PAT inside a private module closure (`let volatileToken: string | null = null`).
  - When `persistSession === true`, mirrors to `window.sessionStorage.setItem('cp.pat.session', token)` ONLY; when `false`, removes any existing `sessionStorage` key.
  - **Hard Negative Invariant:** Zero references to `localStorage`, `window.history`, `location.search`, `location.hash`, or `console.*` anywhere in `pat-vault-adapter.ts` (`AC-10`, `M10.2`).
- **`dompurify-sanitizer-adapter.ts` (`ContentSanitizerPort`):**
  - Uses `DOMPurify.sanitize` with strict `FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed']`, `FORBID_ATTR: ['onload', 'onerror', 'onclick', 'onmouseover', ...]` plus a post-pass stripping any residual `on[a-z]+` attribute and decoding/rejecting `javascript:` / `vbscript:` / control-char obfuscated (`[\u0000-\u0020]*j[\u0000-\u0020]*a...`) URIs (`AC-10`, `M10.1`).
  - Reuses `@contrapunctum/svg`'s pure `sanitizeSvg()` for defense-in-depth on SVG output.
- **`layout-bundle-adapter.ts` (`LayoutBundleLoaderPort`):**
  - Loads pre-computed `layout-bundle.json` (from query/meta path or relative static asset) with `schemaVersion === "1.0"` validation to hydrate `<LikeC4View />` in `<150ms` (`AC-4`).
- **`route-parser.ts`:**
  - Parses `/gh/:owner/:repo/pull/:pr`, `/gh/:owner/:repo/compare/:base...:head`, and offline `/local/:base...:head` (served by `contrapunctum view` on `127.0.0.1`).
- **`camera-adapter.ts` (`ViewportCameraPort`):**
  - Wraps XYFlow / `@likec4/diagram` `fitBounds` / `setViewport`, querying `window.matchMedia('(prefers-reduced-motion: reduce)').matches` so animations collapse to `0ms` when reduced motion is enabled (`AC-6`).

### 3.2 UI Presentation Layer (`packages/viewer/src/ui/`)
- **`styles/tokens.css`:** Implements 100% of `03b-design.md` §1–§4 CSS custom properties (`[data-theme="light"]`, `[data-theme="dark"]`, Okabe-Ito WCAG AA diff tokens, non-color badges `+`/`-`/`~`/`→`, Inter + JetBrains Mono stacks, `>= 44×44px` primary & `>= 24×24px` gutter hit targets, `2px` `--cp-focus-ring`, `.cp-spotlight-active { opacity: 1 }`, `.cp-spotlight-dim { opacity: 0.2 }`, `@media (prefers-reduced-motion: reduce)`).
- **`TopChromeBar.tsx` (`<header role="banner">`, `56px`):** Repo/PR or `Offline Local Git` pill, `PR Delta Review` | `Guided Tour` mode switcher, `1-Hop Delta` | `Full-View Diff` toggle (`aria-pressed`), `Light` | `Dark` toggle (`aria-pressed`), Auth/PAT status button, `Export SVG`, and `Submit Review (N)` CTA (disabled/hidden in offline mode).
- **`StudioCanvas.tsx` (`<main role="main">`, `>= 60%` width on `>= 1024×640`):** Single mounted `<LikeC4View />` / XYFlow adapter consuming projected nodes/edges from `CanvasProjectionStrategy` and `DynamicSpotlightPolicy`, `BreadcrumbBar` (`C1 > C2 > C3`), diff legend, and `Hydrated from CI bundle · verifying live refs...` non-blocking pill.
- **`PanelHost.tsx` (`<aside role="complementary">`, `360–520px` desktop right drawer; `v0.2` `<768px` mobile bottom-sheet seam):** Implements `role="tablist"` / `role="tab"` (`aria-selected`) / `role="tabpanel"` hosting:
  - `InspectorPanel.tsx`: Element/relation metadata, sanitized Markdown descriptions, `.c4` `SourceRange`, 1-hop neighbor links, and `Comment` button pre-bound to `{ fqn, sourceRange }`.
  - `DiffHunkViewer.tsx`: Matched `metadata.source` files, unified `@@ -a,b +c,d @@` hunks with tabular line numbers, click + `Shift+Click` range gutter buttons (`>= 24×24px`) opening an inline composer pre-bound to `{ path, line, side, startLine?, startSide? }`.
  - `ReviewTray.tsx`: Staged draft cards with deterministic **`Inline Thread`** vs. **`Summary-Attached`** badges (`03b-design.md` §1.3), verdict radios (`COMMENT` | `APPROVE` | `REQUEST_CHANGES`), overall summary body textarea, single `Submit Review` button, and published `html_url` confirmation banner.
- **`TourHUD.tsx`:** Floating bottom-center HUD (`Step i / N`, sanitized speaker notes, `←`/`→`/`Space`/`Esc` controls, `<div aria-live="polite" aria-atomic="true">` announcer).
- **`ScreenStates.tsx`:** `WorkerLoadingStepper`, `EmptyStateCard`, `RateLimitBanner` (reset countdown + `Enter PAT` CTA), `ErrorDiagnosticsPanel` (sorted `file:line:code`), and `PatModal` (volatile memory default + explicit opt-in `"Remember in sessionStorage"` checkbox + `Clear PAT` logout action).
- **`index.html` & `vite.config.ts`:** Embeds strict `<meta http-equiv="Content-Security-Policy" ...>` matching `04a` §7.2 and Amendment `A2`; emits static bundle consumable by both CDN/GitHub Pages and `packages/cli` (`contrapunctum view`).

---

## 4. SOLID Interface Contracts & API Schemas

All viewer ports live in **`packages/viewer/src/domain/ports.ts`** (DIP: pure viewer domain owns its ports; ISP: every interface declares `<= 4` methods):

```ts
// packages/viewer/src/domain/ports.ts — Consumer-owned ISP ports (<= 4 methods each)

export interface WorkerPipelinePort {
  submit(request: WorkerRequest): void;
  subscribe(listener: (event: WorkerEvent) => void): () => void;
  dispose(): void;
}

export interface CredentialVaultPort {
  read(): string | null;
  write(token: string, persistSession: boolean): void;
  clear(): void;
  isSessionPersisted(): boolean;
}

export interface ContentSanitizerPort {
  sanitizeMarkdown(raw: string): string;
  sanitizeSvg(rawSvg: string): string;
}

export interface LayoutBundleLoaderPort {
  loadBundle(url: string): Promise<LayoutBundleV1 | null>;
  loadCachedComparison(key: ComparisonCacheKey): Promise<WorkerReadyPayload | null>;
}

export interface ViewportCameraPort {
  fitBounds(bounds: Rect, durationMs: number): void;
  setViewport(viewport: ViewportTransform, durationMs: number): void;
  prefersReducedMotion(): boolean;
}
```

### Exact Protocol & UI Seam Schemas

```ts
// 1. Studio Route Target
export type StudioRouteTarget =
  | { readonly kind: 'github-pr'; readonly owner: string; readonly repo: string; readonly pullNumber: number }
  | { readonly kind: 'github-compare'; readonly owner: string; readonly repo: string; readonly baseRef: string; readonly headRef: string }
  | { readonly kind: 'local-offline'; readonly baseRef: string; readonly headRef: string; readonly apiBaseUrl: string };

// 2. Web Worker Protocol (Main Thread <-> Dedicated Module Worker)
export type WorkerRequest =
  | {
      readonly requestId: number;
      readonly kind: 'compile-compare';
      readonly target: StudioRouteTarget;
      readonly pat: string | null;
    }
  | {
      readonly requestId: number;
      readonly kind: 'layout-view';
      readonly viewId: string;
      readonly dot: string;
    };

export type WorkerPhase = 'fetching' | 'parsing' | 'diffing' | 'layout';

export type WorkerErrorKind = 'rate-limit' | 'auth-401' | 'not-found' | 'dsl-drift' | 'network';

export interface WorkerErrorPayload {
  readonly kind: WorkerErrorKind;
  readonly message: string;
  readonly httpStatus?: number;
  readonly rateLimitResetEpochSec?: number;
  readonly diagnostics?: readonly CompileOrDriftDiagnostic[];
}

export interface WorkerReadyPayload {
  readonly repoKey: string;
  readonly baseSha: string;
  readonly headSha: string;
  readonly diff: SemanticDiffResult;
  readonly blastRadius: BlastRadiusSubgraph;
  readonly baseLayoutJson0: GraphvizJson0;
  readonly deltaLayoutJson0: GraphvizJson0;
  readonly deltaSvg: string;
  readonly prFiles: readonly PullRequestFilePatch[];
  readonly dynamicViews: readonly DynamicViewModel[];
  readonly tours: readonly TourDefinition[];
}

export type WorkerEvent =
  | { readonly requestId: number; readonly phase: WorkerPhase; readonly detail: string }
  | { readonly requestId: number; readonly phase: 'ready'; readonly payload: WorkerReadyPayload }
  | { readonly requestId: number; readonly phase: 'error'; readonly error: WorkerErrorPayload };

// 3. Pre-Computed Cold Hydration Bundle (produced by wasm-svg-layout / CLI --layout-bundle)
export interface LayoutBundleV1 {
  readonly schemaVersion: '1.0';
  readonly repoKey: string;
  readonly baseSha: string;
  readonly headSha: string;
  readonly deltaSvg: string;
  readonly baseLayoutJson0: GraphvizJson0;
  readonly deltaLayoutJson0: GraphvizJson0;
}

// 4. Responsive PanelHost Seam (v0.1 desktop drawer -> v0.2 <768px mobile bottom-sheet)
export type PanelTabId = 'inspector' | 'diff-hunks' | 'review-tray';

export interface PanelHostProps {
  readonly activeTab: PanelTabId;
  readonly isOpen: boolean;
  readonly stagedCount: number;
  readonly onTabChange: (tab: PanelTabId) => void;
  readonly onToggleOpen: () => void;
  readonly children: React.ReactNode;
}
```

**Native GitHub Review Payload Alignment (`AC-8` via `@contrapunctum/core` `ReviewPublisher`):**
- `commit_id`: `headSha` (exact 40-char or test SHA pinned to PR head).
- `event`: `'COMMENT' | 'APPROVE' | 'REQUEST_CHANGES'`.
- `body`: User overall comment + deterministic `Summary-Attached` lines formatted as `[C4: <fqn> @ https://github.com/{owner}/{repo}/blob/{headSha}/{path}#L{line}]` (guaranteed non-empty on summary-only reviews so GitHub accepts `REQUEST_CHANGES`, `M8.3`).
- `comments`: Array of validated diff-hunk inline objects `{ path, line, side: 'RIGHT' | 'LEFT', body, ...(startLine ? { start_line: startLine, start_side: startSide ?? side } : {}) }` (`M8.1`).

---

## 5. 12-Factor App / Agent Compliance

| Factor / Principle | `studio-viewer-spa` Realization |
|---|---|
| **II. Dependencies** | Explicitly declared in `packages/viewer/package.json` (`react`, `react-dom`, `@likec4/diagram`, `dompurify`, `vite`, workspace refs `@contrapunctum/core`, `@contrapunctum/workspace`, `@contrapunctum/svg`). Zero server runtime dependencies. |
| **III. Config** | Zero hardcoded repo URLs or credentials. Target repo/PR/refs derive strictly from URL route; optional BYO PAT comes from user input into `CredentialVaultPort` (volatile memory default, opt-in `sessionStorage`). |
| **IV. Backing Services** | GitHub REST API and local `contrapunctum view` HTTP bridge are swapped cleanly behind Worker `RefFileSystem` + `ReviewPublisher` ports. |
| **V. Build, Release, Run** | `vite build` produces an immutable static `dist/` directory with strict CSP headers embedded in `index.html`, directly embeddable by `packages/cli` and static CDNs. |
| **VI. Processes** | 100% client-side stateless SPA; no backend sessions or cookies. Only ephemeral `(repo, baseSha, headSha)` compile cache in browser memory/IndexedDB. |
| **VIII. Concurrency** | Heavy compilation, semantic diffing, and WASM Graphviz layout run off the UI thread in a dedicated Module Web Worker; monotonic `requestId` prevents race conditions during rapid ref switches. |
| **IX. Disposability** | `<150ms` cold hydration from `layout-bundle.json`; `<1s` warm cache hit; `WorkerPipelinePort.dispose()` cleanly terminates the Worker on unmount. |
| **X. Dev/Prod Parity** | Identical React SPA + Worker bundle runs in offline `contrapunctum view` (`127.0.0.1`) and in hosted static GitHub Pages/CDN deployments. |
| **XI. Logs & Telemetry Hygiene** | Zero PAT leakage into `console.log`/`warn`/`error`, URLs, or telemetry payloads (`AC-10`). Worker/network failures emit structured non-secret error objects to UI state. |
| **12-Factor Agent — HITL Gate** | GitHub PR reviews are NEVER auto-submitted; the reviewer inspects deterministic `Inline Thread` vs. `Summary-Attached` badges and selects an explicit verdict (`COMMENT`/`APPROVE`/`REQUEST_CHANGES`) before a single `POST` fires. |
| **12-Factor Agent — Untrusted Data Hygiene** | All `.c4` descriptions, speaker notes, and SVGs from untrusted PRs are sanitized via `ContentSanitizerPort` before DOM injection under strict CSP (`Amendment A2`). |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core type in `packages/viewer/src/domain/` carries real domain invariants and methods—**zero anemic `0`-method data structs**:

- **Aggregate Root (`StudioSessionAggregate`):**
  - Owns `activeRequestId: RequestToken`, `screenState`, `mode` (`'pr-review' | 'guided-tour'`), `viewScope` (`'delta-1hop' | 'full-diff'`), `navigation: BreadcrumbViewportStack`, `tour: TourController`, and `reviewTray: ReviewTrayAggregate`.
  - Exposes cohesive command methods: `loadTarget()`, `receiveWorkerEvent()`, `hydrateFromBundle()`, `toggleMode()`, `setViewScope()`, `drillDown()`, `popBreadcrumb()`, `handleKeyboard()`, `stageDraft()`, `beginReviewSubmit()`, `completeReviewSubmit()`, `failReviewSubmit()`.
  - UI components and Worker adapters NEVER mutate state fields directly; they dispatch commands and execute returned declarative `Effect`s.
- **Child Aggregate & Entity (`ReviewTrayAggregate` & `StagedDraftEntity`):**
  - `StagedDraftEntity` exposes `withUpdatedBody(body)`, `toAnchorKey()`, `isMultiLine()`, and `toSummaryMarkdown(owner, repo, headSha)`.
  - `ReviewTrayAggregate` exposes `stage(draft, patches)`, `remove(draftId)`, `repartition(patches)`, `setVerdict(verdict)`, `canSubmit(isOffline, hasPat)`, `buildSubmissionPayload(owner, repo, headSha)`, `markSubmitting()`, `commitPublished(receipt)`, and `rollbackFailed(httpStatus, message)` (guaranteeing 100% draft retention on `422`/`401` and signalling `shouldClearPat: true` on `401`).
- **Value Objects (`RequestToken`, `BreadcrumbViewportStack`, `NodeGeometry`, `RateLimitWindow`):**
  - `RequestToken`: `next()`, `matches(incomingId)`, `isSupersededBy(other)`.
  - `BreadcrumbViewportStack`: `current()`, `depth()`, `push(frame)`, `pop()`, `popToIndex(index)` (immutable copy-on-write stack preserving prior viewport transforms).
  - `NodeGeometry`: `bounds()`, `overlaps(other, padding)`, `nudgeAwayFrom(obstacles, stepPx)` (deterministic spiral/grid collision resolution for `added` nodes sharing a neighbor centroid, `M5.2`).
  - `RateLimitWindow`: `remainingSeconds(nowMs)`, `isExpired(nowMs)`, `formatCountdown(nowMs)`.
- **Strategy / Policy (`CanvasProjectionStrategy` & `DynamicSpotlightPolicy`):**
  - `DeltaOneHopProjectionPolicy.project(snapshot, diff, blastRadius, deltaJson0)` vs. `FullViewPinnedProjectionPolicy.project(snapshot, diff, baseJson0)` — guarantees `unchanged`/`modified`/`renamed`/`removed` coordinates match `baseJson0` with `delta === 0` (`M5.1`) while nudging overlapping `added` nodes deterministically (`M5.2`).
  - `DynamicSpotlightPolicy.evaluate(dynamicView, stepIndex, fixedPositions)` returns `{ nodeOpacities, edgeOpacities, activeBounds }` without mutating `fixedPositions`.
- **Specification (`KeyboardDispatchSpec` & `ReviewSubmitReadinessSpec`):**
  - `KeyboardDispatchSpec.isSatisfiedBy(keyEventContext)` enforces the input-focus guard (`M6.2`: rejects events originating in `INPUT`, `TEXTAREA`, `SELECT`, or `contentEditable`) and active-mode eligibility.
  - `ReviewSubmitReadinessSpec.isSatisfiedBy(sessionState, hasPat)` verifies online GitHub PR target, authenticated PAT, and non-empty inline comments or summary body (`M8.3`).
- **Gateway / Repository Ports (`WorkerPipelinePort`, `CredentialVaultPort`, `ContentSanitizerPort`, `LayoutBundleLoaderPort`, `ViewportCameraPort`):**
  - Segregated `<= 4`-method consumer-owned interfaces in `packages/viewer/src/domain/ports.ts` enabling 100% hermetic unit/component tests with zero live GitHub API or real browser Worker dependencies.

---

## 7. Stage 5 Code Review Enforcement Criteria (Tech Lead Gate)

When reviewing `SWE Agent`'s `domains/studio-viewer-spa/06-software.md` and diff, I MUST reject (`bizwf revise --epic c1-c3-studio --artifact software --domain studio-viewer-spa --note "..."`) if ANY of the following occur:
1. Any file in `packages/viewer/src/domain/**` imports `react`, `dompurify`, `window`, `document`, `localStorage`, `sessionStorage`, `fetch`, `Worker`, or `node:*`.
2. Any exported interface in `packages/viewer/src/domain/ports.ts` exceeds `4` methods.
3. Core domain types (`StudioSessionAggregate`, `ReviewTrayAggregate`, `BreadcrumbViewportStack`, `NodeGeometry`, `TourController`) are reduced to anemic `0`-method interfaces/structs or mutated directly from React components.
4. Any code writes PATs to `localStorage`, URL query/hash, or `console.*`, or omits `401` PAT clearing or `422`/`401` draft retention (`AC-8`, `AC-10`).
5. `Full-View Diff` or `dynamic view` stepping mutates `base` `(x, y)` coordinates of `unchanged`/`removed` nodes or fails to resolve colliding `added` nodes (`AC-5`, `M5.1`, `M5.2`).
6. Any task oracle in `05b-tasks.md` or any `03c-test-fixtures.md` oracle (`AC-4`, `AC-5`, `AC-6`, `AC-8`, `AC-10`, `pnpm run verify`) fails.
