// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DomPurifySanitizerAdapter } from '../../packages/viewer/src/adapters/dompurify-sanitizer-adapter.js';
import type { TourDefinition } from '../../packages/viewer/src/domain/ports.js';
import { TourController } from '../../packages/viewer/src/domain/tour-controller.js';
import { cleanup, createElement, fireEvent, render, screen } from '../../packages/viewer/src/testing.js';
// @ts-expect-error root tsconfig omits --jsx; TourHUD.tsx is typechecked by packages/viewer/tsconfig.json
import { TourHUD } from '../../packages/viewer/src/ui/TourHUD.js';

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

describe('AC-6 Guided Tour HUD & Accessibility (T8 / FIX-AC6-TOUR)', () => {
  afterEach(() => cleanup());

  it('renders step counter, sanitized speaker notes, aria-live announcements, and button controls', () => {
    const sanitizer = new DomPurifySanitizerAdapter();
    let ctrl = TourController.fromConfig(FIX_AC6_TOURS);
    const onNext = vi.fn(() => {
      ctrl = ctrl.next();
    });
    const onPrev = vi.fn(() => {
      ctrl = ctrl.prev();
    });
    const onTogglePlay = vi.fn(() => {
      ctrl = ctrl.togglePlay();
    });
    const onExit = vi.fn();

    const { rerender } = render(
      createElement(TourHUD, {
        tour: ctrl,
        sanitizer,
        onPrev,
        onNext,
        onTogglePlay,
        onExit,
      }),
    );

    expect(screen.getByTestId('tour-step-counter').textContent).toBe('1 / 3');
    expect(screen.getByTestId('tour-speaker-notes').textContent).toBe('System overview');
    expect(screen.getByTestId('tour-aria-live').textContent).toBe('Step 1 of 3: System overview');

    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    expect(onNext).toHaveBeenCalledTimes(1);

    rerender(
      createElement(TourHUD, {
        tour: ctrl,
        sanitizer,
        onPrev,
        onNext,
        onTogglePlay,
        onExit,
      }),
    );

    expect(screen.getByTestId('tour-step-counter').textContent).toBe('2 / 3');
    expect(screen.getByTestId('tour-speaker-notes').textContent).toBe('Auth component');
    expect(screen.getByTestId('tour-aria-live').textContent).toBe('Step 2 of 3: Auth component');
  });
});
