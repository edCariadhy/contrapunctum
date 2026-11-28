# 05a. TRD II — Domain & Essential Complexity Design (`wasm-svg-layout` · `packages/svg`)

> **Stage 4 (`5_Domain_TRD2`) · Owner:** `tech-lead-domain` (`wasm-svg-layout`)  
> **Upstream Human Gates Verified:** [`04a-trd-i-c4.md`](../../04a-trd-i-c4.md) (`approved` by `human`), [`04b-arch-amendment.md`](../../04b-arch-amendment.md) (`approved` by `human`), [`02b-epic-prd.md`](../../02b-epic-prd.md) (`approved` by `human`), [`03b-design.md`](../../03b-design.md), [`03c-test-fixtures.md`](../../03c-test-fixtures.md)  
> **Workspace Package:** `packages/svg` (`@contrapunctum/svg`)  
> **Workflow Flags:** `state_diagram_needed: true`  
> **AC / US Traceability:** `AC-3`, `AC-5`, `AC-10`, `AC-12` (`US-2`, `US-3`, `US-6`)

---

## 1. First-Principles Domain Invariants

The `wasm-svg-layout` bounded domain owns deterministic transformation of pure architectural diff subgraphs (`SemanticDiffResult` + `BlastRadiusSubgraph` from `packages/core`) into **WCAG AA light/dark-safe, XSS-sanitized PR Delta SVGs** and **normalized `layout-bundle.json` (`json0`) coordinate artifacts** across both Node.js `>= 22` and Browser Module Web Workers.

### 1.1 Irreducible Domain Truths (`INV-1..INV-6`)

| Invariant ID | Invariant Statement | Falsification / Mechanical Check |
|---|---|---|
| `INV-1` **Byte-Identical Determinism** | Two logically identical `BlastRadiusSubgraph` / `SemanticDiffResult` inputs — regardless of `.c4` file discovery order, `Map`/`Set` insertion order, or OS locale — MUST produce **byte-identical** DOT source, **byte-identical** sanitized SVG (identical SHA-256), and canonically sorted `LayoutBundleV1` JSON. Sorting MUST use strict Unicode code-point comparison (`a < b ? -1 : a > b ? 1 : 0`), never locale-dependent `localeCompare`. | `M3.1`: Diffing identical refs with reversed discovery order yields identical SVG SHA-256. |
| `INV-2` **Zero-Chromium Dual-Runtime Execution** | Layout computation MUST execute exclusively through the 2-method `GraphvizLayoutEngine` port backed by `@hpcc-js/wasm-graphviz` (`Graphviz.load()`), with zero Chromium, Playwright, Puppeteer, or native `dot` binary subprocesses. Cold/warm 1-edge delta on a 30-node model MUST complete in `< 300ms`. | `AC-3`: Zero browser child processes; `< 300ms` latency on `FIX-AC3-30NODE`. |
| `INV-3` **Okabe-Ito WCAG AA Visual Parity** | Every rendered SVG MUST carry explicit light/dark-safe canvas background, text, fill, and stroke colors mirrored verbatim from [`03b-design.md`](../../03b-design.md) §1 (`>= 4.5:1` text contrast, `>= 3:1` stroke contrast; never unstyled `fill="none"` text/canvas) paired with non-color cues (`+`, `-`, `~`, `→`, dashed/double strokes, strikethrough, opacity). | `M3.2`: Missing badge glyph or unstyled `fill="none"` canvas/text fails verification. |
| `INV-4` **Zero-Trust SVG XSS Hygiene** | All untrusted `.c4` identifiers, titles, descriptions, tags, and emitted Graphviz SVG markup MUST be escaped at DOT serialization AND pass through a strict, DOM-free `SvgSanitizer` before entering the `Sanitized` state. Zero `<script>`, `<foreignObject>`, `<iframe>`, `<object>`, `<embed>`, `on*` event attributes (any casing), or `javascript:`/`vbscript:`/`data:text/html` URIs (including numeric/named HTML entities and ASCII control chars like `java&#x09;script:`) may survive. | `AC-10`, `M10.1`: All 4 `FIX-AC10-XSS` payloads + mixed-case/encoded variants stripped completely. |
| `INV-5` **Zero-Delta & Coordinate-Pinning Stability** | Diffing identical refs (`base..base`, zero changed nodes/edges) MUST emit a valid, well-formed, accessible empty-delta `<svg>` without throwing. Converting Graphviz `json0` coordinates MUST flip Graphviz bottom-left `pts` consistently into top-left screen pixel bounding boxes (`x, y, width, height`) keyed by canonical `fqn` so `studio-viewer-spa` (`AC-5`) pins `base` coordinates with `delta === 0`. | `M3.3`, `AC-5`, `M5.1`: `base..base` exits `0` with valid `<svg>`; `json0` boxes are deterministic and finite. |
| `INV-6` **Strict 1-Hop & Minimal-Cluster Scope** | The PR Delta DOT serializer MUST emit ONLY nodes in `BlastRadiusSubgraph` (changed elements + immediate 1-hop neighbors) nested strictly inside their minimal enclosing `C1`/`C2` cluster hierarchy (`cluster_<canonicalId>`), omitting all 2-hop and disconnected elements from the full model. | `AC-3`: `FIX-AC3-30NODE` renders `c3.gateway`, `c3.cache`, 1-hop neighbors, and enclosing containers only. |

