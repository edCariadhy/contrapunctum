import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ArchSnapshot, BlastRadiusExtractor, SemanticDiffer } from '../../packages/core/src/index.js';
import {
  CanonicalDotSerializer,
  LayoutBundleDocument,
  SvgDeltaRenderer,
  SvgSecuritySpecification,
  ThemePalette,
  VisualAccessibilitySpecification,
  WasmGraphvizAdapter,
} from '../../packages/svg/src/index.js';

function sha256(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

function buildFixAc3_30Node(reversed = false) {
  const elements = [
    {
      fqn: 'c1.sys',
      kind: 'system',
      title: 'Contrapunctum',
      parentFqn: null,
      tags: [],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 1, endLine: 60 },
    },
    {
      fqn: 'c1.sys.c2.edge',
      kind: 'container',
      title: 'Edge Tier',
      parentFqn: 'c1.sys',
      tags: [],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 2, endLine: 25 },
    },
    {
      fqn: 'c1.sys.c2.data',
      kind: 'container',
      title: 'Data Tier',
      parentFqn: 'c1.sys',
      tags: [],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 26, endLine: 55 },
    },
    {
      fqn: 'c1.sys.c2.edge.c3.gateway',
      kind: 'component',
      title: 'Gateway',
      parentFqn: 'c1.sys.c2.edge',
      tags: [],
      metadata: { source: ['src/gateway.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 3, endLine: 5 },
    },
    {
      fqn: 'c1.sys.c2.edge.c3.waf',
      kind: 'component',
      title: 'WAF',
      parentFqn: 'c1.sys.c2.edge',
      tags: [],
      metadata: { source: ['src/waf.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 6, endLine: 8 },
    },
    {
      fqn: 'c1.sys.c2.data.c3.cache',
      kind: 'component',
      title: 'Cache',
      parentFqn: 'c1.sys.c2.data',
      tags: [],
      metadata: { source: ['src/cache.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 27, endLine: 29 },
    },
    {
      fqn: 'c1.sys.c2.data.c3.postgres',
      kind: 'component',
      title: 'Postgres',
      parentFqn: 'c1.sys.c2.data',
      tags: [],
      metadata: { source: ['src/pg.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 30, endLine: 32 },
    },
    {
      fqn: 'c1.sys.c2.data.c3.coldstore',
      kind: 'component',
      title: 'Cold Store',
      parentFqn: 'c1.sys.c2.data',
      tags: [],
      metadata: { source: ['src/cold.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 33, endLine: 35 },
    },
  ];

  for (let i = 1; i <= 22; i++) {
    elements.push({
      fqn: `c1.sys.c2.data.c3.svc${String(i).padStart(2, '0')}`,
      kind: 'component',
      title: `Service ${i}`,
      parentFqn: 'c1.sys.c2.data',
      tags: [],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 35 + i, endLine: 35 + i },
    });
  }

  const baseRelations = [
    {
      source: 'c1.sys.c2.edge.c3.waf',
      target: 'c1.sys.c2.edge.c3.gateway',
      kind: 'forwards',
      title: 'routes',
      sourceRange: { file: 'arch/model.c4', startLine: 58, endLine: 58 },
    },
    {
      source: 'c1.sys.c2.data.c3.cache',
      target: 'c1.sys.c2.data.c3.postgres',
      kind: 'falls_back',
      title: 'queries',
      sourceRange: { file: 'arch/model.c4', startLine: 59, endLine: 59 },
    },
    {
      source: 'c1.sys.c2.data.c3.postgres',
      target: 'c1.sys.c2.data.c3.coldstore',
      kind: 'archives',
      title: 'wal',
      sourceRange: { file: 'arch/model.c4', startLine: 60, endLine: 60 },
    },
  ];

  const headRelations = [
    ...baseRelations,
    {
      source: 'c1.sys.c2.edge.c3.gateway',
      target: 'c1.sys.c2.data.c3.cache',
      kind: 'reads',
      title: 'reads',
      sourceRange: { file: 'arch/model.c4', startLine: 61, endLine: 61 },
    },
  ];

  const base = ArchSnapshot.create({
    ref: 'base-sha',
    elements: reversed ? [...elements].reverse() : elements,
    relations: reversed ? [...baseRelations].reverse() : baseRelations,
  });
  const head = ArchSnapshot.create({
    ref: 'head-sha',
    elements: reversed ? [...elements].reverse() : elements,
    relations: reversed ? [...headRelations].reverse() : headRelations,
  });
  return { base, head };
}

describe('AC-3 & AC-10 End-to-End WASM SVG Layout Suite', () => {
  const differ = new SemanticDiffer();
  const extractor = new BlastRadiusExtractor();
  const adapter = new WasmGraphvizAdapter();
  const renderer = new SvgDeltaRenderer(adapter);
  const secSpec = new SvgSecuritySpecification();
  const a11ySpec = new VisualAccessibilitySpecification({ requireDiffBadge: true });

  it('AC-3 renders 30-node 1-edge delta in <300ms warm, scopes to 1-hop, and emits valid LayoutBundleV1', async () => {
    const { base, head } = buildFixAc3_30Node(false);
    const diff = differ.diff(base, head);
    const blast = extractor.extract1Hop(diff, base, head);

    // Warm up single-flight WASM module once (mirrors warm CLI/worker state)
    await renderer.renderDelta(
      blast,
      { theme: 'light', includeBadges: true, includeLayoutBundle: true, baseSha: 'base-sha', headSha: 'head-sha' },
      diff.renameMap,
    );

    const t0 = performance.now();
    const res = await renderer.renderDelta(
      blast,
      {
        theme: 'light',
        includeBadges: true,
        includeLayoutBundle: true,
        viewId: 'pr-delta',
        baseSha: 'base-sha',
        headSha: 'head-sha',
      },
      diff.renameMap,
    );
    const elapsedMs = performance.now() - t0;

    expect(elapsedMs).toBeLessThan(300);
    expect(res.sanitizedSvg).toContain('<svg');
    expect(res.sanitizedSvg).toContain('c1.sys.c2.edge.c3.gateway');
    expect(res.sanitizedSvg).toContain('c1.sys.c2.data.c3.cache');
    expect(res.sanitizedSvg).toContain('WAF');
    expect(res.sanitizedSvg).toContain('Postgres');
    expect(res.sanitizedSvg).not.toContain('Cold Store');
    expect(res.sanitizedSvg).not.toContain('Service 01');

    expect(secSpec.isSatisfiedBy(res.sanitizedSvg)).toBe(true);
    expect(a11ySpec.isSatisfiedBy(res.sanitizedSvg)).toBe(true);
    expect(res.sanitizedSvg).toContain('data-cp-backdrop="true"');
    expect(res.sanitizedSvg).toContain('#f8fafc');
    expect(res.sanitizedSvg).toContain('+ reads');

    const bundle = res.layoutBundle;
    expect(bundle?.schemaVersion).toBe('1.0');
    expect(bundle?.views['pr-delta']?.bb).toBeTruthy();
    const view = bundle?.normalizedViews['pr-delta'];
    expect(view?.nodes.length).toBe(4);
    for (const node of view?.nodes ?? []) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
      expect(node.width).toBeGreaterThan(0);
      expect(node.height).toBeGreaterThan(0);
    }
    expect(view?.clusters.length).toBeGreaterThanOrEqual(2);
    expect(view?.edges.length).toBeGreaterThanOrEqual(3);

    // Serialize roundtrip is valid JSON
    const serialized = LayoutBundleDocument.fromGraphvizJson0({
      viewId: 'pr-delta',
      theme: 'light',
      baseSha: 'base-sha',
      headSha: 'head-sha',
      json0: res.layoutJson0,
    }).serialize();
    expect(JSON.parse(serialized).schemaVersion).toBe('1.0');
  });

  it('M3.1 produces byte-identical SVG SHA-256 across repeated runs and reversed input ordering', async () => {
    const p1 = buildFixAc3_30Node(false);
    const p2 = buildFixAc3_30Node(true);

    const diff1 = differ.diff(p1.base, p1.head);
    const blast1 = extractor.extract1Hop(diff1, p1.base, p1.head);
    const diff2 = differ.diff(p2.base, p2.head);
    const blast2 = extractor.extract1Hop(diff2, p2.base, p2.head);

    const opts = {
      theme: 'dark' as const,
      includeBadges: true,
      includeLayoutBundle: true,
      baseSha: 'base-sha',
      headSha: 'head-sha',
    };

    const r1 = await renderer.renderDelta(blast1, opts, diff1.renameMap);
    const r2 = await renderer.renderDelta(blast2, opts, diff2.renameMap);

    expect(sha256(r1.sanitizedSvg)).toBe(sha256(r2.sanitizedSvg));
    expect(r1.sanitizedSvg).toContain('#0d1117');
    expect(() => ThemePalette.forMode('dark').assertWcagAA()).not.toThrow();
    expect(a11ySpec.isSatisfiedBy(r1.sanitizedSvg)).toBe(true);
  });

  it('M3.3 emits a valid accessible empty-delta SVG for base..base without throwing', async () => {
    const { base } = buildFixAc3_30Node(false);
    const diff = differ.diff(base, base);
    const blast = extractor.extract1Hop(diff, base, base);

    const res = await renderer.renderDelta(blast, { theme: 'light' });
    expect(res.isZeroDelta).toBe(true);
    expect(res.sanitizedSvg).toContain('<svg');
    expect(res.sanitizedSvg).toContain('No architectural delta between refs');
    expect(secSpec.isSatisfiedBy(res.sanitizedSvg)).toBe(true);
    expect(new VisualAccessibilitySpecification({ requireDiffBadge: false }).isSatisfiedBy(res.sanitizedSvg)).toBe(
      true,
    );
  });

  it('AC-10 & M10.1 strips all 4 FIX-AC10-XSS payloads injected into .c4 titles', async () => {
    const base = ArchSnapshot.create({
      ref: 'base',
      elements: [
        {
          fqn: 'c1.sys',
          kind: 'system',
          title: 'Safe <script>alert(1)</script>',
          parentFqn: null,
          tags: [],
          metadata: {},
          sourceRange: { file: 'm.c4', startLine: 1, endLine: 10 },
        },
        {
          fqn: 'c1.sys.c3.a',
          kind: 'component',
          title: '<svg><foreignObject><body onload="alert(1)"></body></foreignObject></svg>',
          parentFqn: 'c1.sys',
          tags: [],
          metadata: {},
          sourceRange: { file: 'm.c4', startLine: 2, endLine: 3 },
        },
      ],
      relations: [],
    });
    const head = ArchSnapshot.create({
      ref: 'head',
      elements: [
        ...base.elementsSorted().map((e) => ({
          fqn: e.fqn.toString(),
          kind: e.kind,
          title: e.title,
          parentFqn: e.parentFqn?.toString() ?? null,
          tags: e.tags,
          metadata: e.metadata,
          sourceRange: e.sourceRange.toData(),
        })),
        {
          fqn: 'c1.sys.c3.b',
          kind: 'component',
          title: '<img src=x OnErRoR=alert(1)> <a href="java&#x09;script:alert(1)">link</a>',
          parentFqn: 'c1.sys',
          tags: [],
          metadata: {},
          sourceRange: { file: 'm.c4', startLine: 4, endLine: 5 },
        },
      ],
      relations: [
        {
          source: 'c1.sys.c3.a',
          target: 'c1.sys.c3.b',
          kind: 'calls',
          title: '<ScRiPt>alert(2)</ScRiPt>',
          sourceRange: { file: 'm.c4', startLine: 6, endLine: 6 },
        },
      ],
    });

    const diff = differ.diff(base, head);
    const blast = extractor.extract1Hop(diff, base, head);
    const res = await renderer.renderDelta(blast, { theme: 'dark' });

    expect(secSpec.isSatisfiedBy(res.sanitizedSvg)).toBe(true);
    expect(res.sanitizedSvg).not.toMatch(/<script/i);
    expect(res.sanitizedSvg).not.toMatch(/<foreignObject/i);
    expect(res.sanitizedSvg).not.toMatch(/\bonload\s*=/i);
    expect(res.sanitizedSvg).not.toMatch(/\bonerror\s*=/i);
    expect(res.sanitizedSvg).not.toMatch(/javascript:/i);
  });

  it('supports CanonicalDotSerializer.serializeFullView', async () => {
    const { base, head } = buildFixAc3_30Node(false);
    const diff = differ.diff(base, head);
    const serializer = new CanonicalDotSerializer();
    const doc = serializer.serializeFullView(head, diff, { theme: 'light', includeBadges: true });
    expect(doc.canonicalNodeOrder.length).toBeGreaterThanOrEqual(27);
    const svg = await adapter.layoutSvg(doc.dot, { theme: 'light' });
    expect(secSpec.isSatisfiedBy(svg)).toBe(true);
  });

  it('enforces pure domain boundaries & <=500 LOC ratchet in packages/svg/src/domain/', () => {
    const domainDir = join('packages', 'svg', 'src', 'domain');
    const files = readdirSync(domainDir).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);

    const forbidden =
      /(from\s+['"](?:node:|@hpcc-js\/)|require\s*\(['"]node:|(?<!\.)\b(?:window|document)\s*\.|\b(?:DOMParser|localStorage|sessionStorage)\b|(?<!\.)\bfetch\s*\(|console\.(?:log|warn|error))/;
    for (const file of files) {
      const content = readFileSync(join(domainDir, file), 'utf8');
      expect(content, `Purity violation in ${file}`).not.toMatch(forbidden);
      const lineCount = content.split('\n').length;
      expect(lineCount, `LOC ratchet exceeded in ${file}: ${lineCount}`).toBeLessThanOrEqual(500);
    }
  });
});
