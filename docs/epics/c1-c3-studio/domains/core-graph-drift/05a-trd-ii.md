# 05a. TRD II — Domain & Essential Complexity Design (`core-graph-drift`)

> **Stage 4 (`5_Domain_TRD2`) · Domain:** `core-graph-drift` (`packages/core`) · **Owner:** `tech-lead-domain`  
> **Upstream Human Gates Verified:**
> - [`04a-trd-i-c4.md`](../../04a-trd-i-c4.md): `status: approved`, `approved_by: human`, `domains: [cli-github-action, core-graph-drift, studio-viewer-spa, wasm-svg-layout, workspace-compiler]`. `[VERIFIED via bizwf board --json]`
> - [`04b-arch-amendment.md`](../../04b-arch-amendment.md): `status: approved`, `approved_by: human` (Amendments `A1` Pure-Domain & ISP Canonicalization, `A2` Browser CSP/PAT Hygiene, `A3` Fork Isolation). `[VERIFIED via bizwf board --json]`
> - [`02b-epic-prd.md`](../../02b-epic-prd.md): `status: approved`, `approved_by: human` (`dev_needed: true`, `fe_needed: true`, `state_diagram_needed: true`). `[VERIFIED]`
> - [`03c-test-fixtures.md`](../../03c-test-fixtures.md): `status: approved` (Directly governed ACs: `AC-1`, `AC-2`, `AC-5`, `AC-6`, `AC-7`, `AC-8` payload invariants, `AC-12` boundary guardrails).
> - **Target Stack:** TypeScript `>= 5.7` (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), dual-runtime ESM (Node.js `>= 22` + Browser Module Web Worker), Biome, Vitest (`pnpm run verify`).

---

## 1. First-Principles Domain Invariants

Before naming any framework, compiler adapter, Git transport, or React view, `core-graph-drift` (`packages/core`) governs six irreducible domain truths that must hold identically in Node.js CLI/CI and Browser Web Workers.

### 1.1 Domain Entities, Value Objects & Aggregate Roots
- **`Fqn` (Value Object):** Canonical dot-separated LikeC4 identifier (e.g., `c1.sys.c2.api.c3.auth`). Rejects empty strings, whitespace, leading/trailing dots, or empty segments. Provides canonical lexical ordering (`compareTo`), hierarchy traversal (`parent()`, `ancestors()`, `depth()`), and ancestry checks (`isAncestorOf`).
- **`SourceRange` (Value Object):** Immutable `.c4` AST location `{ file: string; startLine: number; endLine: number }`. Enforces non-empty POSIX-normalized `file`, `startLine >= 1`, and `endLine >= startLine`. Provides `containsLine`, `overlaps`, `compareTo`, and `formatAnchor()` (`<file>:<startLine>`).
- **`SourceAnchorSet` (Value Object):** Immutable, POSIX-normalized, deduplicated, lexically sorted set of `metadata.source` file paths or globs attached to a C3 element. Computes `exactEquals` and exact `jaccardSimilarity` ($|A \cap B| / |A \cup B|$) for rename detection, plus glob/path matching for drift validation.
- **`ArchElement` & `ArchRelation` (Rich Entities):** Immutable normalized C1–C3 elements and directed relations carrying mandatory `SourceRange` provenance. `ArchElement` encapsulates C4 tier classification (`isC3Component()`), semantic equality (`semanticEquals`), and field-level diff attribution (`changedFields`). `ArchRelation` encapsulates canonical key identity `(source, target, kind, title)`, self-loop detection (`isSelfLoop()`), and rename endpoint rewriting (`rewriteEndpoints(renameMap)`).
- **`ArchSnapshot` (Aggregate Root):** Owns immutable, canonically FQN-sorted `ArchElement`s, `ArchRelation`s, and `ArchView`s for a single Git ref. Guarantees unique element FQNs and O(1) indexed queries (`getElement`, `ancestorsOf`, `neighbors1Hop`, `c3Components`, `elementsSorted`, `relationsSorted`).
- **`UnifiedDiffPatch` & `DiffHunk` (Value Objects):** Immutable parsed representation of Git unified diff patches (`@@ -oldStart,oldCount +newStart,newCount @@`). Tracks exact diff-eligible `RIGHT` (added + context) and `LEFT` (deleted + context) line sets per file so out-of-hunk comments never trigger GitHub HTTP `422` rejections.
- **`ReviewSession` (Aggregate Root):** Owns staged PR review drafts, verdict (`COMMENT` | `APPROVE` | `REQUEST_CHANGES`), summary header, `headSha`, and `UnifiedDiffPatch` map. Executes transactional commands (`stageDraft`, `removeDraft`, `setVerdict`, `setSummaryHeader`, `beginSubmission`, `markPublished`, `markSubmissionFailed`) and builds deterministically partitioned `SubmittedReviewPayload` objects.
- **`GuidedTourSession` (Aggregate Root):** Owns keyboard-driven `C1 → C3` & `dynamic view` presentation state (`inactive` | `paused` | `playing` | `exited`), clamped step index, editable-input focus guard, reduced-motion camera timing, and `aria-live` announcements.
- **`BreadcrumbStack` (Value Object):** Immutable `C1 > C2 > C3` drill-down navigation stack (`push`, `pop`, `popTo`, `current`, `depth`).
- **`DriftReport` (Value Object):** Immutable deterministic CI gate output (`schemaVersion: "1.0"`, `ok`, `ref`, `counts`, `diagnostics[]`) sorted strictly by `(file, line, code, message)` with pure `exitCode(): 0 | 1`.

