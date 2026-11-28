import type { BlastRadiusSubgraph, GraphvizJson0 } from '@contrapunctum/core';
import { CanonicalDotGraph } from './canonical-dot-graph.js';
import { type RenderErrorCode, SvgDomainError } from './errors.js';
import { BoundingBox, type EnrichedLayoutBundleV1, LayoutBundleDocument } from './layout-bundle.js';
import type { CanonicalDotDocument, SvgSanitizerPort } from './ports.js';
import { SvgSecuritySpecification } from './specifications.js';
import type { SanitizedSvg } from './svg-sanitizer.js';
import { ThemePalette } from './theme-palette.js';
import type { DeltaSvgRenderOptions, RenderedDeltaResult } from './types.js';

export type PipelinePhase =
  | 'Idle'
  | 'DotEmitted'
  | 'LayoutComputed'
  | 'Sanitized'
  | 'Completed'
  | 'Failed';

export interface BundleMeta {
  readonly viewId?: string;
  readonly baseSha: string;
  readonly headSha: string;
}

type PipelineState =
  | { readonly phase: 'Idle' }
  | {
      readonly phase: 'DotEmitted';
      readonly doc: CanonicalDotDocument;
      readonly options: DeltaSvgRenderOptions;
    }
  | {
      readonly phase: 'LayoutComputed';
      readonly doc: CanonicalDotDocument;
      readonly rawSvg: string;
      readonly rawJson0: GraphvizJson0;
      readonly options: DeltaSvgRenderOptions;
    }
  | {
      readonly phase: 'Sanitized';
      readonly doc: CanonicalDotDocument;
      readonly sanitizedSvg: SanitizedSvg;
      readonly rawJson0: GraphvizJson0;
      readonly options: DeltaSvgRenderOptions;
    }
  | {
      readonly phase: 'Completed';
      readonly result: RenderedDeltaResult;
    }
  | {
      readonly phase: 'Failed';
      readonly code: RenderErrorCode;
      readonly message: string;
      readonly failedAtPhase: PipelinePhase;
    };

/**
 * Pure Aggregate Root governing the `wasm-svg-layout` rendering state machine:
 * `Idle -> DotEmitted -> LayoutComputed -> Sanitized -> Completed | Failed` with `Reset -> Idle`.
 * Guarantees no caller can extract `RenderedDeltaResult` without passing `SvgSecuritySpecification`.
 */
export class RenderPipelineSession {
  private readonly state: PipelineState;
  private readonly securitySpec = new SvgSecuritySpecification();

  private constructor(state: PipelineState) {
    this.state = state;
  }

  static create(): RenderPipelineSession {
    return new RenderPipelineSession({ phase: 'Idle' });
  }

  get phase(): PipelinePhase {
    return this.state.phase;
  }

  get dot(): string {
    if (this.state.phase !== 'DotEmitted' && this.state.phase !== 'LayoutComputed') {
      throw new SvgDomainError(
        'INVALID_PIPELINE_STATE',
        `DOT source is unavailable in phase "${this.state.phase}"`,
      );
    }
    return this.state.doc.dot;
  }

  get failure(): { readonly code: RenderErrorCode; readonly message: string; readonly failedAtPhase: PipelinePhase } | null {
    if (this.state.phase !== 'Failed') {
      return null;
    }
    return {
      code: this.state.code,
      message: this.state.message,
      failedAtPhase: this.state.failedAtPhase,
    };
  }

  emitDot(
    subgraph: BlastRadiusSubgraph,
    options: DeltaSvgRenderOptions,
    renameMap?: ReadonlyMap<string, string>,
  ): RenderPipelineSession {
    if (this.state.phase !== 'Idle') {
      throw new SvgDomainError(
        'INVALID_PIPELINE_STATE',
        `Cannot emitDot() from phase "${this.state.phase}"`,
      );
    }
    const palette = ThemePalette.forMode(options.theme);
    const graph = CanonicalDotGraph.fromBlastRadius(subgraph, palette, options, renameMap);
    return new RenderPipelineSession({
      phase: 'DotEmitted',
      doc: graph.toDocument(),
      options,
    });
  }

  recordRawLayout(rawSvg: string, rawJson0: GraphvizJson0): RenderPipelineSession {
    if (this.state.phase !== 'DotEmitted') {
      throw new SvgDomainError(
        'INVALID_PIPELINE_STATE',
        `Cannot recordRawLayout() from phase "${this.state.phase}"`,
      );
    }
    if (!/<svg\b/i.test(rawSvg)) {
      throw new SvgDomainError('WASM_LAYOUT_ERROR', 'Raw layout output does not contain an <svg> root element');
    }
    if (!rawJson0.bb) {
      throw new SvgDomainError('INVALID_JSON0_BB', 'Raw json0 output is missing root "bb"');
    }
    BoundingBox.parseGraphvizBB(rawJson0.bb);

    return new RenderPipelineSession({
      phase: 'LayoutComputed',
      doc: this.state.doc,
      rawSvg,
      rawJson0,
      options: this.state.options,
    });
  }

