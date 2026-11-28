import { describe, expect, it } from 'vitest';
import { DomainError, ReviewSession, UnifiedDiffPatch } from '../../packages/core/src/index.js';

const MODEL_PATCH = UnifiedDiffPatch.parse(
  'architecture/model.c4',
  [
    '@@ -10,5 +10,7 @@',
    '   component billing {',
    '-    title "Billing"',
    '+    title "Payments"',
    '+    description "Renamed"',
    '     metadata {',
    '       source "src/billing/index.ts"',
    '+      owner "core"',
    '     }',
    '   }',
  ].join('\n'),
);

const BILLING_PATCH = UnifiedDiffPatch.parse(
  'src/billing/index.ts',
  [
    '@@ -10,4 +10,6 @@',
    ' export function charge(amount: number) {',
    '-  return amount * 100;',
    '+  if (amount <= 0) {',
    '+    throw new Error("Invalid amount");',
    '+  }',
    '   return amount * 100;',
    ' }',
  ].join('\n'),
);

describe('AC-7 & AC-8 UnifiedDiffPatch & ReviewSession', () => {
  const patches = new Map([
    ['architecture/model.c4', MODEL_PATCH],
    ['src/billing/index.ts', BILLING_PATCH],
  ]);

  function createSession() {
    return ReviewSession.create({
      owner: 'acme',
      repo: 'widget',
      headSha: 'deadbeef1234567890',
      patches,
      verdict: 'REQUEST_CHANGES',
    });
  }

  it('partitions FIX-AC7-PATCH drafts into inline vs summary with deterministic badges', () => {
    let session = createSession();
    const r1 = session.stageDraft({
      id: 'draftA',
      file: 'architecture/model.c4',
      line: 14,
      side: 'RIGHT',
      fqn: 'c1.sys.c2.api.c3.billing',
      body: 'Rename rationale?',
    });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    session = r1.value;

    const r2 = session.stageDraft({
      id: 'draftB',
      file: 'src/billing/index.ts',
      line: 12,
      side: 'RIGHT',
      fqn: 'c1.sys.c2.api.c3.billing',
      body: 'Guard null amount',
    });
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    session = r2.value;

    const r3 = session.stageDraft({
      id: 'draftC',
      file: 'architecture/model.c4',
      line: 2,
      side: 'RIGHT',
      fqn: 'c1.sys',
      body: 'Check C1 boundary',
    });
    expect(r3.ok).toBe(true);
    if (!r3.ok) return;
    session = r3.value;

    const plan = session.partitionedDrafts();
    expect(plan.inline.map((d) => [d.id, d.placement, d.badge])).toEqual([
      ['draftA', 'inline', 'Inline Thread'],
      ['draftB', 'inline', 'Inline Thread'],
    ]);
    expect(plan.summary.map((d) => [d.id, d.placement, d.badge, d.summaryTag])).toEqual([
      ['draftC', 'summary', 'Summary-Attached', '[C4: c1.sys @ architecture/model.c4:2]'],
    ]);

    const payloadRes = session.buildReviewPayload();
    expect(payloadRes.ok).toBe(true);
    if (!payloadRes.ok) return;
    expect(payloadRes.value.commitId).toBe('deadbeef1234567890');
    expect(payloadRes.value.event).toBe('REQUEST_CHANGES');
    expect(payloadRes.value.comments).toHaveLength(2);
    expect(payloadRes.value.body).toContain(
      '[C4: c1.sys @ https://github.com/acme/widget/blob/deadbeef1234567890/architecture/model.c4#L2]',
    );
  });

  it('M7.1 rejects off-by-one hunk boundaries (lines 9 and 17) to summary, M7.2 accepts deleted LEFT line 11', () => {
    let session = createSession();
    for (const [id, line, side] of [
      ['before', 9, 'RIGHT'],
      ['after', 17, 'RIGHT'],
      ['deletedLeft', 11, 'LEFT'],
    ] as const) {
      const res = session.stageDraft({
        id,
        file: 'src/billing/index.ts',
        line,
        side,
        fqn: 'c1.sys.c2.api.c3.billing',
        body: `Comment ${id}`,
      });
      expect(res.ok).toBe(true);
      if (res.ok) session = res.value;
    }

    const plan = session.partitionedDrafts();
    expect(plan.inline.map((d) => d.id)).toEqual(['deletedLeft']);
    expect(plan.summary.map((d) => d.id)).toEqual(['before', 'after']);
  });

  it('M8.1 multi-line range, M8.2 422/401 draft retention & credential clear, M8.3 summary-only & markPublished', () => {
    let session = createSession();
    const r1 = session.stageDraft({
      id: 'multi',
      file: 'src/billing/index.ts',
      startLine: 11,
      line: 13,
      side: 'RIGHT',
      fqn: 'c1.sys.c2.api.c3.billing',
      body: 'Multi-line',
    });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    session = r1.value;

    const beginRes = session.beginSubmission();
    expect(beginRes.ok).toBe(true);
    if (!beginRes.ok) return;
    expect(beginRes.value.payload.comments[0]).toEqual({
      path: 'src/billing/index.ts',
      line: 13,
      side: 'RIGHT',
      startLine: 11,
      startSide: 'RIGHT',
      body: 'Multi-line',
    });
    session = beginRes.value.session;

    const fail401 = session.markSubmissionFailed({ statusCode: 401, message: 'Unauthorized' });
    expect(fail401.ok).toBe(true);
    if (!fail401.ok) return;
    expect(fail401.value.requiresCredentialClear).toBe(true);
    expect(fail401.value.session.partitionedDrafts().inline).toHaveLength(1);
    session = fail401.value.session;

    const retryBegin = session.beginSubmission();
    expect(retryBegin.ok).toBe(true);
    if (!retryBegin.ok) return;
    const pub = retryBegin.value.session.markPublished({
      id: 99,
      htmlUrl: 'https://github.com/acme/widget/pull/42#pullrequestreview-99',
    });
    expect(pub.ok).toBe(true);
    if (!pub.ok) return;
    expect(pub.value.partitionedDrafts().inline).toEqual([]);

    // M8.3 summary-only review
    const summaryOnly = createSession().setSummaryHeader('Looks good overall');
    const summaryPayload = summaryOnly.buildReviewPayload();
    expect(summaryPayload.ok).toBe(true);
    if (!summaryPayload.ok) return;
    expect(summaryPayload.value.comments).toEqual([]);
    expect(summaryPayload.value.body).toBe('Looks good overall');

    // Empty review rejected
    const emptyErr = createSession().beginSubmission();
    expect(emptyErr.ok).toBe(false);
    if (!emptyErr.ok) {
      expect(emptyErr.error).toBeInstanceOf(DomainError);
      expect(emptyErr.error.code).toBe('EMPTY_REVIEW_PAYLOAD');
    }
  });
});