### 1.2 Pure Reducer State Machine ($\text{State}_t \times \text{Command} \rightarrow \text{State}_{t+1} \cup \text{Error}$)

![05a Pure Reducer & Adapter State Machine — wasm-svg-layout](../../diagrams/05a-wasm-svg-layout-state.excalidraw.svg)

> **Excalidraw Diagram Artifacts (`wasm-svg-layout`):**  
> - **Editable Source:** [`../../diagrams/05a-wasm-svg-layout-state.excalidraw`](../../diagrams/05a-wasm-svg-layout-state.excalidraw)  
> - **Rendered Preview:** [`../../diagrams/05a-wasm-svg-layout-state.excalidraw.svg`](../../diagrams/05a-wasm-svg-layout-state.excalidraw.svg)

#### State Transition Table (`RenderPipelineSession`)

| Current State ($\text{State}_t$) | Command ($\text{Command}$) | Guard / Invariant Enforced | Next State ($\text{State}_{t+1}$) | Error Union ($\text{Error}$) |
|---|---|---|---|---|
| `Idle` | `EmitDot { subgraph, options }` | Valid `ThemePalette` (`assertWcagAA`), non-empty node IDs or explicit zero-delta placeholder | `DotEmitted { dot, canonicalNodeOrder, isZeroDelta, options }` | `INVALID_SUBGRAPH` (malformed FQN / broken edge endpoint) |
| `DotEmitted` | `RecordRawLayout { rawSvg, rawJson0 }` | `rawSvg` contains root `<svg` tag; `rawJson0.bb` parses to finite positive width/height | `LayoutComputed { dot, rawSvg, screenBoxes, rawJson0, options }` | `WASM_LAYOUT_ERROR` \| `INVALID_JSON0_BB` |
| `LayoutComputed` | `SanitizeSvg { sanitizer }` | Strips all forbidden elements/attributes/URIs; injects explicit WCAG canvas backdrop + deterministic metadata; passes `SvgSecuritySpecification` | `Sanitized { sanitizedSvg, screenBoxes, rawJson0, options }` | `XSS_POLICY_VIOLATION` (post-sanitization residual threat detected) |
| `Sanitized` | `BuildBundle { meta }` | Produces canonically sorted `LayoutBundleV1` (`schemaVersion: "1.0"`) with normalized top-left node boxes & edge paths | `Completed { sanitizedSvg, layoutJson0, layoutBundle }` | `INVALID_JSON0_BB` |
| `Sanitized` | `Finalize` | Bypass bundle construction when `--layout-bundle` is omitted | `Completed { sanitizedSvg, layoutJson0 }` | *(none)* |
| `DotEmitted` \| `LayoutComputed` \| `Sanitized` | `RecordFailure { code, message }` | Captures structured error without leaking unsanitized SVG | `Failed { code, message, failedAtPhase }` | *(terminal error state)* |
| `Failed` \| `Completed` | `Reset` | Clears transient render payload for reuse | `Idle` | *(none)* |

---

## 2. Essential Complexity (Pure Domain Core — `packages/svg/src/domain/`)

