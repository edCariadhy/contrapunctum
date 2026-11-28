# 05b. Implementation Task DAG — `wasm-svg-layout` (`packages/svg`)

> **Stage 4 (`5_Domain_TRD2`) · Owner:** `tech-lead-domain` (`wasm-svg-layout`)  
> **Companion Design:** [`05a-trd-ii.md`](./05a-trd-ii.md)  
> **Independent Fixtures Reference:** [`03c-test-fixtures.md`](../../03c-test-fixtures.md) (`AC-3`, `AC-5`, `AC-10`, `AC-12`)  
> **TDD Mandate (`AGENTS.md` Rule 4):** Every task MUST author failing unit/fixture tests before implementing production code, keep `packages/svg/src/domain/**` 100% pure (zero WASM/Node/DOM imports), and pass strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) + Biome.

---

## Task Dependency Graph (DAG)

- `T-SVG-1` (Package scaffold & port/schema types) -> roots `[]`
- `T-SVG-2` (`ThemePalette`, `DiffVisualStyle` & WCAG AA contrast verification) -> `deps: [T-SVG-1]`
- `T-SVG-3` (`SvgSanitizer`, `SanitizedSvg` VO & `SvgSecuritySpecification`) -> `deps: [T-SVG-1, T-SVG-2]`
- `T-SVG-4` (`CanonicalDotGraph` aggregate root & `DotSerializer`) -> `deps: [T-SVG-1, T-SVG-2]`
- `T-SVG-5` (`LayoutBundleDocument`, `BoundingBox` & `json0` screen-coordinate normalizer) -> `deps: [T-SVG-1]`
- `T-SVG-6` (`RenderPipelineSession` pure reducer state machine) -> `deps: [T-SVG-3, T-SVG-4, T-SVG-5]`
- `T-SVG-7` (`WasmGraphvizAdapter` & `SvgDeltaRenderer` orchestrator) -> `deps: [T-SVG-6]`
- `T-SVG-8` (`AC-3` / `AC-10` E2E verification suite `tests/svg/delta-svg.test.ts` & workspace verify) -> `deps: [T-SVG-7]`

---

## Detailed Task Specifications

### `T-SVG-1`: Scaffold `@contrapunctum/svg` Workspace Package & Strict Type Schemas

- **`deps`:** `[]`
- **`blast_radius`:**
  - `packages/svg/package.json`
  - `packages/svg/tsconfig.json`
  - `packages/svg/src/domain/types.ts`
  - `packages/svg/src/domain/ports.ts`
  - `packages/svg/src/index.ts`
- **`oracle`:**
  ```bash
  pnpm exec tsc --noEmit && pnpm exec biome check packages/svg
  ```
- **`done_when`:**
  1. `packages/svg/package.json` declares `"name": "@contrapunctum/svg"`, `"type": "module"`, dependencies `@contrapunctum/core` (`workspace:*`) and `@hpcc-js/wasm-graphviz`, and zero Node-only or browser-only globals.
  2. `packages/svg/src/domain/ports.ts` defines `DotSerializer`, `SvgSanitizerPort`, and `LayoutBundleExporter` with `<= 2` methods each (strictly `<= 4` ISP).
  3. `packages/svg/src/domain/types.ts` consumes `@contrapunctum/core`'s `SvgRenderOptions`, `GraphvizJson0`, and `LayoutBundleV1` and defines `DeltaSvgRenderOptions`, `NormalizedLayoutView`, `EnrichedLayoutBundleV1`, `LayoutNodeBox`, `LayoutEdgePath`, `RenderedDeltaResult`, `RenderErrorCode`, and `SanitizerViolation` passing `tsc --noEmit` with `strict`, `noUncheckedIndexedAccess`, and `exactOptionalPropertyTypes`.

---

### `T-SVG-2`: Implement `ThemePalette` & `DiffVisualStyle` Value Objects with WCAG AA Contrast Checks

- **`deps`:** `[T-SVG-1]`
- **`blast_radius`:**
  - `packages/svg/src/domain/theme-palette.ts`
  - `tests/svg/theme-palette.test.ts`
- **`oracle`:**
  ```bash
  pnpm exec vitest run tests/svg/theme-palette.test.ts
  ```
