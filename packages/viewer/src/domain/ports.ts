// packages/viewer/src/domain/ports.ts — Consumer-owned SOLID ISP ports (<= 4 methods each)
// Zero imports of react, dompurify, window, document, localStorage, sessionStorage, fetch, Worker, or node:*.

import type { StudioRouteTarget } from './value-objects.js';

export type WorkerPhase = 'fetching' | 'parsing' | 'diffing' | 'layout';

export type WorkerErrorKind = 'rate-limit' | 'auth-401' | 'not-found' | 'dsl-drift' | 'network';

export type DiffStatus = 'added' | 'removed' | 'modified' | 'renamed' | 'unchanged';

export type C4Kind = 'system' | 'container' | 'component' | string;

export type DiffSide = 'LEFT' | 'RIGHT';

export type ReviewVerdict = 'COMMENT' | 'APPROVE' | 'REQUEST_CHANGES';

export interface SourceRange {
  readonly file: string;
  readonly startLine: number;
  readonly endLine: number;
}

export interface ArchElementModel {
  readonly fqn: string;
  readonly kind: C4Kind;
  readonly title: string;
  readonly description?: string;
  readonly parentFqn: string | null;
  readonly tags: readonly string[];
  readonly metadata: Readonly<Record<string, string | readonly string[]>>;
  readonly sourceRange: SourceRange;
}

export interface ArchRelationModel {
  readonly source: string;
  readonly target: string;
  readonly kind: string;
  readonly title: string;
  readonly sourceRange: SourceRange;
}

export interface ArchSnapshotModel {
  readonly ref: string;
  readonly elements: readonly ArchElementModel[];
  readonly relations: readonly ArchRelationModel[];
}

export interface DiffedElementModel {
  readonly fqn: string;
  readonly status: DiffStatus;
  readonly kind: C4Kind;
  readonly title: string;
  readonly description?: string;
  readonly parentFqn: string | null;
  readonly previousFqn?: string;
  readonly tags: readonly string[];
  readonly metadata: Readonly<Record<string, string | readonly string[]>>;
  readonly sourceRange: SourceRange;
}

export interface DiffedRelationModel {
  readonly source: string;
  readonly target: string;
  readonly kind: string;
  readonly title: string;
  readonly status: Exclude<DiffStatus, 'modified' | 'renamed'>;
  readonly sourceRange: SourceRange;
}

export interface SemanticDiffModel {
  readonly baseRef: string;
  readonly headRef: string;
  readonly elements: readonly DiffedElementModel[];
  readonly relations: readonly DiffedRelationModel[];
}

export interface BlastRadiusSubgraphModel {
  readonly changedFqns: readonly string[];
  readonly neighbor1HopFqns: readonly string[];
  readonly enclosingParentFqns: readonly string[];
  readonly elements: readonly DiffedElementModel[];
  readonly relations: readonly DiffedRelationModel[];
}

export interface GraphvizJson0Object {
  readonly _gvid?: number;
  readonly name: string;
  readonly id?: string;
  readonly pos?: string;
  readonly width?: string;
  readonly height?: string;
  readonly bb?: string;
}

export interface GraphvizJson0 {
  readonly name: string;
  readonly bb?: string;
  readonly objects?: readonly GraphvizJson0Object[];
  readonly edges?: readonly Record<string, unknown>[];
}

export interface PullRequestFilePatch {
  readonly filename: string;
  readonly status: 'added' | 'modified' | 'removed' | 'renamed';
  readonly patch?: string;
}

export interface CompileOrDriftDiagnostic {
  readonly code: string;
  readonly severity: 'error' | 'warning';
  readonly file: string;
  readonly line: number;
  readonly message: string;
  readonly fqn?: string;
}

export interface DynamicViewStep {
  readonly stepNumber: number;
  readonly sourceFqn: string;
  readonly targetFqn: string;
  readonly label: string;
  readonly notes?: string;
  readonly edgeId?: string;
}

export interface DynamicViewModel {
  readonly id: string;
  readonly title: string;
  readonly steps: readonly DynamicViewStep[];
}

export interface TourStepConfig {
  readonly view: string;
  readonly targetFqn?: string;
  readonly dynamicStep?: number;
  readonly notes?: string;
}