### 1.2 Irreducible Invariants
1. **Two-Pass Semantic Identity & Zero Spurious Relation Churn (`AC-1`, `M1.1`):**
   - **Pass 1 (Exact FQN):** Match `base` and `head` elements with identical `fqn`. Classify as `unchanged` iff `baseEl.semanticEquals(headEl)` (same `title`, `kind`, `parentFqn`, sorted deduplicated `tags`, and normalized `sourceAnchors`), else `modified` with explicit `changedFields`.
   - **Pass 2 (`metadata.source` Rename Matching):** Consider all unmatched `(baseEl, headEl)` pairs where both have non-empty `sourceAnchors` and `jaccardSimilarity > 0`. Rank candidate pairs globally by deterministic tuple:
     1. Exact anchor equality (`base.sourceAnchors.exactEquals(head.sourceAnchors)` $\Rightarrow 1$ beats any partial Jaccard $< 1.0$)
     2. `jaccardSimilarity` descending
     3. Matching `kind` (`base.kind === head.kind ? 1 : 0`) descending
     4. `head.fqn` lexical ascending
     5. `base.fqn` lexical ascending
     Assign greedy 1:1 bijective matches as `status: "renamed"` with `previousFqn: base.fqn.toString()`.
   - **Relation Rewrite:** Rewrite every `base` relation's `source` and `target` through the resulting `renameMap` (`baseFqn -> headFqn`) BEFORE diffing canonical `(source, target, kind, title)` keys so renamed components never emit false remove+add edge pairs.
2. **Exact 1-Hop Blast-Radius Closure & `SourceRange` Preservation (`AC-1`, `M1.2`, `M1.3`):**
   - Seed set $S_{\text{changed}}$ contains all elements with `status ∈ {added, removed, modified, renamed}` plus endpoints of all `added`/`removed` relations.
   - 1-hop neighbors $S_{\text{1hop}}$ contains all non-seed elements connected by at least 1 inbound or outbound edge (`depth = 1`) in `head` or rewritten `base`; 2-hop and disconnected nodes are strictly excluded.
   - Minimal enclosing parents $S_{\text{parents}}$ are all transitive `parentFqn` ancestors of $S_{\text{changed}} \cup S_{\text{1hop}}$.
   - Induced edges are deduplicated relations whose endpoints both belong to $S_{\text{changed}} \cup S_{\text{1hop}}$; self-loops on changed nodes appear exactly once without recursion.
   - Every diffed element and relation MUST preserve its non-zero `.c4` `SourceRange { file, startLine, endLine }`.
   - Identical snapshots (`base..base`) yield a valid empty-delta `SemanticDiffResult` (`hasChanges: false`) without crashing.
3. **Two-Way Deterministic C3 Drift Gate (`AC-2`, `M2.1`, `M2.3`):**
   - **Forward Check (`DANGLING_SOURCE`):** Every C3 `metadata.source` anchor matching `0` files in `treeFiles` emits an error anchored at the element's `.c4` `sourceRange.file` and `sourceRange.startLine`.
   - **Reverse Check (`UNMAPPED_FILE`):** Every file in `treeFiles` matching `coveredGlobs` and NOT matching `ignoreGlobs` (`ignoreGlobs` strictly overrides `coveredGlobs`) that is claimed by `0` C3 anchors emits an error at `(file, line: 1)`.
   - **Canonical Ordering:** All diagnostics (compiler + forward + reverse) sort strictly by `(file ASC, line ASC, code ASC, message ASC)` regardless of input traversal order.
