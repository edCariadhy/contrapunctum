import { describe, expect, it } from 'vitest';
import { runWorkerRequest } from '../../packages/viewer/src/adapters/compile.worker.js';
import { LayoutBundleAdapter } from '../../packages/viewer/src/adapters/layout-bundle-adapter.js';
import { parseStudioRoute } from '../../packages/viewer/src/adapters/route-parser.js';
import { WorkerPipelineAdapter } from '../../packages/viewer/src/adapters/worker-pipeline-adapter.js';
import type { WorkerEvent } from '../../packages/viewer/src/domain/ports.js';
import { StudioSessionAggregate } from '../../packages/viewer/src/domain/studio-session.js';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function encodeB64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

describe('AC-4 Web Worker Dual-Ref Compilation, Warm Cache & Bundle Hydration (T6 / FIX-AC4-PR42)', () => {
  it('parses GitHub PR, Compare, and Local Offline routes safely', () => {
    expect(parseStudioRoute('/gh/acme/widget/pull/42')).toEqual({
      kind: 'github-pr',
      owner: 'acme',
      repo: 'widget',
      pullNumber: 42,
    });
    expect(parseStudioRoute('/gh/acme/widget/compare/main...feat%2Fauth')).toEqual({
      kind: 'github-compare',
      owner: 'acme',
      repo: 'widget',
      baseRef: 'main',
      headRef: 'feat/auth',
    });
    expect(parseStudioRoute('/local/main...HEAD', 'http://127.0.0.1:4173')).toEqual({
      kind: 'local-offline',
      baseRef: 'main',
      headRef: 'HEAD',
      apiBaseUrl: 'http://127.0.0.1:4173',
    });
    expect(parseStudioRoute('/gh/../etc/pull/1')).toBeNull();
  });

  it('compiles base & head models via mocked GitHub API within origin boundary and hits warm cache in <1s (AC-4)', async () => {
    const requestedUrls: string[] = [];
    const baseC4 = 'model {\n  sys = system "Sys" {\n    api = container "API"\n  }\n}\n';
    const headC4 = 'model {\n  sys = system "Sys" {\n    api = container "API v2"\n  }\n}\n';

    const mockFetch = async (input: string | URL): Promise<Response> => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.endsWith('/pulls/42')) {
        return jsonResponse({ base: { sha: 'base_sha' }, head: { sha: 'head_sha' } });
      }
      if (url.includes('/pulls/42/files')) {
        return jsonResponse([{ filename: 'arch/model.c4', status: 'modified', patch: '@@ -1,3 +1,3 @@' }]);
      }
      if (url.includes('/git/trees/base_sha')) {
        return jsonResponse({ tree: [{ path: 'arch/model.c4', type: 'blob', sha: 'blob_base' }] });
      }
      if (url.includes('/git/trees/head_sha')) {
        return jsonResponse({ tree: [{ path: 'arch/model.c4', type: 'blob', sha: 'blob_head' }] });
      }
      if (url.endsWith('/git/blobs/blob_base')) {
        return jsonResponse({ encoding: 'base64', content: encodeB64(baseC4) });
      }
      if (url.endsWith('/git/blobs/blob_head')) {
        return jsonResponse({ encoding: 'base64', content: encodeB64(headC4) });
      }
      return jsonResponse({ message: 'not found' }, 404);
    };

    const cache = new LayoutBundleAdapter({ fetchFn: mockFetch });
    const events: WorkerEvent[] = [];
    await runWorkerRequest(
      {
        requestId: 1,
        kind: 'compile-compare',
        target: { kind: 'github-pr', owner: 'acme', repo: 'widget', pullNumber: 42 },
        pat: null,
      },
      (ev) => events.push(ev),
      { fetchFn: mockFetch, cache },
    );

    expect(events.map((e) => e.phase)).toEqual(['fetching', 'parsing', 'diffing', 'layout', 'ready']);
    for (const url of requestedUrls) {
      expect(new URL(url).origin).toBe('https://api.github.com');
    }

    // Warm reload hits (acme/widget, base_sha, head_sha) cache without blob refetch
    const callsBeforeWarm = requestedUrls.length;
    const warmStart = performance.now();
    const warmEvents: WorkerEvent[] = [];
    await runWorkerRequest(
      {
        requestId: 2,
        kind: 'compile-compare',
        target: { kind: 'github-pr', owner: 'acme', repo: 'widget', pullNumber: 42 },
        pat: null,
      },
      (ev) => warmEvents.push(ev),
      { fetchFn: mockFetch, cache },
    );
    const warmElapsedMs = performance.now() - warmStart;
    expect(warmElapsedMs).toBeLessThan(1000);
    expect(warmEvents.at(-1)?.phase).toBe('ready');
    // Only pulls/42 check to resolve SHAs, zero tree/blob fetches
    expect(requestedUrls.length - callsBeforeWarm).toBe(1);
  });

  it('hydrates pre-computed layout-bundle.json in <150ms asynchronously', async () => {
    const bundlePayload = {
      schemaVersion: '1.0',
      repoKey: 'acme/widget',
      baseSha: 'base_sha',
      headSha: 'head_sha',
      deltaSvg: '<svg></svg>',
      baseLayoutJson0: { name: 'base', objects: [] },
      deltaLayoutJson0: { name: 'delta', objects: [] },
    };
    const adapter = new LayoutBundleAdapter({
      fetchFn: async () => jsonResponse(bundlePayload),
    });

    const t0 = performance.now();
    const loaded = await adapter.loadBundle('/layout-bundle.json');
    const elapsedMs = performance.now() - t0;

    expect(loaded).not.toBeNull();
    expect(loaded?.schemaVersion).toBe('1.0');
    expect(elapsedMs).toBeLessThan(150);
  });

  it('discards out-of-order requestId 1 resolving 200ms after requestId 2 (M4.1)', async () => {
    const mockFetch = async (input: string | URL): Promise<Response> => {
      const url = String(input);
      if (url.includes('/files')) return jsonResponse([]);
      if (url.includes('/git/trees/')) return jsonResponse({ tree: [] });
      if (url.endsWith('/pulls/1')) {
        await new Promise((r) => setTimeout(r, 180));
        return jsonResponse({ base: { sha: 'b1' }, head: { sha: 'h1' } });
      }
      if (url.endsWith('/pulls/2')) {
        await new Promise((r) => setTimeout(r, 15));
        return jsonResponse({ base: { sha: 'b2' }, head: { sha: 'h2' } });
      }
      return jsonResponse({}, 404);
    };

    const cache = new LayoutBundleAdapter({ fetchFn: mockFetch });
    const pipeline = new WorkerPipelineAdapter({ fallbackDeps: { fetchFn: mockFetch, cache } });
    let session = StudioSessionAggregate.initial();

    pipeline.subscribe((ev) => {
      session = session.dispatch({ type: 'worker-event', event: ev }).nextState;
    });

    const l1 = session.dispatch({
      type: 'load-target',
      target: { kind: 'github-pr', owner: 'acme', repo: 'widget', pullNumber: 1 },
    });
    session = l1.nextState;
    const target1 = session.state.target;
    if (!target1) throw new Error('Expected target1');
    pipeline.submit({
      requestId: session.state.activeRequestId.value,
      kind: 'compile-compare',
      target: target1,
      pat: null,
    });

    const l2 = session.dispatch({
      type: 'load-target',
      target: { kind: 'github-pr', owner: 'acme', repo: 'widget', pullNumber: 2 },
    });
    session = l2.nextState;
    const target2 = session.state.target;
    if (!target2) throw new Error('Expected target2');
    pipeline.submit({
      requestId: session.state.activeRequestId.value,
      kind: 'compile-compare',
      target: target2,
      pat: null,
    });

    await new Promise((r) => setTimeout(r, 250));
    expect(session.state.activeRequestId.value).toBe(2);
    expect(session.state.readyPayload?.headSha).toBe('h2');
    pipeline.dispose();
  });

  it('surfaces malformed .c4 syntax in head as structured dsl-drift error without crashing Worker (M4.2)', async () => {
    const mockFetch = async (input: string | URL): Promise<Response> => {
      const url = String(input);
      if (url.endsWith('/pulls/42')) return jsonResponse({ base: { sha: 'b' }, head: { sha: 'h' } });
      if (url.includes('/pulls/42/files')) return jsonResponse([]);
      if (url.includes('/git/trees/b'))
        return jsonResponse({ tree: [{ path: 'arch/model.c4', type: 'blob', sha: 'sb' }] });
      if (url.includes('/git/trees/h'))
        return jsonResponse({ tree: [{ path: 'arch/model.c4', type: 'blob', sha: 'sh' }] });
      if (url.endsWith('/blobs/sb'))
        return jsonResponse({ encoding: 'base64', content: encodeB64('model {\n sys = system "Sys"\n}') });
      if (url.endsWith('/blobs/sh'))
        return jsonResponse({ encoding: 'base64', content: encodeB64('model {\n SYNTAX_ERROR broken\n}') });
      return jsonResponse({}, 404);
    };

    const events: WorkerEvent[] = [];
    await runWorkerRequest(
      {
        requestId: 1,
        kind: 'compile-compare',
        target: { kind: 'github-pr', owner: 'acme', repo: 'widget', pullNumber: 42 },
        pat: null,
      },
      (ev) => events.push(ev),
      { fetchFn: mockFetch, cache: new LayoutBundleAdapter({ fetchFn: mockFetch }) },
    );

    const last = events.at(-1);
    expect(last?.phase).toBe('error');
    if (last?.phase === 'error') {
      expect(last.error.kind).toBe('dsl-drift');
      expect(last.error.diagnostics?.[0]?.file).toBe('arch/model.c4');
      expect(last.error.diagnostics?.[0]?.line).toBe(2);
    }
  });

  it('delegates Pass-2 metadata.source rename matching to @contrapunctum/core and escapes/sanitizes deltaSvg via @contrapunctum/svg', async () => {
    const baseC4 = [
      'model {',
      '  sys = system "Sys" {',
      '    billing = component "Billing" {',
      '      source "src/billing/index.ts"',
      '    }',
      '  }',
      '}',
    ].join('\n');
    const headC4 = [
      'model {',
      '  sys = system "Sys" {',
      '    payments = component "Auth & Billing <script>alert(1)</script>" {',
      '      source "src/billing/index.ts"',
      '    }',
      '  }',
      '}',
    ].join('\n');

    const mockFetch = async (input: string | URL): Promise<Response> => {
      const url = String(input);
      if (url.endsWith('/pulls/7')) return jsonResponse({ base: { sha: 'b7' }, head: { sha: 'h7' } });
      if (url.includes('/pulls/7/files')) return jsonResponse([]);
      if (url.includes('/git/trees/b7')) {
        return jsonResponse({ tree: [{ path: 'arch/model.c4', type: 'blob', sha: 'sb7' }] });
      }
      if (url.includes('/git/trees/h7')) {
        return jsonResponse({ tree: [{ path: 'arch/model.c4', type: 'blob', sha: 'sh7' }] });
      }
      if (url.endsWith('/blobs/sb7')) return jsonResponse({ encoding: 'base64', content: encodeB64(baseC4) });
      if (url.endsWith('/blobs/sh7')) return jsonResponse({ encoding: 'base64', content: encodeB64(headC4) });
      return jsonResponse({}, 404);
    };

    const events: WorkerEvent[] = [];
    await runWorkerRequest(
      {
        requestId: 1,
        kind: 'compile-compare',
        target: { kind: 'github-pr', owner: 'acme', repo: 'widget', pullNumber: 7 },
        pat: null,
      },
      (ev) => events.push(ev),
      { fetchFn: mockFetch, cache: new LayoutBundleAdapter({ fetchFn: mockFetch }) },
    );

    const ready = events.at(-1);
    expect(ready?.phase).toBe('ready');
    if (ready?.phase === 'ready') {
      const renamed = ready.payload.diff.elements.find((e) => e.fqn === 'sys.payments');
      expect(renamed?.status).toBe('renamed');
      expect(renamed?.previousFqn).toBe('sys.billing');
      expect(ready.payload.deltaSvg.toLowerCase()).not.toContain('<script');
      expect(ready.payload.deltaSvg).toContain('Auth &amp; Billing');
    }
  });
});
