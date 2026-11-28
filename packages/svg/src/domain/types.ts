import type {
  BlastRadiusSubgraph,
  GraphvizJson0,
  LayoutBundleV1,
  SemanticDiffResult,
  SvgRenderOptions,
} from '@contrapunctum/core';
import type {
  EnrichedLayoutBundleV1,
  LayoutEdgePath,
  LayoutNodeBox,
  NormalizedLayoutView,
} from './layout-bundle.js';
import type { SanitizerViolation } from './specifications.js';
import type { ThemeMode, VisualDiffStatus } from './theme-palette.js';

export type {
  BlastRadiusSubgraph,
  EnrichedLayoutBundleV1,
  GraphvizJson0,
  LayoutBundleV1,
  LayoutEdgePath,
  LayoutNodeBox,
  NormalizedLayoutView,
  SanitizerViolation,
  SemanticDiffResult,
  SvgRenderOptions,
  ThemeMode,
  VisualDiffStatus,
};

export type { RenderErrorCode } from './errors.js';

export type LayoutEngineKind = 'dot' | 'fdp' | 'neato';

export interface DeltaSvgRenderOptions extends SvgRenderOptions {
  readonly theme: ThemeMode;
  readonly includeBadges?: boolean;
  readonly engine?: LayoutEngineKind;
  readonly includeLayoutBundle?: boolean;
  readonly viewId?: string;
  readonly title?: string;
  readonly baseSha?: string;
  readonly headSha?: string;
}

export interface RenderedDeltaResult {
  readonly sanitizedSvg: string;
  readonly layoutJson0: GraphvizJson0;
  readonly layoutBundle?: EnrichedLayoutBundleV1;
  readonly isZeroDelta: boolean;
  readonly canonicalNodeOrder: readonly string[];
}
