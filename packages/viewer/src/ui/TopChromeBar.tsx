import type { ThemeMode, ViewScope } from '../domain/studio-session.js';
import type { StudioMode } from '../domain/tour-controller.js';
import { type StudioRouteTarget, StudioTargetDescriptor } from '../domain/value-objects.js';

export interface TopChromeBarProps {
  readonly target: StudioRouteTarget | null;
  readonly mode: StudioMode;
  readonly viewScope: ViewScope;
  readonly theme: ThemeMode;
  readonly hasPat: boolean;
  readonly stagedCount: number;
  readonly canExportSvg: boolean;
  readonly onToggleMode: (mode: StudioMode) => void;
  readonly onChangeViewScope: (scope: ViewScope) => void;
  readonly onToggleTheme: () => void;
  readonly onOpenPatModal: () => void;
  readonly onExportSvg: () => void;
  readonly onOpenReviewTray: () => void;
}

export function TopChromeBar(props: TopChromeBarProps) {
  const descriptor = props.target ? StudioTargetDescriptor.from(props.target) : null;
  const isOffline = descriptor?.isOffline() ?? false;

  return (
    <header className="cp-topbar">
      <div className="cp-topbar-group">
        <span className="cp-mono" data-testid="target-pill">
          {descriptor ? descriptor.badgeLabel() : 'Contrapunctum Studio'}
        </span>
        <fieldset
          aria-label="Studio Mode"
          className="cp-topbar-group"
          style={{ border: 'none', margin: 0, padding: 0 }}
        >
          <button
            type="button"
            className="cp-btn"
            aria-pressed={props.mode === 'pr-review'}
            onClick={() => props.onToggleMode('pr-review')}
          >
            PR Delta Review
          </button>
          <button
            type="button"
            className="cp-btn"
            aria-pressed={props.mode === 'guided-tour'}
            onClick={() => props.onToggleMode('guided-tour')}
          >
            Guided Tour
          </button>
        </fieldset>
      </div>

      <div className="cp-topbar-group">
        <button
          type="button"
          className="cp-btn"
          aria-pressed={props.viewScope === 'delta-1hop'}
          onClick={() => props.onChangeViewScope('delta-1hop')}
        >
          1-Hop Delta
        </button>
        <button
          type="button"
          className="cp-btn"
          aria-pressed={props.viewScope === 'full-diff'}
          onClick={() => props.onChangeViewScope('full-diff')}
        >
          Full-View Diff
        </button>
        <button type="button" className="cp-btn" aria-pressed={props.theme === 'dark'} onClick={props.onToggleTheme}>
          {props.theme === 'dark' ? 'Dark' : 'Light'}
        </button>
      </div>

      <div className="cp-topbar-group">
        {!isOffline && (
          <button type="button" className="cp-btn" onClick={props.onOpenPatModal}>
            {props.hasPat ? 'PAT Active' : 'Enter PAT'}
          </button>
        )}
        <button type="button" className="cp-btn" disabled={!props.canExportSvg} onClick={props.onExportSvg}>
          Export SVG
        </button>
        {!isOffline && (
          <button type="button" className="cp-btn cp-btn-primary" onClick={props.onOpenReviewTray}>
            {`Submit Review (${props.stagedCount})`}
          </button>
        )}
      </div>
    </header>
  );
}
