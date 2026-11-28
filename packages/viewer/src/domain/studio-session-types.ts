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
import type { DraftCommentInput, ReviewTrayAggregate } from './review-tray.js';
import type { KeyboardDispatchContext, StudioMode, TourController } from './tour-controller.js';
import type {
  BreadcrumbViewportStack,
  C4Tier,
  RateLimitWindow,
  RequestToken,
  StudioRouteTarget,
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
  | { readonly type: 'fetch-bundle'; readonly requestId: number; readonly bundleUrl: string }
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
  | { readonly type: 'hydrate-bundle'; readonly requestId: number; readonly bundle: LayoutBundleV1 }
  | { readonly type: 'worker-event'; readonly event: WorkerEvent }
  | { readonly type: 'toggle-mode'; readonly mode: StudioMode }
  | { readonly type: 'set-view-scope'; readonly scope: ViewScope }
  | { readonly type: 'set-theme'; readonly theme: ThemeMode }
  | { readonly type: 'set-panel-tab'; readonly tab: PanelTabId }
  | { readonly type: 'toggle-panel'; readonly open?: boolean }
  | { readonly type: 'select-element'; readonly fqn: string | null }
  | {
      readonly type: 'drill-down';
      readonly fqn: string;
      readonly label: string;
      readonly tier: C4Tier;
      readonly viewport: ViewportTransform;
    }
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
