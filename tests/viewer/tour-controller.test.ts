import { describe, expect, it } from 'vitest';
import type { TourDefinition } from '../../packages/viewer/src/domain/ports.js';
import { KeyboardDispatchSpec, TourController } from '../../packages/viewer/src/domain/tour-controller.js';

const FIX_AC6_TOURS: readonly TourDefinition[] = [
  {
    id: 'pr-walkthrough',
    title: 'PR #42 Tour',
    steps: [
      { view: 'c1_context', notes: 'System overview' },
      { view: 'c2_api', targetFqn: 'c1.sys.c2.api.c3.auth', notes: 'Auth component' },
      { view: 'login_flow', dynamicStep: 2, notes: 'Token exchange' },
    ],
  },
];

describe('AC-6 TourController & KeyboardDispatchSpec (T4 / FIX-AC6-TOUR)', () => {
  it('walks 1/3 -> 2/3 -> 3/3, clamps at bounds (M6.1), syncs C3 target, and emits aria-live announcements', () => {
    let ctrl = TourController.fromConfig(FIX_AC6_TOURS);
    expect(ctrl.stepCounterText()).toBe('1 / 3');
    expect(ctrl.ariaAnnouncement()).toBe('Step 1 of 3: System overview');

    // M6.1: ArrowLeft at 1/3 stays at 1/3
    ctrl = ctrl.handleKey({ key: 'ArrowLeft', mode: 'guided-tour' }).controller;
    expect(ctrl.stepCounterText()).toBe('1 / 3');

    // Advance to 2/3
    ctrl = ctrl.handleKey({ key: 'ArrowRight', mode: 'guided-tour' }).controller;
    expect(ctrl.stepCounterText()).toBe('2 / 3');
    expect(ctrl.currentStep()?.notes).toBe('Auth component');
    expect(ctrl.syncedC3TargetFqn()).toBe('c1.sys.c2.api.c3.auth');
    expect(ctrl.ariaAnnouncement()).toBe('Step 2 of 3: Auth component');

    // Advance to 3/3
    ctrl = ctrl.handleKey({ key: 'ArrowRight', mode: 'guided-tour' }).controller;
    expect(ctrl.stepCounterText()).toBe('3 / 3');

    // M6.1: ArrowRight at 3/3 stays at 3/3 without wraparound
    ctrl = ctrl.handleKey({ key: 'ArrowRight', mode: 'guided-tour' }).controller;
    expect(ctrl.stepCounterText()).toBe('3 / 3');
    expect(ctrl.currentStep()?.notes).toBe('Token exchange');

    // Space toggles play/pause, Escape exits cleanly
    ctrl = ctrl.handleKey({ key: 'Space', mode: 'guided-tour' }).controller;
    expect(ctrl.isPlaying()).toBe(true);
    ctrl = ctrl.handleKey({ key: ' ', mode: 'guided-tour' }).controller;
    expect(ctrl.isPlaying()).toBe(false);
    ctrl = ctrl.handleKey({ key: 'Escape', mode: 'guided-tour' }).controller;
    expect(ctrl.isActive()).toBe(false);
  });

  it('suppresses tour keyboard shortcuts inside textarea, input, select, or contentEditable (M6.2)', () => {
    const ctrl = TourController.fromConfig(FIX_AC6_TOURS);
    for (const ctx of [
      { key: 'ArrowRight', targetTagName: 'TEXTAREA', mode: 'guided-tour' as const },
      { key: ' ', targetTagName: 'input', mode: 'guided-tour' as const },
      { key: 'ArrowLeft', targetTagName: 'SELECT', mode: 'guided-tour' as const },
      { key: 'Escape', targetTagName: 'DIV', isContentEditable: true, mode: 'guided-tour' as const },
    ]) {
      expect(KeyboardDispatchSpec.isSatisfiedBy(ctx)).toBe(false);
      const outcome = ctrl.handleKey(ctx);
      expect(outcome.handled).toBe(false);
      expect(outcome.controller.stepIndex()).toBe(0);
    }
  });

  it('returns 0ms camera duration when prefersReducedMotion is enabled and auto-derives fallback tours', () => {
    const reduced = TourController.fromConfig(FIX_AC6_TOURS, undefined, undefined, true);
    expect(reduced.cameraDurationMs(250)).toBe(0);

    const normal = reduced.withReducedMotion(false);
    expect(normal.cameraDurationMs(250)).toBe(250);

    const autoTour = TourController.fromConfig(
      [],
      {
        ref: 'HEAD',
        elements: [
          {
            fqn: 'c1.sys',
            kind: 'system',
            title: 'Sys',
            parentFqn: null,
            tags: [],
            metadata: {},
            sourceRange: { file: 'a.c4', startLine: 1, endLine: 2 },
          },
        ],
        relations: [],
      },
      [
        {
          id: 'flow',
          title: 'Flow',
          steps: [{ stepNumber: 1, sourceFqn: 'c1.sys', targetFqn: 'c1.sys', label: 'Self' }],
        },
      ],
    );
    expect(autoTour.totalSteps()).toBe(2);
  });
});
