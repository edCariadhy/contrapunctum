// packages/viewer/src/domain/studio-session.ts — StudioSessionAggregate (Pure Reducer Root)
// Zero imports of react, dompurify, window, document, localStorage, sessionStorage, fetch, Worker, or node:*.

import {
  DeltaOneHopProjectionPolicy,
  DynamicSpotlightPolicy,
  FullViewPinnedProjectionPolicy,
  type ProjectedCanvasGraph,
} from './canvas-projection.js';
import type { LayoutBundleV1, PublishedReviewReceipt, ViewportTransform, WorkerEvent } from './ports.js';
import { type DraftCommentInput, ReviewTrayAggregate } from './review-tray.js';
import type {
  ScreenState,
  SessionEffect,
  StudioCommand,
  StudioSessionState,
  ThemeMode,
  ViewScope,
} from './studio-session-types.js';
import {
  type KeyboardDispatchContext,
  KeyboardDispatchSpec,
  type StudioMode,
  TourController,
} from './tour-controller.js';
import {
  type BreadcrumbFrame,
  BreadcrumbViewportStack,
  type C4Tier,
  NodeGeometry,
  RateLimitWindow,
  RequestToken,
  type StudioRouteTarget,
  StudioTargetDescriptor,
} from './value-objects.js';

export type {
  ScreenState,
  SessionEffect,
  StudioCommand,
  StudioSessionState,
  ThemeMode,
  ViewScope,
} from './studio-session-types.js';

export interface DispatchOutcome {
  readonly nextState: StudioSessionAggregate;
  readonly effects: readonly SessionEffect[];
}

const deltaPolicy = new DeltaOneHopProjectionPolicy();
const fullViewPolicy = new FullViewPinnedProjectionPolicy();
const spotlightPolicy = new DynamicSpotlightPolicy();

export class StudioSessionAggregate {
  private constructor(readonly state: StudioSessionState) {}

  static initial(prefersReducedMotion = false, theme: ThemeMode = 'light'): StudioSessionAggregate {
    return new StudioSessionAggregate({
      activeRequestId: RequestToken.initial(),
      target: null,
      screenState: { kind: 'idle' },
      mode: 'pr-review',
      viewScope: 'delta-1hop',
      theme,
      activeTab: 'inspector',
      isPanelOpen: true,
      selectedFqn: null,
      hydratedBundle: null,
      readyPayload: null,
      navigation: BreadcrumbViewportStack.empty(),
      tour: TourController.fromConfig([], undefined, undefined, prefersReducedMotion),
      reviewTray: ReviewTrayAggregate.empty(),
      prefersReducedMotion,
    });
  }

  projectedCanvas(): ProjectedCanvasGraph | null {
    const payload = this.state.readyPayload;
    if (!payload) return null;
    const input = {
      baseSnapshot: payload.baseSnapshot,
      headSnapshot: payload.headSnapshot,
      diff: payload.diff,
      blastRadius: payload.blastRadius,
      baseLayoutJson0: payload.baseLayoutJson0,
      deltaLayoutJson0: payload.deltaLayoutJson0,
    };
    return this.state.viewScope === 'full-diff' ? fullViewPolicy.project(input) : deltaPolicy.project(input);
  }

  isOfflineSession(): boolean {
    return this.state.target ? StudioTargetDescriptor.from(this.state.target).isOffline() : false;
  }

  cameraDurationMs(defaultMs = 250): number {
    return this.state.prefersReducedMotion ? 0 : defaultMs;
  }