  sanitizeSvg(sanitizer: SvgSanitizerPort): RenderPipelineSession {
    if (this.state.phase !== 'LayoutComputed') {
      throw new SvgDomainError(
        'INVALID_PIPELINE_STATE',
        `Cannot sanitizeSvg() from phase "${this.state.phase}"`,
      );
    }
    const ariaLabel = this.state.options.title ?? 'PR Architecture Delta';
    const sanitized = sanitizer.sanitize(this.state.rawSvg, this.state.options, ariaLabel);
    const svgText = sanitized.toString();
    const violations = this.securitySpec.explain(svgText);
    if (violations.length > 0) {
      return new RenderPipelineSession({
        phase: 'Failed',
        code: 'XSS_POLICY_VIOLATION',
        message: violations.map((v) => `${v.rule}:${v.snippet}`).join('; '),
        failedAtPhase: 'LayoutComputed',
      });
    }

    return new RenderPipelineSession({
      phase: 'Sanitized',
      doc: this.state.doc,
      sanitizedSvg: sanitized,
      rawJson0: this.state.rawJson0,
      options: this.state.options,
    });
  }

  buildBundle(meta: BundleMeta): RenderPipelineSession {
    if (this.state.phase !== 'Sanitized') {
      throw new SvgDomainError(
        'INVALID_PIPELINE_STATE',
        `Cannot buildBundle() from phase "${this.state.phase}"`,
      );
    }
    const bundleDoc = LayoutBundleDocument.fromGraphvizJson0({
      viewId: meta.viewId ?? this.state.options.viewId ?? 'pr-delta',
      theme: this.state.options.theme,
      baseSha: meta.baseSha,
      headSha: meta.headSha,
      json0: this.state.rawJson0,
      nodeStatuses: this.state.doc.nodeStatuses,
      nodeParents: this.state.doc.nodeParents,
      edgeStatuses: this.state.doc.edgeStatuses,
    });
    const layoutBundle: EnrichedLayoutBundleV1 = bundleDoc.toBundle();
    return new RenderPipelineSession({
      phase: 'Completed',
      result: {
        sanitizedSvg: this.state.sanitizedSvg.toString(),
        layoutJson0: this.state.rawJson0,
        layoutBundle,
        isZeroDelta: this.state.doc.isZeroDelta,
        canonicalNodeOrder: this.state.doc.canonicalNodeOrder,
      },
    });
  }

  finalize(): RenderPipelineSession {
    if (this.state.phase !== 'Sanitized') {
      throw new SvgDomainError(
        'INVALID_PIPELINE_STATE',
        `Cannot finalize() from phase "${this.state.phase}"`,
      );
    }
    return new RenderPipelineSession({
      phase: 'Completed',
      result: {
        sanitizedSvg: this.state.sanitizedSvg.toString(),
        layoutJson0: this.state.rawJson0,
        isZeroDelta: this.state.doc.isZeroDelta,
        canonicalNodeOrder: this.state.doc.canonicalNodeOrder,
      },
    });
  }

  recordFailure(code: RenderErrorCode, message: string): RenderPipelineSession {
    if (
      this.state.phase !== 'DotEmitted' &&
      this.state.phase !== 'LayoutComputed' &&
      this.state.phase !== 'Sanitized'
    ) {
      throw new SvgDomainError(
        'INVALID_PIPELINE_STATE',
        `Cannot recordFailure() from phase "${this.state.phase}"`,
      );
    }
    return new RenderPipelineSession({
      phase: 'Failed',
      code,
      message,
      failedAtPhase: this.state.phase,
    });
  }

  reset(): RenderPipelineSession {
    if (this.state.phase !== 'Failed' && this.state.phase !== 'Completed') {
      throw new SvgDomainError(
        'INVALID_PIPELINE_STATE',
        `Cannot reset() from phase "${this.state.phase}"`,
      );
    }
    return RenderPipelineSession.create();
  }

  toResult(): RenderedDeltaResult {
    if (this.state.phase !== 'Completed') {
      throw new SvgDomainError(
        'INVALID_PIPELINE_STATE',
        `Cannot extract RenderedDeltaResult from phase "${this.state.phase}"`,
      );
    }
    return this.state.result;
  }
}
