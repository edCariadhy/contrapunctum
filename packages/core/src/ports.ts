import type { ArchSnapshotInput } from './model/arch-snapshot.js';

export interface ResolvedRef {
  readonly inputRef: string;
  readonly sha: string;
}

export interface FileEntry {
  readonly path: string;
  readonly blobSha?: string;
}

export interface VirtualFile {
  readonly path: string;
  readonly content: string;
}

export interface SourceRangeData {
  readonly file: string;
  readonly startLine: number;
  readonly endLine: number;
}

export interface CompileDiagnostic {
  readonly code: 'SYNTAX_ERROR' | 'MODEL_ERROR';
  readonly severity: 'error' | 'warning';
  readonly file: string;
  readonly line: number;
  readonly message: string;
}

export interface CompileResult {
  readonly snapshot: ArchSnapshotInput | null;
  readonly diagnostics: readonly CompileDiagnostic[];
}

export interface DriftDiagnostic {
  readonly code: 'DANGLING_SOURCE' | 'UNMAPPED_FILE' | 'SYNTAX_ERROR' | 'MODEL_ERROR';
  readonly severity: 'error' | 'warning';
  readonly file: string;
  readonly line: number;
  readonly message: string;
  readonly fqn?: string;
}

export interface DriftReportJson {
  readonly schemaVersion: '1.0';
  readonly ok: boolean;
  readonly ref: string;
  readonly counts: { readonly errors: number; readonly warnings: number };
  readonly diagnostics: readonly DriftDiagnostic[];
}

export type DiffSide = 'LEFT' | 'RIGHT';
export type ReviewVerdict = 'COMMENT' | 'APPROVE' | 'REQUEST_CHANGES';

export interface PullRequestTarget {
  readonly owner: string;
  readonly repo: string;
  readonly pullNumber: number;
}

export interface PullRequestFilePatch {
  readonly filename: string;
  readonly status: 'added' | 'modified' | 'removed' | 'renamed';
  readonly patch?: string;
}

export interface InlineReviewComment {
  readonly path: string;
  readonly line: number;
  readonly side: DiffSide;
  readonly startLine?: number;
  readonly startSide?: DiffSide;
  readonly body: string;
}

export interface SubmittedReviewPayload {
  readonly commitId: string;
  readonly event: ReviewVerdict;
  readonly body: string;
  readonly comments: readonly InlineReviewComment[];
}

export interface PublishedReviewReceipt {
  readonly id: number | string;
  readonly htmlUrl: string;
}

export interface SvgRenderOptions {
  readonly theme: 'light' | 'dark';
  readonly includeBadges?: boolean;
}

export interface GraphvizJson0 {
  readonly name: string;
  readonly bb?: string;
  readonly objects?: readonly Record<string, unknown>[];
  readonly edges?: readonly Record<string, unknown>[];
}

export interface LayoutBundleV1 {
  readonly schemaVersion: '1.0';
  readonly baseSha: string;
  readonly headSha: string;
  readonly views: Readonly<Record<string, GraphvizJson0>>;
}

// Consumer-owned ISP ports (<= 4 methods per interface)

export interface RefFileSystem {
  resolveRef(ref: string): Promise<ResolvedRef>;
  listFiles(ref: ResolvedRef, globs?: readonly string[]): Promise<readonly FileEntry[]>;
  readFile(ref: ResolvedRef, path: string): Promise<string>;
}

export interface ModelCompiler {
  compile(ref: ResolvedRef, files: readonly VirtualFile[]): Promise<CompileResult>;
  dispose(): Promise<void>;
}

export interface GraphvizLayoutEngine {
  layoutSvg(dot: string, options: SvgRenderOptions): Promise<string>;
  layoutJson(dot: string): Promise<GraphvizJson0>;
}

export interface ReviewPublisher {
  getPullRequestFiles(pr: PullRequestTarget): Promise<readonly PullRequestFilePatch[]>;
  submitReview(pr: PullRequestTarget, review: SubmittedReviewPayload): Promise<PublishedReviewReceipt>;
}
