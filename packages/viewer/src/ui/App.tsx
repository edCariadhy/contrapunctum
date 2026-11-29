import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CameraAdapter } from '../adapters/camera-adapter.js';
import { DomPurifySanitizerAdapter } from '../adapters/dompurify-sanitizer-adapter.js';
import { LayoutBundleAdapter } from '../adapters/layout-bundle-adapter.js';
import { PatVaultAdapter } from '../adapters/pat-vault-adapter.js';
import { parseStudioRoute } from '../adapters/route-parser.js';
import { WorkerPipelineAdapter } from '../adapters/worker-pipeline-adapter.js';
import { DynamicSpotlightPolicy } from '../domain/canvas-projection.js';
import type {
  ContentSanitizerPort,
  CredentialVaultPort,
  LayoutBundleLoaderPort,
  PublishedReviewReceipt,
  SubmittedReviewPayload,
  ViewportCameraPort,
  WorkerPipelinePort,
} from '../domain/ports.js';
import { type SessionEffect, StudioSessionAggregate } from '../domain/studio-session.js';
import type { NodeGeometry, StudioRouteTarget } from '../domain/value-objects.js';
import { DiffHunkViewer } from './DiffHunkViewer.js';
import { InspectorPanel } from './InspectorPanel.js';
import { PanelHost } from './PanelHost.js';
import { PatModal } from './PatModal.js';
import { ReviewTray } from './ReviewTray.js';
import { ScreenStates } from './ScreenStates.js';
import { StudioCanvas } from './StudioCanvas.js';
import { TopChromeBar } from './TopChromeBar.js';
import { TourHUD } from './TourHUD.js';

export type SubmitReviewFn = (
  target: Extract<StudioRouteTarget, { readonly kind: 'github-pr' }>,
  payload: SubmittedReviewPayload,
  pat: string,
) => Promise<
  | { readonly ok: true; readonly receipt: PublishedReviewReceipt }
  | { readonly ok: false; readonly status: number; readonly message: string }
>;

export interface AppProps {
  readonly initialTarget?: StudioRouteTarget | null;
  readonly initialBundleUrl?: string;
  readonly workerPipeline?: WorkerPipelinePort;
  readonly patVault?: CredentialVaultPort;
  readonly sanitizer?: ContentSanitizerPort;
  readonly bundleLoader?: LayoutBundleLoaderPort;
  readonly camera?: ViewportCameraPort;
  readonly submitReviewFn?: SubmitReviewFn;
}

const spotlightPolicy = new DynamicSpotlightPolicy();

async function defaultSubmitReview(
  target: Extract<StudioRouteTarget, { readonly kind: 'github-pr' }>,
  payload: SubmittedReviewPayload,
  pat: string,
): Promise<
  | { readonly ok: true; readonly receipt: PublishedReviewReceipt }
  | { readonly ok: false; readonly status: number; readonly message: string }
> {
  const url = `https://api.github.com/repos/${target.owner}/${target.repo}/pulls/${target.pullNumber}/reviews`;
  const res = await globalThis.fetch(url, {
    method: 'POST',
    headers: {
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      Authorization: `Bearer ${pat}`,
    },
    body: JSON.stringify(payload),
  });
  if (res.ok) {
    const data = (await res.json()) as { readonly id?: number | string; readonly html_url?: string };
    return {
      ok: true,
      receipt: {
        id: data.id ?? 'review',
        htmlUrl: data.html_url ?? `https://github.com/${target.owner}/${target.repo}/pull/${target.pullNumber}`,
      },
    };
  }
  const errBody = await res.text().catch(() => '');
  return {
    ok: false,
    status: res.status,
    message: errBody || `GitHub review submission failed with HTTP ${res.status}`,
  };
}

