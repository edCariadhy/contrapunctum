import type { ArchElement, ElementFieldChange } from '../model/arch-element.js';
import type { ArchRelation } from '../model/arch-relation.js';
import type { ArchSnapshot } from '../model/arch-snapshot.js';
import type { SourceRangeData } from '../ports.js';
import { type RenameCandidate, type RenameScoringPolicy, SourceAnchorRenamePolicy } from './rename-policy.js';

export type ElementDiffStatus = 'unchanged' | 'modified' | 'renamed' | 'added' | 'removed';
export type RelationDiffStatus = 'unchanged' | 'added' | 'removed';

export interface DiffedElement {
  readonly status: ElementDiffStatus;
  readonly fqn: string;
  readonly previousFqn?: string;
  readonly element: ArchElement;
  readonly changedFields: readonly ElementFieldChange[];
  readonly sourceRange: SourceRangeData;
}

export interface DiffedRelation {
  readonly status: RelationDiffStatus;
  readonly canonicalKey: string;
  readonly relation: ArchRelation;
  readonly sourceRange: SourceRangeData;
}

export interface SemanticDiffResult {
  readonly baseRef: string;
  readonly headRef: string;
  readonly hasChanges: boolean;
  readonly elements: readonly DiffedElement[];
  readonly relations: readonly DiffedRelation[];
  readonly renameMap: ReadonlyMap<string, string>;
}

const ELEMENT_STATUS_ORDER: Record<ElementDiffStatus, number> = {
  unchanged: 0,
  modified: 1,
  renamed: 2,
  added: 3,
  removed: 4,
};

const RELATION_STATUS_ORDER: Record<RelationDiffStatus, number> = {
  unchanged: 0,
  added: 1,
  removed: 2,
};

export class SemanticDiffer {
  private readonly policy: RenameScoringPolicy;

  constructor(policy: RenameScoringPolicy = new SourceAnchorRenamePolicy()) {
    this.policy = policy;
  }

  diff(base: ArchSnapshot, head: ArchSnapshot): SemanticDiffResult {
    const diffedElements: DiffedElement[] = [];
    const unmatchedBase: ArchElement[] = [];
    const unmatchedHead: ArchElement[] = [];
    const renameMap = new Map<string, string>();

    // Pass 1: Exact FQN matching
    for (const baseEl of base.elementsSorted()) {
      const fqnKey = baseEl.fqn.toString();
      const headEl = head.getElement(fqnKey);
      if (!headEl) {
        unmatchedBase.push(baseEl);
        continue;
      }
      const changedFields = baseEl.changedFields(headEl);
      diffedElements.push({
        status: changedFields.length === 0 ? 'unchanged' : 'modified',
        fqn: fqnKey,
        element: headEl,
        changedFields,
        sourceRange: headEl.sourceRange.toData(),
      });
    }

    for (const headEl of head.elementsSorted()) {
      if (!base.getElement(headEl.fqn.toString())) {
        unmatchedHead.push(headEl);
      }
    }

    // Pass 2: Greedy 1:1 rename matching via RenameScoringPolicy
    const candidates: RenameCandidate[] = [];
    for (const baseEl of unmatchedBase) {
      for (const headEl of unmatchedHead) {
        const score = this.policy.scoreCandidate(baseEl, headEl);
        if (score !== null) {
          candidates.push({ base: baseEl, head: headEl, score });
        }
      }
    }
    candidates.sort((a, b) => this.policy.compareCandidates(a, b));

    const pairedBase = new Set<string>();
    const pairedHead = new Set<string>();
    for (const candidate of candidates) {
      const baseFqn = candidate.base.fqn.toString();
      const headFqn = candidate.head.fqn.toString();
      if (pairedBase.has(baseFqn) || pairedHead.has(headFqn)) {
        continue;
      }
      pairedBase.add(baseFqn);
      pairedHead.add(headFqn);
      renameMap.set(baseFqn, headFqn);
      diffedElements.push({
        status: 'renamed',
        fqn: headFqn,
        previousFqn: baseFqn,
        element: candidate.head,
        changedFields: candidate.base.changedFields(candidate.head),
        sourceRange: candidate.head.sourceRange.toData(),
      });
    }

    for (const baseEl of unmatchedBase) {
      const baseFqn = baseEl.fqn.toString();
      if (!pairedBase.has(baseFqn)) {
        diffedElements.push({
          status: 'removed',
          fqn: baseFqn,
          element: baseEl,
          changedFields: Object.freeze([]),
          sourceRange: baseEl.sourceRange.toData(),
        });
      }
    }

    for (const headEl of unmatchedHead) {
      const headFqn = headEl.fqn.toString();
      if (!pairedHead.has(headFqn)) {
        diffedElements.push({
          status: 'added',
          fqn: headFqn,
          element: headEl,
          changedFields: Object.freeze([]),
          sourceRange: headEl.sourceRange.toData(),
        });
      }
    }

    diffedElements.sort((a, b) => {
      if (a.fqn !== b.fqn) {
        return a.fqn < b.fqn ? -1 : 1;
      }
      return ELEMENT_STATUS_ORDER[a.status] - ELEMENT_STATUS_ORDER[b.status];
    });

    // Relation diffing after rewriting base endpoints through renameMap
    const baseRelByKey = new Map<string, ArchRelation>();
    for (const rel of base.relationsSorted()) {
      const rewritten = rel.rewriteEndpoints(renameMap);
      const key = rewritten.canonicalKey();
      if (!baseRelByKey.has(key)) {
        baseRelByKey.set(key, rewritten);
      }
    }

    const headRelByKey = new Map<string, ArchRelation>();
    for (const rel of head.relationsSorted()) {
      const key = rel.canonicalKey();
      if (!headRelByKey.has(key)) {
        headRelByKey.set(key, rel);
      }
    }

    const diffedRelations: DiffedRelation[] = [];
    for (const [key, headRel] of headRelByKey.entries()) {
      const status: RelationDiffStatus = baseRelByKey.has(key) ? 'unchanged' : 'added';
      diffedRelations.push({
        status,
        canonicalKey: key,
        relation: headRel,
        sourceRange: headRel.sourceRange.toData(),
      });
    }
    for (const [key, baseRel] of baseRelByKey.entries()) {
      if (!headRelByKey.has(key)) {
        diffedRelations.push({
          status: 'removed',
          canonicalKey: key,
          relation: baseRel,
          sourceRange: baseRel.sourceRange.toData(),
        });
      }
    }

    diffedRelations.sort((a, b) => {
      if (a.canonicalKey !== b.canonicalKey) {
        return a.canonicalKey < b.canonicalKey ? -1 : 1;
      }
      return RELATION_STATUS_ORDER[a.status] - RELATION_STATUS_ORDER[b.status];
    });

    const hasChanges =
      diffedElements.some((el) => el.status !== 'unchanged') ||
      diffedRelations.some((rel) => rel.status !== 'unchanged');

    return {
      baseRef: base.ref,
      headRef: head.ref,
      hasChanges,
      elements: Object.freeze(diffedElements),
      relations: Object.freeze(diffedRelations),
      renameMap,
    };
  }
}
