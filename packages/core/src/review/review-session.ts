import { DomainError, type Result, err, ok } from '../errors.js';
import { normalizePosixPath } from '../model/source-range.js';
import type {
  DiffSide,
  InlineReviewComment,
  PublishedReviewReceipt,
  ReviewVerdict,
  SubmittedReviewPayload,
} from '../ports.js';
import type { UnifiedDiffPatch } from './unified-diff-patch.js';

export type ReviewSessionPhase = 'idle' | 'staging' | 'submitting' | 'published' | 'submission_failed';

export interface ReviewSessionInit {
  readonly owner: string;
  readonly repo: string;
  readonly headSha: string;
  readonly patches: ReadonlyMap<string, UnifiedDiffPatch>;
  readonly verdict?: ReviewVerdict;
  readonly summaryHeader?: string;
}

export interface DraftCommentInput {
  readonly id: string;
  readonly file: string;
  readonly line: number;
  readonly side: DiffSide;
  readonly startLine?: number;
  readonly startSide?: DiffSide;
  readonly fqn: string;
  readonly body: string;
}

export interface StagedReviewDraft {
  readonly id: string;
  readonly file: string;
  readonly line: number;
  readonly side: DiffSide;
  readonly startLine?: number;
  readonly startSide?: DiffSide;
  readonly fqn: string;
  readonly body: string;
  readonly placement: 'inline' | 'summary';
  readonly badge: 'Inline Thread' | 'Summary-Attached';
  readonly summaryTag: string;
}

export interface PartitionedReviewPlan {
  readonly inline: readonly StagedReviewDraft[];
  readonly summary: readonly StagedReviewDraft[];
}

export interface ReviewSubmissionError {
  readonly statusCode: number;
  readonly message: string;
}

interface ReviewSessionState {
  readonly owner: string;
  readonly repo: string;
  readonly headSha: string;
  readonly patches: ReadonlyMap<string, UnifiedDiffPatch>;
  readonly phase: ReviewSessionPhase;
  readonly verdict: ReviewVerdict;
  readonly summaryHeader: string;
  readonly drafts: readonly StagedReviewDraft[];
  readonly publishedReceipt: PublishedReviewReceipt | null;
  readonly lastError: ReviewSubmissionError | null;
}

export class ReviewSession {
  private readonly state: ReviewSessionState;

  private constructor(state: ReviewSessionState) {
    this.state = state;
  }

  static create(input: ReviewSessionInit): ReviewSession {
    const normalizedPatches = new Map<string, UnifiedDiffPatch>();
    for (const [key, patch] of input.patches.entries()) {
      normalizedPatches.set(normalizePosixPath(key), patch);
    }
    return new ReviewSession({
      owner: input.owner,
      repo: input.repo,
      headSha: input.headSha,
      patches: normalizedPatches,
      phase: 'idle',
      verdict: input.verdict ?? 'COMMENT',
      summaryHeader: input.summaryHeader ?? '',
      drafts: Object.freeze([]),
      publishedReceipt: null,
      lastError: null,
    });
  }

  get phase(): ReviewSessionPhase {
    return this.state.phase;
  }

  get verdict(): ReviewVerdict {
    return this.state.verdict;
  }

  get summaryHeader(): string {
    return this.state.summaryHeader;
  }

  get publishedReceipt(): PublishedReviewReceipt | null {
    return this.state.publishedReceipt;
  }

  get lastError(): ReviewSubmissionError | null {
    return this.state.lastError;
  }

  stageDraft(draft: DraftCommentInput): Result<ReviewSession, DomainError> {
    if (this.state.phase === 'submitting') {
      return err(new DomainError('INVALID_STATE_TRANSITION', 'Cannot stage draft while submitting'));
    }
    const body = draft.body.trim();
    if (body.length === 0) {
      return err(new DomainError('INVALID_DRAFT', 'Draft body must be non-empty'));
    }
    if (!Number.isInteger(draft.line) || draft.line < 1) {
      return err(new DomainError('INVALID_DRAFT', `Draft line must be >= 1, got ${draft.line}`));
    }
    if (
      draft.startLine !== undefined &&
      (!Number.isInteger(draft.startLine) || draft.startLine > draft.line || draft.startLine < 1)
    ) {
      return err(
        new DomainError('INVALID_DRAFT', `Draft startLine (${draft.startLine}) must be in [1, ${draft.line}]`),
      );
    }

    const file = normalizePosixPath(draft.file);
    const patch = this.state.patches.get(file);
    const isInline =
      patch !== undefined &&
      (draft.startLine !== undefined
        ? patch.containsRange(draft.startLine, draft.line, draft.side)
        : patch.containsLine(draft.line, draft.side));

    const placement = isInline ? 'inline' : 'summary';
    const badge = isInline ? 'Inline Thread' : 'Summary-Attached';
    const summaryTag = `[C4: ${draft.fqn} @ ${file}:${draft.line}]`;

    const staged: StagedReviewDraft = {
      id: draft.id,
      file,
      line: draft.line,
      side: draft.side,
      ...(draft.startLine !== undefined ? { startLine: draft.startLine } : {}),
      ...(draft.startSide !== undefined ? { startSide: draft.startSide } : {}),
      fqn: draft.fqn,
      body,
      placement,
      badge,
      summaryTag,
    };

    const nextDrafts = Object.freeze([...this.state.drafts.filter((d) => d.id !== draft.id), staged]);
    return ok(
      new ReviewSession({
        ...this.state,
        phase: 'staging',
        drafts: nextDrafts,
      }),
    );
  }