  dispatch(command: StudioCommand): DispatchOutcome {
    switch (command.type) {
      case 'load-target':
        return this.loadTarget(command.target, command.bundleUrl);
      case 'hydrate-bundle':
        return this.hydrateFromBundle(command.requestId, command.bundle);
      case 'worker-event':
        return this.receiveWorkerEvent(command.event);
      case 'toggle-mode':
        return this.toggleMode(command.mode);
      case 'set-view-scope':
        return this.setViewScope(command.scope);
      case 'set-theme':
        return { nextState: this.withState({ theme: command.theme }), effects: [] };
      case 'set-panel-tab':
        return { nextState: this.withState({ activeTab: command.tab, isPanelOpen: true }), effects: [] };
      case 'toggle-panel':
        return { nextState: this.withState({ isPanelOpen: command.open ?? !this.state.isPanelOpen }), effects: [] };
      case 'select-element':
        return {
          nextState: this.withState({
            selectedFqn: command.fqn,
            isPanelOpen: command.fqn !== null ? true : this.state.isPanelOpen,
          }),
          effects: command.fqn ? [{ type: 'sync-inspector', fqn: command.fqn }] : [],
        };
      case 'drill-down':
        return this.drillDown(command.fqn, command.label, command.tier, command.viewport);
      case 'pop-breadcrumb':
        return this.popBreadcrumb(command.index);
      case 'handle-keyboard':
        return this.handleKeyboard(command.ctx);
      case 'tour-step':
        return this.stepTour(command.delta);
      case 'tour-toggle-play':
        return { nextState: this.withState({ tour: this.state.tour.togglePlay() }), effects: [] };
      case 'tour-exit':
        return {
          nextState: this.withState({ mode: 'pr-review', tour: this.state.tour.exit() }),
          effects: [{ type: 'announce-aria', message: 'Exited guided tour' }],
        };
      case 'stage-draft':
        return this.stageDraft(command.draft);
      case 'update-draft':
        return {
          nextState: this.withState({ reviewTray: this.state.reviewTray.updateDraft(command.draftId, command.body) }),
          effects: [],
        };
      case 'remove-draft':
        return {
          nextState: this.withState({ reviewTray: this.state.reviewTray.remove(command.draftId) }),
          effects: [],
        };
      case 'set-verdict':
        return {
          nextState: this.withState({ reviewTray: this.state.reviewTray.setVerdict(command.verdict) }),
          effects: [],
        };
      case 'set-summary-body':
        return {
          nextState: this.withState({ reviewTray: this.state.reviewTray.setSummaryBody(command.body) }),
          effects: [],
        };
      case 'begin-review-submit':
        return this.beginReviewSubmit(command.hasPat);
      case 'review-submit-succeeded':
        return {
          nextState: this.withState({ reviewTray: this.state.reviewTray.commitPublished(command.receipt) }),
          effects: [{ type: 'announce-aria', message: 'Pull request review published' }],
        };
      case 'review-submit-failed':
        return this.failReviewSubmit(command.status, command.message);
      case 'set-reduced-motion':
        return {
          nextState: this.withState({
            prefersReducedMotion: command.reduced,
            tour: this.state.tour.withReducedMotion(command.reduced),
          }),
          effects: [],
        };
    }
  }

  loadTarget(target: StudioRouteTarget, bundleUrl?: string): DispatchOutcome {
    const nextToken = this.state.activeRequestId.next();
    const effects: SessionEffect[] = [
      { type: 'dispatch-worker', requestId: nextToken.value, target },
      { type: 'announce-aria', message: 'Fetching repository refs' },
    ];
    if (bundleUrl) effects.push({ type: 'fetch-bundle', requestId: nextToken.value, bundleUrl });
    return {
      nextState: this.withState({
        activeRequestId: nextToken,
        target,
        screenState: {
          kind: 'loading',
          phase: 'fetching',
          detail: 'Fetching repository refs',
          hydratedFromBundle: false,
        },
        hydratedBundle: null,
        readyPayload: null,
        navigation: BreadcrumbViewportStack.empty(),
        selectedFqn: null,
      }),
      effects,
    };
  }

  hydrateFromBundle(requestId: number, bundle: LayoutBundleV1): DispatchOutcome {
    if (!this.state.activeRequestId.matches(requestId)) return { nextState: this, effects: [] };
    if (this.state.screenState.kind === 'ready') return { nextState: this, effects: [] };
    const phase = this.state.screenState.kind === 'loading' ? this.state.screenState.phase : 'fetching';
    const detail =
      this.state.screenState.kind === 'loading'
        ? this.state.screenState.detail
        : 'Hydrated from CI bundle · verifying live refs...';
    return {
      nextState: this.withState({
        hydratedBundle: bundle,
        screenState: { kind: 'loading', phase, detail, hydratedFromBundle: true },
      }),
      effects: [{ type: 'announce-aria', message: 'Hydrated from CI bundle, verifying live refs' }],
    };
  }

