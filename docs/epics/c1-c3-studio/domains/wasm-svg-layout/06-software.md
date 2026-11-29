# 06. Software Implementation — `wasm-svg-layout` (`packages/svg`)

> **Stage 5 (`6_SWE_And_Review`) · Owner:** `swe-agent` (`wasm-svg-layout`)  
> **Upstream Contracts:** [`05a-trd-ii.md`](./05a-trd-ii.md), [`05b-tasks.md`](./05b-tasks.md), [`03b-design.md`](../../03b-design.md), [`03c-test-fixtures.md`](../../03c-test-fixtures.md)  
> **Workspace Package:** `packages/svg` (`@contrapunctum/svg`)

---

## 1. Implemented Architecture & Rich Domain Fidelity

### Pure Domain Core (`packages/svg/src/domain/`, zero WASM/Node/DOM imports)

| File | LOC | Pattern(s) | Key Invariants & Responsibilities |
|---|---|---|---|
| [`packages/svg/src/domain/types.ts`](../../../../packages/svg/src/domain/types.ts) | 48 | Shared DTOs | Consumes `BlastRadiusSubgraph`, `GraphvizJson0`, `LayoutBundleV1`, `SemanticDiffResult`, `SvgRenderOptions` from `@contrapunctum/core`; defines `DeltaSvgRenderOptions`, `RenderedDeltaResult`, `LayoutEngineKind`. |
| [`packages/svg/src/domain/ports.ts`](../../../../packages/svg/src/domain/ports.ts) | 29 | Segregated ISP Ports | Defines `DotSerializer` (2 methods), `SvgSanitizerPort` (2 methods), `LayoutBundleExporter` (2 methods) — all `<= 4` methods per interface. |
| [`packages/svg/src/domain/errors.ts`](../../../../packages/svg/src/domain/errors.ts) | 28 | Typed Domain Errors | `SvgDomainError` (`INVALID_SUBGRAPH`, `WASM_LAYOUT_ERROR`, `XSS_POLICY_VIOLATION`, `INVALID_JSON0_BB`, `INVALID_PIPELINE_STATE`) and `WasmLayoutError`. |
| [`packages/svg/src/domain/theme-palette.ts`](../../../../packages/svg/src/domain/theme-palette.ts) | 400 | Value Objects (`ThemePalette`, `DiffVisualStyle`) | Mirrors `03b-design.md` §1.1–§1.2 hex-for-hex (`#f8fafc`/`#0d1117`, Okabe-Ito tokens, `+`/`-`/`~`/`→` glyphs), WCAG 2.1 `contrastRatio()` & `assertWcagAA()`, and deterministic `toCssVariables()`. |
| [`packages/svg/src/domain/specifications.ts`](../../../../packages/svg/src/domain/specifications.ts) | 191 | Specifications (`SvgSecuritySpecification`, `VisualAccessibilitySpecification`) | Pure fail-closed XSS verifier (forbidden tags, `on*` handlers, obfuscated `javascript:`/`vbscript:`/`data:` URIs, unsafe `<style>`/inline styles) and accessibility verifier (`role="img"`, `aria-label`, `data-cp-backdrop`, diff glyphs). |
| [`packages/svg/src/domain/svg-sanitizer.ts`](../../../../packages/svg/src/domain/svg-sanitizer.ts) | 201 | Branded Value Object (`SanitizedSvg`) & `SvgSanitizer` | DOM-free multi-pass sanitizer stripping Graphviz comments, normalizing `\n`, stripping all `FIX-AC10-XSS` & encoded/mixed-case vectors, injecting explicit canvas backdrop `<rect>`, and guarding `SanitizedSvg` construction via private module Symbol. |
| [`packages/svg/src/domain/canonical-dot-graph.ts`](../../../../packages/svg/src/domain/canonical-dot-graph.ts) | 441 | Aggregate Root & Factory (`CanonicalDotGraph`, `CanonicalDotSerializer`) | Code-point sorted FQN/cluster/edge DOT emitter (`INV-1`), strict 1-hop + minimal `C1`/`C2` cluster scoping (`INV-6`), XML/HTML escaping (`INV-4`), Okabe-Ito badges + strikethrough (`INV-3`), and zero-delta placeholder synthesis (`INV-5`). |
| [`packages/svg/src/domain/layout-bundle.ts`](../../../../packages/svg/src/domain/layout-bundle.ts) | 365 | Value Object (`BoundingBox`) & `LayoutBundleDocument` | Parses Graphviz `bb`, flips bottom-left `pts`/`inches` into deterministic 2-decimal top-left screen boxes (`x, y, width, height`), normalizes clusters and edge splines, and serializes canonically sorted `EnrichedLayoutBundleV1`. |
| [`packages/svg/src/domain/render-pipeline-session.ts`](../../../../packages/svg/src/domain/render-pipeline-session.ts) | 232 | Aggregate Root State Machine (`RenderPipelineSession`) | Enforces `Idle -> DotEmitted -> LayoutComputed -> Sanitized -> Completed \| Failed` (`Reset -> Idle`), rejecting out-of-order commands and gating `toResult()` behind `SvgSecuritySpecification`. |