4. **Exact Unified Diff-Hunk Partitioning & Draft Retention (`AC-7`, `AC-8`, `M7.1`, `M7.2`, `M8.1..M8.3`):**
   - A draft comment classifies as `"inline"` (`Inline Thread`) iff its `{ file, line, side }` (and `startLine..line` range when multi-line) falls strictly inside a parsed `@@ -a,b +c,d @@` hunk on the matching `RIGHT` or `LEFT` side; off-by-one neighbors (`start - 1`, `end + 1`) classify strictly as `"summary"` (`Summary-Attached`).
   - Deleted lines (`-`) classify as `"inline"` with `side: "LEFT"`.
   - Every `SubmittedReviewPayload` MUST pin `commitId: headSha` and format Summary-Attached items deterministically with commit-pinned blob permalinks: `[C4: <fqn> @ https://github.com/<owner>/<repo>/blob/<headSha>/<file>#L<line>]` (display badge tag `[C4: <fqn> @ <file>:<line>]`).
   - HTTP `422` or `401` submission failures MUST retain all staged drafts untouched; `401` additionally signals `requiresCredentialClear: true`.
5. **Clamped Guided Tour & Editable-Focus Safety (`AC-6`, `M6.1`, `M6.2`):**
   - Step index stays strictly clamped to `[0, steps.length - 1]` with zero wraparound or out-of-bounds access.
   - `ArrowRight`, `ArrowLeft`, and `Space` commands MUST be strict no-ops whenever `InputGuardContext.isEditableTarget === true` (`<input>`, `<textarea>`, `contenteditable`).
   - `prefersReducedMotion === true` forces `cameraDurationMs() === 0`.
6. **Zero-I/O Dual-Runtime Purity & `<= 4`-Method Port ISP (`AC-12`, `04b` Amendment A1):**
   - `packages/core/src/**` imports ZERO `node:*`, DOM (`window`/`document`/`localStorage`/`sessionStorage`), `fetch`, `@likec4/*`, `@hpcc-js/*`, or sibling `@contrapunctum/*` packages.
   - Every exported interface in `packages/core/src/ports.ts` declares `<= 4` methods.

### 1.3 Pure State Transition Function & Domain Reducer Diagram

$$\text{State}_t \times \text{Command} \rightarrow \text{State}_{t+1} \cup \text{Error}$$

| Aggregate | Current State ($\text{State}_t$) | Command | Guard / Precondition | Next State ($\text{State}_{t+1}$) | Error / Rejection Semantics |
|---|---|---|---|---|---|
| `ReviewSession` | `idle` / `staging` / `submission_failed` | `stageDraft(draft)` | Non-empty `body`, `line >= 1`, `startLine ? startLine <= line : true` | `staging` with draft deterministically partitioned (`inline` vs `summary`) | Returns `DomainError('INVALID_DRAFT')`; state unchanged |
| `ReviewSession` | `staging` | `removeDraft(id)` | `id` exists in staged drafts | `staging` (if drafts/summary remain) or `idle` (if empty) | Returns `DomainError('DRAFT_NOT_FOUND')`; state unchanged |
| `ReviewSession` | `staging` / `submission_failed` | `beginSubmission()` | `inline.length > 0 \|\| summary.length > 0 \|\| summaryHeader.trim() !== '' \|\| verdict === 'APPROVE'` | `submitting` with frozen `SubmittedReviewPayload` (`commitId: headSha`) | Returns `DomainError('EMPTY_REVIEW_PAYLOAD')`; state unchanged |
| `ReviewSession` | `submitting` | `markPublished(receipt)` | Valid `receipt.htmlUrl` | `published` with **drafts cleared** and `publishedReceipt` set | Returns `DomainError('INVALID_STATE_TRANSITION')` if not `submitting` |
| `ReviewSession` | `submitting` | `markSubmissionFailed(err)` | `err.statusCode` present (`422`, `401`, etc.) | `submission_failed` with **all drafts retained** + `requiresCredentialClear = (err.statusCode === 401)` | Returns `DomainError('INVALID_STATE_TRANSITION')` if not `submitting` |
| `GuidedTourSession` | `inactive` / `exited` | `start(steps, opts)` | `steps.length >= 1` | `paused` at `currentIndex = 0` | Returns `DomainError('EMPTY_TOUR')`; state unchanged |
| `GuidedTourSession` | `paused` / `playing` | `next(ctx)` / `prev(ctx)` | `ctx?.isEditableTarget !== true` | Same phase with `currentIndex` clamped to `[0, steps.length - 1]` | Editable target $\Rightarrow$ strict no-op returning identical state |
| `GuidedTourSession` | `paused` $\leftrightarrow$ `playing` | `togglePlay(ctx)` / `tick()` | `ctx?.isEditableTarget !== true` | Toggles `paused <-> playing`; `tick()` advances and auto-pauses at `steps.length - 1` | Editable target $\Rightarrow$ strict no-op |
| `GuidedTourSession` | `paused` / `playing` | `exit()` | Active tour | `exited` (cleanly yields back to PR Delta inspection) | No-op if already `inactive` / `exited` |

