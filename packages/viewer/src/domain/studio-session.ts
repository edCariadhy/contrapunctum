// packages/viewer/src/domain/studio-session.ts — StudioSessionAggregate (Pure Reducer Root)
// Zero imports of react, dompurify, window, document, localStorage, sessionStorage, fetch, Worker, or node:*.

import {
  DeltaOneHopProjectionPolicy,
  DynamicSpotlightPolicy,
  FullViewPinnedProjectionPolicy,
  type ProjectedCanvasGraph,
} from './canvas-projection.js';
import type {
  LayoutBundleV1,
  PanelTabId,
  PublishedReviewReceipt,
  Rect,
  SubmittedReviewPayload,
  ViewportTransform,
  WorkerErrorPayload,
  WorkerEvent,
  WorkerPhase,
  WorkerReadyPayload,
} from './ports.js';
import { type DraftCommentInput, ReviewTrayAggregate } from './review-tray.js';
import { type KeyboardDispatchContext, type StudioMode, TourController } from './tour-controller.js';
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

export type ViewScope = 'delta-1hop' | 'full-diff';
export type ThemeMode = 'light' | 'dark';

export type ScreenState =
  | { readonly kind: 'idle' }
  | {
      readonly kind: 'loading';
      readonly phase: WorkerPhase;
      readonly detail: string;
      readonly hydratedFromBundle: boolean;
    }
  | {
      readonly kind: 'empty';
      readonly reason: 'no-delta' | 'no-models';
      readonly canSwitchToFullDiff: boolean;
    }
  | {
      readonly kind: 'error';
      readonly error: WorkerErrorPayload;
      readonly rateLimitWindow: RateLimitWindow | null;
    }
  | { readonly kind: 'ready' };

export type SessionEffect =
  | { readonly type: 'dispatch-worker'; readonly requestId: number; readonly target: StudioRouteTarget }
  | { readonly type: 'fetch-bundle'; readonly bundleUrl: string }
  | { readonly type: 'announce-aria'; readonly message: string }
  | { readonly type: 'clear-pat-vault' }
  | { readonly type: 'open-pat-modal' }
  | { readonly type: 'camera-fit-bounds'; readonly bounds: Rect; readonly durationMs: number }
  | { readonly type: 'camera-set-viewport'; readonly viewport: ViewportTransform; readonly durationMs: number }
  | { readonly type: 'sync-inspector'; readonly fqn: string }
  | { readonly type: 'publish-review'; readonly target: StudioRouteTarget; readonly payload: SubmittedReviewPayload };

export interface StudioSessionState {
  readonly activeRequestId: RequestToken;
  readonly target: StudioRouteTarget | null;
  readonly screenState: ScreenState;
  readonly mode: StudioMode;
  readonly viewScope: ViewScope;
  readonly theme: ThemeMode;
  readonly activeTab: PanelTabId;
  readonly isPanelOpen: boolean;
  readonly selectedFqn: string | null;
  readonly hydratedBundle: LayoutBundleV1 | null;
  readonly readyPayload: WorkerReadyPayload | null;
  readonly navigation: BreadcrumbViewportStack;
  readonly tour: TourController;
  readonly reviewTray: ReviewTrayAggregate;
  readonly prefersReducedMotion: boolean;
}

