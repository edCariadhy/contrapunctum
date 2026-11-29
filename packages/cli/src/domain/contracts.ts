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

export interface ArchElementData {
  readonly fqn: string;
  readonly kind: string;
  readonly title: string;
  readonly parentFqn: string | null;
  readonly tags: readonly string[];
  readonly metadata: Readonly<Record<string, readonly string[]>>;
  readonly sourceRange: SourceRangeData;
}

export interface ArchRelationData {
  readonly source: string;
  readonly target: string;
  readonly kind: string;
  readonly title: string;
  readonly sourceRange: SourceRangeData;
}

export interface ArchSnapshotData {
  readonly ref: string;
  readonly elements: readonly ArchElementData[];
  readonly relations: readonly ArchRelationData[];
}

export interface CompileResult {
  readonly snapshot: ArchSnapshotData | null;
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
  readonly counts: {
    readonly errors: number;
    readonly warnings: number;
  };
  readonly diagnostics: readonly DriftDiagnostic[];
}

export type DiffStatus = 'added' | 'removed' | 'modified' | 'renamed' | 'unchanged';

export interface DiffElementChange {
  readonly fqn: string;
  readonly previousFqn?: string;
  readonly kind: string;
  readonly title: string;
  readonly status: DiffStatus;
  readonly sourceRange: SourceRangeData;
  readonly sourceFiles: readonly string[];
}

export interface DiffRelationChange {
  readonly source: string;
  readonly target: string;
  readonly kind: string;
  readonly title: string;
  readonly status: DiffStatus;
  readonly sourceRange: SourceRangeData;
}

export interface SemanticDiffResult {
  readonly baseRef: string;
  readonly headRef: string;
  readonly elements: readonly DiffElementChange[];
  readonly relations: readonly DiffRelationChange[];
}

export interface BlastRadiusSubgraph {
  readonly changedElements: readonly DiffElementChange[];
  readonly neighbors1Hop: readonly ArchElementData[];
  readonly enclosingParents: readonly ArchElementData[];
  readonly inducedRelations: readonly DiffRelationChange[];
  readonly affectedSourceFiles: readonly string[];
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
  readonly diff: SemanticDiffResult;
  readonly blastRadius: BlastRadiusSubgraph;
  readonly views: Readonly<Record<string, GraphvizJson0>>;
}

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