export function App(props: AppProps) {
  const workerPipeline = useMemo(() => props.workerPipeline ?? new WorkerPipelineAdapter(), [props.workerPipeline]);
  const patVault = useMemo(() => props.patVault ?? new PatVaultAdapter(), [props.patVault]);
  const sanitizer = useMemo(() => props.sanitizer ?? new DomPurifySanitizerAdapter(), [props.sanitizer]);
  const bundleLoader = useMemo(() => props.bundleLoader ?? new LayoutBundleAdapter(), [props.bundleLoader]);
  const camera = useMemo(() => props.camera ?? new CameraAdapter(), [props.camera]);
  const submitReviewFn = props.submitReviewFn ?? defaultSubmitReview;

  const [session, setSession] = useState<StudioSessionAggregate>(() =>
    StudioSessionAggregate.initial(camera.prefersReducedMotion()),
  );
  const [patModalOpen, setPatModalOpen] = useState(false);
  const [hasPat, setHasPat] = useState(() => patVault.read() !== null);
  const [ariaAnnouncement, setAriaAnnouncement] = useState('');

  const sessionRef = useRef(session);
  sessionRef.current = session;

  const runEffects = useCallback(
    (effects: readonly SessionEffect[]) => {
      for (const eff of effects) {
        switch (eff.type) {
          case 'dispatch-worker':
            workerPipeline.submit({
              requestId: eff.requestId,
              kind: 'compile-compare',
              target: eff.target,
              pat: patVault.read(),
            });
            break;
          case 'fetch-bundle':
            void bundleLoader.loadBundle(eff.bundleUrl).then((bundle) => {
              if (!bundle) return;
              const out = sessionRef.current.dispatch({ type: 'hydrate-bundle', bundle });
              sessionRef.current = out.nextState;
              setSession(out.nextState);
              runEffects(out.effects);
            });
            break;
          case 'announce-aria':
            setAriaAnnouncement(eff.message);
            break;
          case 'clear-pat-vault':
            patVault.clear();
            setHasPat(false);
            break;
          case 'open-pat-modal':
            setPatModalOpen(true);
            break;
          case 'camera-fit-bounds':
            camera.fitBounds(eff.bounds, eff.durationMs);
            break;
          case 'camera-set-viewport':
            camera.setViewport(eff.viewport, eff.durationMs);
            break;
          case 'sync-inspector': {
            const out = sessionRef.current.dispatch({ type: 'select-element', fqn: eff.fqn });
            sessionRef.current = out.nextState;
            setSession(out.nextState);
            break;
          }
          case 'publish-review': {
            if (eff.target.kind !== 'github-pr') break;
            const token = patVault.read();
            if (!token) {
              setPatModalOpen(true);
              break;
            }
            void submitReviewFn(eff.target, eff.payload, token).then((res) => {
              const cmd = res.ok
                ? ({ type: 'review-submit-succeeded', receipt: res.receipt } as const)
                : ({ type: 'review-submit-failed', status: res.status, message: res.message } as const);
              const out = sessionRef.current.dispatch(cmd);
              sessionRef.current = out.nextState;
              setSession(out.nextState);
              runEffects(out.effects);
            });
            break;
          }
        }
      }
    },
    [bundleLoader, camera, patVault, submitReviewFn, workerPipeline],
  );

  const dispatch = useCallback(
    (cmd: Parameters<StudioSessionAggregate['dispatch']>[0]) => {
      const outcome = sessionRef.current.dispatch(cmd);
      sessionRef.current = outcome.nextState;
      setSession(outcome.nextState);
      runEffects(outcome.effects);
    },
    [runEffects],
  );

  useEffect(() => {
    const unsub = workerPipeline.subscribe((event) => {
      dispatch({ type: 'worker-event', event });
    });
    const resolvedTarget =
      props.initialTarget !== undefined
        ? props.initialTarget
        : typeof window !== 'undefined'
          ? parseStudioRoute(window.location.pathname, window.location.origin)
          : null;

    if (resolvedTarget) {
      dispatch({
        type: 'load-target',
        target: resolvedTarget,
        ...(props.initialBundleUrl !== undefined ? { bundleUrl: props.initialBundleUrl } : {}),
      });
    }
    return () => {
      unsub();
    };
  }, [dispatch, props.initialBundleUrl, props.initialTarget, workerPipeline]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', session.state.theme);
    }
  }, [session.state.theme]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const targetEl = e.target as HTMLElement | null;
      dispatch({
        type: 'handle-keyboard',
        ctx: {
          key: e.key,
          ...(targetEl?.tagName !== undefined ? { targetTagName: targetEl.tagName } : {}),
          ...(targetEl?.isContentEditable !== undefined ? { isContentEditable: targetEl.isContentEditable } : {}),
        },
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dispatch]);

  const projectedGraph = session.projectedCanvas();
  const spotlight = useMemo(() => {
    const payload = session.state.readyPayload;
    if (session.state.mode !== 'guided-tour' || !payload || !projectedGraph) {
      return null;
    }
    const step = session.state.tour.currentStep();
    if (!step || step.dynamicStep === undefined) {
      return null;
    }
    const dv = payload.dynamicViews.find((v) => v.id === step.view);
    if (!dv) {
      return null;
    }
    const fixedMap = new Map<string, NodeGeometry>();
    for (const n of projectedGraph.nodes) {
      fixedMap.set(n.fqn, n.geometry);
    }
    return spotlightPolicy.evaluate(dv, step.dynamicStep - 1, fixedMap);
  }, [projectedGraph, session.state.mode, session.state.readyPayload, session.state.tour]);

  const selectedElement = useMemo(() => {
    const fqn = session.state.selectedFqn;
    if (!fqn || !session.state.readyPayload) {
      return null;
    }
    return session.state.readyPayload.diff.elements.find((e) => e.fqn === fqn) ?? null;
  }, [session.state.readyPayload, session.state.selectedFqn]);

  const selectedNeighbors = useMemo(() => {
    const fqn = session.state.selectedFqn;
    if (!fqn || !session.state.readyPayload) {
      return [];
    }
    return session.state.readyPayload.diff.relations.filter((r) => r.source === fqn || r.target === fqn);
  }, [session.state.readyPayload, session.state.selectedFqn]);

  const matchedSourcePaths = useMemo(() => {
    if (!selectedElement) return [];
    const raw = selectedElement.metadata.source;
    return Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  }, [selectedElement]);

  const handleExportSvg = () => {
    const svgRaw = session.state.readyPayload?.deltaSvg ?? session.state.hydratedBundle?.deltaSvg;
    if (!svgRaw || typeof window === 'undefined') return;
    const safeSvg = sanitizer.sanitizeSvg(svgRaw);
    const blob = new Blob([safeSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'contrapunctum-delta.svg';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="cp-shell" data-theme={session.state.theme}>
      <TopChromeBar
        target={session.state.target}
        mode={session.state.mode}
        viewScope={session.state.viewScope}
        theme={session.state.theme}
        hasPat={hasPat}
        stagedCount={session.state.reviewTray.drafts.length}
        canExportSvg={Boolean(session.state.readyPayload?.deltaSvg ?? session.state.hydratedBundle?.deltaSvg)}
        onToggleMode={(mode) => dispatch({ type: 'toggle-mode', mode })}
        onChangeViewScope={(scope) => dispatch({ type: 'set-view-scope', scope })}
        onToggleTheme={() => dispatch({ type: 'set-theme', theme: session.state.theme === 'light' ? 'dark' : 'light' })}
        onOpenPatModal={() => setPatModalOpen(true)}
        onExportSvg={handleExportSvg}
        onOpenReviewTray={() => dispatch({ type: 'set-panel-tab', tab: 'review-tray' })}
      />

      <div className="cp-workspace">
        {session.state.screenState.kind === 'ready' ||
        (session.state.screenState.kind === 'loading' && session.state.screenState.hydratedFromBundle) ? (
          <StudioCanvas
            graph={projectedGraph}
            navigation={session.state.navigation}
            selectedFqn={session.state.selectedFqn}
            hydratedFromBundle={
              session.state.screenState.kind === 'loading' && session.state.screenState.hydratedFromBundle
            }
            spotlight={spotlight}
            sanitizer={sanitizer}
            onSelectNode={(fqn) => dispatch({ type: 'select-element', fqn })}
            onDrillDown={(fqn, label, tier, viewport) => dispatch({ type: 'drill-down', fqn, label, tier, viewport })}
            onPopBreadcrumb={(index) => dispatch({ type: 'pop-breadcrumb', index })}
          />
        ) : (
          <main aria-label="C1 to C3 Architecture Canvas" className="cp-canvas-region">
            <ScreenStates
              screenState={session.state.screenState}
              onSwitchToFullDiff={() => dispatch({ type: 'set-view-scope', scope: 'full-diff' })}
              onOpenPatModal={() => setPatModalOpen(true)}
            />
          </main>
        )}

        <PanelHost
          activeTab={session.state.activeTab}
          isOpen={session.state.isPanelOpen}
          stagedCount={session.state.reviewTray.drafts.length}
          onTabChange={(tab) => dispatch({ type: 'set-panel-tab', tab })}
          onToggleOpen={() => dispatch({ type: 'toggle-panel' })}
        >
          {session.state.activeTab === 'inspector' && (
            <InspectorPanel
              element={selectedElement}
              neighbors={selectedNeighbors}
              sanitizer={sanitizer}
              onSelectElement={(fqn) => dispatch({ type: 'select-element', fqn })}
              onOpenDiffTab={() => dispatch({ type: 'set-panel-tab', tab: 'diff-hunks' })}
              onStageComment={(draft) => dispatch({ type: 'stage-draft', draft })}
            />
          )}
          {session.state.activeTab === 'diff-hunks' && (
            <DiffHunkViewer
              prFiles={session.state.readyPayload?.prFiles ?? []}
              selectedFqn={session.state.selectedFqn}
              matchedSourcePaths={matchedSourcePaths}
              onStageComment={(draft) => dispatch({ type: 'stage-draft', draft })}
            />
          )}
          {session.state.activeTab === 'review-tray' && (
            <ReviewTray
              tray={session.state.reviewTray}
              isOffline={session.isOfflineSession()}
              hasPat={hasPat}
              onRemoveDraft={(draftId) => dispatch({ type: 'remove-draft', draftId })}
              onChangeVerdict={(verdict) => dispatch({ type: 'set-verdict', verdict })}
              onChangeSummaryBody={(body) => dispatch({ type: 'set-summary-body', body })}
              onSubmitReview={() => dispatch({ type: 'begin-review-submit', hasPat })}
            />
          )}
        </PanelHost>
      </div>

      {session.state.mode === 'guided-tour' && session.state.tour.totalSteps() > 0 && (
        <TourHUD
          tour={session.state.tour}
          sanitizer={sanitizer}
          onPrev={() => dispatch({ type: 'tour-step', delta: -1 })}
          onNext={() => dispatch({ type: 'tour-step', delta: 1 })}
          onTogglePlay={() => dispatch({ type: 'tour-toggle-play' })}
          onExit={() => dispatch({ type: 'tour-exit' })}
        />
      )}

      <PatModal
        isOpen={patModalOpen}
        initialPersisted={patVault.isSessionPersisted()}
        hasPat={hasPat}
        onSave={(token, persistSession) => {
          patVault.write(token, persistSession);
          setHasPat(patVault.read() !== null);
          setPatModalOpen(false);
        }}
        onClear={() => {
          patVault.clear();
          setHasPat(false);
          setPatModalOpen(false);
        }}
        onClose={() => setPatModalOpen(false)}
      />

      <div aria-live="polite" aria-atomic="true" className="cp-sr-only" data-testid="studio-aria-live">
        {ariaAnnouncement}
      </div>
    </div>
  );
}
