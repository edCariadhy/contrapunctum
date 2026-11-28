import type { ScreenState } from '../domain/studio-session.js';

export interface ScreenStatesProps {
  readonly screenState: ScreenState;
  readonly nowMs?: number;
  readonly onSwitchToFullDiff: () => void;
  readonly onOpenPatModal: () => void;
}

export function ScreenStates(props: ScreenStatesProps) {
  const nowMs = props.nowMs ?? Date.now();

  if (props.screenState.kind === 'loading') {
    const activePhase = props.screenState.phase;
    const phases = ['fetching', 'parsing', 'diffing', 'layout'] as const;
    return (
      <section aria-label="Loading Architecture Delta" style={{ padding: '24px' }}>
        <h2 style={{ fontSize: '18px', marginTop: 0 }}>Compiling Architecture Comparison</h2>
        <ol style={{ display: 'flex', gap: '12px', listStyle: 'none', padding: 0 }}>
          {phases.map((p) => (
            <li
              key={p}
              className="cp-mono"
              style={{
                padding: '6px 10px',
                borderRadius: '6px',
                border: '1px solid var(--cp-border-default)',
                fontWeight: p === activePhase ? 700 : 400,
              }}
            >
              {p}
            </li>
          ))}
        </ol>
        <div aria-live="polite" aria-atomic="true">
          {props.screenState.detail}
        </div>
      </section>
    );
  }

  if (props.screenState.kind === 'empty') {
    return (
      <section aria-label="Empty Architecture Delta" style={{ padding: '24px' }}>
        <h2 style={{ fontSize: '18px', marginTop: 0 }}>
          {props.screenState.reason === 'no-delta'
            ? 'No architectural deltas between refs'
            : 'No LikeC4 models matched coveredGlobs'}
        </h2>
        <p style={{ color: 'var(--cp-text-secondary)' }}>
          {props.screenState.reason === 'no-delta'
            ? 'The base and head snapshots produced zero element or relation changes.'
            : 'Verify your contrapunctum.config.json coveredGlobs configuration.'}
        </p>
        {props.screenState.canSwitchToFullDiff && (
          <button type="button" className="cp-btn cp-btn-primary" onClick={props.onSwitchToFullDiff}>
            Switch to Full-View Mode
          </button>
        )}
      </section>
    );
  }

  if (props.screenState.kind === 'error') {
    const { error, rateLimitWindow } = props.screenState;
    const sortedDiagnostics = [...(error.diagnostics ?? [])].sort((a, b) =>
      a.file !== b.file ? (a.file < b.file ? -1 : 1) : a.line !== b.line ? a.line - b.line : a.code < b.code ? -1 : 1,
    );

    return (
      <section role="alert" aria-label="Studio Error Diagnostics" style={{ padding: '24px' }}>
        <h2 style={{ fontSize: '18px', marginTop: 0 }}>
          {error.kind === 'rate-limit' ? 'GitHub API Rate Limit Exceeded' : 'Unable to Render Architecture Delta'}
        </h2>
        <p>{error.message}</p>

        {rateLimitWindow && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
            <span className="cp-mono" data-testid="rate-limit-countdown">
              {`Reset in ${rateLimitWindow.formatCountdown(nowMs)}`}
            </span>
            <button type="button" className="cp-btn cp-btn-primary" onClick={props.onOpenPatModal}>
              Enter PAT
            </button>
          </div>
        )}

        {error.kind === 'auth-401' && (
          <button type="button" className="cp-btn cp-btn-primary" onClick={props.onOpenPatModal}>
            Enter PAT
          </button>
        )}

        {sortedDiagnostics.length > 0 && (
          <ul data-testid="diagnostics-list" className="cp-mono" style={{ paddingLeft: '18px' }}>
            {sortedDiagnostics.map((d, idx) => (
              <li key={`${d.file}-${d.line}-${d.code}-${idx}`}>{`${d.file}:${d.line}:${d.code} — ${d.message}`}</li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  return null;
}