  receiveWorkerEvent(event: WorkerEvent): DispatchOutcome {
    if (!this.state.activeRequestId.matches(event.requestId)) return { nextState: this, effects: [] };

    if (event.phase === 'error') {
      const rateLimitWindow =
        event.error.kind === 'rate-limit' && event.error.rateLimitResetEpochSec !== undefined
          ? RateLimitWindow.create(event.error.rateLimitResetEpochSec, 0)
          : null;
      const effects: SessionEffect[] = [{ type: 'announce-aria', message: event.error.message }];
      if (event.error.kind === 'auth-401') effects.push({ type: 'clear-pat-vault' }, { type: 'open-pat-modal' });
      return {
        nextState: this.withState({ screenState: { kind: 'error', error: event.error, rateLimitWindow } }),
        effects,
      };
    }

    if (event.phase === 'ready') {
      const payload = event.payload;
      const deltaCount =
        payload.diff.elements.filter((e) => e.status !== 'unchanged').length +
        payload.diff.relations.filter((r) => r.status !== 'unchanged').length;
      const hasElements = payload.headSnapshot.elements.length > 0;
      const rootEl = [...payload.headSnapshot.elements].sort((a, b) => (a.fqn < b.fqn ? -1 : a.fqn > b.fqn ? 1 : 0))[0];
      const navigation = rootEl
        ? BreadcrumbViewportStack.root({
            fqn: rootEl.fqn,
            label: rootEl.title || 'C1',
            tier: 'C1',
            viewport: { x: 0, y: 0, zoom: 1 },
          })
        : BreadcrumbViewportStack.empty();
      const tour = TourController.fromConfig(
        payload.tours,
        payload.headSnapshot,
        payload.dynamicViews,
        this.state.prefersReducedMotion,
      );
      const reviewTray = this.state.reviewTray.repartition(payload.prFiles);
      const screenState: ScreenState =
        deltaCount === 0
          ? { kind: 'empty', reason: hasElements ? 'no-delta' : 'no-models', canSwitchToFullDiff: hasElements }
          : { kind: 'ready' };
      const msg =
        deltaCount === 0
          ? hasElements
            ? 'No architectural deltas detected'
            : 'No LikeC4 models found'
          : 'Architecture delta ready';

      return {
        nextState: this.withState({ readyPayload: payload, screenState, navigation, tour, reviewTray }),
        effects: [{ type: 'announce-aria', message: msg }],
      };
    }

    return {
      nextState: this.withState({
        screenState: {
          kind: 'loading',
          phase: event.phase,
          detail: event.detail,
          hydratedFromBundle: this.state.hydratedBundle !== null,
        },
      }),
      effects: [{ type: 'announce-aria', message: event.detail }],
    };
  }

  toggleMode(mode: StudioMode): DispatchOutcome {
    if (mode === this.state.mode) return { nextState: this, effects: [] };
    const nextTour = mode === 'guided-tour' ? this.state.tour.enter() : this.state.tour.pause();
    return { nextState: this.withState({ mode, tour: nextTour }), effects: this.buildTourStepEffects(nextTour) };
  }

  setViewScope(scope: ViewScope): DispatchOutcome {
    const nextScreen: ScreenState =
      this.state.screenState.kind === 'empty' && scope === 'full-diff' && this.state.screenState.canSwitchToFullDiff
        ? { kind: 'ready' }
        : this.state.screenState;
    return {
      nextState: this.withState({ viewScope: scope, screenState: nextScreen }),
      effects: [
        {
          type: 'announce-aria',
          message: scope === 'full-diff' ? 'Switched to Full-View Diff' : 'Switched to 1-Hop Delta',
        },
      ],
    };
  }

  drillDown(fqn: string, label: string, tier: C4Tier, viewport: ViewportTransform): DispatchOutcome {
    const frame: BreadcrumbFrame = { fqn, label, tier, viewport };
    return {
      nextState: this.withState({ navigation: this.state.navigation.push(frame), selectedFqn: fqn }),
      effects: [
        { type: 'camera-set-viewport', viewport, durationMs: this.cameraDurationMs(250) },
        { type: 'sync-inspector', fqn },
      ],
    };
  }

  popBreadcrumb(index: number): DispatchOutcome {
    if (index < 0 || index >= this.state.navigation.depth()) return { nextState: this, effects: [] };
    const navigation = this.state.navigation.popToIndex(index);
    const current = navigation.current();
    return {
      nextState: this.withState({ navigation, selectedFqn: current?.fqn ?? null }),
      effects: current
        ? [{ type: 'camera-set-viewport', viewport: current.viewport, durationMs: this.cameraDurationMs(200) }]
        : [],
    };
  }