- **`done_when`:**
  1. Light and dark token values match [`03b-design.md`](../../03b-design.md) §1.1–§1.2 hex-for-hex (`#f8fafc`/`#0d1117`, Okabe-Ito Added/Removed/Modified/Renamed/1-Hop fills, strokes, and text colors).
  2. `ThemePalette.contrastRatio()` computes WCAG 2.1 relative-luminance contrast accurately and `assertWcagAA()` passes (`>= 4.5:1` text/fill, `>= 3:1` stroke/canvas) for both `light` and `dark` palettes, while throwing on an intentionally low-contrast mutant palette.
  3. `DiffVisualStyle` pairs every diff status with its mandatory non-color glyph (`+`, `-`, `~`, `→`, or `""` for 1-hop neighbor), stroke style, opacity, and strikethrough flag (`M3.2`).

---

### `T-SVG-3`: Implement Pure `SvgSanitizer`, `SanitizedSvg` Value Object & `SvgSecuritySpecification`

- **`deps`:** `[T-SVG-1, T-SVG-2]`
- **`blast_radius`:**
  - `packages/svg/src/domain/svg-sanitizer.ts`
  - `packages/svg/src/domain/specifications.ts`
  - `tests/svg/svg-sanitizer.test.ts`
- **`oracle`:**
  ```bash
  pnpm exec vitest run tests/svg/svg-sanitizer.test.ts
  ```
- **`done_when`:**
  1. Pure DOM-free `SvgSanitizer` neutralizes all 4 `FIX-AC10-XSS` payloads (`<script>alert(1)</script>`, `<foreignObject><body onload=...>`, `<img src=x OnErRoR=alert(1)>`, `<a href="java&#x09;script:alert(1)">`) plus mixed-case `<ScRiPt>`, `vbscript:`, `data:text/html`, and percent/entity/control-char obfuscated URIs (`AC-10`, `M10.1`).
  2. Strips Graphviz non-deterministic XML comments, normalizes newlines to `\n`, injects explicit `data-cp-backdrop="true"` canvas `<rect>` with `ThemePalette.bgCanvas`, and attaches `role="img"` + escaped `aria-label`.
  3. `SvgSecuritySpecification.isSatisfiedBy()` fails closed on any residual forbidden tag, `on*` attribute, or unsafe URI, and `SanitizedSvg` cannot be constructed directly outside the validated factory.

---

### `T-SVG-4`: Implement `CanonicalDotGraph` Aggregate Root & Deterministic DOT Serializer

- **`deps`:** `[T-SVG-1, T-SVG-2]`
- **`blast_radius`:**
  - `packages/svg/src/domain/canonical-dot-graph.ts`
  - `tests/svg/canonical-dot-graph.test.ts`
- **`oracle`:**
  ```bash
  pnpm exec vitest run tests/svg/canonical-dot-graph.test.ts
  ```
- **`done_when`:**
  1. `CanonicalDotGraph.fromBlastRadius()` sorts nodes, clusters, and edges using strict Unicode code-point ordering (`<` / `>`) so shuffling input arrays produces **byte-identical** DOT strings (`INV-1`, `M3.1`).
  2. Emits ONLY `BlastRadiusSubgraph` nodes nested inside minimal enclosing `C1`/`C2` cluster subgraphs (`cluster_*`), excluding 2-hop/disconnected elements (`INV-6`).
  3. Encodes Okabe-Ito tokens and non-color badges (`+`, `-` with strikethrough & dashed 65% opacity, `~` double border, `→` `old → new`, 1-hop muted 75%) and XML-escapes all untrusted `.c4` labels/titles/IDs (`INV-3`, `INV-4`, `M3.2`).
  4. Handles zero-delta (`0` changed nodes/edges) by emitting a valid, accessible empty-delta placeholder graph without throwing (`INV-5`, `M3.3`).

---

### `T-SVG-5`: Implement `LayoutBundleDocument` & Graphviz `json0` Screen-Coordinate Normalizer

- **`deps`:** `[T-SVG-1]`
- **`blast_radius`:**
  - `packages/svg/src/domain/layout-bundle.ts`
  - `tests/svg/layout-bundle.test.ts`
- **`oracle`:**
  ```bash
  pnpm exec vitest run tests/svg/layout-bundle.test.ts
  ```
- **`done_when`:**
  1. `BoundingBox.parseGraphvizBB()` parses `"llx,lly,urx,ury"` and throws `INVALID_JSON0_BB` on malformed, NaN, or non-positive bounds.
  2. Converts Graphviz bottom-left `pos` (`pts`) and `width`/`height` (`inches`) into deterministic, 2-decimal-rounded top-left screen coordinates (`x, y, width, height`) keyed by canonical `fqn` (`INV-5`, `AC-5`).
  3. `LayoutBundleDocument.fromGraphvizJson0()` outputs canonically FQN-sorted `nodes[]`, `clusters[]`, and `edges[]` under `schemaVersion: "1.0"`, and `serializeBundle()` produces byte-identical JSON across shuffled object orders.

