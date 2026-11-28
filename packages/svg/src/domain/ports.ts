import type {
  ArchSnapshot,
  BlastRadiusSubgraph,
  SemanticDiffResult,
  SvgRenderOptions,
} from '@contrapunctum/core';
import type { BundleBuildInput, EnrichedLayoutBundleV1 } from './layout-bundle.js';
import type { SanitizerViolation } from './specifications.js';
import type { SanitizedSvg } from './svg-sanitizer.js';
import type { VisualDiffStatus } from './theme-palette.js';

export interface CanonicalDotDocument {
  readonly dot: string;
  readonly canonicalNodeOrder: readonly string[];
  readonly isZeroDelta: boolean;
  readonly nodeStatuses: ReadonlyMap<string, VisualDiffStatus>;
  readonly nodeParents: ReadonlyMap<string, string | null>;
  readonly edgeStatuses: ReadonlyMap<string, VisualDiffStatus>;
}

export interface DotSerializer {
  serializeDelta(subgraph: BlastRadiusSubgraph, options: SvgRenderOptions): CanonicalDotDocument;
  serializeFullView(
    snapshot: ArchSnapshot,
    diff: SemanticDiffResult,
    options: SvgRenderOptions,
  ): CanonicalDotDocument;
}

export interface SvgSanitizerPort {
  sanitize(rawSvg: string, options: SvgRenderOptions, ariaLabel?: string): SanitizedSvg;
  verify(svg: string): readonly SanitizerViolation[];
}

export interface LayoutBundleExporter {
  buildBundle(input: BundleBuildInput): EnrichedLayoutBundleV1;
  serializeBundle(bundle: EnrichedLayoutBundleV1): string;
}
