import { DomainError } from '../errors.js';
import { normalizePosixPath } from '../model/source-range.js';
import type { DiffSide } from '../ports.js';

export class DiffHunk {
  readonly oldStart: number;
  readonly oldCount: number;
  readonly newStart: number;
  readonly newCount: number;
  private readonly leftLines: ReadonlySet<number>;
  private readonly rightLines: ReadonlySet<number>;

  constructor(params: {
    oldStart: number;
    oldCount: number;
    newStart: number;
    newCount: number;
    leftLines: ReadonlySet<number>;
    rightLines: ReadonlySet<number>;
  }) {
    this.oldStart = params.oldStart;
    this.oldCount = params.oldCount;
    this.newStart = params.newStart;
    this.newCount = params.newCount;
    this.leftLines = params.leftLines;
    this.rightLines = params.rightLines;
  }

  containsLine(line: number, side: DiffSide): boolean {
    if (!Number.isInteger(line) || line < 1) {
      return false;
    }
    return side === 'RIGHT' ? this.rightLines.has(line) : this.leftLines.has(line);
  }

  containsRange(startLine: number, endLine: number, side: DiffSide): boolean {
    if (!Number.isInteger(startLine) || !Number.isInteger(endLine) || startLine < 1 || endLine < startLine) {
      return false;
    }
    for (let line = startLine; line <= endLine; line += 1) {
      if (!this.containsLine(line, side)) {
        return false;
      }
    }
    return true;
  }
}

const HUNK_HEADER_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

export class UnifiedDiffPatch {
  readonly file: string;
  readonly hunks: readonly DiffHunk[];

  private constructor(file: string, hunks: readonly DiffHunk[]) {
    this.file = file;
    this.hunks = hunks;
  }

  static parse(file: string, patchText: string): UnifiedDiffPatch {
    const normalizedFile = normalizePosixPath(file);
    if (normalizedFile.length === 0) {
      throw new DomainError('INVALID_PATCH', 'UnifiedDiffPatch file must be non-empty');
    }

    const lines = patchText.split(/\r?\n/);
    const hunks: DiffHunk[] = [];

    let currentHeader: { oldStart: number; oldCount: number; newStart: number; newCount: number } | null = null;
    let oldCursor = 0;
    let newCursor = 0;
    let leftLines = new Set<number>();
    let rightLines = new Set<number>();

    const flushHunk = () => {
      if (!currentHeader) {
        return;
      }
      hunks.push(
        new DiffHunk({
          oldStart: currentHeader.oldStart,
          oldCount: currentHeader.oldCount,
          newStart: currentHeader.newStart,
          newCount: currentHeader.newCount,
          leftLines,
          rightLines,
        }),
      );
      currentHeader = null;
      leftLines = new Set<number>();
      rightLines = new Set<number>();
    };

    for (const line of lines) {
      const match = HUNK_HEADER_RE.exec(line);
      if (match) {
        flushHunk();
        const oldStart = Number.parseInt(match[1] ?? '0', 10);
        const oldCount = match[2] !== undefined ? Number.parseInt(match[2], 10) : 1;
        const newStart = Number.parseInt(match[3] ?? '0', 10);
        const newCount = match[4] !== undefined ? Number.parseInt(match[4], 10) : 1;
        currentHeader = { oldStart, oldCount, newStart, newCount };
        oldCursor = oldStart;
        newCursor = newStart;
        continue;
      }

      if (!currentHeader) {
        continue;
      }

      if (line.startsWith('+')) {
        rightLines.add(newCursor);
        newCursor += 1;
      } else if (line.startsWith('-')) {
        leftLines.add(oldCursor);
        oldCursor += 1;
      } else if (line.startsWith(' ')) {
        leftLines.add(oldCursor);
        rightLines.add(newCursor);
        oldCursor += 1;
        newCursor += 1;
      } else if (line.startsWith('\\')) {
        // "\ No newline at end of file" — do not advance cursors
      }
    }

    flushHunk();
    return new UnifiedDiffPatch(normalizedFile, Object.freeze(hunks));
  }

  containsLine(line: number, side: DiffSide): boolean {
    return this.hunks.some((hunk) => hunk.containsLine(line, side));
  }

  containsRange(startLine: number, endLine: number, side: DiffSide): boolean {
    return this.hunks.some((hunk) => hunk.containsRange(startLine, endLine, side));
  }
}
