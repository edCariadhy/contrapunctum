# 05a. TRD II — Domain & Essential Complexity Design (`workspace-compiler`)

> **Stage 4 (`5_Domain_TRD2`) · Domain:** `workspace-compiler` (`packages/workspace`, `@contrapunctum/workspace`)  
> **Owner:** `tech-lead-domain` (`workspace-compiler`)  
> **Upstream Human Gates Verified:**
> - [`04a-trd-i-c4.md`](../../04a-trd-i-c4.md): `status: approved`, `approved_by: human`, `domains: [cli-github-action, core-graph-drift, studio-viewer-spa, wasm-svg-layout, workspace-compiler]` `[VERIFIED via bizwf board --json]`
> - [`04b-arch-amendment.md`](../../04b-arch-amendment.md): `status: approved`, `approved_by: human` (Amendments `A1`, `A2`, `A3`) `[VERIFIED via bizwf board --json]`
> - [`02b-epic-prd.md`](../../02b-epic-prd.md): `status: approved`, `approved_by: human` (`dev_needed: true`, `fe_needed: true`, `state_diagram_needed: true`) `[VERIFIED]`
> - [`03c-test-fixtures.md`](../../03c-test-fixtures.md): `status: approved` (Directly governed ACs: `AC-2`, `AC-4`, `AC-8`, `AC-9`, `AC-12` · `US-1`, `US-3`, `US-4`, `US-7`)
> - **Workflow Flag:** `state_diagram_needed: true`
> - **Target Stack:** TypeScript `>= 5.7` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), dual-runtime ESM (`@contrapunctum/workspace/browser` zero-`node:*` Browser Module Web Worker entry + `@contrapunctum/workspace/node` Node.js `>= 22` entry), Biome, Vitest (`pnpm run verify`).
> - **Companion Task DAG:** [`05b-tasks.md`](./05b-tasks.md)

---

## 1. First-Principles Domain Invariants

Before naming `child_process`, `fetch`, Langium, or Web Worker APIs, the `workspace-compiler` bounded domain (`packages/workspace`) governs **how immutable Git trees, GitHub REST resources, and virtual `.c4` files are read, deduplicated, parsed into canonical `ArchSnapshotInput` models with exact 1-based `SourceRange` provenance, and published back as native GitHub PR reviews**. Seven irreducible invariants MUST hold identically across Node.js `>= 22` and Browser Module Web Workers:

1. **Zero Working-Tree Mutation & Safe Git Plumbing (`AC-12`, `FIX-AC12-GIT`):**
   - Local Git repository access (`LocalGitFS`) MUST read exclusively from the `.git` object store via read-only plumbing (`git rev-parse`, `git ls-tree -r -z`, `git cat-file --batch` with `shell: false`).
   - It MUST NEVER run `git checkout`, `git reset`, `git stash`, or alter tracked files, `git status`, or untracked dirty files (`UNCOMMITTED.tmp`).
   - Every ref token and repository path MUST pass `GitRefToken` / `NormalizedRepoPath` validation (rejecting leading `-` option injection, NUL bytes, absolute paths, and `..` path traversal) before reaching any subprocess or HTTP endpoint.
2. **Quota-Efficient GitHub REST Fetching (`<= 25` Requests for 15-File `.c4` PRs, `AC-9`, `FIX-AC9-API`):**
   - `GitHubAPIFS` MUST filter recursive Git trees strictly through `RelevantWorkspaceFileSpec` (`.c4`, `.likec4`, `contrapunctum.config.json`, plus explicit caller `globs` / diffed C3 source paths), skipping unrelated assets (`.png`, `.md`, etc.).
   - Immutable `git/blobs/{sha}` objects shared between `base` and `head` MUST be deduplicated by `BlobSha` (including single-flight deduplication for concurrent in-flight requests) and fetched **at most once**.
   - Mutable endpoints (`pulls/{pr}`, `pulls/{pr}/files`, `commits/{ref}`) MUST persist response `ETag`s and send `If-None-Match` on subsequent requests so HTTP `304 Not Modified` costs `0` GitHub quota.
   - Cold loading a 15-file `.c4` PR (12 shared SHAs + 3 changed SHAs + 200 unrelated files) MUST complete in `<= 25` REST requests (well inside the 60 req/hr unauthenticated public quota).
3. **Monorepo Truncation Completeness (`truncated: true`, `AC-9`, `M9.2`):**
   - Whenever `GET /repos/{owner}/{repo}/git/trees/{sha}?recursive=1` returns `truncated: true`, `GitHubFetchSession` MUST transition into `SubtreeFallbackWalking` and execute deterministic, bounded non-recursive subtree walks (`GET /repos/{owner}/{repo}/git/trees/{subtreeSha}`) prioritized along configured `architectureRoots` (default `['architecture', 'docs/architecture', '.']`) plus parent directories of `pulls/{pr}/files` so nested `.c4` files (e.g. `architecture/sub/domain.c4`) are never silently dropped.
