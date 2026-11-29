import { describe, expect, it } from 'vitest';
import { ArchSnapshot, BlastRadiusExtractor, SemanticDiffer } from '../../packages/core/src/index.js';

const FIX_AC1_BASE = ArchSnapshot.create({
  ref: 'base-sha-001',
  elements: [
    {
      fqn: 'c1.sys',
      kind: 'system',
      title: 'Contrapunctum',
      parentFqn: null,
      tags: [],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 1, endLine: 25 },
    },
    {
      fqn: 'c1.sys.c2.api',
      kind: 'container',
      title: 'API',
      parentFqn: 'c1.sys',
      tags: ['core'],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 3, endLine: 20 },
    },
    {
      fqn: 'c1.sys.c2.api.c3.auth',
      kind: 'component',
      title: 'Auth v1',
      parentFqn: 'c1.sys.c2.api',
      tags: ['security'],
      metadata: { source: ['src/auth/index.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 5, endLine: 8 },
    },
    {
      fqn: 'c1.sys.c2.api.c3.billing',
      kind: 'component',
      title: 'Billing',
      parentFqn: 'c1.sys.c2.api',
      tags: [],
      metadata: { source: ['src/billing/index.ts', 'src/billing/types.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 9, endLine: 12 },
    },
    {
      fqn: 'c1.sys.c2.api.c3.ledger',
      kind: 'component',
      title: 'Ledger',
      parentFqn: 'c1.sys.c2.api',
      tags: [],
      metadata: { source: ['src/ledger/index.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 13, endLine: 15 },
    },
    {
      fqn: 'c1.sys.c2.api.c3.audit',
      kind: 'component',
      title: 'Audit',
      parentFqn: 'c1.sys.c2.api',
      tags: [],
      metadata: { source: ['src/audit/index.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 16, endLine: 18 },
    },
    {
      fqn: 'c1.sys.c2.api.c3.reporting',
      kind: 'component',
      title: 'Reporting',
      parentFqn: 'c1.sys.c2.api',
      tags: [],
      metadata: { source: ['src/reporting/index.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 19, endLine: 21 },
    },
  ],
  relations: [
    {
      source: 'c1.sys.c2.api.c3.auth',
      target: 'c1.sys.c2.api.c3.billing',
      kind: 'calls',
      title: 'Check quota',
      sourceRange: { file: 'arch/model.c4', startLine: 22, endLine: 22 },
    },
    {
      source: 'c1.sys.c2.api.c3.ledger',
      target: 'c1.sys.c2.api.c3.audit',
      kind: 'emits',
      title: 'Log entry',
      sourceRange: { file: 'arch/model.c4', startLine: 23, endLine: 23 },
    },
    {
      source: 'c1.sys.c2.api.c3.audit',
      target: 'c1.sys.c2.api.c3.reporting',
      kind: 'feeds',
      title: 'Daily rollup',
      sourceRange: { file: 'arch/model.c4', startLine: 24, endLine: 24 },
    },
  ],
});

const FIX_AC1_HEAD = ArchSnapshot.create({
  ref: 'head-sha-002',
  elements: [
    {
      fqn: 'c1.sys',
      kind: 'system',
      title: 'Contrapunctum',
      parentFqn: null,
      tags: [],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 1, endLine: 28 },
    },
    {
      fqn: 'c1.sys.c2.api',
      kind: 'container',
      title: 'API',
      parentFqn: 'c1.sys',
      tags: ['core'],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 3, endLine: 23 },
    },
    {
      fqn: 'c1.sys.c2.api.c3.auth',
      kind: 'component',
      title: 'Auth v2',
      parentFqn: 'c1.sys.c2.api',
      tags: ['security', 'oauth'],
      metadata: { source: ['src/auth/index.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 5, endLine: 8 },
    },
    {
      fqn: 'c1.sys.c2.api.c3.payments',
      kind: 'component',
      title: 'Payments',
      parentFqn: 'c1.sys.c2.api',
      tags: [],
      metadata: { source: ['src/billing/index.ts', 'src/billing/types.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 9, endLine: 12 },
    },
    {
      fqn: 'c1.sys.c2.api.c3.ledger',
      kind: 'component',
      title: 'Ledger',
      parentFqn: 'c1.sys.c2.api',
      tags: [],
      metadata: { source: ['src/ledger/index.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 13, endLine: 15 },
    },
    {
      fqn: 'c1.sys.c2.api.c3.audit',
      kind: 'component',
      title: 'Audit',
      parentFqn: 'c1.sys.c2.api',
      tags: [],
      metadata: { source: ['src/audit/index.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 16, endLine: 18 },
    },
    {
      fqn: 'c1.sys.c2.api.c3.reporting',
      kind: 'component',
      title: 'Reporting',
      parentFqn: 'c1.sys.c2.api',
      tags: [],
      metadata: { source: ['src/reporting/index.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 19, endLine: 21 },
    },
    {
      fqn: 'c1.sys.c2.api.c3.worker',
      kind: 'component',
      title: 'Worker',
      parentFqn: 'c1.sys.c2.api',
      tags: [],
      metadata: { source: ['src/worker/index.ts'] },
      sourceRange: { file: 'arch/model.c4', startLine: 22, endLine: 24 },
    },
  ],
  relations: [
    {
      source: 'c1.sys.c2.api.c3.auth',
      target: 'c1.sys.c2.api.c3.payments',
      kind: 'calls',
      title: 'Check quota',
      sourceRange: { file: 'arch/model.c4', startLine: 25, endLine: 25 },
    },
    {
      source: 'c1.sys.c2.api.c3.payments',
      target: 'c1.sys.c2.api.c3.worker',
      kind: 'enqueues',
      title: 'Dispatch',
      sourceRange: { file: 'arch/model.c4', startLine: 26, endLine: 26 },
    },
    {
      source: 'c1.sys.c2.api.c3.ledger',
      target: 'c1.sys.c2.api.c3.audit',
      kind: 'emits',
      title: 'Log entry',
      sourceRange: { file: 'arch/model.c4', startLine: 27, endLine: 27 },
    },
    {
      source: 'c1.sys.c2.api.c3.audit',
      target: 'c1.sys.c2.api.c3.reporting',
      kind: 'feeds',
      title: 'Daily rollup',
      sourceRange: { file: 'arch/model.c4', startLine: 28, endLine: 28 },
    },
  ],
});

describe('AC-1 SemanticDiffer & BlastRadiusExtractor', () => {
  const differ = new SemanticDiffer();
  const extractor = new BlastRadiusExtractor();

  it('classifies FIX-AC1-BASE vs FIX-AC1-HEAD without spurious rename relation churn', () => {
    const diff = differ.diff(FIX_AC1_BASE, FIX_AC1_HEAD);
    expect(diff.hasChanges).toBe(true);

    const byFqn = new Map(diff.elements.map((e) => [e.fqn, e]));
    expect(byFqn.get('c1.sys.c2.api.c3.auth')?.status).toBe('modified');
    expect(byFqn.get('c1.sys.c2.api.c3.auth')?.changedFields).toEqual(['title', 'tags']);
    expect(byFqn.get('c1.sys.c2.api.c3.auth')?.sourceRange).toEqual({
      file: 'arch/model.c4',
      startLine: 5,
      endLine: 8,
    });

    expect(byFqn.get('c1.sys.c2.api.c3.payments')?.status).toBe('renamed');
    expect(byFqn.get('c1.sys.c2.api.c3.payments')?.previousFqn).toBe('c1.sys.c2.api.c3.billing');
    expect(byFqn.get('c1.sys.c2.api.c3.billing')).toBeUndefined();

    expect(byFqn.get('c1.sys.c2.api.c3.worker')?.status).toBe('added');
    expect(byFqn.get('c1.sys.c2.api.c3.ledger')?.status).toBe('unchanged');
    expect(byFqn.get('c1.sys.c2.api.c3.audit')?.status).toBe('unchanged');
    expect(byFqn.get('c1.sys.c2.api.c3.reporting')?.status).toBe('unchanged');

    const byRel = new Map(diff.relations.map((r) => [r.canonicalKey, r]));
    expect(byRel.get('c1.sys.c2.api.c3.auth|c1.sys.c2.api.c3.payments|calls|Check quota')?.status).toBe('unchanged');
    expect(byRel.get('c1.sys.c2.api.c3.payments|c1.sys.c2.api.c3.worker|enqueues|Dispatch')?.status).toBe('added');
    expect(diff.relations.filter((r) => r.status === 'removed')).toEqual([]);

    const blast = extractor.extract1Hop(diff, FIX_AC1_BASE, FIX_AC1_HEAD);
    expect(blast.changedFqns).toEqual([
      'c1.sys.c2.api.c3.auth',
      'c1.sys.c2.api.c3.payments',
      'c1.sys.c2.api.c3.worker',
    ]);
    expect(blast.enclosingParentFqns).toEqual(['c1.sys', 'c1.sys.c2.api']);
    const allBlastFqns = blast.nodes.map((n) => n.fqn);
    expect(allBlastFqns).not.toContain('c1.sys.c2.api.c3.reporting');
    expect(allBlastFqns).not.toContain('c1.sys.c2.api.c3.ledger');
  });

  it('M1.1 enforces deterministic tie-breaking (exact 1.0 > Jaccard > kind > headFqn ASC > baseFqn ASC)', () => {
    const base = ArchSnapshot.create({
      ref: 'b',
      elements: [
        {
          fqn: 'c3.old',
          kind: 'component',
          title: 'Old',
          parentFqn: null,
          tags: [],
          metadata: { source: ['a.ts', 'b.ts'] },
          sourceRange: { file: 'm.c4', startLine: 1, endLine: 2 },
        },
        {
          fqn: 'c3.exactBase',
          kind: 'container',
          title: 'ExactBase',
          parentFqn: null,
          tags: [],
          metadata: { source: ['exact.ts'] },
          sourceRange: { file: 'm.c4', startLine: 3, endLine: 4 },
        },
      ],
      relations: [],
    });
    const head = ArchSnapshot.create({
      ref: 'h',
      elements: [
        {
          fqn: 'c3.beta',
          kind: 'container',
          title: 'Beta',
          parentFqn: null,
          tags: [],
          metadata: { source: ['a.ts'] },
          sourceRange: { file: 'm.c4', startLine: 1, endLine: 2 },
        },
        {
          fqn: 'c3.alpha',
          kind: 'component',
          title: 'Alpha',
          parentFqn: null,
          tags: [],
          metadata: { source: ['a.ts'] },
          sourceRange: { file: 'm.c4', startLine: 3, endLine: 4 },
        },
        {
          fqn: 'c3.exactHead',
          kind: 'component',
          title: 'ExactHead',
          parentFqn: null,
          tags: [],
          metadata: { source: ['exact.ts'] },
          sourceRange: { file: 'm.c4', startLine: 5, endLine: 6 },
        },
      ],
      relations: [],
    });

    const diff = differ.diff(base, head);
    const byFqn = new Map(diff.elements.map((e) => [e.fqn, e]));
    expect(byFqn.get('c3.alpha')?.status).toBe('renamed');
    expect(byFqn.get('c3.alpha')?.previousFqn).toBe('c3.old');
    expect(byFqn.get('c3.beta')?.status).toBe('added');
    expect(byFqn.get('c3.exactHead')?.status).toBe('renamed');
    expect(byFqn.get('c3.exactHead')?.previousFqn).toBe('c3.exactBase');
  });

  it('M1.2 includes self-loop once and excludes 2-hop neighbors', () => {
    const base = ArchSnapshot.create({
      ref: 'b',
      elements: [
        {
          fqn: 'c3.a',
          kind: 'component',
          title: 'A',
          parentFqn: null,
          tags: [],
          metadata: {},
          sourceRange: { file: 'm.c4', startLine: 1, endLine: 2 },
        },
        {
          fqn: 'c3.b',
          kind: 'component',
          title: 'B',
          parentFqn: null,
          tags: [],
          metadata: {},
          sourceRange: { file: 'm.c4', startLine: 3, endLine: 4 },
        },
        {
          fqn: 'c3.c',
          kind: 'component',
          title: 'C',
          parentFqn: null,
          tags: [],
          metadata: {},
          sourceRange: { file: 'm.c4', startLine: 5, endLine: 6 },
        },
      ],
      relations: [
        {
          source: 'c3.a',
          target: 'c3.a',
          kind: 'calls',
          title: 'Self',
          sourceRange: { file: 'm.c4', startLine: 7, endLine: 7 },
        },
        {
          source: 'c3.a',
          target: 'c3.b',
          kind: 'calls',
          title: 'AB',
          sourceRange: { file: 'm.c4', startLine: 8, endLine: 8 },
        },
        {
          source: 'c3.b',
          target: 'c3.c',
          kind: 'calls',
          title: 'BC',
          sourceRange: { file: 'm.c4', startLine: 9, endLine: 9 },
        },
      ],
    });
    const head = ArchSnapshot.create({
      ref: 'h',
      elements: [
        {
          fqn: 'c3.a',
          kind: 'component',
          title: 'A v2',
          parentFqn: null,
          tags: [],
          metadata: {},
          sourceRange: { file: 'm.c4', startLine: 1, endLine: 2 },
        },
        {
          fqn: 'c3.b',
          kind: 'component',
          title: 'B',
          parentFqn: null,
          tags: [],
          metadata: {},
          sourceRange: { file: 'm.c4', startLine: 3, endLine: 4 },
        },
        {
          fqn: 'c3.c',
          kind: 'component',
          title: 'C',
          parentFqn: null,
          tags: [],
          metadata: {},
          sourceRange: { file: 'm.c4', startLine: 5, endLine: 6 },
        },
      ],
      relations: [
        {
          source: 'c3.a',
          target: 'c3.a',
          kind: 'calls',
          title: 'Self',
          sourceRange: { file: 'm.c4', startLine: 7, endLine: 7 },
        },
        {
          source: 'c3.a',
          target: 'c3.b',
          kind: 'calls',
          title: 'AB',
          sourceRange: { file: 'm.c4', startLine: 8, endLine: 8 },
        },
        {
          source: 'c3.b',
          target: 'c3.c',
          kind: 'calls',
          title: 'BC',
          sourceRange: { file: 'm.c4', startLine: 9, endLine: 9 },
        },
      ],
    });

    const diff = differ.diff(base, head);
    const blast = extractor.extract1Hop(diff, base, head);
    expect(blast.changedFqns).toEqual(['c3.a']);
    expect(blast.neighborFqns).toEqual(['c3.b']);
    expect(blast.nodes.map((n) => n.fqn)).toEqual(['c3.a', 'c3.b']);
    expect(blast.edges.filter((e) => e.canonicalKey === 'c3.a|c3.a|calls|Self')).toHaveLength(1);
  });

  it('M1.3 preserves non-zero SourceRange on every diffed element/relation and handles base..base zero-delta', () => {
    const diff = differ.diff(FIX_AC1_BASE, FIX_AC1_BASE);
    expect(diff.hasChanges).toBe(false);
    expect(diff.elements.every((e) => e.status === 'unchanged' && e.sourceRange.startLine >= 1)).toBe(true);
    expect(diff.relations.every((r) => r.status === 'unchanged' && r.sourceRange.startLine >= 1)).toBe(true);

    const blast = extractor.extract1Hop(diff, FIX_AC1_BASE, FIX_AC1_BASE);
    expect(blast.nodes).toEqual([]);
    expect(blast.edges).toEqual([]);
  });
});