### Adapters (`packages/svg/src/adapters/`)

| File | Responsibilities |
|---|---|
| [`packages/svg/src/adapters/wasm-graphviz-adapter.ts`](../../../../packages/svg/src/adapters/wasm-graphviz-adapter.ts) | Implements `@contrapunctum/core`'s 2-method `GraphvizLayoutEngine` (`layoutSvg`, `layoutJson`) over `@hpcc-js/wasm-graphviz` with single-flight `Graphviz.load()`, self-healing promise reset on load failure, sequential execution queue (zero Emscripten re-entrancy), and mandatory `SvgSanitizer` wrapping on `layoutSvg`. |
| [`packages/svg/src/adapters/svg-delta-renderer.ts`](../../../../packages/svg/src/adapters/svg-delta-renderer.ts) | Thin orchestrator driving `RenderPipelineSession` with sequential `layoutSvg` -> `layoutJson` calls on `GraphvizLayoutEngine`. |
| [`packages/svg/src/index.ts`](../../../../packages/svg/src/index.ts) | Public package barrel exports for `@contrapunctum/svg`. |

---

## 2. Task & Verification Oracle Results

All domain tasks (`T-SVG-1` through `T-SVG-8`) were implemented TDD Red-Green-Refactor within the declared `wasm-svg-layout` blast radius:

| Check / Oracle Command | Scope | Result |
|---|---|---|
| `pnpm exec biome check packages/svg tests/svg` | 21 files in `packages/svg` and `tests/svg` | Passed (`0` errors, `0` warnings) |
| `pnpm exec tsc --noEmit` (filtered to `packages/svg/**`, `tests/svg/**`) | TypeScript `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` | `0` errors in `packages/svg/**` and `tests/svg/**` *(repo-wide `tsc --noEmit` currently fails on sibling `packages/core/src/drift/glob.ts` missing `picomatch/posix.js` declaration)* |
| `pnpm exec vitest run tests/svg/theme-palette.test.ts` | `T-SVG-2` (`ThemePalette` & WCAG AA contrast) | Passed (`4/4` tests) |
| `pnpm exec vitest run tests/svg/svg-sanitizer.test.ts` | `T-SVG-3` (`SvgSanitizer`, `SanitizedSvg`, `SvgSecuritySpecification`) | Passed (`4/4` tests) |
| `pnpm exec vitest run tests/svg/canonical-dot-graph.test.ts` | `T-SVG-4` (`CanonicalDotGraph` determinism, 1-hop clusters, escaping, zero-delta) | Passed (`4/4` tests) |
| `pnpm exec vitest run tests/svg/layout-bundle.test.ts` | `T-SVG-5` (`BoundingBox` & `LayoutBundleDocument` `json0` normalization) | Passed (`3/3` tests) |
| `pnpm exec vitest run tests/svg/render-pipeline-session.test.ts` | `T-SVG-6` (`RenderPipelineSession` state machine & invalid transition guards) | Passed (`5/5` tests) |
| `pnpm exec vitest run tests/svg/wasm-graphviz-adapter.test.ts` | `T-SVG-7` (`WasmGraphvizAdapter` single-flight, sequential queue, retry, real Node 22 WASM) | Passed (`5/5` tests) |
| `pnpm exec vitest run tests/svg/delta-svg.test.ts` | `T-SVG-8` (`AC-3` `<300ms` 30-node delta, `M3.1` SHA-256 parity, `M3.3` zero-delta, `AC-10`/`M10.1` XSS payloads, domain purity & `<= 500` LOC ratchet) | Passed (`6/6` tests) |
| `pnpm exec vitest run tests/svg/` | Full `wasm-svg-layout` suite (7 files) | Passed (`31/31` tests in `477ms`) |
| `pnpm run verify` | Whole-monorepo gate | Exited `1` due to concurrent sibling domain work (`packages/core/src/drift/glob.ts` TS7016 and in-progress `packages/viewer` / `tests/viewer` Biome errors); zero failures in `packages/svg` or `tests/svg`. |