export type StudioCommand =
  | { readonly type: 'load-target'; readonly target: StudioRouteTarget; readonly bundleUrl?: string }
  | { readonly type: 'hydrate-bundle'; readonly bundle: LayoutBundleV1 }
  | { readonly type: 'worker-event'; readonly event: WorkerEvent }
  | { readonly type: 'toggle-mode'; readonly mode: StudioMode }
  | { readonly type: 'set-view-scope'; readonly scope: ViewScope }
  | { readonly type: 'set-theme'; readonly theme: ThemeMode }
  | { readonly type: 'set-panel-tab'; readonly tab: PanelTabId }
  | { readonly type: 'toggle-panel'; readonly open?: boolean }
  | { readonly type: 'select-element'; readonly fqn: string | null }
  | { readonly type: 'drill-down'; readonly fqn: string; readonly label: string; readonly tier: C4Tier; readonly viewport: ViewportTransform }
  | { readonly type: 'pop-breadcrumb'; readonly index: number }
  | { readonly type: 'handle-keyboard'; readonly ctx: Omit<KeyboardDispatchContext, 'mode'> }
  | { readonly type: 'tour-step'; readonly delta: number }
  | { readonly type: 'tour-toggle-play' }
  | { readonly type: 'tour-exit' }
  | { readonly type: 'stage-draft'; readonly draft: DraftCommentInput }
  | { readonly type: 'update-draft'; readonly draftId: string; readonly body: string }
  | { readonly type: 'remove-draft'; readonly draftId: string }
  | { readonly type: 'set-verdict'; readonly verdict: 'COMMENT' | 'APPROVE' | 'REQUEST_CHANGES' }
  | { readonly type: 'set-summary-body'; readonly body: string }
  | { readonly type: 'begin-review-submit'; readonly hasPat: boolean }
  | { readonly type: 'review-submit-succeeded'; readonly receipt: PublishedReviewReceipt }
  | { readonly type: 'review-submit-failed'; readonly status: number; readonly message: string }
  | { readonly type: 'set-reduced-motion'; readonly reduced: boolean };

export interface DispatchOutcome {
  readonly nextState: StudioSessionAggregate;
  readonly effects: readonly SessionEffect[];
}

const deltaPolicy = new DeltaOneHopProjectionPolicy();
const fullViewPolicy = new FullViewPinnedProjectionPolicy();
const spotlightPolicy = new DynamicSpotlightPolicy();

