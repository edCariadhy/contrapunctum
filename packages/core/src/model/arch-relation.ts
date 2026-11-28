import { DomainError } from '../errors.js';
import { Fqn } from './fqn.js';
import { SourceRange, type SourceRangeInput } from './source-range.js';

export interface ArchRelationInput {
  readonly source: string;
  readonly target: string;
  readonly kind: string;
  readonly title: string;
  readonly sourceRange: SourceRangeInput;
}

export class ArchRelation {
  readonly source: Fqn;
  readonly target: Fqn;
  readonly kind: string;
  readonly title: string;
  readonly sourceRange: SourceRange;

  private constructor(params: {
    source: Fqn;
    target: Fqn;
    kind: string;
    title: string;
    sourceRange: SourceRange;
  }) {
    this.source = params.source;
    this.target = params.target;
    this.kind = params.kind;
    this.title = params.title;
    this.sourceRange = params.sourceRange;
  }

  static create(input: ArchRelationInput): ArchRelation {
    const kind = input.kind.trim();
    if (kind.length === 0) {
      throw new DomainError('INVALID_RELATION', 'ArchRelation kind must be non-empty');
    }
    const title = input.title.trim();
    return new ArchRelation({
      source: Fqn.parse(input.source),
      target: Fqn.parse(input.target),
      kind,
      title,
      sourceRange: SourceRange.create(input.sourceRange),
    });
  }

  canonicalKey(): string {
    return `${this.source.toString()}|${this.target.toString()}|${this.kind}|${this.title}`;
  }

  isSelfLoop(): boolean {
    return this.source.equals(this.target);
  }

  rewriteEndpoints(renameMap: ReadonlyMap<string, string>): ArchRelation {
    const nextSource = renameMap.get(this.source.toString()) ?? this.source.toString();
    const nextTarget = renameMap.get(this.target.toString()) ?? this.target.toString();
    if (nextSource === this.source.toString() && nextTarget === this.target.toString()) {
      return this;
    }
    return new ArchRelation({
      source: Fqn.parse(nextSource),
      target: Fqn.parse(nextTarget),
      kind: this.kind,
      title: this.title,
      sourceRange: this.sourceRange,
    });
  }

  touches(fqns: ReadonlySet<string>): boolean {
    return fqns.has(this.source.toString()) || fqns.has(this.target.toString());
  }
}
