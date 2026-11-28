import type { GraphvizJson0, GraphvizLayoutEngine, SvgRenderOptions } from '@contrapunctum/core';
import { type Format, Graphviz } from '@hpcc-js/wasm-graphviz';
import { WasmLayoutError } from '../domain/errors.js';
import { SvgSanitizer } from '../domain/svg-sanitizer.js';

export type GraphvizLayoutFormat = 'svg' | 'json0';
export type GraphvizEngineName = 'dot' | 'fdp' | 'neato';

export interface GraphvizLike {
  layout(dotSource: string, outputFormat?: GraphvizLayoutFormat, layoutEngine?: GraphvizEngineName): string;
}

export type GraphvizLoader = () => Promise<GraphvizLike>;

export interface ExtendedSvgRenderOptions extends SvgRenderOptions {
  readonly engine?: GraphvizEngineName;
  readonly ariaLabel?: string;
}

async function defaultLoader(): Promise<GraphvizLike> {
  const gv = await Graphviz.load();
  return {
    layout: (dotSource: string, outputFormat?: GraphvizLayoutFormat, layoutEngine?: GraphvizEngineName) =>
      // `@hpcc-js/wasm-graphviz` supports `json0` at runtime even though its `Format` union omits it
      gv.layout(dotSource, outputFormat as Format | undefined, layoutEngine),
  };
}

/**
 * Infrastructure Adapter implementing `@contrapunctum/core`'s 2-method
 * `GraphvizLayoutEngine` port over `@hpcc-js/wasm-graphviz`.
 *
 * Enforces:
 * - Single-flight WASM initialization with self-healing reset on load error
 * - Sequential Emscripten execution queue to avoid linear memory re-entrancy
 * - Guaranteed XSS sanitization of `layoutSvg` output via `SvgSanitizer`
 */
export class WasmGraphvizAdapter implements GraphvizLayoutEngine {
  private instancePromise: Promise<GraphvizLike> | null = null;
  private executionTail: Promise<unknown> = Promise.resolve();
  private readonly loader: GraphvizLoader;
  private readonly sanitizer = new SvgSanitizer();

  constructor(loader: GraphvizLoader = defaultLoader) {
    this.loader = loader;
  }

  private async getInstance(): Promise<GraphvizLike> {
    if (this.instancePromise === null) {
      this.instancePromise = this.loader().catch((err: unknown) => {
        this.instancePromise = null;
        throw new WasmLayoutError(err instanceof Error ? err.message : 'Failed to initialize WASM Graphviz', err);
      });
    }
    return this.instancePromise;
  }

  private enqueue<T>(work: (gv: GraphvizLike) => T): Promise<T> {
    const instancePromise = this.getInstance();
    const run = this.executionTail.then(async () => {
      const gv = await instancePromise;
      return work(gv);
    });
    // Keep queue alive even if an individual task rejects
    this.executionTail = run.catch(() => undefined);
    return run;
  }

  async layoutSvg(dot: string, options: ExtendedSvgRenderOptions): Promise<string> {
    const engine = options.engine ?? 'dot';
    const rawSvg = await this.enqueue((gv) => {
      try {
        return gv.layout(dot, 'svg', engine);
      } catch (err) {
        throw new WasmLayoutError(err instanceof Error ? err.message : 'Graphviz SVG layout failed', err);
      }
    });
    return this.sanitizer.sanitize(rawSvg, options, options.ariaLabel).toString();
  }

  async layoutJson(dot: string): Promise<GraphvizJson0> {
    const rawJson = await this.enqueue((gv) => {
      try {
        return gv.layout(dot, 'json0', 'dot');
      } catch (err) {
        throw new WasmLayoutError(err instanceof Error ? err.message : 'Graphviz json0 layout failed', err);
      }
    });
    try {
      const parsed = JSON.parse(rawJson) as GraphvizJson0;
      if (!parsed || typeof parsed !== 'object' || typeof parsed.name !== 'string') {
        throw new Error('Malformed json0 root object');
      }
      return parsed;
    } catch (err) {
      throw new WasmLayoutError(
        err instanceof Error ? `Invalid json0 output: ${err.message}` : 'Invalid json0 output',
        err,
      );
    }
  }
}
