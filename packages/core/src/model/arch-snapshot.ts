import { DomainError } from '../errors.js';
import { ArchElement, type ArchElementInput } from './arch-element.js';
import { ArchRelation, type ArchRelationInput } from './arch-relation.js';

export interface ArchViewStepInput {
  readonly source: string;
  readonly target: string;
  readonly title?: string;
}

export interface ArchViewInput {
  readonly id: string;
  readonly title: string;
  readonly kind: 'element' | 'dynamic';
  readonly viewOf?: string;
  readonly steps?: readonly ArchViewStepInput[];
}

export interface ArchSnapshotInput {
  readonly ref: string;
  readonly elements: readonly ArchElementInput[];
  readonly relations: readonly ArchRelationInput[];
  readonly views?: readonly ArchViewInput[];
}

export class ArchSnapshot {
  readonly ref: string;
  readonly views: readonly ArchViewInput[];
  private readonly elementMap: ReadonlyMap<string, ArchElement>;
  private readonly sortedElements: readonly ArchElement[];
  private readonly sortedRelations: readonly ArchRelation[];

  private constructor(params: {
    ref: string;
    views: readonly ArchViewInput[];
    elementMap: ReadonlyMap<string, ArchElement>;
    sortedElements: readonly ArchElement[];
    sortedRelations: readonly ArchRelation[];
  }) {
    this.ref = params.ref;
    this.views = params.views;
    this.elementMap = params.elementMap;
    this.sortedElements = params.sortedElements;
    this.sortedRelations = params.sortedRelations;
  }

  static create(input: ArchSnapshotInput): ArchSnapshot {
    const elementMap = new Map<string, ArchElement>();
    for (const rawEl of input.elements) {
      const el = ArchElement.create(rawEl);
      const key = el.fqn.toString();
      if (elementMap.has(key)) {
        throw new DomainError('DUPLICATE_FQN', `Duplicate element FQN in snapshot: "${key}"`);
      }
      elementMap.set(key, el);
    }

    const sortedElements = Array.from(elementMap.values()).sort((a, b) => a.fqn.compareTo(b.fqn));
    const sortedRelations = input.relations
      .map((rawRel) => ArchRelation.create(rawRel))
      .sort((a, b) => {
        const keyA = a.canonicalKey();
        const keyB = b.canonicalKey();
        return keyA < keyB ? -1 : keyA > keyB ? 1 : a.sourceRange.compareTo(b.sourceRange);
      });

    return new ArchSnapshot({
      ref: input.ref,
      views: Object.freeze([...(input.views ?? [])]),
      elementMap,
      sortedElements: Object.freeze(sortedElements),
      sortedRelations: Object.freeze(sortedRelations),
    });
  }

  getElement(fqn: string): ArchElement | undefined {
    return this.elementMap.get(fqn);
  }

  elementsSorted(): readonly ArchElement[] {
    return this.sortedElements;
  }

  relationsSorted(): readonly ArchRelation[] {
    return this.sortedRelations;
  }

  c3Components(): readonly ArchElement[] {
    return Object.freeze(this.sortedElements.filter((el) => el.isC3Component()));
  }

  ancestorsOf(fqn: string): readonly ArchElement[] {
    const start = this.elementMap.get(fqn);
    if (!start) {
      return Object.freeze([]);
    }
    const chain: ArchElement[] = [];
    let current = start.parentFqn;
    const visited = new Set<string>();
    while (current !== null) {
      const key = current.toString();
      if (visited.has(key)) {
        break;
      }
      visited.add(key);
      const parentEl = this.elementMap.get(key);
      if (parentEl) {
        chain.push(parentEl);
        current = parentEl.parentFqn;
      } else {
        current = current.parent();
      }
    }
    return Object.freeze(chain.reverse());
  }

  neighbors1Hop(fqn: string): readonly string[] {
    const neighbors = new Set<string>();
    for (const rel of this.sortedRelations) {
      const src = rel.source.toString();
      const tgt = rel.target.toString();
      if (src === fqn && tgt !== fqn) {
        neighbors.add(tgt);
      } else if (tgt === fqn && src !== fqn) {
        neighbors.add(src);
      }
    }
    return Object.freeze(Array.from(neighbors).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  }
}
