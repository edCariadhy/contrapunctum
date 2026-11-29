// packages/viewer/src/domain/diff-hunks.ts — Unified diff hunk parser & boundary checker
// Zero imports of react, dompurify, window, document, localStorage, sessionStorage, fetch, Worker, or node:*.

import type { DiffSide, PullRequestFilePatch } from './ports.js';

export interface ParsedDiffHunk {
  readonly oldStart: number;
  readonly oldCount: number;
  readonly newStart: number;
  readonly newCount: number;
  readonly leftLines: ReadonlySet<number>;
  readonly rightLines: ReadonlySet<number>;
}

const HUNK_HEADER_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

export function normalizeRepoPath(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\.\//, '').trim();
}

export function parseUnifiedDiffHunks(patchText: string | undefined): readonly ParsedDiffHunk[] {
  if (!patchText) {
    return [];
  }
  const lines = patchText.split(/\r?\n/);
  const hunks: ParsedDiffHunk[] = [];

  let currentOldStart = 0;
  let currentOldCount = 0;
  let currentNewStart = 0;
  let currentNewCount = 0;
  let oldLine = 0;
  let newLine = 0;
  let leftLines: Set<number> | null = null;
  let rightLines: Set<number> | null = null;

  const flush = () => {
    if (leftLines !== null && rightLines !== null) {
      hunks.push({
        oldStart: currentOldStart,
        oldCount: currentOldCount,
        newStart: currentNewStart,
        newCount: currentNewCount,
        leftLines,
        rightLines,
      });
    }
  };

  for (const rawLine of lines) {
    const headerMatch = HUNK_HEADER_RE.exec(rawLine);
    if (headerMatch) {
      flush();
      currentOldStart = Number.parseInt(headerMatch[1] ?? '0', 10);
      currentOldCount = headerMatch[2] !== undefined ? Number.parseInt(headerMatch[2], 10) : 1;
      currentNewStart = Number.parseInt(headerMatch[3] ?? '0', 10);
      currentNewCount = headerMatch[4] !== undefined ? Number.parseInt(headerMatch[4], 10) : 1;
      oldLine = currentOldStart;
      newLine = currentNewStart;
      leftLines = new Set<number>();
      rightLines = new Set<number>();
      continue;
    }

    if (leftLines === null || rightLines === null || rawLine.startsWith('\\')) {
      continue;
    }

    if (rawLine.startsWith('+')) {
      rightLines.add(newLine);
      newLine += 1;
    } else if (rawLine.startsWith('-')) {
      leftLines.add(oldLine);
      oldLine += 1;
    } else {
      leftLines.add(oldLine);
      rightLines.add(newLine);
      oldLine += 1;
      newLine += 1;
    }
  }

  flush();
  return hunks;
}

export function isDraftInsideHunk(
  draft: {
    readonly file: string;
    readonly line: number;
    readonly side: DiffSide;
    readonly startLine?: number | undefined;
    readonly startSide?: DiffSide | undefined;
  },
  patchMap: ReadonlyMap<string, readonly ParsedDiffHunk[]>,
): boolean {
  const hunks = patchMap.get(normalizeRepoPath(draft.file));
  if (!hunks || hunks.length === 0) {
    return false;
  }

  const endLine = draft.line;
  const startLine = draft.startLine ?? endLine;
  if (startLine > endLine || startLine < 1) {
    return false;
  }

  return hunks.some((hunk) => {
    const targetSet = draft.side === 'LEFT' ? hunk.leftLines : hunk.rightLines;
    const startSet = (draft.startSide ?? draft.side) === 'LEFT' ? hunk.leftLines : hunk.rightLines;
    if (!startSet.has(startLine) || !targetSet.has(endLine)) {
      return false;
    }
    for (let ln = startLine; ln <= endLine; ln += 1) {
      if (!targetSet.has(ln) && !startSet.has(ln)) {
        return false;
      }
    }
    return true;
  });
}

export function buildPatchHunkIndex(
  prFiles: readonly PullRequestFilePatch[],
): ReadonlyMap<string, readonly ParsedDiffHunk[]> {
  const index = new Map<string, readonly ParsedDiffHunk[]>();
  for (const patch of prFiles) {
    index.set(normalizeRepoPath(patch.filename), parseUnifiedDiffHunks(patch.patch));
  }
  return index;
}
