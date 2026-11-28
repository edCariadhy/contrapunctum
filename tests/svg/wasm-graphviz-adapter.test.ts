import { describe, expect, it, vi } from 'vitest';
import type {
  GraphvizLayoutFormat,
  GraphvizLike,
  GraphvizLoader,
} from '../../packages/svg/src/adapters/wasm-graphviz-adapter.js';
import { WasmGraphvizAdapter } from '../../packages/svg/src/adapters/wasm-graphviz-adapter.js';

describe('WasmGraphvizAdapter', () => {
  it('shares a single-flight Graphviz.load() promise across concurrent calls', async () => {
    let resolveLoad!: (gv: GraphvizLike) => void;
    const loader = vi.fn<GraphvizLoader>(
      () =>
        new Promise<GraphvizLike>((resolve) => {
          resolveLoad = resolve;
        }),
    );

    const adapter = new WasmGraphvizAdapter(loader);
    const p1 = adapter.layoutSvg('digraph { a -> b }', { theme: 'light' });
    const p2 = adapter.layoutJson('digraph { a -> b }');

    expect(loader).toHaveBeenCalledTimes(1);

    resolveLoad({
      layout: (dot: string, format?: GraphvizLayoutFormat) => {
        if (format === 'svg') {
          return '<svg xmlns="http://www.w3.org/2000/svg"><g><text x="0" y="0">[+] A</text></g></svg>';
        }
        return JSON.stringify({ name: 'g', bb: '0,0,100,50', objects: [], edges: [], dot });
      },
    });

    const [svg, json] = await Promise.all([p1, p2]);
    expect(svg).toContain('<svg');
    expect(svg).toContain('data-cp-backdrop="true"');
    expect(json.name).toBe('g');
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('queues calls sequentially to prevent WASM Emscripten re-entrancy', async () => {
    const activeCalls: string[] = [];
    const sequence: string[] = [];

    const loader: GraphvizLoader = async () => ({
      layout: (_dot: string, format?: GraphvizLayoutFormat) => {
        const fmt = format ?? 'svg';
        activeCalls.push(fmt);
        expect(activeCalls).toHaveLength(1);
        sequence.push(`start:${fmt}`);
        const res =
          fmt === 'svg'
            ? '<svg xmlns="http://www.w3.org/2000/svg"><text>[+] A</text></svg>'
            : JSON.stringify({ name: 'g', bb: '0,0,100,50' });
        sequence.push(`end:${fmt}`);
        activeCalls.pop();
        return res;
      },
    });

    const adapter = new WasmGraphvizAdapter(loader);
    await Promise.all([adapter.layoutSvg('digraph {}', { theme: 'dark' }), adapter.layoutJson('digraph {}')]);

    expect(sequence).toEqual(['start:svg', 'end:svg', 'start:json0', 'end:json0']);
  });

  it('resets instancePromise on load failure so subsequent calls recover cleanly', async () => {
    let attempt = 0;
    const loader: GraphvizLoader = async () => {
      attempt += 1;
      if (attempt === 1) {
        throw new Error('transient WASM fetch error');
      }
      return {
        layout: () => JSON.stringify({ name: 'recovered', bb: '0,0,100,50' }),
      };
    };

    const adapter = new WasmGraphvizAdapter(loader);
    await expect(adapter.layoutJson('digraph {}')).rejects.toThrow(/WASM_LAYOUT_ERROR/);

    const recovered = await adapter.layoutJson('digraph {}');
    expect(recovered.name).toBe('recovered');
    expect(attempt).toBe(2);
  });

  it('guarantees sanitized SVG output via GraphvizLayoutEngine.layoutSvg', async () => {
    const loader: GraphvizLoader = async () => ({
      layout: () =>
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><text OnClIcK="pwn()">[+] Safe</text></svg>',
    });

    const adapter = new WasmGraphvizAdapter(loader);
    const svg = await adapter.layoutSvg('digraph {}', { theme: 'light' });
    expect(svg).not.toMatch(/<script/i);
    expect(svg).not.toMatch(/onclick/i);
    expect(svg).toContain('data-cp-backdrop="true"');
  });

  it('executes real @hpcc-js/wasm-graphviz layout in Node 22 with zero subprocesses', async () => {
    const adapter = new WasmGraphvizAdapter();
    const dot = 'digraph pr_delta { "c3.gateway" -> "c3.cache" [label="+ reads"]; }';
    const svg = await adapter.layoutSvg(dot, { theme: 'light' });
    const json0 = await adapter.layoutJson(dot);

    expect(svg).toContain('<svg');
    expect(svg).toContain('c3.gateway');
    expect(svg).toContain('c3.cache');
    expect(svg).toContain('data-cp-backdrop="true"');
    expect(json0.bb).toBeTruthy();
    expect(json0.objects?.length).toBeGreaterThanOrEqual(2);
  });
});
