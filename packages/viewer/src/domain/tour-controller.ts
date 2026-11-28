// packages/viewer/src/domain/tour-controller.ts — Pure Guided Tour Controller & Keyboard Spec
// Zero imports of react, dompurify, window, document, localStorage, sessionStorage, fetch, Worker, or node:*.

import type { ArchSnapshotModel, DynamicViewModel, TourDefinition, TourStepConfig } from './ports.js';

export type StudioMode = 'pr-review' | 'guided-tour';

export interface KeyboardDispatchContext {
  readonly key: string;
  readonly targetTagName?: string;
  readonly isContentEditable?: boolean;
  readonly mode: StudioMode;
}

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * Specification enforcing input-focus isolation (M6.2) so typing inside review
 * comment textareas or PAT inputs never advances, pauses, or exits a Guided Tour.
 */
export class KeyboardDispatchSpec {
  isEditableTarget(ctx: Pick<KeyboardDispatchContext, 'targetTagName' | 'isContentEditable'>): boolean {
    return KeyboardDispatchSpec.isEditableTarget(ctx);
  }

  isSatisfiedBy(ctx: KeyboardDispatchContext): boolean {
    return KeyboardDispatchSpec.isSatisfiedBy(ctx);
  }

  static isEditableTarget(ctx: Pick<KeyboardDispatchContext, 'targetTagName' | 'isContentEditable'>): boolean {
    if (ctx.isContentEditable === true) {
      return true;
    }
    if (ctx.targetTagName && EDITABLE_TAGS.has(ctx.targetTagName.toUpperCase())) {
      return true;
    }
    return false;
  }

  static isSatisfiedBy(ctx: KeyboardDispatchContext): boolean {
    if (KeyboardDispatchSpec.isEditableTarget(ctx)) {
      return false;
    }
    if (ctx.mode !== 'guided-tour') {
      return ctx.key === 'Backspace';
    }
    return (
      ctx.key === 'ArrowRight' ||
      ctx.key === 'ArrowLeft' ||
      ctx.key === ' ' ||
      ctx.key === 'Space' ||
      ctx.key === 'Escape'
    );
  }
}

export type TourKeyAction = 'next' | 'prev' | 'toggle-play' | 'exit' | 'none';

export interface TourKeyOutcome {
  readonly controller: TourController;
  readonly handled: boolean;
  readonly action: TourKeyAction;
}

/**
 * Pure Guided Tour entity managing declarative or auto-derived C1->C3 + dynamic view tours,
 * strict index clamping [0, steps.length - 1] (M6.1), reduced-motion timing, and C3 drawer sync.
 */
export class TourController {
  private constructor(
    readonly tourId: string,
    readonly title: string,
    readonly steps: readonly TourStepConfig[],
    private readonly _stepIndex: number,
    private readonly _playing: boolean,
    private readonly _active: boolean,
    readonly prefersReducedMotion: boolean,
  ) {}

  static fromConfig(
    tours: readonly TourDefinition[],
    snapshot?: ArchSnapshotModel,
    dynamicViews?: readonly DynamicViewModel[],
    prefersReducedMotion = false,
  ): TourController {
    const primary = tours[0];
    if (primary && primary.steps.length > 0) {
      return new TourController(primary.id, primary.title, [...primary.steps], 0, false, true, prefersReducedMotion);
    }

    const derived: TourStepConfig[] = [];
    if (snapshot) {
      const sorted = [...snapshot.elements].sort((a, b) => (a.fqn < b.fqn ? -1 : a.fqn > b.fqn ? 1 : 0));
      for (const el of sorted) {
        derived.push({
          view: el.kind === 'system' ? 'c1_context' : el.kind === 'container' ? 'c2_container' : 'c3_component',
          targetFqn: el.fqn,
          notes: el.description ?? `${el.title} (${el.kind})`,
        });
      }
    }

    if (dynamicViews) {
      for (const dv of dynamicViews) {
        for (const step of dv.steps) {
          derived.push({
            view: dv.id,
            targetFqn: step.targetFqn,
            dynamicStep: step.stepNumber,
            notes: step.notes ?? step.label,
          });
        }
      }
    }

    return new TourController(
      'auto-derived',
      'Architecture Walkthrough',
      derived,
      0,
      false,
      derived.length > 0,
      prefersReducedMotion,
    );
  }

  stepIndex(): number {
    return this._stepIndex;
  }

