import { DomainError } from '../errors.js';

export interface SourceRangeInput {
  readonly file: string;
  readonly startLine: number;
  readonly endLine: number;
}

export function normalizePosixPath(raw: string): string {
  let normalized = raw.trim().replace(/\\/g, '/');
  while (normalized.startsWith('./')) {
    normalized = normalized.slice(2);
  }
  return normalized;
}

export class SourceRange {
  readonly file: string;
  readonly startLine: number;
  readonly endLine: number;

  private constructor(file: string, startLine: number, endLine: number) {
    this.file = file;
    this.startLine = startLine;
    this.endLine = endLine;
  }

  static create(input: SourceRangeInput): SourceRange {
    const file = normalizePosixPath(input.file);
    if (file.length === 0) {
      throw new DomainError('INVALID_SOURCE_RANGE', 'SourceRange file must be non-empty');
    }
    if (!Number.isInteger(input.startLine) || input.startLine < 1) {
      throw new DomainError('INVALID_SOURCE_RANGE', `SourceRange startLine must be >= 1, got ${input.startLine}`);
    }
    if (!Number.isInteger(input.endLine) || input.endLine < input.startLine) {
      throw new DomainError(
        'INVALID_SOURCE_RANGE',
        `SourceRange endLine (${input.endLine}) must be >= startLine (${input.startLine})`,
      );
    }
    return new SourceRange(file, input.startLine, input.endLine);
  }

  containsLine(line: number): boolean {
    return Number.isInteger(line) && line >= this.startLine && line <= this.endLine;
  }

  overlaps(other: SourceRange): boolean {
    return this.file === other.file && this.startLine <= other.endLine && other.startLine <= this.endLine;
  }

  compareTo(other: SourceRange): number {
    if (this.file !== other.file) {
      return this.file < other.file ? -1 : 1;
    }
    if (this.startLine !== other.startLine) {
      return this.startLine - other.startLine;
    }
    return this.endLine - other.endLine;
  }

  formatAnchor(): string {
    return `${this.file}:${this.startLine}`;
  }

  toData(): SourceRangeInput {
    return {
      file: this.file,
      startLine: this.startLine,
      endLine: this.endLine,
    };
  }
}