  handleKeyboard(ctx: Omit<KeyboardDispatchContext, 'mode'>): DispatchOutcome {
    const fullCtx: KeyboardDispatchContext = { ...ctx, mode: this.state.mode };
    if (!KeyboardDispatchSpec.isSatisfiedBy(fullCtx)) {
      return { nextState: this, effects: [] };
    }
    if (this.state.mode === 'guided-tour') {
      const outcome = this.state.tour.handleKey(fullCtx);
      if (!outcome.handled) return { nextState: this, effects: [] };
      if (outcome.action === 'exit') {
        return {
          nextState: this.withState({ mode: 'pr-review', tour: outcome.controller }),
          effects: [{ type: 'announce-aria', message: 'Exited guided tour' }],
        };
      }
      return {
        nextState: this.withState({ tour: outcome.controller }),
        effects: outcome.action === 'toggle-play' ? [] : this.buildTourStepEffects(outcome.controller),
      };
    }
    if (ctx.key === 'Backspace' && this.state.navigation.depth() > 1) {
      return this.popBreadcrumb(this.state.navigation.depth() - 2);
    }
    return { nextState: this, effects: [] };
  }

  stepTour(delta: number): DispatchOutcome {
    const nextTour = delta >= 0 ? this.state.tour.next() : this.state.tour.prev();
    return { nextState: this.withState({ tour: nextTour }), effects: this.buildTourStepEffects(nextTour) };
  }

  stageDraft(draft: DraftCommentInput): DispatchOutcome {
    const reviewTray = this.state.reviewTray.stage(draft, this.state.readyPayload?.prFiles ?? []);
    return {
      nextState: this.withState({ reviewTray, activeTab: 'review-tray', isPanelOpen: true }),
      effects: [{ type: 'announce-aria', message: `Staged review comment (${reviewTray.drafts.length} total)` }],
    };
  }

  beginReviewSubmit(hasPat: boolean): DispatchOutcome {
    const { target, readyPayload: payload } = this.state;
    if (!target || target.kind !== 'github-pr' || !payload) return { nextState: this, effects: [] };
    if (!this.state.reviewTray.canSubmit(false, hasPat)) {
      return { nextState: this, effects: hasPat ? [] : [{ type: 'open-pat-modal' }] };
    }
    const submissionPayload = this.state.reviewTray.buildSubmissionPayload(target.owner, target.repo, payload.headSha);
    return {
      nextState: this.withState({ reviewTray: this.state.reviewTray.markSubmitting() }),
      effects: [{ type: 'publish-review', target, payload: submissionPayload }],
    };
  }

  failReviewSubmit(status: number, message: string): DispatchOutcome {
    const { tray, shouldClearPat } = this.state.reviewTray.rollbackFailed(status, message);
    const effects: SessionEffect[] = [{ type: 'announce-aria', message }];
    if (shouldClearPat) effects.push({ type: 'clear-pat-vault' }, { type: 'open-pat-modal' });
    return { nextState: this.withState({ reviewTray: tray }), effects };
  }

  private buildTourStepEffects(tour: TourController): readonly SessionEffect[] {
    const effects: SessionEffect[] = [{ type: 'announce-aria', message: tour.ariaAnnouncement() }];
    const step = tour.currentStep();
    if (!step) return effects;
    if (step.targetFqn) effects.push({ type: 'sync-inspector', fqn: step.targetFqn });

    const payload = this.state.readyPayload;
    if (payload && step.dynamicStep !== undefined) {
      const dv = payload.dynamicViews.find((v) => v.id === step.view);
      const projected = this.projectedCanvas();
      if (dv && projected) {
        const fixedMap = new Map(projected.nodes.map((n) => [n.fqn, n.geometry] as const));
        const spot = spotlightPolicy.evaluate(dv, step.dynamicStep - 1, fixedMap);
        if (spot.activeBounds) {
          effects.push({
            type: 'camera-fit-bounds',
            bounds: spot.activeBounds,
            durationMs: tour.cameraDurationMs(250),
          });
        }
      }
    }
    return effects;
  }

  private withState(patch: Partial<StudioSessionState>): StudioSessionAggregate {
    return new StudioSessionAggregate({ ...this.state, ...patch });
  }
}
