import type { BlastRadiusSubgraph, GraphvizLayoutEngine } from '@contrapunctum/core';
import { RenderPipelineSession } from '../domain/render-pipeline-session.js';
import { SvgSanitizer } from '../domain/svg-sanitizer.js';
import type { DeltaSvgRenderOptions, RenderedDeltaResult } from '../domain/types.js';
import { WasmGraphvizAdapter } from './wasm-graphviz-adapter.js';

/**
 * Thin application service orchestrating pure `RenderPipelineSession` with an
 * injected `GraphvizLayoutEngine`. Invokes `layoutSvg` and `layoutJson` sequentially
 * to avoid Emscripten linear-memory re-entrancy.
 */
export class SvgDeltaRenderer {
  private readonly engine: GraphvizLayoutEngine;
  private readonly sanitizer = new SvgSanitizer();

  constructor(engine: GraphvizLayoutEngine = new WasmGraphvizAdapter()) {
    this.engine = engine;
  }

  async renderDelta(
    subgraph: BlastRadiusSubgraph,
    options: DeltaSvgRenderOptions,
    renameMap?: ReadonlyMap<string, string>,
  ): Promise<RenderedDeltaResult> {
    let session = RenderPipelineSession.create().emitDot(subgraph, options, renameMap);

    // Sequential calls on the single WASM Emscripten heap prevent re-entrancy
    const rawSvg = await this.engine.layoutSvg(session.dot, options);
    const rawJson0 = await this.engine.layoutJson(session.dot);

    session = session.recordRawLayout(rawSvg, rawJson0);
    session = session.sanitizeSvg(this.sanitizer);

    if (options.includeLayoutBundle) {
      session = session.buildBundle({
        viewId: options.viewId ?? 'pr-delta',
        baseSha: options.baseSha ?? 'base',
        headSha: options.headSha ?? 'head',
      });
    } else {
      session = session.finalize();
    }

    return session.toResult();
  }
}
