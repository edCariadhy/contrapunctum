# 03b. Design System & Interaction Micro-Specs — `c1-c3-studio` (`contrapunctum` v0.1)

> **Stage 3A (`4_Arch_UX_QA`) · Owner:** `ui-ux-agent`  
> **Upstream Gate Verified:** [`02b-epic-prd.md`](./02b-epic-prd.md) (`status: approved`, `approved_by: human`)  
> **Wireframe Companion:** [`03a-wireframe.md`](./03a-wireframe.md)  
> **Downstream Consumer:** `swe-agent`

---

## 1. Design Tokens (Light & Dark Parity + Okabe-Ito Diff Palette)

All tokens MUST be defined as CSS custom properties in `packages/viewer` and mirrored identically in `packages/svg` so headless CI SVGs (`contrapunctum diff`) and the interactive SPA (`<LikeC4View />`) achieve visual parity and WCAG AA (`>= 4.5:1` text contrast, `>= 3:1` UI/stroke contrast) across GitHub Light and GitHub Dark themes.

### 1.1 Surface, Chrome & Text Hierarchy

| Token | Light Mode (`[data-theme="light"]`) | Dark Mode (`[data-theme="dark"]`) | Usage |
|---|---|---|---|
| `--cp-bg-canvas` | `#f8fafc` | `#0d1117` | Diagram canvas & headless SVG background |
| `--cp-bg-surface` | `#ffffff` | `#161b22` | Top bar, `PanelHost` drawer, cards, modals |
| `--cp-bg-subtle` | `#f1f5f9` | `#21262d` | Code hunk background, breadcrumbs, pills |
| `--cp-border-default` | `#cbd5e1` | `#30363d` | Panel dividers, node default borders |
| `--cp-border-strong` | `#475569` | `#8b949e` | Active focusable containers, buttons |
| `--cp-text-primary` | `#0f172a` | `#f0f6fc` | Headings, node titles, primary labels (`>= 12:1`) |
| `--cp-text-secondary` | `#334155` | `#c9d1d9` | Body text, speaker notes, diff lines (`>= 7:1`) |
| `--cp-text-muted` | `#475569` | `#8b949e` | Metadata, line numbers, 1-hop captions (`>= 4.5:1`) |
| `--cp-accent-primary` | `#0369a1` | `#38bdf8` | Active tabs, primary links, Tour spotlight stroke |
| `--cp-focus-ring` | `#0284c7` | `#58a6ff` | `2px solid` + `2px` offset keyboard focus ring |

### 1.2 Colorblind-Safe Okabe-Ito Diff Tokens (Non-Color Cues Required)

Every diff state MUST pair color with a non-color glyph and stroke/opacity treatment so colorblind reviewers and monochrome prints distinguish all 5 states unambiguously:

| Semantic State | Glyph | Stroke & Opacity | Light Stroke / Fill / Text | Dark Stroke / Fill / Text |
|---|---|---|---|---|
| **Added** | `+` | `2px solid`, `100%` | `#047857` / `#ecfdf5` / `#065f46` | `#34d399` / `#064e3b` / `#ecfdf5` |
| **Removed** | `-` | `2px dashed`, `65%` + strikethrough | `#be123c` / `#fff1f2` / `#9f1239` | `#fb7185` / `#4c0519` / `#ffe4e6` |
| **Modified** | `~` | `3px double`, `100%` | `#b45309` / `#fffbeb` / `#78350f` | `#fbbf24` / `#451a03` / `#fef3c7` |
| **Renamed** | `→` | `2px solid`, `100%` (`old → new`) | `#0f766e` / `#f0fdfa` / `#115e59` | `#2dd4bf` / `#042f2e` / `#ccfbf1` |
| **1-Hop Neighbor** | *(none)* | `1px solid`, `75%` | `#64748b` / `#f1f5f9` / `#334155` | `#6e7681` / `#21262d` / `#c9d1d9` |

### 1.3 Review Partition Badges (`ReviewTray`)

| Partition Type | Badge Label | Light Tokens | Dark Tokens | Meaning |
|---|---|---|---|---|
| **Diff-Eligible** | `Inline Thread` | `#047857` border / `#ecfdf5` bg | `#34d399` border / `#064e3b` bg | Lands in `POST /pulls/{pr}/reviews` `comments[]` at exact `path`, `line`, `side`. |
| **Out-of-Diff** | `Summary-Attached` | `#b45309` border / `#fffbeb` bg | `#fbbf24` border / `#451a03` bg | Appended deterministically to top-level review `body` as `[C4: <fqn> @ <path>:<line>]`. |

---

## 2. Typography

