import { describe, expect, it } from 'vitest';
import { BreadcrumbStack, GuidedTourSession } from '../../packages/core/src/index.js';

const FIX_AC6_STEPS = [
  { view: 'c1_context', notes: 'System overview' },
  { view: 'c2_api', targetFqn: 'c1.sys.c2.api.c3.auth', notes: 'Auth component' },
  { view: 'login_flow', dynamicStep: 2, notes: 'Token exchange' },
] as const;

describe('AC-5 & AC-6 GuidedTourSession & BreadcrumbStack', () => {
  it('advances, rewinds, clamps boundaries (M6.1), and handles reduced motion & aria', () => {
    const started = GuidedTourSession.inactive().start(FIX_AC6_STEPS, { prefersReducedMotion: true });
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    let tour = started.value;
    expect(tour.progressLabel()).toBe('1 / 3');
    expect(tour.cameraDurationMs()).toBe(0);
    expect(tour.syncedC3TargetFqn()).toBeNull();

    // M6.1 clamp at 1/3
    tour = tour.prev();
    expect(tour.progressLabel()).toBe('1 / 3');

    tour = tour.next();
    expect(tour.progressLabel()).toBe('2 / 3');
    expect(tour.currentStep()?.notes).toBe('Auth component');
    expect(tour.syncedC3TargetFqn()).toBe('c1.sys.c2.api.c3.auth');
    expect(tour.ariaAnnouncement()).toContain('2 / 3');

    tour = tour.next();
    expect(tour.progressLabel()).toBe('3 / 3');

    // M6.1 clamp at 3/3
    tour = tour.next();
    expect(tour.progressLabel()).toBe('3 / 3');
  });

  it('M6.2 ignores navigation and togglePlay when isEditableTarget is true, and auto-pauses on final tick', () => {
    const started = GuidedTourSession.inactive().start(FIX_AC6_STEPS);
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    let tour = started.value;
    expect(tour.next({ isEditableTarget: true }).progressLabel()).toBe('1 / 3');
    expect(tour.togglePlay({ isEditableTarget: true }).phase).toBe('paused');

    tour = tour.togglePlay();
    expect(tour.phase).toBe('playing');
    tour = tour.tick();
    expect(tour.progressLabel()).toBe('2 / 3');
    tour = tour.tick();
    expect(tour.progressLabel()).toBe('3 / 3');
    expect(tour.phase).toBe('paused');

    tour = tour.exit();
    expect(tour.phase).toBe('exited');
  });

  it('AC-5 BreadcrumbStack supports C1 -> C2 -> C3 push and popTo(0)', () => {
    const stack = BreadcrumbStack.root({ tier: 'C1', fqn: 'c1.sys', label: 'System' })
      .push({ tier: 'C2', fqn: 'c1.sys.c2.api', label: 'API' })
      .push({ tier: 'C3', fqn: 'c1.sys.c2.api.c3.auth', label: 'Auth' });

    expect(stack.depth()).toBe(3);
    expect(stack.entries().map((e) => e.tier)).toEqual(['C1', 'C2', 'C3']);
    expect(stack.current().fqn).toBe('c1.sys.c2.api.c3.auth');

    const popped = stack.popTo(0);
    expect(popped.depth()).toBe(1);
    expect(popped.current().tier).toBe('C1');
  });
});
