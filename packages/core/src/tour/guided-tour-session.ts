import { DomainError, type Result, err, ok } from '../errors.js';

export type TourPhase = 'inactive' | 'paused' | 'playing' | 'exited';

export interface TourStep {
  readonly view: string;
  readonly targetFqn?: string;
  readonly dynamicStep?: number;
  readonly notes: string;
}

export interface InputGuardContext {
  readonly isEditableTarget?: boolean;
}

const DEFAULT_CAMERA_DURATION_MS = 350;

export class GuidedTourSession {
  readonly phase: TourPhase;
  readonly currentIndex: number;
  readonly steps: readonly TourStep[];
  readonly prefersReducedMotion: boolean;

  private constructor(params: {
    phase: TourPhase;
    currentIndex: number;
    steps: readonly TourStep[];
    prefersReducedMotion: boolean;
  }) {
    this.phase = params.phase;
    this.currentIndex = params.currentIndex;
    this.steps = params.steps;
    this.prefersReducedMotion = params.prefersReducedMotion;
  }

  static inactive(prefersReducedMotion = false): GuidedTourSession {
    return new GuidedTourSession({
      phase: 'inactive',
      currentIndex: 0,
      steps: Object.freeze([]),
      prefersReducedMotion,
    });
  }

  start(
    steps: readonly TourStep[],
    options?: { readonly prefersReducedMotion?: boolean },
  ): Result<GuidedTourSession, DomainError> {
    if (steps.length === 0) {
      return err(new DomainError('EMPTY_TOUR', 'GuidedTourSession requires at least one step'));
    }
    return ok(
      new GuidedTourSession({
        phase: 'paused',
        currentIndex: 0,
        steps: Object.freeze([...steps]),
        prefersReducedMotion: options?.prefersReducedMotion ?? this.prefersReducedMotion,
      }),
    );
  }

  next(ctx?: InputGuardContext): GuidedTourSession {
    if (ctx?.isEditableTarget === true || !this.isActive()) {
      return this;
    }
    const clamped = Math.min(this.steps.length - 1, this.currentIndex + 1);
    return clamped === this.currentIndex ? this : new GuidedTourSession({ ...this, currentIndex: clamped });
  }

  prev(ctx?: InputGuardContext): GuidedTourSession {
    if (ctx?.isEditableTarget === true || !this.isActive()) {
      return this;
    }
    const clamped = Math.max(0, this.currentIndex - 1);
    return clamped === this.currentIndex ? this : new GuidedTourSession({ ...this, currentIndex: clamped });
  }

  jumpTo(index: number): GuidedTourSession {
    if (!this.isActive()) {
      return this;
    }
    const clamped = Math.max(0, Math.min(this.steps.length - 1, Math.trunc(index)));
    return clamped === this.currentIndex ? this : new GuidedTourSession({ ...this, currentIndex: clamped });
  }

  togglePlay(ctx?: InputGuardContext): GuidedTourSession {
    if (ctx?.isEditableTarget === true || !this.isActive()) {
      return this;
    }
    return new GuidedTourSession({
      ...this,
      phase: this.phase === 'playing' ? 'paused' : 'playing',
    });
  }

  tick(): GuidedTourSession {
    if (this.phase !== 'playing') {
      return this;
    }
    if (this.currentIndex >= this.steps.length - 1) {
      return new GuidedTourSession({
        ...this,
        phase: 'paused',
      });
    }
    const nextIndex = this.currentIndex + 1;
    const nextPhase: TourPhase = nextIndex >= this.steps.length - 1 ? 'paused' : 'playing';
    return new GuidedTourSession({
      ...this,
      currentIndex: nextIndex,
      phase: nextPhase,
    });
  }

  exit(): GuidedTourSession {
    if (!this.isActive()) {
      return this;
    }
    return new GuidedTourSession({
      ...this,
      phase: 'exited',
    });
  }

  currentStep(): TourStep | null {
    if (!this.isActive()) {
      return null;
    }
    return this.steps[this.currentIndex] ?? null;
  }

  progressLabel(): string {
    if (this.steps.length === 0) {
      return '0 / 0';
    }
    return `${this.currentIndex + 1} / ${this.steps.length}`;
  }

  ariaAnnouncement(): string {
    const step = this.currentStep();
    if (!step) {
      return '';
    }
    return `Step ${this.progressLabel()}: ${step.notes}`;
  }

  cameraDurationMs(): number {
    return this.prefersReducedMotion ? 0 : DEFAULT_CAMERA_DURATION_MS;
  }

  syncedC3TargetFqn(): string | null {
    return this.currentStep()?.targetFqn ?? null;
  }

  private isActive(): boolean {
    return this.phase === 'paused' || this.phase === 'playing';
  }
}
