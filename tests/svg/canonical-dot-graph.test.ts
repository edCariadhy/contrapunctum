import { describe, expect, it } from 'vitest';
import { ArchSnapshot, BlastRadiusExtractor, SemanticDiffer } from '../../packages/core/src/index.js';
import { CanonicalDotGraph } from '../../packages/svg/src/domain/canonical-dot-graph.js';
import { ThemePalette } from '../../packages/svg/src/domain/theme-palette.js';

function make30NodePair(reverseOrder: boolean) {
  const baseElements = [
    {
      fqn: 'c1.sys',
      kind: 'system',
      title: 'Platform',
      parentFqn: null,
      tags: [],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 1, endLine: 40 },
    },
    {
      fqn: 'c1.sys.c2.edge',
      kind: 'container',
      title: 'Edge Container',
      parentFqn: 'c1.sys',
      tags: [],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 2, endLine: 20 },
    },
    {
      fqn: 'c1.sys.c2.data',
      kind: 'container',
      title: 'Data Container',
      parentFqn: 'c1.sys',
      tags: [],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 21, endLine: 39 },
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
      fqn: 'c1.sys.c2.edge.c3.limiter',
      kind: 'component',
      title: 'Rate Limiter',
      parentFqn: 'c1.sys.c2.edge',
      tags: [],
      metadata: { source: ['src/limiter.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 6, endLine: 8 },
    },
    {
      fqn: 'c1.sys.c2.data.c3.cache',
      kind: 'component',
      title: 'Cache',
      parentFqn: 'c1.sys.c2.data',
      tags: [],
      metadata: { source: ['src/cache.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 22, endLine: 24 },
    },
    {
      fqn: 'c1.sys.c2.data.c3.postgres',
      kind: 'component',
      title: 'Postgres',
      parentFqn: 'c1.sys.c2.data',
      tags: [],
      metadata: { source: ['src/pg.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 25, endLine: 27 },
    },
    {
      fqn: 'c1.sys.c2.data.c3.archive',
      kind: 'component',
      title: 'Cold Archive',
      parentFqn: 'c1.sys.c2.data',
      tags: [],
      metadata: { source: ['src/archive.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 28, endLine: 30 },
    },
  ];
  for (let i = 1; i <= 22; i++) {
    baseElements.push({
      fqn: `c1.sys.c2.data.c3.unrelated${String(i).padStart(2, '0')}`,
      kind: 'component',
      title: `Unrelated ${i}`,
      parentFqn: 'c1.sys.c2.data',
      tags: [],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 30 + i, endLine: 30 + i },
    });
  }

  const baseRelations = [
    {
      source: 'c1.sys.c2.edge.c3.gateway',
      target: 'c1.sys.c2.edge.c3.limiter',
      kind: 'calls',
      title: 'checks',
      sourceRange: { file: 'arch/model.c4', startLine: 55, endLine: 55 },
    },
    {
      source: 'c1.sys.c2.data.c3.cache',
      target: 'c1.sys.c2.data.c3.postgres',
      kind: 'falls_back',
      title: 'hydrates',
      sourceRange: { file: 'arch/model.c4', startLine: 56, endLine: 56 },
    },
    {
      source: 'c1.sys.c2.data.c3.postgres',
      target: 'c1.sys.c2.data.c3.archive',
      kind: 'ships',
      title: 'wal',
      sourceRange: { file: 'arch/model.c4', startLine: 57, endLine: 57 },
    },
  ];

  const headRelations = [
    ...baseRelations,
    {
      source: 'c1.sys.c2.edge.c3.gateway',
      target: 'c1.sys.c2.data.c3.cache',
      kind: 'reads',
      title: 'reads',
      sourceRange: { file: 'arch/model.c4', startLine: 58, endLine: 58 },
    },
  ];

  const base = ArchSnapshot.create({
    ref: 'base',
    elements: reverseOrder ? [...baseElements].reverse() : baseElements,
    relations: reverseOrder ? [...baseRelations].reverse() : baseRelations,
  });
  const head = ArchSnapshot.create({
    ref: 'head',
    elements: reverseOrder ? [...baseElements].reverse() : baseElements,
    relations: reverseOrder ? [...headRelations].reverse() : headRelations,
  });
  return { base, head };
}

describe('CanonicalDotGraph', () => {
  const differ = new SemanticDiffer();
  const extractor = new BlastRadiusExtractor();

  it('M3.1 produces byte-identical DOT regardless of input discovery order', () => {
    const p1 = make30NodePair(false);
    const p2 = make30NodePair(true);

    const diff1 = differ.diff(p1.base, p1.head);
    const blast1 = extractor.extract1Hop(diff1, p1.base, p1.head);

    const diff2 = differ.diff(p2.base, p2.head);
    const blast2 = extractor.extract1Hop(diff2, p2.base, p2.head);

    const palette = ThemePalette.forMode('light');
    const doc1 = CanonicalDotGraph.fromBlastRadius(blast1, palette, { theme: 'light' }, diff1.renameMap).toDocument();
    const doc2 = CanonicalDotGraph.fromBlastRadius(blast2, palette, { theme: 'light' }, diff2.renameMap).toDocument();

    expect(doc1.dot).toBe(doc2.dot);
    expect(doc1.canonicalNodeOrder).toEqual(doc2.canonicalNodeOrder);
    expect(doc1.isZeroDelta).toBe(false);
  });

  it('INV-6 emits only 1-hop blast radius inside minimal C1/C2 clusters and omits 2-hop nodes', () => {
    const { base, head } = make30NodePair(false);
    const diff = differ.diff(base, head);
    const blast = extractor.extract1Hop(diff, base, head);
    const palette = ThemePalette.forMode('dark');
    const dot = CanonicalDotGraph.fromBlastRadius(blast, palette, { theme: 'dark' }).toDot();

    expect(dot).toContain('c1.sys.c2.edge.c3.gateway');
    expect(dot).toContain('c1.sys.c2.data.c3.cache');
    expect(dot).toContain('c1.sys.c2.edge.c3.limiter');
    expect(dot).toContain('c1.sys.c2.data.c3.postgres');
    expect(dot).toContain('cluster_');
    expect(dot).not.toContain('c3.archive');
    expect(dot).not.toContain('c3.unrelated01');
  });

  it('INV-3 & INV-4 encodes Okabe-Ito tokens, non-color badges, and XML-escapes untrusted XSS labels', () => {
    const base = ArchSnapshot.create({
      ref: 'base',
      elements: [
        {
          fqn: 'c1.sys',
          kind: 'system',
          title: 'Sys',
          parentFqn: null,
          tags: [],
          metadata: {},
          sourceRange: { file: 'm.c4', startLine: 1, endLine: 10 },
        },
        {
          fqn: 'c1.sys.c3.old',
          kind: 'component',
          title: 'Old <script>alert(1)</script>',
          parentFqn: 'c1.sys',
          tags: [],
          metadata: { source: ['a.ts'] },
          sourceRange: { file: 'm.c4', startLine: 2, endLine: 3 },
        },
        {
          fqn: 'c1.sys.c3.del',
          kind: 'component',
          title: 'Legacy "X"',
          parentFqn: 'c1.sys',
          tags: [],
          metadata: {},
          sourceRange: { file: 'm.c4', startLine: 4, endLine: 5 },
        },
      ],
      relations: [],
    });
    const head = ArchSnapshot.create({
      ref: 'head',
      elements: [
        {
          fqn: 'c1.sys',
          kind: 'system',
          title: 'Sys',
          parentFqn: null,
          tags: [],
          metadata: {},
          sourceRange: { file: 'm.c4', startLine: 1, endLine: 10 },
        },
        {
          fqn: 'c1.sys.c3.new',
          kind: 'component',
          title: 'New & Clean',
          parentFqn: 'c1.sys',
          tags: [],
          metadata: { source: ['a.ts'] },
          sourceRange: { file: 'm.c4', startLine: 2, endLine: 3 },
        },
      ],
      relations: [],
    });

    const diff = differ.diff(base, head);
    const blast = extractor.extract1Hop(diff, base, head);
    const palette = ThemePalette.forMode('light');
    const dot = CanonicalDotGraph.fromBlastRadius(blast, palette, { theme: 'light' }, diff.renameMap).toDot();

    expect(dot).not.toContain('<script>');
    expect(dot).toContain('&amp;');
    expect(dot).toContain('[→]');
    expect(dot).toContain('[-]');
    expect(dot).toContain('#0f766e');
    expect(dot).toContain('#be123ca6');
    expect(dot).toContain('#fff1f2a6');
  });

  it('applies #RRGGBBAA hex alpha for 1-hop neighbor (75% opacity)', () => {
    const { base, head } = make30NodePair(false);
    const diff = differ.diff(base, head);
    const blast = extractor.extract1Hop(diff, base, head);
    const palette = ThemePalette.forMode('light');
    const dot = CanonicalDotGraph.fromBlastRadius(blast, palette, { theme: 'light' }).toDot();

    expect(dot).toContain('#64748bbf');
    expect(dot).toContain('#f1f5f9bf');
  });

  it('INV-5 & M3.3 synthesizes a valid accessible empty-delta placeholder graph for zero-delta', () => {
    const { base } = make30NodePair(false);
    const diff = differ.diff(base, base);
    const blast = extractor.extract1Hop(diff, base, base);
    const palette = ThemePalette.forMode('light');
    const doc = CanonicalDotGraph.fromBlastRadius(blast, palette, { theme: 'light' }).toDocument();

    expect(doc.isZeroDelta).toBe(true);
    expect(doc.dot).toContain('No architectural delta between refs');
    expect(doc.dot).toContain('bgcolor="#f8fafc"');
  });
});