All essential complexity resides inside `packages/svg/src/domain/**`. Modules in this directory MUST have **zero** imports of `@hpcc-js/wasm-graphviz`, `node:*`, `window`, `document`, `DOMParser`, or `fetch`, depending strictly on `@contrapunctum/core` domain types and ES2023 standard primitives.

### 2.1 `ThemePalette` & `DiffVisualStyle` Value Objects (`packages/svg/src/domain/theme-palette.ts`)

Mirrors [`03b-design.md`](../../03b-design.md) §1.1–§1.2 verbatim to guarantee 100% visual parity between headless CI SVGs and `<LikeC4View />`:

| Semantic State | Glyph | Stroke & Opacity | Light (`stroke` / `fill` / `text`) | Dark (`stroke` / `fill` / `text`) |
|---|---|---|---|---|
| **Canvas / Chrome** | — | Solid background `<rect>` | `#cbd5e1` / `#f8fafc` / `#0f172a` | `#30363d` / `#0d1117` / `#f0f6fc` |
| **Cluster Container** | — | `1.5px dashed`, `100%` | `#475569` / `#ffffff` / `#334155` | `#8b949e` / `#161b22` / `#c9d1d9` |
| **Added** | `+` | `2px solid`, `100%` | `#047857` / `#ecfdf5` / `#065f46` | `#34d399` / `#064e3b` / `#ecfdf5` |
| **Removed** | `-` | `2px dashed`, `65%` + strikethrough | `#be123c` / `#fff1f2` / `#9f1239` | `#fb7185` / `#4c0519` / `#ffe4e6` |
| **Modified** | `~` | `3px double`, `100%` | `#b45309` / `#fffbeb` / `#78350f` | `#fbbf24` / `#451a03` / `#fef3c7` |
| **Renamed** | `→` | `2px solid`, `100%` (`old → new`) | `#0f766e` / `#f0fdfa` / `#115e59` | `#2dd4bf` / `#042f2e` / `#ccfbf1` |
| **1-Hop Neighbor** | *(none)* | `1px solid`, `75%` | `#64748b` / `#f1f5f9` / `#334155` | `#6e7681` / `#21262d` / `#c9d1d9` |

