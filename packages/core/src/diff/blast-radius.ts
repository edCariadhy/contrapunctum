import type { ArchElement } from '../model/arch-element.js';
import type { ArchSnapshot } from '../model/arch-snapshot.js';
import type { DiffedRelation, ElementDiffStatus, SemanticDiffResult } from './semantic-differ.js';

export type BlastRadiusRole = 'changed' | 'neighbor-1hop' | 'enclosing-parent';

export interface BlastRadiusNode {
  readonly fqn: string;
  readonly role: BlastRadiusRole;
  readonly element: ArchElement;
  readonly diffStatus?: ElementDiffStatus;
}

export interface BlastRadiusSubgraph {
  readonly changedFqns: readonly string[];
  readonly neighborFqns: readonly string[];
  readonly enclosingParentFqns: readonly string[];
  readonly nodes: readonly BlastRadiusNode[];
  readonly edges: readonly DiffedRelation[];
}

export class BlastRadiusExtractor {
  extract1Hop(diff: SemanticDiffResult, base: ArchSnapshot, head: ArchSnapshot): BlastRadiusSubgraph {
    const changedSet = new Set<string>();
    const elementByFqn = new Map<string, ArchElement>();
    const statusByFqn = new Map<string, ElementDiffStatus>();

    for (const el of diff.elements) {
      elementByFqn.set(el.fqn, el.element);
      statusByFqn.set(el.fqn, el.status);
      if (el.status !== 'unchanged') {
        changedSet.add(el.fqn);
      }
    }

    for (const rel of diff.relations) {
      if (rel.status === 'added' || rel.status === 'removed') {
        changedSet.add(rel.relation.source.toString());
        changedSet.add(rel.relation.target.toString());
      }
    }

    if (changedSet.size === 0) {
      return {
        changedFqns: Object.freeze([]),
        neighborFqns: Object.freeze([]),
        enclosingParentFqns: Object.freeze([]),
        nodes: Object.freeze([]),
        edges: Object.freeze([]),
      };
    }

    const neighborSet = new Set<string>();
    for (const rel of diff.relations) {
      const src = rel.relation.source.toString();
      const tgt = rel.relation.target.toString();
      if (changedSet.has(src) && !changedSet.has(tgt)) {
        neighborSet.add(tgt);
      }
      if (changedSet.has(tgt) && !changedSet.has(src)) {
        neighborSet.add(src);
      }
    }

    const activeSet = new Set<string>([...changedSet, ...neighborSet]);
    const parentSet = new Set<string>();

    const collectParents = (fqn: string) => {
      const el = head.getElement(fqn) ?? base.getElement(fqn) ?? elementByFqn.get(fqn);
      if (!el) {
        return;
      }
      for (const ancestor of el.ancestorFqns()) {
        const key = ancestor.toString();
        if (!activeSet.has(key) && (head.getElement(key) ?? base.getElement(key))) {
          parentSet.add(key);
        }
      }
    };

    for (const fqn of activeSet) {
      collectParents(fqn);
    }

    const allNodeFqns = Array.from(new Set<string>([...activeSet, ...parentSet])).sort((a, b) =>
      a < b ? -1 : a > b ? 1 : 0,
    );

    const nodes: BlastRadiusNode[] = [];
    for (const fqn of allNodeFqns) {
      const element = head.getElement(fqn) ?? base.getElement(fqn) ?? elementByFqn.get(fqn);
      if (!element) {
        continue;
      }
      const role: BlastRadiusRole = changedSet.has(fqn)
        ? 'changed'
        : neighborSet.has(fqn)
          ? 'neighbor-1hop'
          : 'enclosing-parent';
      const diffStatus = statusByFqn.get(fqn);
      nodes.push(diffStatus !== undefined ? { fqn, role, element, diffStatus } : { fqn, role, element });
    }

    const seenEdgeKeys = new Set<string>();
    const edges: DiffedRelation[] = [];
    for (const rel of diff.relations) {
      const src = rel.relation.source.toString();
      const tgt = rel.relation.target.toString();
      if (activeSet.has(src) && activeSet.has(tgt) && !seenEdgeKeys.has(rel.canonicalKey)) {
        seenEdgeKeys.add(rel.canonicalKey);
        edges.push(rel);
      }
    }

    const sortLex = (set: Set<string>) => Object.freeze(Array.from(set).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));

    return {
      changedFqns: sortLex(changedSet),
      neighborFqns: sortLex(neighborSet),
      enclosingParentFqns: sortLex(parentSet),
      nodes: Object.freeze(nodes),
      edges: Object.freeze(edges),
    };
  }
}
