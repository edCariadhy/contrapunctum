import { DomainError } from '../errors.js';
import { Fqn } from './fqn.js';
import { SourceAnchorSet } from './source-anchor-set.js';
import { SourceRange, type SourceRangeInput } from './source-range.js';

export type ElementFieldChange = 'title' | 'kind' | 'parentFqn' | 'tags' | 'sourceAnchors';

export interface ArchElementInput {
  readonly fqn: string;
  readonly kind: string;
  readonly title: string;
  readonly parentFqn: string | null;
  readonly tags?: readonly string[];
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly sourceRange: SourceRangeInput;
}

function normalizeTags(tags: readonly string[] | undefined): readonly string[] {
  if (!tags || tags.length === 0) {
    return Object.freeze([]);
  }
  const unique = new Set<string>();
  for (const tag of tags) {
    const trimmed = tag.trim();
    if (trimmed.length > 0) {
      unique.add(trimmed);
    }
  }
  return Object.freeze(Array.from(unique).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
}

function extractSourceMetadata(
  metadata: Readonly<Record<string, unknown>> | undefined,
): string | readonly string[] | undefined {
  if (!metadata) {
    return undefined;
  }
  const raw = metadata.source;
  if (typeof raw === 'string') {
    return raw;
  }
  if (Array.isArray(raw)) {
    return raw.filter((item): item is string => typeof item === 'string');
  }
  return undefined;
}

export class ArchElement {
  readonly fqn: Fqn;
  readonly kind: string;
  readonly title: string;
  readonly parentFqn: Fqn | null;
  readonly tags: readonly string[];
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly sourceAnchors: SourceAnchorSet;
  readonly sourceRange: SourceRange;

  private constructor(params: {
    fqn: Fqn;
    kind: string;
    title: string;
    parentFqn: Fqn | null;
    tags: readonly string[];
    metadata: Readonly<Record<string, unknown>>;
    sourceAnchors: SourceAnchorSet;
    sourceRange: SourceRange;
  }) {
    this.fqn = params.fqn;
    this.kind = params.kind;
    this.title = params.title;
    this.parentFqn = params.parentFqn;
    this.tags = params.tags;
    this.metadata = params.metadata;
    this.sourceAnchors = params.sourceAnchors;
    this.sourceRange = params.sourceRange;
  }

  static create(input: ArchElementInput): ArchElement {
    const kind = input.kind.trim();
    if (kind.length === 0) {
      throw new DomainError('INVALID_ELEMENT', 'ArchElement kind must be non-empty');
    }
    const title = input.title.trim();
    if (title.length === 0) {
      throw new DomainError('INVALID_ELEMENT', 'ArchElement title must be non-empty');
    }
    const fqn = Fqn.parse(input.fqn);
    const parentFqn = input.parentFqn !== null ? Fqn.parse(input.parentFqn) : null;
    const tags = normalizeTags(input.tags);
    const metadata = Object.freeze({ ...(input.metadata ?? {}) });
    const sourceAnchors = SourceAnchorSet.fromMetadata(extractSourceMetadata(metadata));
    const sourceRange = SourceRange.create(input.sourceRange);

    return new ArchElement({
      fqn,
      kind,
      title,
      parentFqn,
      tags,
      metadata,
      sourceAnchors,
      sourceRange,
    });
  }

  isC3Component(): boolean {
    return this.kind === 'component';
  }

  semanticEquals(other: ArchElement): boolean {
    return this.changedFields(other).length === 0;
  }

  changedFields(other: ArchElement): readonly ElementFieldChange[] {
    const changes: ElementFieldChange[] = [];
    if (this.title !== other.title) {
      changes.push('title');
    }
    if (this.kind !== other.kind) {
      changes.push('kind');
    }
    const parentA = this.parentFqn?.toString() ?? null;
    const parentB = other.parentFqn?.toString() ?? null;
    if (parentA !== parentB) {
      changes.push('parentFqn');
    }
    if (this.tags.length !== other.tags.length || this.tags.some((tag, index) => tag !== other.tags[index])) {
      changes.push('tags');
    }
    if (!this.sourceAnchors.exactEquals(other.sourceAnchors)) {
      changes.push('sourceAnchors');
    }
    return Object.freeze(changes);
  }

  ancestorFqns(): readonly Fqn[] {
    return this.fqn.ancestors();
  }
}