![05a Pure Domain Reducer State Machine — core-graph-drift](../../diagrams/05a-core-graph-drift-state.excalidraw.svg)

> **Excalidraw Diagram Artifacts (05a Pure Domain Reducer State Machines — `core-graph-drift`):**  
> - **Editable Source:** [`../../diagrams/05a-core-graph-drift-state.excalidraw`](../../diagrams/05a-core-graph-drift-state.excalidraw)  
> - **Rendered Preview:** [`../../diagrams/05a-core-graph-drift-state.excalidraw.svg`](../../diagrams/05a-core-graph-drift-state.excalidraw.svg)

---

## 2. Essential Complexity (Pure Domain Core)

All `core-graph-drift` code resides in `packages/core/src/**` (`@contrapunctum/core`). It compiles under root `tsconfig.json` (`ES2023`, `NodeNext`, `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) and executes identically in Node 22 and Browser Web Workers.

### 2.1 Internal Module Dependency DAG (Acyclic, Pure)
- `packages/core/src/errors.ts` → zero imports
- `packages/core/src/model/*` → `errors.ts` only (`Fqn`, `SourceRange`, `SourceAnchorSet`, `ArchElement`, `ArchRelation`, `ArchSnapshot`)
- `packages/core/src/ports.ts` → `model/*` types only (defines the 4 consumer-owned ISP ports + immutable cross-domain DTOs)
- `packages/core/src/diff/*` → `model/*`, `errors.ts` (`RenameScoringPolicy`, `SemanticDiffer`, `BlastRadiusExtractor`)
- `packages/core/src/drift/*` → `model/*`, `picomatch/posix` (pure POSIX glob matcher with zero `node:*` imports) (`DriftSpecification`, `DriftEvaluator`, `DriftReport`)
- `packages/core/src/review/*` → `model/*`, `ports.ts`, `errors.ts` (`UnifiedDiffPatch`, `DiffHunk`, `ReviewSession`)
- `packages/core/src/tour/*` → `errors.ts` (`GuidedTourSession`, `BreadcrumbStack`)
- `packages/core/src/index.ts` → barrel export of public domain API + ports

### 2.2 Core Module Specifications & Exact Methods

#### A. `packages/core/src/model/`
- **`Fqn`**: `static parse(raw: string): Fqn`, `toString(): string`, `segments(): readonly string[]`, `depth(): number`, `parent(): Fqn | null`, `ancestors(): readonly Fqn[]`, `isAncestorOf(other: Fqn): boolean`, `equals(other: Fqn): boolean`, `compareTo(other: Fqn): number`.
- **`SourceRange`**: `static create(input: SourceRangeInput): SourceRange`, `containsLine(line: number): boolean`, `overlaps(other: SourceRange): boolean`, `compareTo(other: SourceRange): number`, `formatAnchor(): string`.
- **`SourceAnchorSet`**: `static fromMetadata(raw: string | readonly string[] | undefined): SourceAnchorSet`, `isEmpty(): boolean`, `size(): number`, `values(): readonly string[]`, `exactEquals(other: SourceAnchorSet): boolean`, `jaccardSimilarity(other: SourceAnchorSet): number`, `matchesPath(path: string, matcher: PathMatchFn): boolean`.
  - Normalization rule: convert `\` $\rightarrow$ `/`, strip leading `./`, trim whitespace, ignore empty strings, deduplicate, sort lexically.
- **`ArchElement`**: `static create(input: ArchElementInput): ArchElement`, `isC3Component(): boolean` (`kind === 'component'`), `semanticEquals(other: ArchElement): boolean`, `changedFields(other: ArchElement): readonly ElementFieldChange[]`, `ancestorFqns(): readonly Fqn[]`.
- **`ArchRelation`**: `static create(input: ArchRelationInput): ArchRelation`, `canonicalKey(): string`, `isSelfLoop(): boolean`, `rewriteEndpoints(renameMap: ReadonlyMap<string, string>): ArchRelation`, `touches(fqns: ReadonlySet<string>): boolean`.
- **`ArchSnapshot`**: `static create(input: ArchSnapshotInput): ArchSnapshot`, `getElement(fqn: string): ArchElement | undefined`, `elementsSorted(): readonly ArchElement[]`, `relationsSorted(): readonly ArchRelation[]`, `c3Components(): readonly ArchElement[]`, `ancestorsOf(fqn: string): readonly ArchElement[]`, `neighbors1Hop(fqn: string): readonly string[]`.

#### B. `packages/core/src/diff/`
- **`RenameScoringPolicy` (Strategy Interface, `<= 4` methods):**
  - `scoreCandidate(base: ArchElement, head: ArchElement): RenameCandidateScore | null`
  - `compareCandidates(a: RenameCandidate, b: RenameCandidate): number`
  - Default `SourceAnchorRenamePolicy`: returns `null` when `base.sourceAnchors.isEmpty() || head.sourceAnchors.isEmpty() || jaccard === 0`; orders strictly by `(exactMatch DESC, jaccard DESC, sameKind DESC, headFqn ASC, baseFqn ASC)`.
- **`SemanticDiffer`:**
  - `diff(base: ArchSnapshot, head: ArchSnapshot): SemanticDiffResult`
  - Pass 1 exact FQN matching (`unchanged` | `modified`).
  - Pass 2 greedy 1:1 rename pairing via `RenameScoringPolicy` (`renamed` with `previousFqn` + `changedFields`).
  - Remaining base $\rightarrow$ `removed`; remaining head $\rightarrow$ `added`.
  - Rewrite `base` relations via `renameMap` and diff by canonical `(source, target, kind, title)` key (`unchanged` | `added` | `removed`).
  - Preserves exact `SourceRange` on every `DiffedElement` and `DiffedRelation`; sorts all output arrays canonically.
- **`BlastRadiusExtractor`:**
  - `extract1Hop(diff: SemanticDiffResult, base: ArchSnapshot, head: ArchSnapshot): BlastRadiusSubgraph`
  - Computes `changedFqns`, `neighborFqns` (`depth = 1` inbound/outbound only, strictly excluding `depth >= 2` and disconnected nodes), `enclosingParentFqns` (minimal transitive `parentFqn` closure), canonically sorted `nodes` (with role `'changed' | 'neighbor-1hop' | 'enclosing-parent'`), and deduplicated `edges` (handling self-loops cleanly once without recursion).

#### C. `packages/core/src/drift/`
- **`glob.ts`**: Pure POSIX glob compiler (`createGlobMatcher(pattern: string): PathMatchFn`) backed by `picomatch/posix` (strictly zero `node:*` imports; normalizes candidate paths by replacing `\` with `/` and stripping leading `./`).
- **`DriftSpecification` (`Specification<DriftEvaluationContext>`, 2 methods: `name`, `check`):**
  1. `CompilerDiagnosticsSpec`: Converts upstream `CompileDiagnostic[]` to `DriftDiagnostic[]` (`SYNTAX_ERROR` / `MODEL_ERROR`).
  2. `ForwardSourceAnchorSpec`: Checks every C3 `ArchElement` anchor against `treeFiles`; emits `DANGLING_SOURCE` at `(element.sourceRange.file, element.sourceRange.startLine)` when 0 files match.
  3. `ReverseCoverageSpec`: Filters `treeFiles` by `coveredGlobs` minus `ignoreGlobs` (`ignoreGlobs` always wins); emits `UNMAPPED_FILE` at `(file, 1)` when claimed by 0 C3 anchors.
- **`DriftEvaluator` & `DriftReport`**:
  - `evaluate(ctx: DriftEvaluationContext): DriftReport` executes all registered specifications, sorts diagnostics deterministically by `(file ASC, line ASC, code ASC, message ASC)`, computes `{ errors, warnings }` counts, and returns an immutable `DriftReport` (`schemaVersion: '1.0'`, `ok: errors === 0`, `exitCode(): 0 | 1`).

#### D. `packages/core/src/review/`
- **`UnifiedDiffPatch` & `DiffHunk`:**
  - `static parse(file: string, patchText: string): UnifiedDiffPatch`
  - Parses standard unified diff hunk headers `^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@` and walks hunk body lines (`' '`, `'+'`, `'-'`, ignoring `\ No newline at end of file`) to populate exact `rightLines` and `leftLines` sets per hunk.
  - `containsLine(line: number, side: DiffSide): boolean`
  - `containsRange(startLine: number, endLine: number, side: DiffSide): boolean` (verifies `startLine <= endLine` and both endpoints belong to the same hunk with every line in `[startLine..endLine]` present on `side`).
- **`ReviewSession` (Aggregate Root):**
  - `static create(input: ReviewSessionInit): ReviewSession`
  - `stageDraft(draft: DraftCommentInput): Result<ReviewSession, DomainError>` — immediately classifies draft via `UnifiedDiffPatch` into `placement: 'inline' | 'summary'` with display badge (`'Inline Thread'` vs `'Summary-Attached'`) and summary tag `[C4: <fqn> @ <file>:<line>]`.
  - `removeDraft(draftId: string): Result<ReviewSession, DomainError>`
  - `setVerdict(verdict: ReviewVerdict): ReviewSession`
  - `setSummaryHeader(header: string): ReviewSession`
  - `partitionedDrafts(): PartitionedReviewPlan`
  - `buildReviewPayload(): Result<SubmittedReviewPayload, DomainError>` — pins `commitId: headSha`, formats `comments[]` with `{ path, line, side, startLine?, startSide?, body }`, appends deterministic summary block `- [C4: ${fqn} @ https://github.com/${owner}/${repo}/blob/${headSha}/${file}#L${line}] ${body}` into `body`.
  - `beginSubmission(): Result<{ session: ReviewSession; payload: SubmittedReviewPayload }, DomainError>`
  - `markPublished(receipt: PublishedReviewReceipt): Result<ReviewSession, DomainError>`
  - `markSubmissionFailed(error: ReviewSubmissionError): Result<{ session: ReviewSession; requiresCredentialClear: boolean }, DomainError>`

#### E. `packages/core/src/tour/`
- **`GuidedTourSession` (Aggregate Root):**
  - `static inactive(prefersReducedMotion?: boolean): GuidedTourSession`
  - `start(steps: readonly TourStep[], options?: { prefersReducedMotion?: boolean }): Result<GuidedTourSession, DomainError>`
  - `next(ctx?: InputGuardContext): GuidedTourSession`
  - `prev(ctx?: InputGuardContext): GuidedTourSession`
  - `jumpTo(index: number): GuidedTourSession`
  - `togglePlay(ctx?: InputGuardContext): GuidedTourSession`
  - `tick(): GuidedTourSession`
  - `exit(): GuidedTourSession`
  - Queries: `currentStep()`, `progressLabel()`, `ariaAnnouncement()`, `cameraDurationMs()`, `syncedC3TargetFqn()`.
- **`BreadcrumbStack` (Value Object):**
  - `static root(entry: BreadcrumbEntry): BreadcrumbStack`
  - `push(entry: BreadcrumbEntry): BreadcrumbStack`
  - `pop(): BreadcrumbStack`
  - `popTo(index: number): BreadcrumbStack`
  - `current(): BreadcrumbEntry`, `entries(): readonly BreadcrumbEntry[]`, `depth(): number`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

`core-graph-drift` (`packages/core`) owns **zero** infrastructure or I/O adapters. All Accidental Complexity lives in sibling bounded domains that depend strictly inward on `@contrapunctum/core`:

| Sibling Domain | Adapter / Runtime Responsibility | Port Implemented / Core API Consumed |
|---|---|---|
| `workspace-compiler` (`packages/workspace`) | `LocalGitFS` (`git ls-tree` + `git cat-file --batch`), `GitHubAPIFS` (REST Trees/Blobs/Pulls + `ETag` + `truncated: true` fallback + `POST /pulls/{pr}/reviews`), `@likec4/language-server` compiler + Langium AST `SourceRange` extraction | Implements `RefFileSystem`, `ModelCompiler`, `ReviewPublisher`; feeds `ArchSnapshot` + `treeFiles` + `PullRequestFilePatch[]` into `packages/core` |
| `wasm-svg-layout` (`packages/svg`) | Canonical DOT serialization, `@hpcc-js/wasm-graphviz` singleton, Okabe-Ito tokens, SVG XSS sanitizer, `layout-bundle.json` exporter | Implements `GraphvizLayoutEngine`; consumes `SemanticDiffResult` + `BlastRadiusSubgraph` |
| `cli-github-action` (`packages/cli` + `.github/workflows/`) | Stateless CLI (`check`, `diff`, `impact`, `view`), `stdout`/`stderr` routing, exit codes `0`/`1`/`2`, hardened `pull_request` & `issue_comment` workflows | Composes `DriftEvaluator`, `SemanticDiffer`, `BlastRadiusExtractor` with workspace + svg adapters |
| `studio-viewer-spa` (`packages/viewer`) | Browser Module Web Worker lifecycle, `<LikeC4View />`, `PanelHost`, `TourHUD`, `ReviewTray`, volatile/opt-in `sessionStorage` PAT vault, `DOMPurify` + CSP | Consumes `SemanticDiffer`, `BlastRadiusExtractor`, `ReviewSession`, `GuidedTourSession`, `BreadcrumbStack` |

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned ISP Port Contracts (`packages/core/src/ports.ts`, `<= 4` methods each)

All four ports from `04a-trd-i-c4.md` §5 are locked in `packages/core/src/ports.ts` and mechanically verified by `tests/architecture-boundaries.test.ts` (`AC-12`, `M12.1`):

```ts
// packages/core/src/ports.ts — Consumer-owned ISP ports (<= 4 methods per interface)

export interface RefFileSystem {
  resolveRef(ref: string): Promise<ResolvedRef>;
  listFiles(ref: ResolvedRef, globs?: readonly string[]): Promise<readonly FileEntry[]>;
  readFile(ref: ResolvedRef, path: string): Promise<string>;
} // 3/4 methods

export interface ModelCompiler {
  compile(ref: ResolvedRef, files: readonly VirtualFile[]): Promise<CompileResult>;
  dispose(): Promise<void>;
} // 2/4 methods

export interface GraphvizLayoutEngine {
  layoutSvg(dot: string, options: SvgRenderOptions): Promise<string>;
  layoutJson(dot: string): Promise<GraphvizJson0>;
} // 2/4 methods

export interface ReviewPublisher {
  getPullRequestFiles(pr: PullRequestTarget): Promise<readonly PullRequestFilePatch[]>;
  submitReview(pr: PullRequestTarget, review: SubmittedReviewPayload): Promise<PublishedReviewReceipt>;
} // 2/4 methods
```

### 4.2 Exact Cross-Domain Data Schemas (Locked Contracts)

```ts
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
```

### 4.3 S / O / L / I / D Audit
- **Single Responsibility (SRP):** Separate pure modules for `model/` (graph invariants), `diff/` (2-pass diff + 1-hop blast radius), `drift/` (two-way C3 drift specs), `review/` (diff-hunk parsing + review submission reducer), and `tour/` (presentation & breadcrumb navigation).
- **Open/Closed (OCP):** New rename tie-breaking heuristics extend `RenameScoringPolicy`; new drift validation rules plug into `DriftEvaluator` via `Specification<DriftEvaluationContext>` without modifying existing specs.
- **Liskov Substitution (LSP):** Any custom `RenameScoringPolicy` or `Specification<DriftEvaluationContext>` honors deterministic total ordering and pure referential transparency.
- **Interface Segregation (ISP):** All 4 ports in `packages/core/src/ports.ts` plus internal `RenameScoringPolicy` (2 methods) and `Specification<T>` (2 methods) strictly satisfy `<= 4` methods per interface, enforced mechanically by `tests/architecture-boundaries.test.ts`.
- **Dependency Inversion (DIP):** `packages/core` owns all port contracts and domain types; every adapter package depends strictly inward on `@contrapunctum/core`.

---

## 5. 12-Factor App / Agent Compliance

- **Factor II (Explicit Dependencies):** `packages/core/package.json` declares only `picomatch` (pure POSIX glob matcher imported via browser-safe `picomatch/posix` with zero `node:*` runtime dependencies).
- **Factor III (Config):** Zero `process.env`, zero filesystem reads, zero global browser storage reads; `DriftConfig { coveredGlobs, ignoreGlobs }` and `PullRequestTarget` are injected explicitly as immutable parameters.
- **Factors VI & IX (Stateless Processes & Disposability):** All core reducers, differ passes, and drift evaluators are pure, stateless, allocation-light functions with zero mutable module-level singletons; pure drift check on 30-node / 50-file fixtures completes in `< 15ms` (leaving generous headroom inside the `< 200ms` CLI budget).
- **Factor XI (Structured Logs):** Zero `console.log`/`console.error` calls inside `packages/core/src/**`; every violation returns typed `DriftDiagnostic` or `DomainError` objects so CLI routes clean JSON to `stdout` and logs to `stderr`.
- **12-Factor Agent Compliance:**
  - *Deterministic Oracles Over CI LLMs:* `DriftEvaluator` + `DriftReport` emit byte-deterministic JSON diagnostics sorted by `(file, line, code)` for human and coding-agent consumption.
  - *Bounded Blast Radius:* `BlastRadiusExtractor` bounds PR visual/agent context strictly to `depth = 1` neighbors + minimal enclosing parents.
  - *Pure Reducers (`#12`):* `ReviewSession` and `GuidedTourSession` model every interactive state transition as pure $\text{State}_t \times \text{Command} \rightarrow \text{State}_{t+1} \cup \text{Error}$ functions with zero side effects.

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain type encapsulates invariants and domain methods; **zero** anemic `0`-method domain classes or raw-struct mutation leaks exist in `packages/core`:

| # | Concrete Domain Design Pattern | Owning Type(s) / Module | Behavioral Contract (Methods & Invariants) | Why This Pattern (vs. Anemic Procedural Code) |
|---|---|---|---|---|
| 1 | **Aggregate Root & Command** | `ArchSnapshot` (`model/arch-snapshot.ts`), `ReviewSession` (`review/review-session.ts`), `GuidedTourSession` (`tour/guided-tour-session.ts`) | `ArchSnapshot.create`, `ancestorsOf`, `neighbors1Hop`, `c3Components`; `ReviewSession.stageDraft`, `removeDraft`, `beginSubmission`, `markPublished`, `markSubmissionFailed`; `GuidedTourSession.start`, `next`, `prev`, `togglePlay`, `tick`, `exit` | Guarantees transactional state invariants (e.g., `headSha` pinning, `422`/`401` draft retention, clamped step bounds, editable-focus guard) so UI/CLI adapters can never corrupt domain fields directly |
| 2 | **Value Object** | `Fqn`, `SourceRange`, `SourceAnchorSet`, `UnifiedDiffPatch`, `DiffHunk`, `DriftReport`, `BreadcrumbStack` | `Fqn.parse/parent/ancestors/compareTo`; `SourceRange.containsLine/formatAnchor`; `SourceAnchorSet.exactEquals/jaccardSimilarity`; `UnifiedDiffPatch.containsLine/containsRange`; `DriftReport.exitCode/toJSON`; `BreadcrumbStack.push/pop/popTo` | Makes invalid FQNs, inverted line ranges, unnormalized Windows paths, and off-by-one diff hunks unrepresentable by construction |
| 3 | **Rich Entity** | `ArchElement`, `ArchRelation` (`model/arch-element.ts`, `model/arch-relation.ts`) | `ArchElement.isC3Component/semanticEquals/changedFields/ancestorFqns`; `ArchRelation.canonicalKey/isSelfLoop/rewriteEndpoints/touches` | Keeps semantic equality, C3 tier identity, and rename endpoint rewriting cohesive on the entities rather than scattered across procedural helpers |
| 4 | **`Specification<T>`** | `Specification<DriftEvaluationContext>` (`drift/specifications.ts`): `CompilerDiagnosticsSpec`, `ForwardSourceAnchorSpec`, `ReverseCoverageSpec` | `name(): string`, `check(ctx: DriftEvaluationContext): readonly DriftDiagnostic[]` composed by `DriftEvaluator` | Allows each drift rule (`DANGLING_SOURCE`, `UNMAPPED_FILE`, `SYNTAX_ERROR`) to be unit-tested, mutated, and extended independently under OCP |
| 5 | **Strategy (`Policy`)** | `RenameScoringPolicy` + `SourceAnchorRenamePolicy` (`diff/rename-policy.ts`) | `scoreCandidate(base, head)`, `compareCandidates(a, b)` encoding exact anchor (`1.0`) > Jaccard > identical `kind` > lexical FQN | Isolates deterministic Pass-2 tie-breaking from graph iteration so `M1.1` tie-breaking invariants are exhaustively verifiable in isolation |
| 6 | **Repository / Service Port (DIP)** | `RefFileSystem`, `ModelCompiler`, `GraphvizLayoutEngine`, `ReviewPublisher` (`ports.ts`) | 4 segregated consumer-owned interfaces (`3`, `2`, `2`, `2` methods — all `<= 4` ISP ceiling) | Keeps `packages/core` 100% pure and dual-runtime (Browser Web Worker + Node 22) while enabling zero-network hermetic tests |
