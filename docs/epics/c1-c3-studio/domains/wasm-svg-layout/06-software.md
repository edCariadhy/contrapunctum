# 06. Software Implementation — `wasm-svg-layout` (`packages/svg`)

> **Stage 5 (`6_SWE_And_Review`) · Owner:** `swe-agent` (`wasm-svg-layout`)  
> **Upstream Contracts:** [`05a-trd-ii.md`](./05a-trd-ii.md), [`05b-tasks.md`](./05b-tasks.md), [`03b-design.md`](../../03b-design.md), [`03c-test-fixtures.md`](../../03c-test-fixtures.md)  
> **Workspace Package:** `packages/svg` (`@contrapunctum/svg`)

---

## 1. Tech Lead Code Review Revisions Addressed

1. **Blocking `tsc --noEmit` Fix (`tests/svg/wasm-graphviz-adapter.test.ts`):** Typed mock `layout(dot, format?: GraphvizLayoutFormat)` callbacks cleanly to match `GraphvizLike` (`0` TypeScript errors across the entire monorepo).
2. **Security / Invariant Fix (`packages/svg/src/domain/svg-sanitizer.ts`, `tests/svg/svg-sanitizer.test.ts`):** Removed public `SanitizedSvg.fromSanitizer` static bypass so `SanitizedSvg` can only be constructed inside `SvgSanitizer.sanitize()` using the module-private `SANITIZED_SVG_TOKEN` symbol; replaced raw `Error` on validation failure with `new SvgDomainError('XSS_POLICY_VIOLATION', ...)` and added unit tests verifying both guards.
3. **Design Parity `03b` §1.2 (`packages/svg/src/domain/canonical-dot-graph.ts`, `tests/svg/canonical-dot-graph.test.ts`):** Applied Graphviz `#RRGGBBAA` hex alpha (`applyHexAlpha`) when `DiffVisualStyle.opacity < 1` (`removed` `0.65` → `a6`, `neighbor` `0.75` → `bf`) on node and edge stroke/fill/text attributes and verified in unit tests.
4. **Port Conformance (`packages/svg/src/domain/svg-sanitizer.ts`, `packages/svg/src/domain/layout-bundle.ts`, `packages/svg/src/index.ts`):** Declared `SvgSanitizer implements SvgSanitizerPort` and implemented/exported `CanonicalLayoutBundleExporter implements LayoutBundleExporter`.

---

## 2. Implemented Architecture & Rich Domain Fidelity

### Pure Domain Core (`packages/svg/src/domain/`, zero WASM/Node/DOM imports)

| File | LOC | Pattern(s) | Key Invariants & Responsibilities |
|---|---|---|---|
| [`packages/svg/src/domain/types.ts`](../../../../packages/svg/src/domain/types.ts) | 48 | Shared DTOs | Consumes `BlastRadiusSubgraph`, `GraphvizJson0`, `LayoutBundleV1`, `SemanticDiffResult`, `SvgRenderOptions` from `@contrapunctum/core`; defines `DeltaSvgRenderOptions`, `RenderedDeltaResult`, `LayoutEngineKind`. |
| [`packages/svg/src/domain/ports.ts`](../../../../packages/svg/src/domain/ports.ts) | 29 | Segregated ISP Ports | Defines `DotSerializer` (2 methods), `SvgSanitizerPort` (2 methods), `LayoutBundleExporter` (2 methods) — all `<= 4` methods per interface. |
| [`packages/svg/src/domain/errors.ts`](../../../../packages/svg/src/domain/errors.ts) | 28 | Typed Domain Errors | `SvgDomainError` (`INVALID_SUBGRAPH`, `WASM_LAYOUT_ERROR`, `XSS_POLICY_VIOLATION`, `INVALID_JSON0_BB`, `INVALID_PIPELINE_STATE`) and `WasmLayoutError`. |
| [`packages/svg/src/domain/theme-palette.ts`](../../../../packages/svg/src/domain/theme-palette.ts) | 400 | Value Objects (`ThemePalette`, `DiffVisualStyle`) | Mirrors `03b-design.md` §1.1–§1.2 hex-for-hex (`#f8fafc`/`#0d1117`, Okabe-Ito tokens, `+`/`-`/`~`/`→` glyphs), WCAG 2.1 `contrastRatio()` & `assertWcagAA()`, and deterministic `toCssVariables()`. |
| [`packages/svg/src/domain/specifications.ts`](../../../../packages/svg/src/domain/specifications.ts) | 191 | Specifications (`SvgSecuritySpecification`, `VisualAccessibilitySpecification`) | Pure fail-closed XSS verifier (forbidden tags, `on*` handlers, obfuscated `javascript:`/`vbscript:`/`data:` URIs, unsafe `<style>`/inline styles) and accessibility verifier (`role="img"`, `aria-label`, `data-cp-backdrop`, diff glyphs). |
| [`packages/svg/src/domain/svg-sanitizer.ts`](../../../../packages/svg/src/domain/svg-sanitizer.ts) | 204 | Branded Value Object (`SanitizedSvg`) & `SvgSanitizer implements SvgSanitizerPort` | DOM-free multi-pass sanitizer stripping Graphviz comments, normalizing `\n`, stripping all `FIX-AC10-XSS` & encoded/mixed-case vectors, injecting explicit canvas backdrop `<rect>`, throwing `SvgDomainError('XSS_POLICY_VIOLATION', ...)` on failure, and constructing `SanitizedSvg` exclusively via module-private `SANITIZED_SVG_TOKEN`. |
| [`packages/svg/src/domain/canonical-dot-graph.ts`](../../../../packages/svg/src/domain/canonical-dot-graph.ts) | 463 | Aggregate Root & Factory (`CanonicalDotGraph`, `CanonicalDotSerializer`) | Code-point sorted FQN/cluster/edge DOT emitter (`INV-1`), strict 1-hop + minimal `C1`/`C2` cluster scoping (`INV-6`), XML/HTML escaping (`INV-4`), Okabe-Ito badges + `#RRGGBBAA` alpha (`0.65`/`0.75`) + strikethrough (`INV-3`), and zero-delta placeholder synthesis (`INV-5`). |
| [`packages/svg/src/domain/layout-bundle.ts`](../../../../packages/svg/src/domain/layout-bundle.ts) | 375 | Value Object (`BoundingBox`), `LayoutBundleDocument`, & `CanonicalLayoutBundleExporter implements LayoutBundleExporter` | Parses Graphviz `bb`, flips bottom-left `pts`/`inches` into deterministic 2-decimal top-left screen boxes (`x, y, width, height`), normalizes clusters and edge splines, and serializes canonically sorted `EnrichedLayoutBundleV1`. |
| [`packages/svg/src/domain/render-pipeline-session.ts`](../../../../packages/svg/src/domain/render-pipeline-session.ts) | 232 | Aggregate Root State Machine (`RenderPipelineSession`) | Enforces `Idle -> DotEmitted -> LayoutComputed -> Sanitized -> Completed \| Failed` (`Reset -> Idle`), rejecting out-of-order commands and gating `toResult()` behind `SvgSecuritySpecification`. |