export interface TourDefinition {
  readonly id: string;
  readonly title: string;
  readonly steps: readonly TourStepConfig[];
}

export interface WorkerErrorPayload {
  readonly kind: WorkerErrorKind;
  readonly message: string;
  readonly httpStatus?: number;
  readonly rateLimitResetEpochSec?: number;
  readonly diagnostics?: readonly CompileOrDriftDiagnostic[];
}

export interface WorkerReadyPayload {
  readonly repoKey: string;
  readonly baseSha: string;
  readonly headSha: string;
  readonly baseSnapshot: ArchSnapshotModel;
  readonly headSnapshot: ArchSnapshotModel;
  readonly diff: SemanticDiffModel;
  readonly blastRadius: BlastRadiusSubgraphModel;
  readonly baseLayoutJson0: GraphvizJson0;
  readonly deltaLayoutJson0: GraphvizJson0;
  readonly deltaSvg: string;
  readonly prFiles: readonly PullRequestFilePatch[];
  readonly dynamicViews: readonly DynamicViewModel[];
  readonly tours: readonly TourDefinition[];
}

export type WorkerRequest =
  | {
      readonly requestId: number;
      readonly kind: 'compile-compare';
      readonly target: StudioRouteTarget;
      readonly pat: string | null;
    }
  | {
      readonly requestId: number;
      readonly kind: 'layout-view';
      readonly viewId: string;
      readonly dot: string;
    };

export type WorkerEvent =
  | { readonly requestId: number; readonly phase: WorkerPhase; readonly detail: string }
  | { readonly requestId: number; readonly phase: 'ready'; readonly payload: WorkerReadyPayload }
  | { readonly requestId: number; readonly phase: 'error'; readonly error: WorkerErrorPayload };

export interface LayoutBundleV1 {
  readonly schemaVersion: '1.0';
  readonly repoKey: string;
  readonly baseSha: string;
  readonly headSha: string;
  readonly deltaSvg: string;
  readonly baseLayoutJson0: GraphvizJson0;
  readonly deltaLayoutJson0: GraphvizJson0;
}

export interface ComparisonCacheKey {
  readonly repoKey: string;
  readonly baseSha: string;
  readonly headSha: string;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ViewportTransform {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export type PanelTabId = 'inspector' | 'diff-hunks' | 'review-tray';

export interface InlineReviewCommentPayload {
  readonly path: string;
  readonly line: number;
  readonly side: DiffSide;
  readonly start_line?: number;
  readonly start_side?: DiffSide;
  readonly body: string;
}

export interface SubmittedReviewPayload {
  readonly commit_id: string;
  readonly event: ReviewVerdict;
  readonly body: string;
  readonly comments: readonly InlineReviewCommentPayload[];
}

export interface PublishedReviewReceipt {
  readonly id: number | string;
  readonly htmlUrl: string;
}

export type ReviewPublishResult =
  | { readonly ok: true; readonly receipt: PublishedReviewReceipt }
  | { readonly ok: false; readonly status: number; readonly message: string };

// --- Consumer-Owned SOLID ISP Ports (<= 4 methods each) ---

export interface WorkerPipelinePort {
  submit(request: WorkerRequest): void;
  subscribe(listener: (event: WorkerEvent) => void): () => void;
  dispose(): void;
}

export interface CredentialVaultPort {
  read(): string | null;
  write(token: string, persistSession: boolean): void;
  clear(): void;
  isSessionPersisted(): boolean;
}

export interface ContentSanitizerPort {
  sanitizeMarkdown(raw: string): string;
  sanitizeSvg(rawSvg: string): string;
}

export interface LayoutBundleLoaderPort {
  loadBundle(url: string): Promise<LayoutBundleV1 | null>;
  loadCachedComparison(key: ComparisonCacheKey): Promise<WorkerReadyPayload | null>;
}

export interface ViewportCameraPort {
  fitBounds(bounds: Rect, durationMs: number): void;
  setViewport(viewport: ViewportTransform, durationMs: number): void;
  prefersReducedMotion(): boolean;
}

export interface ReviewSubmissionPort {
  submitReview(
    target: Extract<StudioRouteTarget, { readonly kind: 'github-pr' }>,
    payload: SubmittedReviewPayload,
    pat: string,
  ): Promise<ReviewPublishResult>;
}
