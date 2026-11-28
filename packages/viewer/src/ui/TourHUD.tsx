import type { ContentSanitizerPort } from '../domain/ports.js';
import type { TourController } from '../domain/tour-controller.js';

export interface TourHUDProps {
  readonly tour: TourController;
  readonly sanitizer: ContentSanitizerPort;
  readonly onPrev: () => void;
  readonly onNext: () => void;
  readonly onTogglePlay: () => void;
  readonly onExit: () => void;
}

export function TourHUD(props: TourHUDProps) {
  const step = props.tour.currentStep();
  const safeNotes = props.sanitizer.sanitizeMarkdown(step?.notes ?? step?.targetFqn ?? step?.view ?? '');

  return (
    <section aria-label="Guided Presentation Tour" className="cp-tour-hud">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
        <strong className="cp-mono" data-testid="tour-step-counter">
          {props.tour.stepCounterText()}
        </strong>
        <span className="cp-mono" style={{ fontSize: '12px', color: 'var(--cp-text-muted)' }}>
          {step?.view ?? 'overview'}
        </span>
      </div>

      <p
        data-testid="tour-speaker-notes"
        style={{ margin: 0, fontSize: '14px', lineHeight: '20px' }}
        // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized via ContentSanitizerPort
        dangerouslySetInnerHTML={{ __html: safeNotes }}
      />

      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <button type="button" className="cp-btn" onClick={props.onPrev} disabled={props.tour.stepIndex() === 0}>
          Prev (←)
        </button>
        <button type="button" className="cp-btn" onClick={props.onTogglePlay}>
          {props.tour.isPlaying() ? 'Pause (Space)' : 'Play (Space)'}
        </button>
        <button
          type="button"
          className="cp-btn"
          onClick={props.onNext}
          disabled={props.tour.stepIndex() >= Math.max(0, props.tour.totalSteps() - 1)}
        >
          Next (→)
        </button>
        <button type="button" className="cp-btn" onClick={props.onExit}>
          Exit Tour (Esc)
        </button>
      </div>

      <div aria-live="polite" aria-atomic="true" className="cp-sr-only" data-testid="tour-aria-live">
        {props.tour.ariaAnnouncement()}
      </div>
    </section>
  );
}