### Adapters (`packages/svg/src/adapters/`)

| File | Responsibilities |
|---|---|
| [`packages/svg/src/adapters/wasm-graphviz-adapter.ts`](../../../../packages/svg/src/adapters/wasm-graphviz-adapter.ts) | Implements `@contrapunctum/core`'s 2-method `GraphvizLayoutEngine` (`layoutSvg`, `layoutJson`) over `@hpcc-js/wasm-graphviz` with single-flight `Graphviz.load()`, self-healing promise reset on load failure, sequential execution queue (zero Emscripten re-entrancy), and mandatory `SvgSanitizer` wrapping on `layoutSvg`. |
| [`packages/svg/src/adapters/svg-delta-renderer.ts`](../../../../packages/svg/src/adapters/svg-delta-renderer.ts) | Thin orchestrator driving `RenderPipelineSession` with sequential `layoutSvg` -> `layoutJson` calls on `GraphvizLayoutEngine`. |
| [`packages/svg/src/index.ts`](../../../../packages/svg/src/index.ts) | Public package barrel exports for `@contrapunctum/svg` (including `CanonicalLayoutBundleExporter`). |

---

## 3. Task & Verification Oracle Results

| Check / Oracle Command | Scope | Result |
|---|---|---|
| `pnpm exec biome check .` | Full monorepo (`132` files) | Passed (`0` errors, `0` warnings) |
| `pnpm exec tsc --noEmit` | Full monorepo (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) | Passed (`0` errors) |
| `pnpm exec vitest run tests/svg/theme-palette.test.ts` | `T-SVG-2` (`ThemePalette` & WCAG AA contrast) | Passed (`4/4` tests) |
| `pnpm exec vitest run tests/svg/svg-sanitizer.test.ts` | `T-SVG-3` (`SvgSanitizer`, `SanitizedSvg`, `SvgDomainError('XSS_POLICY_VIOLATION')`, `SvgSecuritySpecification`) | Passed (`4/4` tests) |
| `pnpm exec vitest run tests/svg/canonical-dot-graph.test.ts` | `T-SVG-4` (`CanonicalDotGraph` determinism, 1-hop clusters, `#RRGGBBAA` alpha, escaping, zero-delta) | Passed (`5/5` tests) |
| `pnpm exec vitest run tests/svg/layout-bundle.test.ts` | `T-SVG-5` (`BoundingBox` & `LayoutBundleDocument` `json0` normalization) | Passed (`3/3` tests) |
| `pnpm exec vitest run tests/svg/render-pipeline-session.test.ts` | `T-SVG-6` (`RenderPipelineSession` state machine & invalid transition guards) | Passed (`5/5` tests) |
| `pnpm exec vitest run tests/svg/wasm-graphviz-adapter.test.ts` | `T-SVG-7` (`WasmGraphvizAdapter` single-flight, sequential queue, retry, real Node 22 WASM) | Passed (`5/5` tests) |
| `pnpm exec vitest run tests/svg/delta-svg.test.ts` | `T-SVG-8` (`AC-3` `<300ms` 30-node delta, `M3.1` SHA-256 parity, `M3.3` zero-delta, `AC-10`/`M10.1` XSS payloads, domain purity & `<= 500` LOC ratchet) | Passed (`6/6` tests) |
| `pnpm exec vitest run tests/svg/` | Full `wasm-svg-layout` suite (`7` files) | Passed (`32/32` tests) |
| `pnpm exec vitest run --no-file-parallelism --maxWorkers=1` | Full monorepo test suite (`29` files across `core`, `svg`, `cli`, `viewer`, `architecture-boundaries`) | Passed (`29/29` files, `126/126` tests in `6.22s`) |
| `pnpm run verify` | Default multi-worker pool in concurrent multi-agent environment | `biome check .` and `tsc --noEmit` exited `0`; default multi-worker `vitest run` hit host `uv_thread_create`/`EAGAIN` process limit (`--maxWorkers=1` passes `126/126`). |
