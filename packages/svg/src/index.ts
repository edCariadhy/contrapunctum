export { SvgDeltaRenderer } from './adapters/svg-delta-renderer.js';
export {
  type ExtendedSvgRenderOptions,
  type GraphvizEngineName,
  type GraphvizLayoutFormat,
  type GraphvizLike,
  type GraphvizLoader,
  WasmGraphvizAdapter,
} from './adapters/wasm-graphviz-adapter.js';
export { CanonicalDotGraph, CanonicalDotSerializer } from './domain/canonical-dot-graph.js';
export { SvgDomainError, WasmLayoutError } from './domain/errors.js';
export {
  BoundingBox,
  type BundleBuildInput,
  CanonicalLayoutBundleExporter,
  type GraphvizJson0Edge,
  type GraphvizJson0Object,
  LayoutBundleDocument,
} from './domain/layout-bundle.js';
export type {
  CanonicalDotDocument,
  DotSerializer,
  LayoutBundleExporter,
  SvgSanitizerPort,
} from './domain/ports.js';
export {
  type BundleMeta,
  type PipelinePhase,
  RenderPipelineSession,
} from './domain/render-pipeline-session.js';
export {
  type Specification,
  SvgSecuritySpecification,
  VisualAccessibilitySpecification,
} from './domain/specifications.js';
export {
  escapeXml,
  type SanitizeOptions,
  SanitizedSvg,
  stripControlChars,
  SvgSanitizer,
} from './domain/svg-sanitizer.js';
export {
  type DiffStrokeStyle,
  DiffVisualStyle,
  type DiffVisualStyleInit,
  ThemePalette,
  type ThemePaletteInit,
  type ThemePaletteOverrides,
} from './domain/theme-palette.js';
export type {
  DeltaSvgRenderOptions,
  EnrichedLayoutBundleV1,
  LayoutEdgePath,
  LayoutEngineKind,
  LayoutNodeBox,
  NormalizedLayoutView,
  RenderedDeltaResult,
  RenderErrorCode,
  SanitizerViolation,
  ThemeMode,
  VisualDiffStatus,
} from './domain/types.js';