---

### `T-SVG-6`: Implement `RenderPipelineSession` Pure Reducer State Machine

- **`deps`:** `[T-SVG-3, T-SVG-4, T-SVG-5]`
- **`blast_radius`:**
  - `packages/svg/src/domain/render-pipeline-session.ts`
  - `tests/svg/render-pipeline-session.test.ts`
- **`oracle`:**
  ```bash
  pnpm exec vitest run tests/svg/render-pipeline-session.test.ts
  ```
- **`done_when`:**
  1. Implements the exact state machine in [`05a-wasm-svg-layout-state.excalidraw`](../../diagrams/05a-wasm-svg-layout-state.excalidraw): `Idle -> DotEmitted -> LayoutComputed -> Sanitized -> Completed | Failed` with `Reset -> Idle`.
  2. Rejects out-of-order commands (e.g., calling `finalize()` before `sanitizeSvg()` or calling `recordRawLayout()` from `Idle`) with explicit domain errors; enforces `SvgSecuritySpecification` before entering `Sanitized`.
  3. Zero I/O or WASM imports in `packages/svg/src/domain/**` (verified by a domain-boundary unit test mirroring `tests/architecture-boundaries.test.ts`).

---

### `T-SVG-7`: Implement `WasmGraphvizAdapter` (`GraphvizLayoutEngine` Port) & `SvgDeltaRenderer`

- **`deps`:** `[T-SVG-6]`
- **`blast_radius`:**
  - `packages/svg/src/adapters/wasm-graphviz-adapter.ts`
  - `packages/svg/src/adapters/svg-delta-renderer.ts`
  - `packages/svg/src/index.ts`
  - `tests/svg/wasm-graphviz-adapter.test.ts`
- **`oracle`:**
  ```bash
  pnpm exec vitest run tests/svg/wasm-graphviz-adapter.test.ts
  ```
- **`done_when`:**
  1. `WasmGraphvizAdapter` implements `@contrapunctum/core`'s 2-method `GraphvizLayoutEngine` port (`layoutSvg`, `layoutJson`) with single-flight `Graphviz.load()` caching, sequential execution queuing (preventing Emscripten re-entrancy), and self-healing promise reset on load rejection.
  2. `WasmGraphvizAdapter.layoutSvg()` guarantees sanitized SVG output via `SvgSanitizer` so direct port consumers never receive raw unsanitized SVG (`04a` Handoff `H4`).
  3. `SvgDeltaRenderer.renderDelta()` orchestrates `RenderPipelineSession` + injected `GraphvizLayoutEngine` and returns `RenderedDeltaResult` (including `layoutBundle` when `options.includeLayoutBundle === true`).
  4. Unit tests cover concurrent single-flight loading, load failure + retry recovery, sequential queueing, and real `@hpcc-js/wasm-graphviz` execution in Node 22.

---

### `T-SVG-8`: Full `AC-3` / `AC-10` Verification Suite (`tests/svg/delta-svg.test.ts`) & Monorepo Gate

- **`deps`:** `[T-SVG-7]`
- **`blast_radius`:**
  - `tests/svg/delta-svg.test.ts`
- **`oracle`:**
  ```bash
  pnpm exec vitest run tests/svg/delta-svg.test.ts && pnpm run verify
  ```
- **`done_when`:**
  1. Implements the exact `FIX-AC3-30NODE` fixture (30-node LikeC4 model with 1 added edge `c3.gateway -> c3.cache` `"reads"`) and verifies:
     - Renders focused PR Delta SVG in `< 300ms` (warm) with zero Chromium/Playwright processes (`AC-3`).
     - Includes `c3.gateway`, `c3.cache`, 1-hop neighbors, and minimal enclosing containers; omits unrelated 2-hop/disconnected nodes (`INV-6`).
     - Emits explicit WCAG AA `>= 4.5:1` light & dark tokens, `data-cp-backdrop="true"` (no unbacked `fill="none"`), and `+`/`-`/`~`/`→` non-color badges (`M3.2`).
     - Produces byte-identical SHA-256 SVG digests across repeated runs and reversed input ordering (`M3.1`).
     - Emits valid `LayoutBundleV1` JSON with finite top-left screen coordinates and `json0` (`AC-3`, `AC-5`).
     - Handles zero-delta (`base..base`) cleanly without throwing (`M3.3`).
     - Strips all `FIX-AC10-XSS` payloads injected into `.c4` element titles/descriptions (`AC-10`, `M10.1`).
  2. `pnpm run verify` (`biome check . && tsc --noEmit && vitest run`) passes with exit code `0`.