4. **Zero-Retry Rate-Limit Fail-Fast & Credential-Safe Error Semantics (`AC-8`, `AC-9`, `M8.2`, `M9.1`, `AC-10`):**
   - On HTTP `429` OR HTTP `403` with `X-RateLimit-Remaining: 0` (or rate-limit response body), `GitHubAPIFS` MUST abort immediately with **`0` retries** (`callCount === 1`), parse `X-RateLimit-Reset` into `RateLimitQuotaState`, and throw a typed `RateLimitError { httpStatus, resetEpochSec, remaining: 0 }`.
   - On HTTP `401` (read or `submitReview`), it MUST throw `AuthUnauthorizedError { httpStatus: 401, requiresCredentialClear: true }` with `0` retries and NEVER log or include the PAT in error messages, URLs, or `console.*`.
   - On HTTP `422` during `submitReview`, it MUST throw `ReviewValidationError { httpStatus: 422, details }` with `0` retries so `studio-viewer-spa` retains 100% of staged drafts untouched.
5. **Line-Exact Native GitHub PR Review Publishing (`AC-8`, `M8.1`, `M8.3`):**
   - `submitReview(pr, review)` MUST issue exactly one `POST /repos/{owner}/{repo}/pulls/{pr.pullNumber}/reviews` request pinned to `commit_id: review.commitId` (`head.sha`), serializing multi-line ranges as `{ path, line, side, start_line, start_side, body }` (`M8.1`), and supporting summary-only reviews with `0` inline comments (`M8.3`).
6. **Non-Crashing Compilation & Exact 1-Based CST `SourceRange` Extraction (`AC-1`, `AC-2`, `AC-4`, `M1.3`, `M4.2`):**
   - `ModelCompiler.compile(ref, files)` MUST compile strictly from in-memory `VirtualFile[]` (zero tempfiles on disk; isomorphic between Node 22 and Browser Web Worker) and extract exact **1-based** `SourceRange { file, startLine, endLine }` (`startLine >= 1`, `endLine >= startLine`) from Langium CST `$cstNode.range` onto every normalized `ArchElement`, `ArchRelation`, and `ArchView` (including `dynamic view` steps).
   - Malformed `.c4` syntax or unresolved model references MUST NEVER throw an uncaught exception or wedge a Web Worker (`M4.2`); they MUST return a structured `CompileResult { snapshot: null | partial, diagnostics }` sorted deterministically by `(file ASC, line ASC, code ASC, message ASC)`.
7. **Monotonic `requestId` Cancellation & Strict Browser/Node Entrypoint Separation (`AC-4`, `M4.1`, `04b` Amendment `A1`):**
   - `CompilePipelineSession` MUST enforce monotonic `requestId` supremacy: when `reqId' > activeRequestId` arrives, all prior in-flight requests transition to `Cancelled` and their late results/events MUST be discarded silently.
   - `@contrapunctum/workspace/browser` and `packages/workspace/src/domain/**` MUST have **zero** `node:*` imports so Vite/Browser Module Web Workers bundle cleanly with zero Node polyfills.

### Pure Reducer State Machines ($\text{State}_t \times \text{Command} \rightarrow \text{State}_{t+1} \cup \text{Error}$)

![05a Pure Domain Reducer State Machines — workspace-compiler](../../diagrams/05a-workspace-compiler-state.excalidraw.svg)

> **Excalidraw Diagram Artifacts (`SD-1..SD-3`):**  
> - **Editable Source:** [`../../diagrams/05a-workspace-compiler-state.excalidraw`](../../diagrams/05a-workspace-compiler-state.excalidraw)  
> - **Rendered Preview:** [`../../diagrams/05a-workspace-compiler-state.excalidraw.svg`](../../diagrams/05a-workspace-compiler-state.excalidraw.svg)

#### A. `GitHubFetchSession` State Transitions

| Current State ($\text{State}_t$) | Command | Guard / Invariant | Next State ($\text{State}_{t+1}$) | Error / Rejection Semantics |
|---|---|---|---|---|
| `Idle` | `recordPrMeta(meta, etag?)` | Valid `baseSha`, `headSha`; `reqCount <= budget` | `PrMetaLoaded` | `WorkspaceDomainError('INVALID_SHA')` |
| `PrMetaLoaded` | `recordRecursiveTree(refSha, entries, truncated)` | `entries` paths normalized via `NormalizedRepoPath` | `SubtreeFallbackWalking` (if `truncated === true`) else `TreeScanning` / `BlobsDeduplicating` | `WorkspaceDomainError('UNSAFE_PATH')` |
| `SubtreeFallbackWalking` | `recordSubtreePage(dirPath, entries)` | `TreeWalkBudget.canWalkSubtree()` | `SubtreeFallbackWalking` (if queue non-empty) else `BlobsDeduplicating` | Stops deterministically when `TreeWalkBudget` hits ceiling |
| `TreeScanning` / `SubtreeFallbackWalking` | `planBlobFetches(globs?)` | Filters via `RelevantWorkspaceFileSpec`; deduplicates by `BlobSha` against cache | `BlobsDeduplicating` with exact `missingBlobShas[]` | Never schedules already-cached `BlobSha` or `.png`/`.md` |
| `BlobsDeduplicating` | `recordBlobContent(sha, content)` | `sha` in pending set | `BlobsDeduplicating` or `Ready` (when `pending.size === 0`) | `WorkspaceDomainError('UNKNOWN_BLOB_SHA')` |
| Any active state | `recordRateLimit(status, headers)` | `RateLimitResponseSpec` matches (`429` or `403` rem=0) | `RateLimited` (terminal, `retriesRemaining = 0`) | Rejects any further fetch command (`M9.1`) |
| Any active state | `recordAuthFailure(status, details)` | `status === 401` or `status === 422` | `AuthFailed` (`401`: `requiresCredentialClear = true`; `422`: drafts preserved) | Terminal until caller resets with new credentials |