- **Behavioral methods on `ThemePalette`:**
  - `styleFor(status: VisualDiffStatus): DiffVisualStyle`
  - `contrastRatio(fgHex: string, bgHex: string): number` (pure WCAG 2.1 relative-luminance formula)
  - `assertWcagAA(): void` (verifies every state's `text` on `fill` is `>= 4.5:1` and `stroke` on `canvas` is `>= 3.0:1`)
  - `toCssVariables(): string` (emits deterministic scoped CSS block for `theme: "auto"` `@media (prefers-color-scheme: dark)` upgrade while keeping light-mode inline hex fills as a safe fallback)

### 2.2 `CanonicalDotGraph` Aggregate Root (`packages/svg/src/domain/canonical-dot-graph.ts`)

Responsible for turning a `BlastRadiusSubgraph` (or full-view diff model) into a **100% deterministic, injection-safe Graphviz DOT string**:

1. **Canonical Code-Point Ordering (`INV-1`):**
   - Nodes are sorted by strict code-point comparison on `fqn`.
   - Enclosing parent clusters (`C1` -> `C2`) are reconstructed deterministically as a sorted tree rooted at top-level systems.
   - Edges are sorted by `(sourceFqn, targetFqn, kind, title, status)` via code-point comparison.
2. **Deterministic Safe DOT Identifiers:**
   - Every FQN maps to a deterministic quoted/prefixed identifier (`n_<hex_or_safe_slug>` + preserved `id="<escaped_fqn>"` SVG attribute so `json0` and SVG DOM elements bind unambiguously back to `fqn` without Graphviz colliding on dots or special characters).
3. **HTML-Like Label Escaping & Non-Color Cues (`INV-3`, `INV-4`):**
   - All untrusted `.c4` text (`title`, `kind`, `previousFqn`, edge `title`) is XML-entity escaped (`&`, `<`, `>`, `"`, `'`) and stripped of ASCII control chars (`\u0000-\u0008`, `\u000B`, `\u000C`, `\u000E-\u001F`) before embedding in DOT labels.
   - **Added (`+`)**: `[+] <title>` pill with solid `#047857`/`#34d399` stroke.
   - **Removed (`-`)**: `[-] <s><title></s>` (strikethrough) with `style="filled,dashed"`, `65%` alpha fill/stroke.
   - **Modified (`~`)**: `[~] <title>` with `peripheries=2` (`double` border effect) and `penwidth=2.5`.
   - **Renamed (`→`)**: `[→] <oldTitleOrFqn> → <newTitle>` with solid teal stroke.
   - **1-Hop Neighbor**: `<title>` with no diff pill, muted slate stroke, `75%` opacity.
   - **Edges**: carry explicit label prefix (`+ `, `- `, `~ `, `→ `) matching `status` and matching `color`, `fontcolor`, `style` (`solid` / `dashed` / `bold`).
4. **Zero-Delta Synthesis (`INV-5`):**
   - When `subgraph.changedFqns.length === 0 && subgraph.edges.length === 0`, emits a single canonical accessible placeholder node (`"No architectural delta between refs"`) with explicit `ThemePalette` canvas/text/border fills so Graphviz renders a valid, non-crashing SVG (`M3.3`).
5. **Deterministic Graph Attributes:**
   - Pins `rankdir=TB`, `fontname="Inter, Helvetica, Arial, sans-serif"`, `bgcolor="<palette.bgCanvas>"`, `pad="0.35"`, `nodesep="0.55"`, `ranksep="0.7"`, `splines="polyline"` for clean, compact PR diffs.

### 2.3 `SvgSanitizer` & `SvgSecuritySpecification` (`packages/svg/src/domain/svg-sanitizer.ts`)

Pure, zero-DOM, dual-runtime SVG defense-in-depth sanitizer + canonical post-processor:

1. **Deterministic Graphviz Normalization (`INV-1`):**
   - Strips XML `<!-- ... -->` comments (Graphviz embeds version strings/comments that can vary across WASM patch releases) and normalizes line endings to `\n`.
   - Ensures root `<svg ...>` contains explicit `role="img"`, `aria-label`, and an explicit backdrop `<rect data-cp-backdrop="true" width="100%" height="100%" fill="<bgCanvas>"/>` (never leaving an unbacked `fill="none"` canvas).
   - Removes Graphviz `<title>` auto-generated raw FQN tooltips only if dangerous, otherwise entity-escapes them cleanly.
2. **Multi-Pass XSS Sanitization (`INV-4`, `AC-10`, `M10.1`):**
   - **Element Allowlist / Forbidden Tag Stripping:** Removes forbidden elements and their entire inner subtrees (case-insensitive, whitespace-tolerant): `<script>`, `<foreignObject>`, `<iframe>`, `<object>`, `<embed>`, `<applet>`, `<meta>`, `<link>`, `<base>`, `<form>`, `<input>`, `<animate>`, `<set>`.
   - **Event Handler Stripping:** Removes ANY attribute matching `/\bon[a-z0-9_-]*\s*=/i` (e.g., `onload`, `OnErRoR`, `onclick`, `onmouseover`).
   - **URI Scheme Neutralization:** Inspects all `href`, `xlink:href`, `src`, `action`, `formaction`, and CSS `url(...)` values after iteratively decoding numeric (`&#x09;`, `&#9;`), named (`&tab;`, `&colon;`), and percent encodings and stripping ASCII whitespace/control characters (`[\u0000-\u0020]`). Any value beginning with `javascript:`, `vbscript:`, or `data:` (except safe `data:image/png` if ever needed — for `v0.1` reject ALL `data:` URIs in SVGs!) is stripped completely.
   - **CSS `<style>` Guard:** Only allows our own deterministic `data-cp-theme="auto"` `<style>` block; rejects `@import`, `expression(`, `-moz-binding`, and `url(javascript:...)`.
3. **Post-Sanitization Verification (`SvgSecuritySpecification`):**
   - `isSatisfiedBy(svg: string): boolean` and `findViolations(svg: string): readonly SanitizerViolation[]` act as a hard fail-closed gate inside `RenderPipelineSession.sanitizeSvg()`: if ANY forbidden tag, `on*` attribute, or dangerous URI survives, the reducer transitions to `Failed(XSS_POLICY_VIOLATION)` instead of returning an unsafe string.

### 2.4 `LayoutBundleDocument` & Coordinate Normalizer (`packages/svg/src/domain/layout-bundle.ts`)

Converts raw Graphviz `json0` output into a deterministic, SPA-ready `LayoutBundleV1`:

- **Bounding Box Parsing:** Parses `json0.bb` (`"llx,lly,urx,ury"`) into `BoundingBox` (`width = urx - llx`, `height = ury - lly`), rejecting NaN/negative/zero dimensions with `INVALID_JSON0_BB`.
- **Bottom-Left to Top-Left Screen Conversion (`INV-5`):**
  - Graphviz `json0` emits node centers `pos: "x,y"` in points (`72 pts = 1 in`) with origin at bottom-left, and `width`/`height` in inches (`* 72` pts -> `px = pts * (96 / 72)` or canonical `1pt = 1.3333px` rounded deterministically to 2 decimal places via `Math.round(v * 100) / 100` to prevent IEEE-754 platform drift).
  - Screen top-left coordinates:
    - `w = round2(parseFloat(obj.width) * 96)`
    - `h = round2(parseFloat(obj.height) * 96)`
    - `x = round2((cx - bb.llx) * (96 / 72) - w / 2)`
    - `y = round2((bb.ury - cy) * (96 / 72) - h / 2)`
- **Canonical Node & Edge Indexing:**
  - Maps each Graphviz `object` back to its canonical `fqn` via its emitted `id` attribute (ignoring synthetic zero-delta placeholder nodes).
  - Extracts cluster bounding boxes for `C1`/`C2` enclosures (`clusters[]`) and spline control points for edges (`edges[]`).
  - Serializes `LayoutBundleV1` with deterministic key ordering so `JSON.stringify` is byte-identical across runs.

---

## 3. Accidental Complexity (Adapters / Infrastructure — `packages/svg/src/adapters/`)

All WASM runtime instantiation and side-effecting adapter glue lives strictly under `packages/svg/src/adapters/`:

### 3.1 `WasmGraphvizAdapter` (`packages/svg/src/adapters/wasm-graphviz-adapter.ts`)

Implements `GraphvizLayoutEngine` from `@contrapunctum/core`:

- **Single-Flight Cached Singleton:**
  - Holds `private instancePromise: Promise<Graphviz> | null = null`.
  - Concurrent calls to `layoutSvg` / `layoutJson` share the exact same `Graphviz.load()` initialization promise — zero redundant WASM compilation in Browser Web Workers or Node CLI.
  - **Self-Healing Failure Recovery:** If `Graphviz.load()` rejects (e.g., transient WASM fetch failure in browser), `instancePromise` is immediately reset to `null` before re-throwing `WasmLayoutError` so a subsequent call retries cleanly rather than permanently poisoning the worker.
- **Zero Subprocesses & Strict Format Invocation:**
  - `layoutSvg(dot, options)` calls `gv.layout(dot, 'svg', options.engine ?? 'dot')` and returns raw SVG (leaving sanitization to the pure domain pipeline, or applying `SvgSanitizer` at the `SvgDeltaRenderer` boundary — AND when called directly via the port, `WasmGraphvizAdapter` runs `SvgSanitizer` before returning so the `GraphvizLayoutEngine.layoutSvg` contract itself guarantees sanitized SVG per `04a` Handoff `H4`!).
  - `layoutJson(dot)` calls `gv.layout(dot, 'json0', 'dot')` and parses JSON strictly into `GraphvizJson0`, throwing typed `WasmLayoutError` on malformed JSON.
- **Testability Hook:** Accepts an optional `loader?: () => Promise<GraphvizLike>` in constructor (`new WasmGraphvizAdapter(loader)`) so unit tests can test single-flight concurrency and load-failure recovery deterministically without monkey-patching globals.

### 3.2 `SvgDeltaRenderer` Application Service (`packages/svg/src/adapters/svg-delta-renderer.ts`)

Thin orchestrator (`<= 80 LOC`) connecting pure `RenderPipelineSession` with an injected `GraphvizLayoutEngine`:

```text
Input (BlastRadiusSubgraph + SvgRenderOptions)
  1. session = RenderPipelineSession.create().emitDot(subgraph, options)
  2. [rawSvg, rawJson0] = await Promise.all([
       engine.layoutSvg(session.dot, options),   // or sequential to avoid WASM re-entrancy!
       engine.layoutJson(session.dot)
     ])
     // NOTE: Execute layoutSvg then layoutJson SEQUENTIALLY on the single Emscripten
     // WASM heap to guarantee zero re-entrant Emscripten memory corruption!
  3. session = session.recordRawLayout(rawSvg, rawJson0)
  4. session = session.sanitizeSvg(sanitizer)
  5. session = options.includeLayoutBundle ? session.buildBundle(meta) : session.finalize()
  6. return session.toResult()  // RenderedDeltaResult
```

> **Critical WASM Re-Entrancy Invariant:** `@hpcc-js/wasm-graphviz` runs over a single synchronous Emscripten linear memory instance per loaded module. `SvgDeltaRenderer` MUST invoke `layoutSvg` and `layoutJson` **sequentially** (or guard calls through a micro-queue) rather than overlapping Emscripten calls, ensuring deterministic output and zero memory corruption in both Node 22 and Browser Workers.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Port Implemented (`packages/core/src/ports.ts`)

Strictly adheres to `AGENTS.md` Rule 3 (`<= 4` methods per interface; owned by `packages/core`):

```ts
// Defined in packages/core/src/ports.ts (2 methods — ISP <= 4)
export interface GraphvizLayoutEngine {
  layoutSvg(dot: string, options: SvgRenderOptions): Promise<string>;
  layoutJson(dot: string): Promise<GraphvizJson0>;
}
```

### 4.2 Internal Segregated Ports (`packages/svg/src/domain/ports.ts`)

Every interface declares `<= 2` methods (strictly `<= 4` ISP):

```ts
export interface DotSerializer {
  serializeDelta(subgraph: BlastRadiusSubgraph, options: SvgRenderOptions): CanonicalDotDocument;
  serializeFullView(
    snapshot: ArchSnapshot,
    diff: SemanticDiffResult,
    options: SvgRenderOptions,
  ): CanonicalDotDocument;
}

export interface SvgSanitizerPort {
  sanitize(rawSvg: string, options: SvgRenderOptions): SanitizedSvg;
  verify(svg: string): readonly SanitizerViolation[];
}

export interface LayoutBundleExporter {
  buildBundle(input: BundleBuildInput): LayoutBundleV1;
  serializeBundle(bundle: LayoutBundleV1): string;
}
```

### 4.3 Exact TypeScript API Schemas (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`)

All cross-domain DTOs align strictly with `@contrapunctum/core/ports` (`SvgRenderOptions`, `GraphvizJson0`, `LayoutBundleV1`) so `packages/svg` implements `GraphvizLayoutEngine` with zero structural mismatch:

```ts
// Re-exported / consumed directly from @contrapunctum/core
import type {
  ArchSnapshot,
  BlastRadiusSubgraph,
  GraphvizJson0,
  GraphvizLayoutEngine,
  LayoutBundleV1,
  SemanticDiffResult,
  SvgRenderOptions,
} from '@contrapunctum/core';

export type ThemeMode = 'light' | 'dark';
export type LayoutEngineKind = 'dot' | 'fdp' | 'neato';
export type VisualDiffStatus =
  | 'added'
  | 'removed'
  | 'modified'
  | 'renamed'
  | 'neighbor'
  | 'unchanged';

/** Extended package-level options compatible with core SvgRenderOptions */
export interface DeltaSvgRenderOptions extends SvgRenderOptions {
  readonly theme: ThemeMode; // 'light' | 'dark' (matches core SvgRenderOptions)
  readonly includeBadges?: boolean; // default true (mandatory non-color cues M3.2)
  readonly engine?: LayoutEngineKind; // default 'dot'
  readonly includeLayoutBundle?: boolean;
  readonly viewId?: string; // default 'pr-delta'
  readonly title?: string;
  readonly baseSha?: string;
  readonly headSha?: string;
}

/** Narrowed typed view over core GraphvizJson0.objects entries */
export interface GraphvizJson0Object {
  readonly _gvid: number;
  readonly name: string;
  readonly id?: string;
  readonly pos?: string;
  readonly width?: string;
  readonly height?: string;
  readonly bb?: string;
  readonly nodes?: readonly number[];
  readonly subgraphs?: readonly number[];
}

export interface GraphvizJson0Edge {
  readonly _gvid: number;
  readonly tail: number;
  readonly head: number;
  readonly id?: string;
  readonly pos?: string;
}

export interface LayoutNodeBox {
  readonly fqn: string;
  readonly parentFqn: string | null;
  readonly status: VisualDiffStatus;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface LayoutEdgePath {
  readonly id: string;
  readonly sourceFqn: string;
  readonly targetFqn: string;
  readonly status: VisualDiffStatus;
  readonly points: readonly { readonly x: number; readonly y: number }[];
}

export interface NormalizedLayoutView {
  readonly viewId: string;
  readonly bounds: { readonly width: number; readonly height: number };
  readonly nodes: readonly LayoutNodeBox[];
  readonly clusters: readonly LayoutNodeBox[];
  readonly edges: readonly LayoutEdgePath[];
}

/** Extends core LayoutBundleV1 (`schemaVersion: '1.0'`, `baseSha`, `headSha`, `views`) with normalized screen boxes */
export interface EnrichedLayoutBundleV1 extends LayoutBundleV1 {
  readonly theme: ThemeMode;
  readonly normalizedViews: Readonly<Record<string, NormalizedLayoutView>>;
}

export interface RenderedDeltaResult {
  readonly sanitizedSvg: string;
  readonly layoutJson0: GraphvizJson0;
  readonly layoutBundle?: EnrichedLayoutBundleV1;
  readonly isZeroDelta: boolean;
  readonly canonicalNodeOrder: readonly string[];
}

export type RenderErrorCode =
  | 'INVALID_SUBGRAPH'
  | 'WASM_LAYOUT_ERROR'
  | 'XSS_POLICY_VIOLATION'
  | 'INVALID_JSON0_BB';

export interface SanitizerViolation {
  readonly rule: 'FORBIDDEN_TAG' | 'EVENT_HANDLER' | 'UNSAFE_URI' | 'UNSAFE_STYLE' | 'MISSING_SVG_ROOT';
  readonly snippet: string;
}
```

> **Cross-Domain Compatibility Guarantee:** `EnrichedLayoutBundleV1 extends LayoutBundleV1` preserves `schemaVersion: '1.0'`, `baseSha`, `headSha`, and `views: Readonly<Record<string, GraphvizJson0>>` exactly as defined in `@contrapunctum/core`, while adding deterministic top-left `normalizedViews` (`LayoutNodeBox[]`, `clusters[]`, `edges[]`) for `<150ms` `studio-viewer-spa` cold hydration (`AC-4`, `AC-5`). `BlastRadiusSubgraph` node roles (`'changed' | 'neighbor-1hop' | 'enclosing-parent'`) map cleanly to `DiffVisualStyle` (`added | removed | modified | renamed` for `'changed'`, `neighbor` for `'neighbor-1hop'`, and `cluster` container styling for `'enclosing-parent'`).

### 4.4 Package Boundary & Dependency Manifest (`packages/svg/package.json`)

- **Package Name:** `@contrapunctum/svg` (`"type": "module"`)
- **Allowed Runtime Dependencies:** `@contrapunctum/core` (`workspace:*`), `@hpcc-js/wasm-graphviz`
- **Forbidden Dependencies:** Zero `node:fs`, zero `node:child_process`, zero `playwright`/`puppeteer`, zero `react`, zero `@likec4/*`, zero `window`/`document` globals (100% Node 22 + Browser Module Worker isomorphic).

---

## 5. 12-Factor App / Agent Compliance

| Factor / Principle | Enforcement in `wasm-svg-layout` (`packages/svg`) |
|---|---|
| **II. Explicit Dependencies** | `@hpcc-js/wasm-graphviz` pinned in `packages/svg/package.json`; zero implicit OS `dot` or Chromium binaries (`AC-3`). |
| **III. Explicit Configuration** | Zero global mutable config or `process.env` reads; theme, title, refs, and bundle flags are passed explicitly via immutable `SvgRenderOptions`. |
| **VI. Stateless Processes** | Every domain service (`CanonicalDotGraph`, `SvgSanitizer`, `LayoutBundleDocument`, `RenderPipelineSession`) is pure and stateless per invocation; only the read-only WASM binary instance is cached in `WasmGraphvizAdapter`. |
| **VIII. Concurrency (Worker-Safe)** | Single-flight WASM loader prevents concurrent initialization races; sequential execution guard prevents Emscripten re-entrancy inside Browser Module Web Workers. |
| **IX. Disposability & Speed** | Warm layout executes in `< 50ms` (cold `< 300ms` for 30-node 1-edge delta); `WasmGraphvizAdapter` recovers cleanly if initial WASM load fails. |
| **X. Dev/Prod Parity** | Identical `@contrapunctum/svg` package runs in local CLI (`contrapunctum diff`), GitHub Actions (`/c4 diff`), and Browser Web Worker (`studio-viewer-spa`), guaranteeing 100% visual and coordinate parity. |
| **XI. Structured Errors (Zero `stdout` Pollution)** | Zero `console.log`/`console.warn` calls inside `packages/svg`; all failures surface as typed `RenderPipelineError` / `WasmLayoutError` values so CLI `stdout` stays pure SVG/JSON (`AC-2`, `AC-3`). |
| **12-Factor Agent: Deterministic Tooling** | Canonical FQN sorting + comment stripping + fixed rounding make SVG and `layout-bundle.json` outputs reproducible byte-for-byte (`M3.1`), enabling reliable snapshot/CI verification without LLMs. |

---

## 6. Domain Design Patterns & Behavioral Richness

No anemic `0`-method data structs are permitted in `packages/svg/src/domain/`. Six cohesive behavioral patterns enforce invariants by construction:

1. **Aggregate Root — `RenderPipelineSession` (`packages/svg/src/domain/render-pipeline-session.ts`):**
   - Owns the pure state machine (`Idle -> DotEmitted -> LayoutComputed -> Sanitized -> Completed | Failed`).
   - Exposes explicit command methods (`emitDot()`, `recordRawLayout()`, `sanitizeSvg()`, `buildBundle()`, `finalize()`, `recordFailure()`, `reset()`) and guards every transition so callers can **never** extract a final `RenderedDeltaResult` without passing `SvgSecuritySpecification`.
2. **Aggregate Root & Factory — `CanonicalDotGraph` (`packages/svg/src/domain/canonical-dot-graph.ts`):**
   - Constructed exclusively via validated static factories `CanonicalDotGraph.fromBlastRadius(subgraph, palette, options)` and `CanonicalDotGraph.fromFullView(snapshot, diff, palette, options)`.
   - Encapsulates code-point FQN sorting, minimal enclosing cluster tree construction, DOT/HTML escaping, zero-delta placeholder synthesis, and deterministic `toDot(): string` rendering.
3. **Value Objects — `ThemePalette`, `DiffVisualStyle`, `SanitizedSvg`, `BoundingBox`:**
   - Immutable classes with domain behavior (`ThemePalette.forMode(mode)`, `contrastRatio()`, `assertWcagAA()`, `DiffVisualStyle.formatNodeLabel()`, `BoundingBox.parseGraphvizBB()`, `BoundingBox.toScreenBox()`, `SanitizedSvg.sha256InputBytes()`).
   - `SanitizedSvg` is a branded/encapsulated value object constructible **only** by `SvgSanitizer` after passing `SvgSecuritySpecification`, making un-sanitized SVG usage a compile-time type error.
4. **Strategy (`DiffVisualPolicy` & `ThemeTokenStrategy`):**
   - Encapsulates visual styling rules per `VisualDiffStatus` (`added`, `removed`, `modified`, `renamed`, `neighbor`, `unchanged`) and `ThemeMode` (`light`, `dark`, `auto`), eliminating scattered conditional logic inside DOT emission.
5. **Specification — `SvgSecuritySpecification` & `VisualAccessibilitySpecification` (`packages/svg/src/domain/specifications.ts`):**
   - Composable `Specification<string>` predicates (`isSatisfiedBy(svg)`, `explain(svg)`) enforcing zero XSS vectors (`<script>`, `<foreignObject>`, `on*`, obfuscated `javascript:`), explicit canvas fill (`data-cp-backdrop`), and presence of required non-color diff badges (`+`, `-`, `~`, `→`).
6. **Port Adapter — `WasmGraphvizAdapter` (`packages/svg/src/adapters/wasm-graphviz-adapter.ts`):**
   - Isolates `@hpcc-js/wasm-graphviz` behind the 2-method consumer-owned `GraphvizLayoutEngine` port, managing single-flight initialization, sequential Emscripten execution, and self-healing load-error recovery.