  totalSteps(): number {
    return this.steps.length;
  }

  isPlaying(): boolean {
    return this._playing;
  }

  isActive(): boolean {
    return this._active;
  }

  currentStep(): TourStepConfig | null {
    if (this.steps.length === 0) {
      return null;
    }
    return this.steps[this._stepIndex] ?? null;
  }

  next(): TourController {
    if (this.steps.length === 0) {
      return this;
    }
    const clamped = Math.min(this.steps.length - 1, this._stepIndex + 1);
    if (clamped === this._stepIndex) {
      return this._playing
        ? new TourController(
            this.tourId,
            this.title,
            this.steps,
            clamped,
            false,
            this._active,
            this.prefersReducedMotion,
          )
        : this;
    }
    return new TourController(
      this.tourId,
      this.title,
      this.steps,
      clamped,
      this._playing,
      this._active,
      this.prefersReducedMotion,
    );
  }

  prev(): TourController {
    if (this.steps.length === 0) {
      return this;
    }
    const clamped = Math.max(0, this._stepIndex - 1);
    if (clamped === this._stepIndex) {
      return this;
    }
    return new TourController(
      this.tourId,
      this.title,
      this.steps,
      clamped,
      this._playing,
      this._active,
      this.prefersReducedMotion,
    );
  }

  goTo(index: number): TourController {
    if (this.steps.length === 0) {
      return this;
    }
    const clamped = Math.max(0, Math.min(this.steps.length - 1, Math.trunc(index)));
    return new TourController(
      this.tourId,
      this.title,
      this.steps,
      clamped,
      this._playing,
      this._active,
      this.prefersReducedMotion,
    );
  }

  togglePlay(): TourController {
    if (this.steps.length === 0) {
      return this;
    }
    return new TourController(
      this.tourId,
      this.title,
      this.steps,
      this._stepIndex,
      !this._playing,
      this._active,
      this.prefersReducedMotion,
    );
  }

  pause(): TourController {
    if (!this._playing) {
      return this;
    }
    return new TourController(
      this.tourId,
      this.title,
      this.steps,
      this._stepIndex,
      false,
      this._active,
      this.prefersReducedMotion,
    );
  }

  exit(): TourController {
    return new TourController(
      this.tourId,
      this.title,
      this.steps,
      this._stepIndex,
      false,
      false,
      this.prefersReducedMotion,
    );
  }

  enter(): TourController {
    return new TourController(
      this.tourId,
      this.title,
      this.steps,
      this._stepIndex,
      this._playing,
      true,
      this.prefersReducedMotion,
    );
  }

  withReducedMotion(reduced: boolean): TourController {
    if (reduced === this.prefersReducedMotion) {
      return this;
    }
    return new TourController(
      this.tourId,
      this.title,
      this.steps,
      this._stepIndex,
      this._playing,
      this._active,
      reduced,
    );
  }

  handleKey(ctx: KeyboardDispatchContext): TourKeyOutcome {
    if (!KeyboardDispatchSpec.isSatisfiedBy(ctx)) {
      return { controller: this, handled: false, action: 'none' };
    }
    if (ctx.mode !== 'guided-tour') {
      return { controller: this, handled: false, action: 'none' };
    }

    switch (ctx.key) {
      case 'ArrowRight':
        return { controller: this.next(), handled: true, action: 'next' };
      case 'ArrowLeft':
        return { controller: this.prev(), handled: true, action: 'prev' };
      case ' ':
      case 'Space':
        return { controller: this.togglePlay(), handled: true, action: 'toggle-play' };
      case 'Escape':
        return { controller: this.exit(), handled: true, action: 'exit' };
      default:
        return { controller: this, handled: false, action: 'none' };
    }
  }

  stepCounterText(): string {
    if (this.steps.length === 0) {
      return '0 / 0';
    }
    return `${this._stepIndex + 1} / ${this.steps.length}`;
  }

  ariaAnnouncement(): string {
    const step = this.currentStep();
    if (!step) {
      return 'No tour steps available';
    }
    const label = step.notes ?? step.targetFqn ?? step.view;
    return `Step ${this._stepIndex + 1} of ${this.steps.length}: ${label}`;
  }

  syncedC3TargetFqn(): string | null {
    return this.currentStep()?.targetFqn ?? null;
  }

  cameraDurationMs(defaultMs = 250): number {
    return this.prefersReducedMotion ? 0 : defaultMs;
  }
}