#### B. `CompilePipelineSession` State Transitions

| Current State ($\text{State}_t$) | Command | Guard / Invariant | Next State ($\text{State}_{t+1}$) | Error / Rejection Semantics |
|---|---|---|---|---|
| `Idle` / `Compiled` / `CompiledWithDiagnostics` / `Cancelled` | `startRequest(requestId, ref)` | `requestId > activeRequestId` | `Fetching` (`activeRequestId = requestId`) | Stale `requestId <= activeRequestId` $\Rightarrow$ ignored (`Cancelled` descriptor) |
| `Fetching` | `acceptFiles(requestId, files)` | `requestId === activeRequestId` | `Parsing` | Stale `requestId !== activeRequestId` $\Rightarrow$ strict no-op (drop stale) |
| `Parsing` | `recordCompileResult(requestId, result)` | `requestId === activeRequestId` | `Compiled` (if 0 error diagnostics) else `CompiledWithDiagnostics` | Never throws on DSL syntax errors (`M4.2`); stale `requestId` dropped |
| `Fetching` / `Parsing` | `supersede(newerRequestId)` | `newerRequestId > activeRequestId` | `Cancelled` (prior req) -> immediately `Fetching(newerRequestId)` | Guarantees `M4.1` monotonic cancellation |
| Any state | `dispose()` | Cleanup requested | `Disposed` | Rejects subsequent `startRequest` with `COMPILER_DISPOSED` |

---

## 2. Essential Complexity (Pure Domain Core — `packages/workspace/src/domain/`)

All essential workspace logic lives under **`packages/workspace/src/domain/**`** with **zero** imports of `node:*`, `fetch`, `@likec4/*`, `window`, `document`, or `Worker`. Allowed imports: ES2023 primitives and pure types/helpers from `@contrapunctum/core` (and browser-safe `picomatch/posix` for glob matching).