/**
 * Root Aggregate governing the entire SPA session state machine:
 * - Monotonic requestId supremacy (M4.1)
 * - Bundle cold hydration + live Worker verification (AC-4)
 * - Single-navigation-spine mode switching (PR Delta Review <-> Guided Tour, AC-5/AC-6)
 * - Atomic ReviewTray submission & 401/422 rollback (AC-8, AC-10)
 */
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
    if (!payload) {
      return null;
    }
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
        return this.hydrateFromBundle(command.bundle);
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
        return {
          nextState: this.withState({ isPanelOpen: command.open ?? !this.state.isPanelOpen }),
          effects: [],
        };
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
        return this.toggleTourPlay();
      case 'tour-exit':
        return this.exitTour();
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
        return this.completeReviewSubmit(command.receipt);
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
    if (bundleUrl) {
      effects.push({ type: 'fetch-bundle', bundleUrl });
    }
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

  hydrateFromBundle(bundle: LayoutBundleV1): DispatchOutcome {
    if (this.state.screenState.kind === 'ready') {
      return { nextState: this, effects: [] };
    }
    const loadingPhase = this.state.screenState.kind === 'loading' ? this.state.screenState.phase : 'fetching';
    const loadingDetail =
      this.state.screenState.kind === 'loading'
        ? this.state.screenState.detail
        : 'Hydrated from CI bundle · verifying live refs...';

    return {
      nextState: this.withState({
        hydratedBundle: bundle,
        screenState: {
          kind: 'loading',
          phase: loadingPhase,
          detail: loadingDetail,
          hydratedFromBundle: true,
        },
      }),
      effects: [{ type: 'announce-aria', message: 'Hydrated from CI bundle, verifying live refs' }],
    };
  }

  receiveWorkerEvent(event: WorkerEvent): DispatchOutcome {
    // Hard invariant M4.1: drop stale worker events silently with zero state mutation.
    if (!this.state.activeRequestId.matches(event.requestId)) {
      return { nextState: this, effects: [] };
    }

    if (event.phase === 'error') {
      const rateLimitWindow =
        event.error.kind === 'rate-limit' && event.error.rateLimitResetEpochSec !== undefined
          ? RateLimitWindow.create(event.error.rateLimitResetEpochSec, 0)
          : null;
      const effects: SessionEffect[] = [{ type: 'announce-aria', message: event.error.message }];
      if (event.error.kind === 'auth-401') {
        effects.push({ type: 'clear-pat-vault' }, { type: 'open-pat-modal' });
      }
      return {
        nextState: this.withState({
          screenState: { kind: 'error', error: event.error, rateLimitWindow },
        }),
        effects,
      };
    }

    if (event.phase === 'ready') {
      const payload = event.payload;
      const deltaCount =
        payload.diff.elements.filter((e) => e.status !== 'unchanged').length +
        payload.diff.relations.filter((r) => r.status !== 'unchanged').length;
      const hasElements = payload.headSnapshot.elements.length > 0;
      const rootElement =
        [...payload.headSnapshot.elements].sort((a, b) => (a.fqn < b.fqn ? -1 : a.fqn > b.fqn ? 1 : 0))[0] ?? null;

      const initialNav = rootElement
        ? BreadcrumbViewportStack.root({
            fqn: rootElement.fqn,
            label: rootElement.title || 'C1',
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

      const repartitionedTray = this.state.reviewTray.repartition(payload.prFiles);

      if (deltaCount === 0) {
        return {
          nextState: this.withState({
            readyPayload: payload,
            screenState: {
              kind: 'empty',
              reason: hasElements ? 'no-delta' : 'no-models',
              canSwitchToFullDiff: hasElements,
            },
            navigation: initialNav,
            tour,
            reviewTray: repartitionedTray,
          }),
          effects: [{ type: 'announce-aria', message: hasElements ? 'No architectural deltas detected' : 'No LikeC4 models found' }],
        };
      }

      return {
        nextState: this.withState({
          readyPayload: payload,
          screenState: { kind: 'ready' },
          navigation: initialNav,
          tour,
          reviewTray: repartitionedTray,
        }),
        effects: [{ type: 'announce-aria', message: 'Architecture delta ready' }],
      };
    }

    const hydrated = this.state.hydratedBundle !== null;
    return {
      nextState: this.withState({
        screenState: {
          kind: 'loading',
          phase: event.phase,
          detail: event.detail,
          hydratedFromBundle: hydrated,
        },
      }),
      effects: [{ type: 'announce-aria', message: event.detail }],
    };
  }

  toggleMode(mode: StudioMode): DispatchOutcome {
    if (mode === this.state.mode) {
      return { nextState: this, effects: [] };
    }
    const nextTour = mode === 'guided-tour' ? this.state.tour.enter() : this.state.tour.pause();
    const effects = this.buildTourStepEffects(nextTour);
    return {
      nextState: this.withState({
        mode,
        tour: nextTour,
      }),
      effects,
    };
  }

  setViewScope(scope: ViewScope): DispatchOutcome {
    const nextScreen: ScreenState =
      this.state.screenState.kind === 'empty' && scope === 'full-diff' && this.state.screenState.canSwitchToFullDiff
        ? { kind: 'ready' }
        : this.state.screenState;
    return {
      nextState: this.withState({
        viewScope: scope,
        screenState: nextScreen,
      }),
      effects: [{ type: 'announce-aria', message: scope === 'full-diff' ? 'Switched to Full-View Diff' : 'Switched to 1-Hop Delta' }],
    };
  }

  drillDown(fqn: string, label: string, tier: C4Tier, viewport: ViewportTransform): DispatchOutcome {
    const frame: BreadcrumbFrame = { fqn, label, tier, viewport };
    const navigation = this.state.navigation.push(frame);
    return {
      nextState: this.withState({
        navigation,
        selectedFqn: fqn,
      }),
      effects: [
        { type: 'camera-set-viewport', viewport, durationMs: this.cameraDurationMs(250) },
        { type: 'sync-inspector', fqn },
      ],
    };
  }

  popBreadcrumb(index: number): DispatchOutcome {
    if (index < 0 || index >= this.state.navigation.depth()) {
      return { nextState: this, effects: [] };
    }
    const navigation = this.state.navigation.popToIndex(index);
    const current = navigation.current();
    const effects: SessionEffect[] = [];
    if (current) {
      effects.push({
        type: 'camera-set-viewport',
        viewport: current.viewport,
        durationMs: this.cameraDurationMs(200),
      });
    }
    return {
      nextState: this.withState({
        navigation,
        selectedFqn: current?.fqn ?? null,
      }),
      effects,
    };
  }

  handleKeyboard(ctx: Omit<KeyboardDispatchContext, 'mode'>): DispatchOutcome {
    const fullCtx: KeyboardDispatchContext = { ...ctx, mode: this.state.mode };
    if (this.state.mode === 'guided-tour') {
      const outcome = this.state.tour.handleKey(fullCtx);
      if (!outcome.handled) {
        return { nextState: this, effects: [] };
      }
      if (outcome.action === 'exit') {
        return {
          nextState: this.withState({ mode: 'pr-review', tour: outcome.controller }),
          effects: [{ type: 'announce-aria', message: 'Exited guided tour' }],
        };
      }
      const effects = outcome.action === 'toggle-play' ? [] : this.buildTourStepEffects(outcome.controller);
      return {
        nextState: this.withState({ tour: outcome.controller }),
        effects,
      };
    }

    if (ctx.key === 'Backspace' && this.state.navigation.depth() > 1) {
      return this.popBreadcrumb(this.state.navigation.depth() - 2);
    }

    return { nextState: this, effects: [] };
  }

  stepTour(delta: number): DispatchOutcome {
    const nextTour = delta >= 0 ? this.state.tour.next() : this.state.tour.prev();
    return {
      nextState: this.withState({ tour: nextTour }),
      effects: this.buildTourStepEffects(nextTour),
    };
  }

  toggleTourPlay(): DispatchOutcome {
    return {
      nextState: this.withState({ tour: this.state.tour.togglePlay() }),
      effects: [],
    };
  }

  exitTour(): DispatchOutcome {
    return {
      nextState: this.withState({ mode: 'pr-review', tour: this.state.tour.exit() }),
      effects: [{ type: 'announce-aria', message: 'Exited guided tour' }],
    };
  }

  stageDraft(draft: DraftCommentInput): DispatchOutcome {
    const prFiles = this.state.readyPayload?.prFiles ?? [];
    const reviewTray = this.state.reviewTray.stage(draft, prFiles);
    return {
      nextState: this.withState({
        reviewTray,
        activeTab: 'review-tray',
        isPanelOpen: true,
      }),
      effects: [{ type: 'announce-aria', message: `Staged review comment (${reviewTray.drafts.length} total)` }],
    };
  }

  beginReviewSubmit(hasPat: boolean): DispatchOutcome {
    const target = this.state.target;
    const payload = this.state.readyPayload;
    if (!target || target.kind !== 'github-pr' || !payload) {
      return { nextState: this, effects: [] };
    }
    if (!this.state.reviewTray.canSubmit(false, hasPat)) {
      return {
        nextState: this,
        effects: hasPat ? [] : [{ type: 'open-pat-modal' }],
      };
    }

    const submissionPayload = this.state.reviewTray.buildSubmissionPayload(target.owner, target.repo, payload.headSha);
    return {
      nextState: this.withState({ reviewTray: this.state.reviewTray.markSubmitting() }),
      effects: [{ type: 'publish-review', target, payload: submissionPayload }],
    };
  }

  completeReviewSubmit(receipt: PublishedReviewReceipt): DispatchOutcome {
    return {
      nextState: this.withState({ reviewTray: this.state.reviewTray.commitPublished(receipt) }),
      effects: [{ type: 'announce-aria', message: 'Pull request review published' }],
    };
  }

  failReviewSubmit(status: number, message: string): DispatchOutcome {
    const { tray, shouldClearPat } = this.state.reviewTray.rollbackFailed(status, message);
    const effects: SessionEffect[] = [{ type: 'announce-aria', message }];
    if (shouldClearPat) {
      effects.push({ type: 'clear-pat-vault' }, { type: 'open-pat-modal' });
    }
    return {
      nextState: this.withState({ reviewTray: tray }),
      effects,
    };
  }

  private buildTourStepEffects(tour: TourController): readonly SessionEffect[] {
    const effects: SessionEffect[] = [{ type: 'announce-aria', message: tour.ariaAnnouncement() }];
    const step = tour.currentStep();
    if (!step) {
      return effects;
    }

    if (step.targetFqn) {
      effects.push({ type: 'sync-inspector', fqn: step.targetFqn });
    }

    const payload = this.state.readyPayload;
    if (payload && step.dynamicStep !== undefined) {
      const dv = payload.dynamicViews.find((v) => v.id === step.view);
      if (dv) {
        const projected = this.projectedCanvas();
        const fixedMap = new Map<string, NodeGeometry>();
        if (projected) {
          for (const node of projected.nodes) {
            fixedMap.set(node.fqn, node.geometry);
          }
        }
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
