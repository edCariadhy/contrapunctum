// packages/viewer/src/domain/review-tray.ts — ReviewTrayAggregate & StagedDraftEntity
// Zero imports of react, dompurify, window, document, localStorage, sessionStorage, fetch, Worker, or node:*.

import type {
  DiffSide,
  InlineReviewCommentPayload,
  PublishedReviewReceipt,
  PullRequestFilePatch,
  ReviewVerdict,
  SubmittedReviewPayload,
} from './ports.js';

export type PartitionPlacement = 'inline' | 'summary';
export type PartitionBadge = 'Inline Thread' | 'Summary-Attached';

export interface DraftCommentInput {
  readonly id?: string;
  readonly file: string;
  readonly line: number;
  readonly side: DiffSide;
  readonly startLine?: number;
  readonly startSide?: DiffSide;
  readonly fqn: string;
  readonly body: string;
}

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

    if (leftLines === null || rightLines === null) {
      continue;
    }

    if (rawLine.startsWith('\\')) {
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
  draft: Pick<DraftCommentInput, 'file' | 'line' | 'side' | 'startLine' | 'startSide'>,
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

/**
 * Entity representing a single staged comment inside ReviewTrayAggregate.
 */
export class StagedDraftEntity {
  private constructor(
    readonly id: string,
    readonly file: string,
    readonly line: number,
    readonly side: DiffSide,
    readonly startLine: number | undefined,
    readonly startSide: DiffSide | undefined,
    readonly fqn: string,
    readonly body: string,
    readonly placement: PartitionPlacement,
  ) {}

  static create(
    input: DraftCommentInput,
    placement: PartitionPlacement,
    fallbackId: string,
  ): StagedDraftEntity {
    const cleanFile = normalizeRepoPath(input.file);
    if (cleanFile.length === 0) {
      throw new Error('StagedDraftEntity requires a non-empty file path');
    }
    if (!Number.isInteger(input.line) || input.line < 1) {
      throw new Error(`Invalid draft line: ${input.line}`);
    }
    if (input.startLine !== undefined && (!Number.isInteger(input.startLine) || input.startLine < 1 || input.startLine > input.line)) {
      throw new Error(`Invalid draft startLine: ${input.startLine} > ${input.line}`);
    }
    if (input.body.trim().length === 0) {
      throw new Error('StagedDraftEntity requires a non-empty comment body');
    }

    return new StagedDraftEntity(
      input.id ?? fallbackId,
      cleanFile,
      input.line,
      input.side,
      input.startLine,
      input.startSide,
      input.fqn,
      input.body.trim(),
      placement,
    );
  }

  get badge(): PartitionBadge {
    return this.placement === 'inline' ? 'Inline Thread' : 'Summary-Attached';
  }

  withUpdatedBody(body: string): StagedDraftEntity {
    if (body.trim().length === 0) {
      throw new Error('Comment body cannot be empty');
    }
    return new StagedDraftEntity(
      this.id,
      this.file,
      this.line,
      this.side,
      this.startLine,
      this.startSide,
      this.fqn,
      body.trim(),
      this.placement,
    );
  }

  withPlacement(placement: PartitionPlacement): StagedDraftEntity {
    if (placement === this.placement) {
      return this;
    }
    return new StagedDraftEntity(
      this.id,
      this.file,
      this.line,
      this.side,
      this.startLine,
      this.startSide,
      this.fqn,
      this.body,
      placement,
    );
  }

  toAnchorKey(): string {
    return `${this.file}:${this.side}:${this.startLine ?? this.line}-${this.line}`;
  }

  isMultiLine(): boolean {
    return this.startLine !== undefined && this.startLine < this.line;
  }

  toSummaryTag(): string {
    return `[C4: ${this.fqn} @ ${this.file}:${this.line}]`;
  }

  toSummaryMarkdown(owner: string, repo: string, headSha: string): string {
    const cleanOwner = owner.trim();
    const cleanRepo = repo.trim();
    const permalink =
      cleanOwner && cleanRepo && headSha
        ? `https://github.com/${cleanOwner}/${cleanRepo}/blob/${headSha}/${this.file}#L${this.line}`
        : `${this.file}:${this.line}`;
    return `- [C4: ${this.fqn} @ ${permalink}] ${this.body}`;
  }

  toInlineCommentPayload(): InlineReviewCommentPayload {
    const multiLine = this.isMultiLine();
    return {
      path: this.file,
      line: this.line,
      side: this.side,
      ...(multiLine && this.startLine !== undefined
        ? {
            start_line: this.startLine,
            start_side: this.startSide ?? this.side,
          }
        : {}),
      body: this.body,
    };
  }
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

export function partitionReviewDrafts(
  drafts: readonly DraftCommentInput[],
  prFiles: readonly PullRequestFilePatch[],
): readonly StagedDraftEntity[] {
  const hunkIndex = buildPatchHunkIndex(prFiles);
  return drafts.map((draft, idx) => {
    const placement: PartitionPlacement = isDraftInsideHunk(draft, hunkIndex) ? 'inline' : 'summary';
    return StagedDraftEntity.create(draft, placement, `draft-${idx + 1}`);
  });
}

export interface ReviewSubmitReadinessContext {
  readonly isOffline: boolean;
  readonly hasPat: boolean;
  readonly draftsCount: number;
  readonly summaryBody: string;
  readonly verdict: ReviewVerdict;
  readonly isSubmitting: boolean;
}

export class ReviewSubmitReadinessSpec {
  static isSatisfiedBy(ctx: ReviewSubmitReadinessContext): boolean {
    if (ctx.isOffline || !ctx.hasPat || ctx.isSubmitting) {
      return false;
    }
    return ctx.draftsCount > 0 || ctx.summaryBody.trim().length > 0 || ctx.verdict === 'APPROVE';
  }
}

/**
 * Child Aggregate owning staged PR review comments, verdict selection, deterministic
 * inline vs summary partitioning, atomic submission payload creation, and 422/401 rollback.
 */
export class ReviewTrayAggregate {
  private constructor(
    readonly drafts: readonly StagedDraftEntity[],
    readonly verdict: ReviewVerdict,
    readonly summaryBody: string,
    readonly isSubmitting: boolean,
    readonly lastError: { readonly status: number; readonly message: string } | null,
    readonly lastPublishedReceipt: PublishedReviewReceipt | null,
    private readonly nextSeq: number,
  ) {}

  static empty(): ReviewTrayAggregate {
    return new ReviewTrayAggregate([], 'COMMENT', '', false, null, null, 1);
  }

  inlineDrafts(): readonly StagedDraftEntity[] {
    return this.drafts.filter((d) => d.placement === 'inline');
  }

  summaryDrafts(): readonly StagedDraftEntity[] {
    return this.drafts.filter((d) => d.placement === 'summary');
  }

  stage(draft: DraftCommentInput, prFiles: readonly PullRequestFilePatch[]): ReviewTrayAggregate {
    const hunkIndex = buildPatchHunkIndex(prFiles);
    const placement: PartitionPlacement = isDraftInsideHunk(draft, hunkIndex) ? 'inline' : 'summary';
    const entity = StagedDraftEntity.create(draft, placement, `draft-${this.nextSeq}`);
    return new ReviewTrayAggregate(
      [...this.drafts, entity],
      this.verdict,
      this.summaryBody,
      this.isSubmitting,
      null,
      this.lastPublishedReceipt,
      this.nextSeq + 1,
    );
  }

  updateDraft(draftId: string, body: string): ReviewTrayAggregate {
    const nextDrafts = this.drafts.map((d) => (d.id === draftId ? d.withUpdatedBody(body) : d));
    return new ReviewTrayAggregate(
      nextDrafts,
      this.verdict,
      this.summaryBody,
      this.isSubmitting,
      this.lastError,
      this.lastPublishedReceipt,
      this.nextSeq,
    );
  }

  remove(draftId: string): ReviewTrayAggregate {
    return new ReviewTrayAggregate(
      this.drafts.filter((d) => d.id !== draftId),
      this.verdict,
      this.summaryBody,
      this.isSubmitting,
      this.lastError,
      this.lastPublishedReceipt,
      this.nextSeq,
    );
  }

  repartition(prFiles: readonly PullRequestFilePatch[]): ReviewTrayAggregate {
    const hunkIndex = buildPatchHunkIndex(prFiles);
    const nextDrafts = this.drafts.map((d) => {
      const placement: PartitionPlacement = isDraftInsideHunk(d, hunkIndex) ? 'inline' : 'summary';
      return d.withPlacement(placement);
    });
    return new ReviewTrayAggregate(
      nextDrafts,
      this.verdict,
      this.summaryBody,
      this.isSubmitting,
      this.lastError,
      this.lastPublishedReceipt,
      this.nextSeq,
    );
  }

  setVerdict(verdict: ReviewVerdict): ReviewTrayAggregate {
    return new ReviewTrayAggregate(
      this.drafts,
      verdict,
      this.summaryBody,
      this.isSubmitting,
      this.lastError,
      this.lastPublishedReceipt,
      this.nextSeq,
    );
  }

  setSummaryBody(summaryBody: string): ReviewTrayAggregate {
    return new ReviewTrayAggregate(
      this.drafts,
      this.verdict,
      summaryBody,
      this.isSubmitting,
      this.lastError,
      this.lastPublishedReceipt,
      this.nextSeq,
    );
  }

  canSubmit(isOffline: boolean, hasPat: boolean): boolean {
    return ReviewSubmitReadinessSpec.isSatisfiedBy({
      isOffline,
      hasPat,
      draftsCount: this.drafts.length,
      summaryBody: this.summaryBody,
      verdict: this.verdict,
      isSubmitting: this.isSubmitting,
    });
  }

  buildSubmissionPayload(owner: string, repo: string, headSha: string): SubmittedReviewPayload {
    if (headSha.trim().length === 0) {
      throw new Error('Cannot build PR review payload without headSha commit_id');
    }

    const inlineComments = this.inlineDrafts().map((d) => d.toInlineCommentPayload());
    const summaryLines = this.summaryDrafts().map((d) => d.toSummaryMarkdown(owner, repo, headSha));

    const parts: string[] = [];
    if (this.summaryBody.trim().length > 0) {
      parts.push(this.summaryBody.trim());
    }
    if (summaryLines.length > 0) {
      parts.push(['### Architecture Context Notes', ...summaryLines].join('\n'));
    }

    let body = parts.join('\n\n').trim();
    if (inlineComments.length === 0 && body.length === 0) {
      if (this.verdict === 'APPROVE') {
        body = 'Approved via Contrapunctum Studio.';
      } else {
        throw new Error('Review requires at least one inline comment or a non-empty summary body');
      }
    }

    return {
      commit_id: headSha,
      event: this.verdict,
      body,
      comments: inlineComments,
    };
  }

  markSubmitting(): ReviewTrayAggregate {
    return new ReviewTrayAggregate(
      this.drafts,
      this.verdict,
      this.summaryBody,
      true,
      null,
      this.lastPublishedReceipt,
      this.nextSeq,
    );
  }

  commitPublished(receipt: PublishedReviewReceipt): ReviewTrayAggregate {
    return new ReviewTrayAggregate([], 'COMMENT', '', false, null, receipt, this.nextSeq);
  }

  rollbackFailed(
    httpStatus: number,
    message: string,
  ): { readonly tray: ReviewTrayAggregate; readonly shouldClearPat: boolean } {
    const tray = new ReviewTrayAggregate(
      this.drafts,
      this.verdict,
      this.summaryBody,
      false,
      { status: httpStatus, message },
      this.lastPublishedReceipt,
      this.nextSeq,
    );
    return {
      tray,
      shouldClearPat: httpStatus === 401,
    };
  }
}