| Module Path | Pure Domain Responsibility & Behavioral Methods |
|---|---|
| `packages/workspace/src/domain/errors.ts` | Typed domain/adapter error hierarchy: `WorkspaceError`, `RefNotFoundError` (maps to CLI exit `2`), `RateLimitError` (`httpStatus`, `resetEpochSec`, `remaining: 0`), `AuthUnauthorizedError` (`httpStatus: 401`, `requiresCredentialClear: true`), `ReviewValidationError` (`httpStatus: 422`, `details`), `CompilerDisposedError`. |
| `packages/workspace/src/domain/value-objects.ts` | Immutable Value Objects with strict construction & domain methods: `GitRefToken` (`parse`, `isSha`, `toString`), `NormalizedRepoPath` (`parse`, `isLikeC4File`, `isConfigFile`, `parentDirs`, `matchesGlobs`), `BlobSha` (`parse`, `equals`, `toString`), `RateLimitQuotaState` (`fromHeaders`, `isExhausted`, `resetEpochSec`, `secondsUntilReset`), `TreeWalkBudget` (`create`, `canWalkSubtree`, `consume`, `remainingRequests`), `CachedHttpEntry` (`create`, `withNotModifiedHit`). |
| `packages/workspace/src/domain/specifications.ts` | Composable `Specification<T>` predicates: `RelevantWorkspaceFileSpec` (selects `.c4`/`.likec4`/`contrapunctum.config.json` + explicit globs, rejects unrelated `.png`/`.md`), `RateLimitResponseSpec` (`429` or `403` with `X-RateLimit-Remaining: 0`), `SafeGitCommandArgSpec` (rejects option injection `-*`, NUL, `..`). |
| `packages/workspace/src/domain/policies.ts` | Strategy/Policy implementations: `TreeFallbackWalkPolicy` (deterministically orders subtree walk targets from `architectureRoots` + `prFiles` parent directories within `TreeWalkBudget`, `M9.2`), `AstSourceRangeExtractionPolicy` (normalizes raw parsed LikeC4 AST elements/relations/dynamic-views into `ArchSnapshotInput` with verified 1-based `SourceRange`, normalized `metadata.source`, and `(file, line, code)` sorted `CompileDiagnostic[]`), `ReviewPayloadSerializerPolicy` (purely serializes `@contrapunctum/core`'s `SubmittedReviewPayload` into GitHub REST snake_case JSON supporting `start_line`/`start_side` and summary-only reviews, `M8.1`, `M8.3`). |
| `packages/workspace/src/domain/github-fetch-session.ts` | `GitHubFetchSession` Aggregate Root implementing the pure quota/ETag/truncation/SHA-dedup state machine (`recordPrMeta`, `recordRecursiveTree`, `planNextSubtreeWalk`, `recordSubtreePage`, `planBlobFetches`, `recordBlobContent`, `recordRateLimit`, `recordAuthFailure`, `totalRequestCount`, `isWithinBudget`). |
| `packages/workspace/src/domain/compile-pipeline-session.ts` | `CompilePipelineSession` Aggregate Root implementing the pure monotonic `requestId` compilation state machine (`startRequest`, `acceptFiles`, `recordCompileResult`, `supersede`, `isActiveRequest`, `dispose`) + LRU comparison cache key builder (`ComparisonCacheKey`). |
| `packages/workspace/src/domain/git-plumbing-parser.ts` | Pure, zero-I/O parsers for `git ls-tree -r -z` NUL-delimited output (`parseLsTreeNullDelimited`) and `git cat-file --batch` byte-length framed streams (`parseCatFileBatchOutput`), keeping binary framing 100% unit-testable without spawning `git`. |
| `packages/workspace/src/domain/ports.ts` | Consumer-owned internal ISP ports (`<= 4` methods each): `HttpTransportPort`, `GitPlumbingPort`, `LikeC4ParserEnginePort`, `WorkspaceCachePort`. |

---

## 3. Accidental Complexity (Adapters / Infrastructure — `packages/workspace/src/adapters/`)

All runtime I/O, subprocess plumbing, HTTP transport, Langium parser instantiation, and Web Worker message dispatch live strictly under **`packages/workspace/src/adapters/`**, split cleanly into **browser-safe** and **Node-only** modules:

### 3.1 Node-Only Adapters (`packages/workspace/src/adapters/node/`)
- **`node-git-plumbing.ts` (`NodeGitPlumbingAdapter` implementing `GitPlumbingPort`):**
  - Uses `node:child_process` (`execFile` / `spawn` with `shell: false`, explicit `cwd: repoRoot`, and `GIT_TERMINAL_PROMPT=0`).
  - `revParse(ref)`: runs `git rev-parse --verify --end-of-options <ref>^{commit}` (falls back gracefully to `--` if needed on older git, always guarded by `GitRefToken` forbidding leading `-`); maps non-zero exit to `RefNotFoundError`.
  - `lsTreeRecursive(sha)`: runs `git ls-tree -r -z --full-tree <sha>` (strictly read-only; zero checkout or index lock).
  - `catFileBatch(objectSpecs)`: spawns `git cat-file --batch`, writes newline-separated `<blobSha>` or `<sha>:<path>` specs to `stdin`, closes `stdin`, and parses exact UTF-8 byte lengths from `stdout` via pure `parseCatFileBatchOutput`.
- **`local-git-fs.ts` (`LocalGitFS` implementing `@contrapunctum/core` `RefFileSystem`):**
  - Composes `GitPlumbingPort` + `WorkspaceCachePort` + `SafeGitCommandArgSpec`.
  - Caches `(commitSha -> readonly FileEntry[])` and immutable `(blobSha -> utf8Content)` in memory so repeated `readFile` calls across `check`, `diff`, and `view` hit zero extra `git` subprocesses.
  - Supports batched prefetching (`preloadFiles(ref, paths)`) via a single `git cat-file --batch` invocation so 50-file repos compile well under `<200ms` (`AC-2`, `AC-12`).

### 3.2 Isomorphic / Browser-Safe Adapters (`packages/workspace/src/adapters/browser/`)
*(Zero `node:*` imports — safe for both Node.js `>= 22` native `fetch` and Browser Module Web Workers)*

- **`fetch-http-transport.ts` (`FetchHttpTransport` implementing `HttpTransportPort`):**
  - Thin wrapper over standard global `fetch` (injectable custom `fetchFn` for hermetic Vitest tests).
  - Enforces allowed origin boundary (`https://api.github.com` for GitHub API; explicit `127.0.0.1` `apiBaseUrl` for offline local mode).
  - Attaches `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`, optional `Authorization: Bearer ${pat}`, and `If-None-Match` when cached ETag is present.
  - Never logs headers or PATs (`AC-10`).
- **`in-memory-workspace-cache.ts` (`InMemoryWorkspaceCache` implementing `WorkspaceCachePort`):**
  - Bounded LRU cache storing immutable `(blobSha -> utf8Content)`, mutable `(url -> CachedHttpEntry { etag, body })`, and compiled `(repoKey:baseSha:headSha -> WorkerReadyPayload)` snapshots (`<1s` warm SPA reload, `AC-4`).
- **`github-api-fs.ts` (`GitHubAPIFS` implementing `@contrapunctum/core` `RefFileSystem` AND `ReviewPublisher`):**
  - **Ref Resolution (`resolveRef`):** Resolves commit SHAs directly, PR refs (`pull/<n>:base` / `pull/<n>:head`), or branch/tag refs via `GET /repos/{owner}/{repo}/commits/{ref}` (ETag-cached). Also exposes `resolvePullRequest(pr)` returning `{ base: ResolvedRef, head: ResolvedRef, files: readonly PullRequestFilePatch[] }` in 2 ETag-cached calls.
  - **Tree Discovery (`listFiles`):** Fetches `GET /repos/{owner}/{repo}/git/trees/{sha}?recursive=1`. If `truncated === true`, executes `GitHubFetchSession` + `TreeFallbackWalkPolicy` via non-recursive `GET /repos/{owner}/{repo}/git/trees/{subtreeSha}` walking `architectureRoots` + `prFiles` parent directories so `architecture/sub/domain.c4` is always discovered (`M9.2`). Filters results by `RelevantWorkspaceFileSpec` and caller `globs`.
  - **Blob Deduplication (`readFile`):** Looks up `blobSha` from the ref tree, checks `WorkspaceCachePort.getBlob(blobSha)`, and coalesces concurrent identical `blobSha` reads via a single-flight `inFlightBlobs: Map<string, Promise<string>>` before fetching `GET /repos/{owner}/{repo}/git/blobs/{blobSha}` (decoding base64 UTF-8 using isomorphic `atob` + `TextDecoder`, zero Node `Buffer`!).
  - **Rate-Limit & Auth Guards:** Every HTTP response passes through `RateLimitResponseSpec` BEFORE JSON decoding: `429` or `403` (`X-RateLimit-Remaining: 0`) transitions `GitHubFetchSession` to `RateLimited` and throws `RateLimitError` immediately with **`0` retries** (`M9.1`); `401` throws `AuthUnauthorizedError` (`requiresCredentialClear: true`, `M8.2`).
  - **Review Publishing (`getPullRequestFiles` & `submitReview`):**
    - `getPullRequestFiles(pr)` paginates `GET /repos/{owner}/{repo}/pulls/{pr.pullNumber}/files?per_page=100&page=<p>` with `If-None-Match` ETag support.
    - `submitReview(pr, review)` serializes via `ReviewPayloadSerializerPolicy` and issues a single `POST /repos/{owner}/{repo}/pulls/{pr.pullNumber}/reviews` pinned to `commit_id: review.commitId`, mapping `200`/`201` -> `PublishedReviewReceipt { id, htmlUrl }`, `422` -> `ReviewValidationError`, `401` -> `AuthUnauthorizedError`, `403`/`429` -> `RateLimitError`.
- **`local-http-ref-fs.ts` (`LocalHttpRefFS` implementing `RefFileSystem`):**
  - Browser-safe adapter used in offline `contrapunctum view` mode against `cli-github-action`'s loopback server (`http://127.0.0.1:<port>/api/local/meta`, `/api/local/file?ref=&path=`), validating loopback origin and using identical `NormalizedRepoPath` rules.
- **`likec4-parser-engine.ts` & `likec4-compiler-adapter.ts` (`LikeC4CompilerAdapter` implementing `@contrapunctum/core` `ModelCompiler`):**
  - Wraps `@likec4/language-server` virtual Langium workspace services behind `LikeC4ParserEnginePort` (loading `.c4` / `.likec4` `VirtualFile[]` strictly into in-memory virtual URIs `file:///workspace/<path>`, zero disk I/O, reusable across compilations until `dispose()`).
  - Extracts real 1-based `SourceRange { file, startLine: cstNode.range.start.line + 1, endLine: cstNode.range.end.line + 1 }` directly from Langium CST nodes onto every element, relation, and dynamic view step (`M1.3`).
  - Converts all lexer, parser, and validator errors into sorted `CompileDiagnostic[]` (`SYNTAX_ERROR` | `MODEL_ERROR`) without throwing (`M4.2`).
  - Includes a deterministic, zero-I/O fallback/fast parser seam behind `LikeC4ParserEnginePort` so unit tests can inject deterministic parsed ASTs or exercise real `@likec4/language-server` compilation directly.
- **`worker-protocol-bridge.ts` (`WorkerProtocolBridge`):**
  - Pure-session-driven Browser Module Worker dispatcher owning `CompilePipelineSession` + injected `RefFileSystem`, `ModelCompiler`, `SemanticDiffer`, `BlastRadiusExtractor`, and `GraphvizLayoutEngine` callbacks.
  - Emits exact `WorkerEvent` stream (`fetching` -> `parsing` -> `diffing` -> `layout` -> `ready` | `error`) aligned verbatim with `studio-viewer-spa`'s `05a-trd-ii.md` §4 schema.
  - Enforces monotonic `requestId` cancellation (`M4.1`) and catches all syntax/rate-limit/auth/network errors cleanly into `WorkerEvent { phase: 'error' }` so the Worker never crashes (`M4.2`).

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Core Ports Implemented (`packages/core/src/ports.ts` — Locked, `<= 4` Methods Each)

`packages/workspace` implements three of the four consumer-owned ports defined in `@contrapunctum/core`:

```ts
// Imported from @contrapunctum/core (owned by packages/core/src/ports.ts)
export interface RefFileSystem {
  resolveRef(ref: string): Promise<ResolvedRef>;
  listFiles(ref: ResolvedRef, globs?: readonly string[]): Promise<readonly FileEntry[]>;
  readFile(ref: ResolvedRef, path: string): Promise<string>;
} // 3/4 methods — implemented by LocalGitFS, GitHubAPIFS, LocalHttpRefFS

export interface ModelCompiler {
  compile(ref: ResolvedRef, files: readonly VirtualFile[]): Promise<CompileResult>;
  dispose(): Promise<void>;
} // 2/4 methods — implemented by LikeC4CompilerAdapter

export interface ReviewPublisher {
  getPullRequestFiles(pr: PullRequestTarget): Promise<readonly PullRequestFilePatch[]>;
  submitReview(pr: PullRequestTarget, review: SubmittedReviewPayload): Promise<PublishedReviewReceipt>;
} // 2/4 methods — implemented by GitHubAPIFS
```

### 4.2 Internal Consumer-Owned ISP Ports (`packages/workspace/src/domain/ports.ts` — Max 4 Methods Each)

Every internal port in `packages/workspace/src/domain/ports.ts` obeys `AGENTS.md` Rule 3 (`<= 4` methods, owned by domain):

```ts
// packages/workspace/src/domain/ports.ts — Zero node:*/fetch/@likec4 imports; <= 4 methods each

import type { VirtualFile } from '@contrapunctum/core';
import type { CachedHttpEntry } from './value-objects.js';

export interface HttpRequest {
  readonly method: 'GET' | 'POST';
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
}

export interface HttpResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly bodyText: string;
}

export interface HttpTransportPort {
  request(req: HttpRequest): Promise<HttpResponse>;
} // 1/4 methods

export interface GitPlumbingPort {
  revParse(ref: string): Promise<string>;
  lsTreeRecursive(sha: string): Promise<string>;
  catFileBatch(objectSpecs: readonly string[]): Promise<ReadonlyMap<string, string>>;
} // 3/4 methods

export interface LikeC4ParserEnginePort {
  parseVirtualFiles(files: readonly VirtualFile[]): Promise<RawParsedWorkspace>;
  dispose(): Promise<void>;
} // 2/4 methods

export interface WorkspaceCachePort {
  getBlob(blobSha: string): string | undefined;
  setBlob(blobSha: string, content: string): void;
  getEtagEntry(url: string): CachedHttpEntry | undefined;
  setEtagEntry(url: string, entry: CachedHttpEntry): void;
} // 4/4 methods
```

### 4.3 Exact Cross-Domain DTOs, GitHub REST Serialization & Worker Bridge Schemas

```ts
// 1. Raw Langium AST/CST Transfer Schema (Parser Engine -> Pure AstSourceRangeExtractionPolicy)
export interface RawCstSourceRange {
  readonly file: string;
  readonly startLine: number; // 1-based (>= 1)
  readonly endLine: number;   // >= startLine
}

export interface RawParsedElement {
  readonly fqn: string;
  readonly kind: string;
  readonly title: string;
  readonly description?: string;
  readonly parentFqn: string | null;
  readonly tags: readonly string[];
  readonly metadata: Readonly<Record<string, string | readonly string[]>>;
  readonly sourceRange: RawCstSourceRange;
}

export interface RawParsedRelation {
  readonly source: string;
  readonly target: string;
  readonly kind?: string;
  readonly title: string;
  readonly sourceRange: RawCstSourceRange;
}

export interface RawParsedDynamicStep {
  readonly index: number;
  readonly source: string;
  readonly target: string;
  readonly title: string;
  readonly notes?: string;
  readonly sourceRange: RawCstSourceRange;
}

export interface RawParsedView {
  readonly id: string;
  readonly kind: 'element' | 'dynamic';
  readonly title: string;
  readonly rootFqn?: string;
  readonly steps?: readonly RawParsedDynamicStep[];
  readonly sourceRange: RawCstSourceRange;
}

export interface RawParsedDiagnostic {
  readonly kind: 'syntax' | 'model';
  readonly severity: 'error' | 'warning';
  readonly file: string;
  readonly line: number;
  readonly message: string;
}

export interface RawParsedWorkspace {
  readonly elements: readonly RawParsedElement[];
  readonly relations: readonly RawParsedRelation[];
  readonly views: readonly RawParsedView[];
  readonly diagnostics: readonly RawParsedDiagnostic[];
}

// 2. GitHub REST API Review Submission Wire Payload (AC-8, M8.1, M8.3)
export interface GitHubReviewInlineCommentWire {
  readonly path: string;
  readonly line: number;
  readonly side: 'LEFT' | 'RIGHT';
  readonly start_line?: number;
  readonly start_side?: 'LEFT' | 'RIGHT';
  readonly body: string;
}

export interface GitHubCreateReviewRequestWire {
  readonly commit_id: string;
  readonly event: 'COMMENT' | 'APPROVE' | 'REQUEST_CHANGES';
  readonly body: string;
  readonly comments?: readonly GitHubReviewInlineCommentWire[];
}

// 3. GitHubAPIFS Configuration (Zero hardcoded URLs or tokens)
export interface GitHubApiFsOptions {
  readonly owner: string;
  readonly repo: string;
  readonly apiBaseUrl?: string; // defaults to 'https://api.github.com'
  readonly pat?: string | null; // optional BYO PAT; never persisted or logged
  readonly architectureRoots?: readonly string[]; // defaults to ['architecture', 'docs/architecture']
  readonly maxSubtreeRequests?: number; // bounded truncation fallback (default 12)
  readonly maxSubtreeDepth?: number; // default 6
  readonly transport?: HttpTransportPort;
  readonly cache?: WorkspaceCachePort;
}

// 4. Dual-Runtime Package Exports (packages/workspace/package.json)
// "."         -> Node + Browser isomorphic barrel (LocalGitFS, GitHubAPIFS, LocalHttpRefFS, LikeC4CompilerAdapter, WorkerProtocolBridge, domain)
// "./browser" -> Strict Browser/Worker entry (ZERO node:* imports: GitHubAPIFS, LocalHttpRefFS, LikeC4CompilerAdapter, WorkerProtocolBridge, domain)
// "./node"    -> Node-only entry (LocalGitFS, NodeGitPlumbingAdapter)
```

> **Cross-Domain Alignment Verified:**
> - `packages/workspace` consumes exact `ResolvedRef`, `FileEntry`, `VirtualFile`, `CompileDiagnostic`, `CompileResult`, `PullRequestTarget`, `PullRequestFilePatch`, `SubmittedReviewPayload`, and `PublishedReviewReceipt` from `@contrapunctum/core` (`core-graph-drift/05a-trd-ii.md` §4.2).
> - `WorkerProtocolBridge` emits exact `WorkerPhase` (`'fetching' | 'parsing' | 'diffing' | 'layout'`), `WorkerErrorKind` (`'rate-limit' | 'auth-401' | 'not-found' | 'dsl-drift' | 'network'`), `WorkerRequest`, and `WorkerEvent` contracts expected by `studio-viewer-spa/05a-trd-ii.md` §4.
> - `LocalGitFS` and `GitHubAPIFS` fulfill all ref-loading and inert fork-blob reading requirements of `cli-github-action/05a-trd-ii.md` §3 (`AC-2`, `AC-11`, `AC-12`).

---

## 5. 12-Factor App / Agent Compliance

| Factor / Agent Principle | Concrete Enforcement in `workspace-compiler` (`packages/workspace`) |
|---|---|
| **II. Explicit Dependencies** | `packages/workspace/package.json` explicitly declares `@contrapunctum/core` (`workspace:*`), `@likec4/language-server`, and `picomatch`; zero ambient global binaries beyond explicitly isolated `git` plumbing in `LocalGitFS`. |
| **III. Config** | Zero hardcoded repo URLs, tokens, or filesystem paths. `repoRoot`, `owner`/`repo`, `apiBaseUrl`, `pat`, and `architectureRoots` are passed explicitly via immutable constructor options. |
| **IV. Backing Services** | `.git` object store (`GitPlumbingPort`), GitHub REST API (`HttpTransportPort`), Langium parser (`LikeC4ParserEnginePort`), and cache (`WorkspaceCachePort`) are swappable backing services behind `<= 4`-method ports. |
| **VI. Stateless Processes** | `LocalGitFS`, `GitHubAPIFS`, and `LikeC4CompilerAdapter` hold zero global mutable singletons across instances; all caches are instance-scoped and bounded. |
| **VIII. Concurrency** | `GitHubAPIFS` uses single-flight `BlobSha` deduplication so concurrent `base`/`head` reads share 1 HTTP request; `CompilePipelineSession` guards Worker concurrency with monotonic `requestId` cancellation (`M4.1`). |
| **IX. Disposability** | `ModelCompiler.dispose()` tears down virtual Langium documents cleanly; `LocalGitFS` closes `git cat-file --batch` stdin/pipes cleanly with bounded teardown; cold 30-node compile runs well inside the `<200ms` CLI budget (`AC-2`). |
| **X. Dev/Prod Parity** | Identical `GitHubAPIFS`, `LikeC4CompilerAdapter`, and pure domain reducers run in Node 22 CLI, GitHub Actions, and Browser Module Web Workers (`./browser` entry guaranteed `0` `node:*` imports). |
| **XI. Logs & Secret Hygiene** | Zero `console.log`/`console.warn`/`console.error` calls inside `packages/workspace/src/**` (never pollutes CLI `stdout`); PATs are stripped from all error messages and never serialized (`AC-10`). |
| **12-Factor Agent — Inert Untrusted Data** | `.c4` files and config blobs fetched from untrusted fork PRs via `GitHubAPIFS` or `LocalGitFS` are parsed strictly as inert data inside in-memory Langium documents—zero shell execution, zero `eval`, zero fork `pnpm install` (`AC-11`). |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain type in `packages/workspace/src/domain/` carries explicit invariants and domain methods; **zero** anemic `0`-method structs exist:

1. **Aggregate Root & Pure Reducers (`GitHubFetchSession`, `CompilePipelineSession`):**
   - `GitHubFetchSession` owns the transactional GitHub fetch lifecycle (`recordPrMeta`, `recordRecursiveTree`, `planNextSubtreeWalk`, `recordSubtreePage`, `planBlobFetches`, `recordBlobContent`, `recordRateLimit`, `recordAuthFailure`, `totalRequestCount`, `isWithinBudget`). Adapters cannot mutate quota counts, bypass SHA deduplication, or retry after entering `RateLimited`.
   - `CompilePipelineSession` owns monotonic `requestId` sequencing (`startRequest`, `acceptFiles`, `recordCompileResult`, `supersede`, `isActiveRequest`, `dispose`), making out-of-order Worker state overwrites impossible by construction (`M4.1`).
2. **Value Objects (`GitRefToken`, `NormalizedRepoPath`, `BlobSha`, `RateLimitQuotaState`, `TreeWalkBudget`, `CachedHttpEntry`):**
   - Each validates invariants at construction (`parse` / `fromHeaders` / `create`) and exposes cohesive domain behavior (`isLikeC4File`, `parentDirs`, `matchesGlobs`, `isExhausted`, `secondsUntilReset`, `canWalkSubtree`, `consume`, `withNotModifiedHit`).
3. **Specification Pattern (`Specification<T>` — `RelevantWorkspaceFileSpec`, `RateLimitResponseSpec`, `SafeGitCommandArgSpec`):**
   - Composable predicates (`isSatisfiedBy`, `and`, `or`, `not`) cleanly isolate file filtering (skipping 200 unrelated `.png`/`.md` files in `FIX-AC9-API`), 0-retry rate-limit detection (`403` rem=0 / `429`), and safe Git argument checks (`AC-12`).
4. **Strategy / Policy Pattern (`TreeFallbackWalkPolicy`, `AstSourceRangeExtractionPolicy`, `ReviewPayloadSerializerPolicy`):**
   - `TreeFallbackWalkPolicy` encapsulates deterministic non-recursive subtree walk prioritization under `truncated: true` (`M9.2`).
   - `AstSourceRangeExtractionPolicy` encapsulates Langium CST 1-based `SourceRange` validation, `metadata.source` normalization, and `(file, line, code)` diagnostic sorting (`M1.3`, `M2.3`).
   - `ReviewPayloadSerializerPolicy` encapsulates exact GitHub REST `POST /pulls/{pr}/reviews` wire serialization (`commit_id`, `start_line`, `start_side`, summary-only `comments` handling, `M8.1`, `M8.3`).
5. **Factory Pattern (`WorkspaceAdapterFactory`):**
   - Dedicated factory constructing pre-wired `LocalGitFS`, `GitHubAPIFS`, `LocalHttpRefFS`, and `LikeC4CompilerAdapter` instances with validated defaults, eliminating scattered adapter wiring across `packages/cli` and `packages/viewer`.
6. **Repository / Adapter Port Pattern (`packages/core/src/ports.ts` + `packages/workspace/src/domain/ports.ts`):**
   - Implements `@contrapunctum/core`'s `RefFileSystem` (3), `ModelCompiler` (2), and `ReviewPublisher` (2) while isolating its own I/O behind 4 internal `<= 4`-method ports (`HttpTransportPort` [1], `GitPlumbingPort` [3], `LikeC4ParserEnginePort` [2], `WorkspaceCachePort` [4]).

---

## 7. Stage 5 Code Review Enforcement Criteria (Tech Lead Gate)

When reviewing `SWE Agent`'s `domains/workspace-compiler/06-software.md` and diff, I MUST reject (`bizwf revise --epic c1-c3-studio --artifact software --domain workspace-compiler --note "..."`) if ANY of the following occur:
1. Any file in `packages/workspace/src/domain/**` or reachable from `@contrapunctum/workspace/browser` imports `node:*` (`node:child_process`, `node:fs`, `node:path`, `Buffer`), `window`, or `document`.
2. Any exported interface in `packages/workspace/src/domain/ports.ts` exceeds `4` methods, or any implementation violates `@contrapunctum/core`'s `RefFileSystem`, `ModelCompiler`, or `ReviewPublisher` contracts.
3. Core domain types (`GitHubFetchSession`, `CompilePipelineSession`, Value Objects, Specifications, Policies) are collapsed into anemic `0`-method structs or bypassed by adapters mutating fetch/retry state directly.
4. `GitHubAPIFS` retries on `403`/`429` (`callCount !== 1`, `M9.1`), exceeds `25` requests on the 15-file `.c4` PR fixture (`FIX-AC9-API`), fails to discover `architecture/sub/domain.c4` on `truncated: true` (`M9.2`), omits `If-None-Match` ETag headers, or logs/exposes PATs.
5. `LocalGitFS` runs `git checkout` or modifies any file/status (`UNCOMMITTED.tmp`, `FIX-AC12-GIT`), uses `shell: true`, or fails to reject leading `-` / `..` / NUL injection.
6. `LikeC4CompilerAdapter` emits synthetic `0` line numbers instead of real 1-based CST `SourceRange` (`M1.3`) or crashes on invalid `.c4` syntax instead of returning structured sorted `CompileDiagnostic[]` (`M4.2`).
7. Any file outside `workspace-compiler`'s `05b-tasks.md` blast radius is modified, or any task oracle / `pnpm run verify` fails.
