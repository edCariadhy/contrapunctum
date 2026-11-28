import type { ReviewVerdict } from '../domain/ports.js';
import type { ReviewTrayAggregate } from '../domain/review-tray.js';

export interface ReviewTrayProps {
  readonly tray: ReviewTrayAggregate;
  readonly isOffline: boolean;
  readonly hasPat: boolean;
  readonly onRemoveDraft: (draftId: string) => void;
  readonly onChangeVerdict: (verdict: ReviewVerdict) => void;
  readonly onChangeSummaryBody: (body: string) => void;
  readonly onSubmitReview: () => void;
}

export function ReviewTray(props: ReviewTrayProps) {
  const { tray } = props;
  const verdicts: readonly ReviewVerdict[] = ['COMMENT', 'APPROVE', 'REQUEST_CHANGES'];

  return (
    <div data-testid="review-tray" style={{ display: 'grid', gap: '12px' }}>
      <h3 style={{ fontSize: '14px', margin: 0 }}>{`Review Tray (${tray.drafts.length})`}</h3>

      {tray.lastPublishedReceipt && (
        <div
          data-testid="published-receipt"
          style={{
            padding: '10px',
            borderRadius: '6px',
            border: '1px solid var(--cp-diff-added-stroke)',
            background: 'var(--cp-diff-added-fill)',
            color: 'var(--cp-diff-added-text)',
          }}
        >
          Review published:{' '}
          <a href={tray.lastPublishedReceipt.htmlUrl} target="_blank" rel="noreferrer">
            {tray.lastPublishedReceipt.htmlUrl}
          </a>
        </div>
      )}

      {tray.lastError && (
        <div
          role="alert"
          data-testid="review-submit-error"
          style={{
            padding: '10px',
            borderRadius: '6px',
            border: '1px solid var(--cp-diff-removed-stroke)',
            background: 'var(--cp-diff-removed-fill)',
            color: 'var(--cp-diff-removed-text)',
          }}
        >
          {`HTTP ${tray.lastError.status}: ${tray.lastError.message}`}
        </div>
      )}

      {tray.drafts.length === 0 ? (
        <p style={{ fontSize: '13px', color: 'var(--cp-text-muted)', margin: 0 }}>
          No staged review drafts yet. Add comments from Inspector or C3 Diff Hunks.
        </p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '8px' }}>
          {tray.drafts.map((draft) => (
            <li
              key={draft.id}
              data-testid={`draft-card-${draft.id}`}
              style={{
                border: '1px solid var(--cp-border-default)',
                borderRadius: '6px',
                padding: '10px',
                display: 'grid',
                gap: '6px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <span className={draft.placement === 'inline' ? 'cp-badge-inline' : 'cp-badge-summary'}>
                  {draft.badge}
                </span>
                <button
                  type="button"
                  className="cp-btn"
                  aria-label={`Remove draft ${draft.id}`}
                  onClick={() => props.onRemoveDraft(draft.id)}
                >
                  Remove
                </button>
              </div>
              <div className="cp-mono" style={{ fontSize: '12px', color: 'var(--cp-text-muted)' }}>
                {draft.placement === 'summary' ? draft.toSummaryTag() : draft.toAnchorKey()}
              </div>
              <div style={{ fontSize: '13px' }}>{draft.body}</div>
            </li>
          ))}
        </ul>
      )}

      <fieldset style={{ border: '1px solid var(--cp-border-default)', borderRadius: '6px', padding: '8px 10px' }}>
        <legend style={{ fontSize: '12px', fontWeight: 600 }}>Verdict</legend>
        <div style={{ display: 'grid', gap: '6px' }}>
          {verdicts.map((v) => (
            <label key={v} style={{ display: 'flex', alignItems: 'center', gap: '8px', minHeight: '44px' }}>
              <input
                type="radio"
                name="review-verdict"
                value={v}
                checked={tray.verdict === v}
                onChange={() => props.onChangeVerdict(v)}
              />
              <span className="cp-mono" style={{ fontSize: '12px' }}>
                {v}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label style={{ display: 'grid', gap: '4px' }}>
        <span style={{ fontSize: '12px', fontWeight: 600 }}>Overall Review Summary</span>
        <textarea
          aria-label="Overall review summary"
          rows={3}
          value={tray.summaryBody}
          onChange={(e) => props.onChangeSummaryBody(e.target.value)}
          placeholder="Optional overall architecture review summary..."
          style={{ width: '100%', padding: '8px', fontSize: '13px' }}
        />
      </label>

      {props.isOffline ? (
        <div data-testid="offline-submit-notice" style={{ fontSize: '12px', color: 'var(--cp-text-muted)' }}>
          GitHub PR review submission is disabled in Offline Local Git mode.
        </div>
      ) : (
        <button
          type="button"
          className="cp-btn cp-btn-primary"
          disabled={tray.isSubmitting || !tray.canSubmit(false, props.hasPat)}
          onClick={props.onSubmitReview}
        >
          {tray.isSubmitting ? 'Submitting...' : 'Submit Review'}
        </button>
      )}
    </div>
  );
}