- **UI Sans Stack (`--cp-font-sans`):** `Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
- **Monospace Stack (`--cp-font-mono`):** `"JetBrains Mono", "Fira Code", ui-monospace, SFMono-Regular, Menlo, monospace` (used for `.c4` FQNs, `SourceRange`, unified diff hunks, PAT input, and CLI JSON previews).
- **Type Scale:**
  - `18px / 24px` (`font-weight: 600`): View titles, error/empty state headings.
  - `14px / 20px` (`font-weight: 600`): `PanelHost` section headers, node labels, `TourHUD` speaker notes.
  - `13px / 18px` (`font-weight: 400`): Standard UI controls, inspector metadata, review draft body.
  - `12px / 18px` (`font-weight: 500`, `font-variant-numeric: tabular-nums`): Breadcrumbs, diff badges, step counters (`Step 2 / 5`), rate-limit countdowns, diff hunk line numbers.
  - `11px / 16px`: Compact legend captions and secondary `SourceRange` hints.

---

## 3. Responsive Breakpoints & `PanelHost` Seam

| Breakpoint | Target | Layout Behavior |
|---|---|---|
| `>= 1280px` | Desktop Comfortable (`v0.1` primary) | Top bar (`56px`), `<LikeC4View />` canvas (`calc(100% - 460px)`), `PanelHost` right drawer (`460px`, resizable `360–520px`). |
| `1024px – 1279px` | Desktop Baseline (`v0.1` minimum `1024×640`) | Canvas occupies `>= 60%` (`>= 614px`), `PanelHost` right drawer clamps to `360–400px`. |
| `< 1024px` | Narrow / Tablet (`v0.1` graceful guard) | Displays non-blocking banner recommending `>= 1024×640` for side-by-side review; `PanelHost` becomes collapsible overlay drawer. |
| `< 768px` | Mobile (`v0.2` seam) | `PanelHost` interface (`renderPanel(tab, props)`) swaps cleanly to a swipeable bottom-sheet with zero store or `<LikeC4View />` rewrites. |

---

## 4. Accessibility (a11y) & Keyboard Rules

- **Tap Targets & Hit Areas:**
  - Primary toolbar buttons, mode switchers, verdict radios, and `Submit Review` CTA: minimum `44×44px` hit target (or `36px` visual height with `>= 44px` clickable padding).
  - Dense diff-hunk line-comment `+` gutter triggers and zoom controls: minimum `24×24px` (`WCAG 2.2 AA 2.5.8 Target Size`).
- **Landmarks & ARIA:**
  - Top bar: `<header role="banner">`.
  - Diagram canvas: `<main role="main" aria-label="C1 to C3 Architecture Canvas">`.
  - `PanelHost` drawer: `<aside role="complementary" aria-label="Architecture Inspector and PR Review">` with `role="tablist"` / `role="tab"` (`aria-selected`) / `role="tabpanel"`.
  - Worker loading phases & Tour step changes: `<div aria-live="polite" aria-atomic="true">` announcing `"Parsing head model"`, `"Step 2 of 5: TokenValidator"`, etc.
  - Toggle buttons (`1-Hop Delta` / `Full-View Diff`, `Theme`): `aria-pressed="true|false"`.
- **Keyboard Navigation:**
  - **Global / Studio:** `Tab` / `Shift+Tab` moves focus with visible `2px` `--cp-focus-ring`; `Enter` on a focused `C1`/`C2` node drills down; `Backspace` or Breadcrumb click navigates up.
  - **Guided Tour Mode (`US-5`, `AC-6`):** `ArrowRight` (next step), `ArrowLeft` (previous step), `Space` (play/pause auto-advance), `Escape` (exit Tour mode cleanly back to PR Delta Review or standard view).
- **Motion:**
  - Wrap all `C1 → C3` drill-down transitions (`200ms`–`300ms` cubic-bezier) and `dynamic view` camera `fitBounds` easing in `@media (prefers-reduced-motion: reduce) { transition-duration: 0ms; }` so camera snaps immediately without animation when reduced motion is requested.

---

## 5. Interaction Micro-Specs (For `swe-agent`)

1. **Web Worker Cancellation & Cold Hydration (`AC-4`):**
   - Each ref load increments a monotonic `requestId: number`. Worker responses with `response.requestId !== activeRequestId` MUST be discarded silently.
   - If `layout-bundle.json` is present, hydrate `<LikeC4View />` immediately (`<150ms`) with a subtle `"Hydrated from CI bundle · verifying live refs..."` status pill while the Worker finishes compiling.
2. **Layout-Stable `Full-View Diff` (`AC-5`):**
   - When toggling from `1-Hop Delta` to `Full-View Diff`, pin `base` `json0` `(x, y)` coordinates for all `unchanged`, `modified`, `renamed`, and `removed` nodes. Place `added` nodes at the centroid of their 1-hop neighbors with deterministic local collision nudging so untouched nodes never reshuffle.
3. **`dynamic view` Single-Layout Spotlighting (`AC-5`, `AC-6`):**
   - Compute layout for a `dynamic view` **once** on entry. Stepping (`←` / `→` / `Space`) MUST NOT re-run Graphviz layout; it only toggles CSS classes (`.cp-spotlight-active { opacity: 1 }`, `.cp-spotlight-dim { opacity: 0.2 }`) and calls `fitBounds` on the active step's source+target bounding box.
4. **Click-to-Stage Comment & Deterministic Partitioning (`AC-7`, `AC-8`):**
   - Clicking a line (or `Shift+Click` range) in `DiffHunkViewer` opens an inline composer pre-bound to `{ path, line, side, startLine?, startSide? }`.
   - Clicking `Comment` on a C1–C3 node or relation opens a composer pre-bound to `{ fqn, sourceRange }`.
   - Before adding to `ReviewTray`, the pure partitioner checks whether `{ path, line }` falls inside parsed PR unified diff hunks (`@@ -a,b +c,d @@`):
     - **Match:** Tag `Inline Thread` (included in `comments[]`).
     - **No match:** Tag `Summary-Attached` (appended to `body` as `[C4: <fqn> @ <path>:<line>]`).
   - On `Submit Review`, issue a single `POST /repos/{owner}/{repo}/pulls/{pr}/reviews` with `commit_id: head.sha`. On `200`/`201`, clear staged drafts and render a clickable link to the published GitHub review.
5. **Credential Hygiene & XSS Hardening (`AC-9`, `AC-10`):**
   - PAT stays in volatile JS memory by default; write to `sessionStorage` ONLY if the `"Remember in sessionStorage"` checkbox is explicitly checked. Clear both memory and `sessionStorage` immediately on logout or any `401` response.
   - Pass all `.c4` descriptions/notes through `DOMPurify` and strip `<script>`, `<foreignObject>`, `on*` event attributes, and `javascript:` URIs before injecting any SVG or HTML into the DOM.