  removeDraft(draftId: string): Result<ReviewSession, DomainError> {
    const exists = this.state.drafts.some((d) => d.id === draftId);
    if (!exists) {
      return err(new DomainError('DRAFT_NOT_FOUND', `Draft not found: "${draftId}"`));
    }
    const nextDrafts = Object.freeze(this.state.drafts.filter((d) => d.id !== draftId));
    const nextPhase: ReviewSessionPhase =
      nextDrafts.length === 0 && this.state.summaryHeader.trim().length === 0 ? 'idle' : 'staging';
    return ok(
      new ReviewSession({
        ...this.state,
        phase: nextPhase,
        drafts: nextDrafts,
      }),
    );
  }

  setVerdict(verdict: ReviewVerdict): ReviewSession {
    return new ReviewSession({
      ...this.state,
      verdict,
    });
  }

  setSummaryHeader(header: string): ReviewSession {
    const nextPhase: ReviewSessionPhase =
      this.state.phase === 'idle' && header.trim().length > 0 ? 'staging' : this.state.phase;
    return new ReviewSession({
      ...this.state,
      phase: nextPhase,
      summaryHeader: header,
    });
  }

  partitionedDrafts(): PartitionedReviewPlan {
    return {
      inline: Object.freeze(this.state.drafts.filter((d) => d.placement === 'inline')),
      summary: Object.freeze(this.state.drafts.filter((d) => d.placement === 'summary')),
    };
  }

  buildReviewPayload(): Result<SubmittedReviewPayload, DomainError> {
    const { inline, summary } = this.partitionedDrafts();
    const header = this.state.summaryHeader.trim();

    if (inline.length === 0 && summary.length === 0 && header.length === 0 && this.state.verdict !== 'APPROVE') {
      return err(new DomainError('EMPTY_REVIEW_PAYLOAD', 'Cannot submit an empty review without comments or summary'));
    }

    const comments: InlineReviewComment[] = inline.map((draft) => ({
      path: draft.file,
      line: draft.line,
      side: draft.side,
      ...(draft.startLine !== undefined
        ? { startLine: draft.startLine, startSide: draft.startSide ?? draft.side }
        : {}),
      body: draft.body,
    }));

    const summaryLines = summary.map(
      (draft) =>
        `- [C4: ${draft.fqn} @ https://github.com/${this.state.owner}/${this.state.repo}/blob/${this.state.headSha}/${draft.file}#L${draft.line}] ${draft.body}`,
    );

    const bodyParts: string[] = [];
    if (header.length > 0) {
      bodyParts.push(header);
    }
    if (summaryLines.length > 0) {
      bodyParts.push(summaryLines.join('\n'));
    }

    return ok({
      commitId: this.state.headSha,
      event: this.state.verdict,
      body: bodyParts.join('\n\n'),
      comments: Object.freeze(comments),
    });
  }

  beginSubmission(): Result<{ session: ReviewSession; payload: SubmittedReviewPayload }, DomainError> {
    if (this.state.phase === 'submitting' || this.state.phase === 'published') {
      return err(
        new DomainError('INVALID_STATE_TRANSITION', `Cannot begin submission from phase "${this.state.phase}"`),
      );
    }
    const payloadResult = this.buildReviewPayload();
    if (!payloadResult.ok) {
      return payloadResult;
    }
    return ok({
      session: new ReviewSession({
        ...this.state,
        phase: 'submitting',
        lastError: null,
      }),
      payload: payloadResult.value,
    });
  }

  markPublished(receipt: PublishedReviewReceipt): Result<ReviewSession, DomainError> {
    if (this.state.phase !== 'submitting') {
      return err(new DomainError('INVALID_STATE_TRANSITION', `Cannot markPublished from phase "${this.state.phase}"`));
    }
    return ok(
      new ReviewSession({
        ...this.state,
        phase: 'published',
        drafts: Object.freeze([]),
        summaryHeader: '',
        publishedReceipt: receipt,
        lastError: null,
      }),
    );
  }

  markSubmissionFailed(
    error: ReviewSubmissionError,
  ): Result<{ session: ReviewSession; requiresCredentialClear: boolean }, DomainError> {
    if (this.state.phase !== 'submitting') {
      return err(
        new DomainError('INVALID_STATE_TRANSITION', `Cannot markSubmissionFailed from phase "${this.state.phase}"`),
      );
    }
    const requiresCredentialClear = error.statusCode === 401;
    return ok({
      session: new ReviewSession({
        ...this.state,
        phase: 'submission_failed',
        lastError: error,
      }),
      requiresCredentialClear,
    });
  }
}
