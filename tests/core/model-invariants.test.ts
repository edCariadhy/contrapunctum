import { describe, expect, it } from 'vitest';
import {
  ArchElement,
  ArchRelation,
  ArchSnapshot,
  DomainError,
  Fqn,
  SourceAnchorSet,
  SourceRange,
} from '../../packages/core/src/index.js';

describe('core-graph-drift model invariants', () => {
  describe('Fqn Value Object', () => {
    it('parses valid dot-separated identifiers and computes hierarchy', () => {
      const fqn = Fqn.parse('c1.sys.c2.api.c3.auth');
      expect(fqn.toString()).toBe('c1.sys.c2.api.c3.auth');
      expect(fqn.segments()).toEqual(['c1', 'sys', 'c2', 'api', 'c3', 'auth']);
      expect(fqn.depth()).toBe(6);
      expect(fqn.parent()?.toString()).toBe('c1.sys.c2.api.c3');
      expect(Fqn.parse('c1').parent()).toBeNull();
      expect(fqn.ancestors().map((a) => a.toString())).toEqual([
        'c1',
        'c1.sys',
        'c1.sys.c2',
        'c1.sys.c2.api',
        'c1.sys.c2.api.c3',
      ]);
      expect(Fqn.parse('c1.sys').isAncestorOf(fqn)).toBe(true);
      expect(fqn.isAncestorOf(fqn)).toBe(false);
    });

    it('rejects empty, whitespace, leading/trailing dots, and empty segments', () => {
      for (const bad of ['', '   ', '.c1', 'c1.', 'c1..c2', 'c1. c2']) {
        expect(() => Fqn.parse(bad)).toThrow(DomainError);
      }
    });
  });

  describe('SourceRange Value Object', () => {
    it('normalizes POSIX paths, formats anchor, and checks containment/overlap', () => {
      const range = SourceRange.create({ file: '.\\arch\\model.c4', startLine: 5, endLine: 10 });
      expect(range.file).toBe('arch/model.c4');
      expect(range.formatAnchor()).toBe('arch/model.c4:5');
      expect(range.containsLine(5)).toBe(true);
      expect(range.containsLine(10)).toBe(true);
      expect(range.containsLine(4)).toBe(false);
      expect(range.overlaps(SourceRange.create({ file: 'arch/model.c4', startLine: 10, endLine: 12 }))).toBe(true);
      expect(range.overlaps(SourceRange.create({ file: 'other.c4', startLine: 5, endLine: 10 }))).toBe(false);
    });

    it('rejects empty file, startLine < 1, and inverted endLine < startLine', () => {
      expect(() => SourceRange.create({ file: '   ', startLine: 1, endLine: 1 })).toThrow(DomainError);
      expect(() => SourceRange.create({ file: 'a.c4', startLine: 0, endLine: 2 })).toThrow(DomainError);
      expect(() => SourceRange.create({ file: 'a.c4', startLine: 5, endLine: 3 })).toThrow(DomainError);
    });
  });

  describe('SourceAnchorSet Value Object', () => {
    it('normalizes Windows paths, strips ./, deduplicates, sorts, and computes exact Jaccard', () => {
      const a = SourceAnchorSet.fromMetadata(['./src\\auth\\index.ts', 'src/auth/types.ts', 'src/auth/index.ts', '']);
      const b = SourceAnchorSet.fromMetadata(['src/auth/index.ts', 'src/auth/session.ts']);

      expect(a.values()).toEqual(['src/auth/index.ts', 'src/auth/types.ts']);
      expect(a.exactEquals(SourceAnchorSet.fromMetadata(['src/auth/types.ts', 'src/auth/index.ts']))).toBe(true);
      expect(a.jaccardSimilarity(b)).toBeCloseTo(1 / 3, 10);
      expect(SourceAnchorSet.fromMetadata(undefined).isEmpty()).toBe(true);
    });
  });

  describe('ArchElement & ArchRelation Rich Entities', () => {
    it('evaluates semanticEquals and changedFields without false positives on tag order', () => {
      const base = ArchElement.create({
        fqn: 'c1.sys.c2.api.c3.auth',
        kind: 'component',
        title: 'Auth v1',
        parentFqn: 'c1.sys.c2.api',
        tags: ['security', 'core'],
        metadata: { source: ['src/auth/index.ts'] },
        sourceRange: { file: 'arch/model.c4', startLine: 5, endLine: 8 },
      });
      const reorderedTags = ArchElement.create({
        fqn: 'c1.sys.c2.api.c3.auth',
        kind: 'component',
        title: 'Auth v1',
        parentFqn: 'c1.sys.c2.api',
        tags: ['core', 'security', 'core'],
        metadata: { source: './src\\auth\\index.ts' },
        sourceRange: { file: 'arch/model.c4', startLine: 15, endLine: 18 },
      });
      const modified = ArchElement.create({
        fqn: 'c1.sys.c2.api.c3.auth',
        kind: 'component',
        title: 'Auth v2',
        parentFqn: 'c1.sys.c2.api',
        tags: ['security', 'oauth'],
        metadata: { source: ['src/auth/index.ts'] },
        sourceRange: { file: 'arch/model.c4', startLine: 5, endLine: 8 },
      });

      expect(base.isC3Component()).toBe(true);
      expect(base.semanticEquals(reorderedTags)).toBe(true);
      expect(base.changedFields(reorderedTags)).toEqual([]);
      expect(base.semanticEquals(modified)).toBe(false);
      expect(base.changedFields(modified)).toEqual(['title', 'tags']);
    });

    it('rewrites relation endpoints via renameMap and detects self-loops', () => {
      const rel = ArchRelation.create({
        source: 'c1.sys.c2.api.c3.auth',
        target: 'c1.sys.c2.api.c3.billing',
        kind: 'calls',
        title: 'Check quota',
        sourceRange: { file: 'arch/model.c4', startLine: 22, endLine: 22 },
      });
      const rewritten = rel.rewriteEndpoints(new Map([['c1.sys.c2.api.c3.billing', 'c1.sys.c2.api.c3.payments']]));
      expect(rewritten.canonicalKey()).toBe('c1.sys.c2.api.c3.auth|c1.sys.c2.api.c3.payments|calls|Check quota');
      expect(rewritten.isSelfLoop()).toBe(false);

      const selfLoop = ArchRelation.create({
        source: 'c1.sys.c2.api.c3.auth',
        target: 'c1.sys.c2.api.c3.auth',
        kind: 'calls',
        title: 'Retry',
        sourceRange: { file: 'arch/model.c4', startLine: 23, endLine: 23 },
      });
      expect(selfLoop.isSelfLoop()).toBe(true);
    });
  });

  describe('ArchSnapshot Aggregate Root', () => {
    it('rejects duplicate FQNs and supports indexed queries', () => {
      expect(() =>
        ArchSnapshot.create({
          ref: 'HEAD',
          elements: [
            {
              fqn: 'c1.sys',
              kind: 'system',
              title: 'Sys',
              parentFqn: null,
              tags: [],
              metadata: {},
              sourceRange: { file: 'arch/model.c4', startLine: 1, endLine: 2 },
            },
            {
              fqn: 'c1.sys',
              kind: 'system',
              title: 'Sys Dup',
              parentFqn: null,
              tags: [],
              metadata: {},
              sourceRange: { file: 'arch/model.c4', startLine: 3, endLine: 4 },
            },
          ],
          relations: [],
        }),
      ).toThrow(DomainError);

      const snapshot = ArchSnapshot.create({
        ref: 'HEAD',
        elements: [
          {
            fqn: 'c1.sys.c2.api.c3.auth',
            kind: 'component',
            title: 'Auth',
            parentFqn: 'c1.sys.c2.api',
            tags: [],
            metadata: { source: ['src/auth/index.ts'] },
            sourceRange: { file: 'arch/model.c4', startLine: 5, endLine: 8 },
          },
          {
            fqn: 'c1.sys',
            kind: 'system',
            title: 'Sys',
            parentFqn: null,
            tags: [],
            metadata: {},
            sourceRange: { file: 'arch/model.c4', startLine: 1, endLine: 20 },
          },
          {
            fqn: 'c1.sys.c2.api',
            kind: 'container',
            title: 'API',
            parentFqn: 'c1.sys',
            tags: [],
            metadata: {},
            sourceRange: { file: 'arch/model.c4', startLine: 3, endLine: 18 },
          },
          {
            fqn: 'c1.sys.c2.api.c3.billing',
            kind: 'component',
            title: 'Billing',
            parentFqn: 'c1.sys.c2.api',
            tags: [],
            metadata: { source: ['src/billing/index.ts'] },
            sourceRange: { file: 'arch/model.c4', startLine: 9, endLine: 12 },
          },
        ],
        relations: [
          {
            source: 'c1.sys.c2.api.c3.auth',
            target: 'c1.sys.c2.api.c3.billing',
            kind: 'calls',
            title: 'Check',
            sourceRange: { file: 'arch/model.c4', startLine: 13, endLine: 13 },
          },
        ],
      });

      expect(snapshot.elementsSorted().map((e) => e.fqn.toString())).toEqual([
        'c1.sys',
        'c1.sys.c2.api',
        'c1.sys.c2.api.c3.auth',
        'c1.sys.c2.api.c3.billing',
      ]);
      expect(snapshot.c3Components().map((e) => e.fqn.toString())).toEqual([
        'c1.sys.c2.api.c3.auth',
        'c1.sys.c2.api.c3.billing',
      ]);
      expect(snapshot.ancestorsOf('c1.sys.c2.api.c3.auth').map((e) => e.fqn.toString())).toEqual([
        'c1.sys',
        'c1.sys.c2.api',
      ]);
      expect(snapshot.neighbors1Hop('c1.sys.c2.api.c3.auth')).toEqual(['c1.sys.c2.api.c3.billing']);
    });
  });
});
