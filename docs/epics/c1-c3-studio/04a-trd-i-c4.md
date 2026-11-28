# 04a. TRD I — C4 Architecture & Bounded Domains (`c1-c3-studio` · `contrapunctum` v0.1)

> **Stage 3C (`4_Arch_UX_QA`) · Owner:** `software-principal`  
> **Upstream Gates Verified:** [`01-destination-document.md`](./01-destination-document.md) (`approved` by `human`), [`02b-epic-prd.md`](./02b-epic-prd.md) (`approved` by `human`; `dev_needed: true`, `fe_needed: true`, `state_diagram_needed: true`), [`03a-wireframe.md`](./03a-wireframe.md), [`03b-design.md`](./03b-design.md), [`03c-test-fixtures.md`](./03c-test-fixtures.md)  
> **Bounded Domains (`domains`):** `[core-graph-drift, workspace-compiler, wasm-svg-layout, cli-github-action, studio-viewer-spa]`  
> **Companion Amendment:** [`04b-arch-amendment.md`](./04b-arch-amendment.md) (requires human sign-off alongside this TRD I before Stage 4 domain fan-out)  
> **Target Repository & Verification:** `contrapunctum` (TypeScript `>= 5.7`, Node.js `>= 22`, `pnpm` workspace monorepo; `pnpm run verify`)

---

## 1. Architectural Thesis & System Invariants

**Contrapunctum v0.1** is a **zero-backend, dual-runtime (Browser WASM + Node.js >= 22) C4 (`C1 → C3`) Architecture Presentation & GitHub PR Review Studio**. Its central architectural thesis is strict separation between a **pure, zero-I/O domain kernel** (`packages/core`) and four replaceable adapter/runtime containers wired exclusively through small, consumer-owned SOLID Interface Segregation Principle (ISP) ports (`<= 4` methods per interface).

### Non-Negotiable System Invariants
1. **Zero Hosted Backend & Zero CI LLM:** No custom API server, database, OAuth client-secret proxy, Headless Chromium/Playwright binary, or CI LLM call exists anywhere in `v0.1`. All compilation and layout run client-side in a Browser Module Web Worker or locally/in-CI via Node 22 + WASM Graphviz.
2. **Pure Domain Isolation (`packages/core`):** `packages/core/src/**` MUST have **zero** imports of `node:*`, browser globals (`window`, `document`, `localStorage`, `sessionStorage`), `fetch`, `@likec4/*`, `@hpcc-js/*`, or any sibling `@contrapunctum/*` adapter package. Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`) and `tests/architecture-boundaries.test.ts` enforce this mechanically.
3. **Deterministic, Layout-Stable Outputs:** Identical Git ref pairs produce byte-identical DOT/SVG digests (via canonical FQN sorting), deterministic diagnostic sort order `(file, line, code)`, deterministic rename tie-breaking (`exact anchor -> Jaccard -> identical kind -> lexical FQN`), and zero reshuffling of unchanged/removed nodes in `Full-View Diff` mode or `dynamic view` stepping.
4. **Strict Security Boundaries:** SPA enforces strict CSP (`script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self' https://api.github.com`), volatile-memory-first PAT storage (opt-in `sessionStorage`, never `localStorage`), DOMPurify + SVG sanitization, and untrusted-fork isolation in GitHub Actions (inert `.c4` blob reads; zero `pnpm install` on fork PR code).

---

## 2. C4 Level 1 — System Context

![04a C4 Level 1 — System Context](./diagrams/04a-c4-context.excalidraw.svg)

> **Excalidraw Diagram Artifacts (C4 Level 1):**  
> - **Editable Source:** [`./diagrams/04a-c4-context.excalidraw`](./diagrams/04a-c4-context.excalidraw)  
> - **Rendered Preview:** [`./diagrams/04a-c4-context.excalidraw.svg`](./diagrams/04a-c4-context.excalidraw.svg)

### External Actors & Systems

| Entity | Kind | Interaction Contract & Trust Boundary |
|---|---|---|
| **PR Reviewer** | Person | Opens `/gh/:owner/:repo/pull/:pr` or `/compare/:base...:head` in the static SPA; inspects 1-hop PR Delta & C3 code hunks; stages drafts and submits a single native GitHub PR Review using an optional BYO Fine-Grained PAT. |
| **Architecture Author / Presentation Host** | Person | Runs offline CLI (`check --json`, `diff`, `impact`, `view [base..head]`) against local Git refs and leads keyboard-driven (`←`/`→`/`Space`/`Esc`) `C1 → C3` + `dynamic view` Guided Tours. |
| **CI Maintainer / Repo Collaborator** | Person | Configures read-only `pull_request` drift checks and posts `/c4 diff` or `/c4 impact` comments on PRs (subject to allowlist + live write/maintain/admin permission check). |
| **GitHub REST API (`api.github.com`)** | External System | Read-only `GET` for Pulls, PR Files/Patches, Git Trees (`recursive=1` with non-recursive fallback on `truncated: true`), and immutable Git Blobs (SHA-deduplicated + `ETag` `If-None-Match`). Write `POST /repos/{owner}/{repo}/pulls/{pr}/reviews` pinned to `commit_id: head.sha`. |
| **Local Git Repository (`.git`)** | External System | Accessed strictly read-only via `git ls-tree` and `git cat-file --batch` with zero checkout or working-tree mutation (`AC-12`). |
| **Static CDN / GitHub Pages / `127.0.0.1`** | External System | Serves inert static SPA bundle, WASM assets, and optional pre-computed `layout-bundle.json` under strict CSP headers. |
| **GitHub Actions Runner** | External System | Runs two isolated workflows: (1) untrusted `pull_request` CI (`permissions: {}`, job `contents: read`, `persist-credentials: false`, SHA-pinned actions, zero secrets), and (2) allowlisted `issue_comment` slash-command runner executing only a pinned release reading fork `.c4` blobs as inert data. |

---

## 3. C4 Level 2 — Containers & Bounded Domains

![04a C4 Level 2 — Containers & Bounded Domains](./diagrams/04a-c4-containers.excalidraw.svg)

> **Excalidraw Diagram Artifacts (C4 Level 2):**  
> - **Editable Source:** [`./diagrams/04a-c4-containers.excalidraw`](./diagrams/04a-c4-containers.excalidraw)  
> - **Rendered Preview:** [`./diagrams/04a-c4-containers.excalidraw.svg`](./diagrams/04a-c4-containers.excalidraw.svg)

### Bounded Domain Decomposition (`domains`)

Each bounded domain maps 1:1 to a `pnpm` workspace package (plus `.github/workflows/` for `cli-github-action`) so Stage 4 Tech Leads (`05a-trd-ii.md`, `05b-tasks.md`) and Stage 5 SWE Agents can work in parallel with strictly typed cross-domain boundaries and zero merge conflicts:

| # | Domain Slug | Workspace Path | Runtime / Role | Owned Responsibilities & Invariants | AC / US Traceability | Allowed Dependencies |
|---|---|---|---|---|---|---|
| 1 | `core-graph-drift` | `packages/core` | Pure TS Domain Kernel (Browser + Node) | Immutable `ArchSnapshot` model; 2-pass semantic differ (`Exact FQN` -> `metadata.source` rename matcher + deterministic tie-break + base relation rewrite); 1-hop blast-radius extractor; 2-way C3 drift validator (`DANGLING_SOURCE`, `UNMAPPED_FILE` via `picomatch`); unified diff-hunk parser & review partitioner (`Inline Thread` vs `Summary-Attached`); Guided Tour step reducer; consumer-owned ISP ports (`ports.ts`, `<= 4` methods each). | `AC-1`, `AC-2`, `AC-5`, `AC-6`, `AC-7`, `AC-12` (`US-1`, `US-2`, `US-4`, `US-5`) | Zero runtime/adapter imports (`picomatch` pure-JS glob matcher only) |
| 2 | `workspace-compiler` | `packages/workspace` | Ref & Compiler Adapter (Node + Browser Worker) | Implements `RefFileSystem`, `ModelCompiler`, and `ReviewPublisher`: `LocalGitFS` (`git ls-tree` + `git cat-file --batch`, zero checkout); `GitHubAPIFS` (`<= 25` req budget for 15-file `.c4` PR, SHA blob dedup, `If-None-Match` ETag, `truncated: true` bounded subtree walk, 0-retry `403`/`429` fail-fast, `POST /pulls/{pr}/reviews`); `@likec4/language-server` compiler adapter + Langium CST/AST `SourceRange { file, startLine, endLine }` extractor; Browser Module Worker `postMessage` transport bridge. | `AC-2`, `AC-4`, `AC-8`, `AC-9`, `AC-12` (`US-1`, `US-3`, `US-4`, `US-7`) | `packages/core`, `@likec4/language-server`, Node `child_process` (in Node entrypoint only), Fetch API |
| 3 | `wasm-svg-layout` | `packages/svg` | Headless Layout & SVG Adapter (Node + Browser Worker) | Implements `GraphvizLayoutEngine`: canonical FQN-sorted DOT emitter (byte-identical determinism); cached `@hpcc-js/wasm-graphviz` singleton (`svg` + `json0`, `<300ms` for 30-node 1-edge delta, zero Chromium); Okabe-Ito WCAG AA (`>= 4.5:1`) light/dark-safe tokens mirrored with `03b-design.md` + non-color badges (`+`, `-`, `~`, `→`); strict SVG XSS sanitizer (strips `<script>`, `<foreignObject>`, `on*`, `javascript:`); pre-computed `layout-bundle.json` exporter. | `AC-3`, `AC-5`, `AC-10` (`US-2`, `US-3`, `US-6`) | `packages/core`, `@hpcc-js/wasm-graphviz` |
| 4 | `cli-github-action` | `packages/cli` & `.github/workflows/` | Node >= 22 Composition Root & CI Workflows | Stateless CLI (`check [--json]` `<200ms` exit `0`/`1`/`2`, `diff <base>..<head>` `--format svg --layout-bundle`, `impact <ref>`, `view [base..head]` offline `127.0.0.1` SPA host); `stdout` machine-readable JSON/SVG vs `stderr` logs; hardened `pull_request` CI workflow (`permissions: {}`, `contents: read`, `persist-credentials: false`, SHA-pinned, zero secrets); allowlisted `issue_comment` `/c4 diff` & `/c4 impact` workflow (`author_association` + live permission check, `env:` passing, inert fork `.c4` blob reads). | `AC-2`, `AC-3`, `AC-11`, `AC-12` (`US-1`, `US-2`, `US-6`, `US-7`) | `packages/core`, `packages/workspace`, `packages/svg`, built static assets of `packages/viewer` |
| 5 | `studio-viewer-spa` | `packages/viewer` | Browser React + Vite SPA Composition Root | Dedicated Module Web Worker lifecycle (`monotonic requestId` cancellation, `<150ms` `layout-bundle.json` cold hydration, `<1s` warm cache by `(repo, sha)`); single-mounted `<LikeC4View />` canvas (`1-Hop Delta` vs `Full-View Diff` with pinned `base` `json0` coordinates + added-node centroid collision nudging, `C1 → C2 → C3` breadcrumb stack, single-layout `dynamic view` 100%/20% CSS spotlighting); `TourHUD` (`←`/`→`/`Space`/`Esc`, input-focus guard, `aria-live="polite"`, `prefers-reduced-motion`); `PanelHost` desktop-baseline (`>= 1024×640`) & `v0.2` mobile seam (`InspectorPanel`, `DiffHunkViewer`, `ReviewTray`); volatile/opt-in `sessionStorage` PAT vault; `DOMPurify` + strict CSP build. | `AC-4`, `AC-5`, `AC-6`, `AC-7`, `AC-8`, `AC-10` (`US-2`, `US-3`, `US-4`, `US-5`, `US-7`) | `packages/core`, `packages/workspace` (browser entry), `packages/svg`, `@likec4/diagram`, `react`, `dompurify` |

---

## 4. Layer-2 Cross-Domain State & Contract Handoff

Because `state_diagram_needed: true` and all 5 bounded domains collaborate on one end-to-end PR compilation, validation, visualization, and review lifecycle, the diagram below defines **domain ownership and cross-domain typed contract handoffs** (per-domain internal reducers remain owned by each domain's `05a-trd-ii.md`):

![04a Layer-2 Cross-Domain State & Contract Handoff](./diagrams/04a-state-handoff.excalidraw.svg)

> **Excalidraw Diagram Artifacts (Cross-Domain Handoff):**  
> - **Editable Source:** [`./diagrams/04a-state-handoff.excalidraw`](./diagrams/04a-state-handoff.excalidraw)  
> - **Rendered Preview:** [`./diagrams/04a-state-handoff.excalidraw.svg`](./diagrams/04a-state-handoff.excalidraw.svg)

| Handoff Edge | Producer Domain -> Consumer Domain | Immutable Contract / Port Payload | Failure / Cancellation Semantics |
|---|---|---|---|
| `H1` | `workspace-compiler` -> `core-graph-drift` | `ArchSnapshotPair { base: ArchSnapshot, head: ArchSnapshot, treeFiles: readonly string[], prDiffPatches: readonly FilePatch[] }` | Compiler syntax errors surface as structured `CompileDiagnostic[]` without throwing across Worker boundaries; `403`/`429` halts immediately (`0` retries) with `RateLimitError { resetEpochSec }`. |
| `H2` | `core-graph-drift` -> `cli-github-action` | `DriftReport { schemaVersion: "1.0", ok: boolean, ref: string, counts, diagnostics[] }` | Sorted deterministically by `(file, line, code)`; CLI maps `ok: true` -> exit `0`, drift/DSL error -> exit `1`, invalid CLI args/missing ref -> exit `2`. |
| `H3` | `core-graph-drift` -> `wasm-svg-layout` | `SemanticDiffResult` + `BlastRadiusSubgraph` (1-hop nodes, enclosing parents, canonical FQN order, `SourceRange` preserved) | Pure deterministic input; zero-delta (`base..base`) yields a valid empty-delta graph without crashing. |
| `H4` | `wasm-svg-layout` -> `cli-github-action` & `studio-viewer-spa` | `RenderedLayout { sanitizedSvg: string, layoutJson0: GraphvizJson0, layoutBundle?: LayoutBundleV1 }` | Guaranteed sanitized (`0` `<script>`, `<foreignObject>`, `on*`, `javascript:`); byte-identical SHA-256 for identical inputs. |
| `H5` | `studio-viewer-spa` -> `core-graph-drift` | `DraftComment[]` + `readonly FilePatch[]` -> `PartitionedReviewPlan { inline: InlineReviewComment[], summary: SummaryAttachedComment[] }` | Off-by-one hunk boundaries and `LEFT`/`RIGHT` sides validated purely against `@@ -a,b +c,d @@` ranges before network submission (`AC-7`). |
| `H6` | `core-graph-drift` -> `workspace-compiler` (`ReviewPublisher`) | `SubmittedReviewPayload { commitId: headSha, event, body, comments[] }` -> `PublishedReviewReceipt { id, htmlUrl }` | Pinned to `commit_id: head.sha`; on HTTP `422`, drafts stay intact with actionable message; on HTTP `401`, drafts stay intact AND PAT vault clears immediately (`AC-8`, `AC-10`). |

---

## 5. Consumer-Owned SOLID ISP Port Contracts (`packages/core/src/ports.ts`)

All cross-domain I/O flows exclusively through four consumer-owned interfaces in `packages/core/src/ports.ts`. Every interface adheres strictly to `AGENTS.md` Rule 3 (`<= 4` methods):

```ts
// packages/core/src/ports.ts — Pure domain-owned port interfaces (<= 4 methods each)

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
```

### Additional Explicit Cross-Boundary Seams
1. **Browser Web Worker Protocol (`studio-viewer-spa` <-> `workspace-compiler` + `wasm-svg-layout`):**
   - `WorkerRequest`: `{ requestId: number; kind: 'compile-compare' | 'layout-view'; payload: ... }`
   - `WorkerEvent`: `{ requestId: number; phase: 'fetching' | 'parsing' | 'diffing' | 'layout' | 'ready' | 'error'; ... }`
   - Invariant: Main thread tracks `activeRequestId: number` and silently drops any `WorkerEvent` where `event.requestId !== activeRequestId` (`AC-4`).
2. **Responsive `PanelHost` UI Seam (`studio-viewer-spa`, aligned with `03b-design.md`):**
   - `PanelHostProps`: `{ activeTab: 'inspector' | 'diff-hunks' | 'review-tray'; isOpen: boolean; onTabChange: ...; children: ReactNode }`
   - Invariant: `v0.1` renders a fixed/resizable `360–520px` right drawer on `>= 1024×640` viewports (`>= 60%` canvas); `v0.2` swaps `PanelHost` to a swipeable `<768px` bottom-sheet with zero store or `<LikeC4View />` changes.
3. **Shared Design Token Parity (`wasm-svg-layout` <-> `studio-viewer-spa`):**
   - Both domains consume the exact Okabe-Ito WCAG AA (`>= 4.5:1`) light/dark palette and glyph badges (`+`, `-`, `~`, `→`) specified in `03b-design.md` §1, ensuring CI PR SVGs and the live SPA are visually identical.

---

## 6. 12-Factor App & 12-Factor Agent Architecture Compliance

### 6.1 12-Factor App Compliance

| Factor | System-Level Enforcement in `contrapunctum` v0.1 |
|---|---|
| **I. Codebase** | Single Git repository (`contrapunctum`) with 5 `pnpm` workspace packages under `packages/*`; strict `pnpm-lock.yaml` frozen installs in CI. |
| **II. Dependencies** | All dependencies declared explicitly in per-package `package.json`; zero implicit global binaries (`@hpcc-js/wasm-graphviz` replaces system `dot` and Chromium; `git` plumbing is explicitly checked and isolated in `LocalGitFS`). |
| **III. Config** | Zero hardcoded credentials or repo URLs. CLI accepts flags, optional `contrapunctum.config.json`, and `GITHUB_TOKEN` env var; SPA reads repo/PR from URL route (`/gh/:owner/:repo/pull/:pr`) and optional BYO PAT from volatile memory (or opt-in `sessionStorage`). |
| **IV. Backing Services** | GitHub REST API and `.git` object store are treated as swappable attached resources behind `RefFileSystem` and `ReviewPublisher` ports. |
| **V. Build, Release, Run** | Strict separation: `pnpm run verify` + static Vite build (`packages/viewer`) and compiled JS bundle (`packages/cli`) produce immutable artifacts; GitHub Actions pin exact SHA commits and release versions. |
| **VI. Processes** | CLI and GitHub Action are 100% stateless single-shot processes; SPA stores zero server-side session state (only ephemeral in-memory/IndexedDB `(repo, sha)` compile cache). |
| **VII. Port Binding** | `contrapunctum view` binds explicitly to `127.0.0.1` (default ephemeral or `--port <n>`, `--port 0` supported for tests) with zero external daemon requirement. |
| **VIII. Concurrency** | Browser offloads all compilation, diffing, and WASM layout to a dedicated Module Web Worker so UI frame pacing (`C1 → C3` camera zoom, Tour stepping) stays unblocked; `GitHubAPIFS` deduplicates concurrent blob fetches by SHA. |
| **IX. Disposability** | Fast cold startup (`<200ms` `check`, `<300ms` WASM `diff`, `<150ms` `layout-bundle.json` hydration); `contrapunctum view` traps `SIGINT`/`SIGTERM` for clean socket teardown; Worker supports immediate cancellation via monotonic `requestId`. |
| **X. Dev/Prod Parity** | Identical pure `packages/core`, `packages/svg`, and `packages/workspace` Langium/WASM engines execute locally (`contrapunctum view`/`check`), in CI (`GitHub Action`), and in production static SPA hosting. |
| **XI. Logs** | CLI emits strictly machine-readable JSON/SVG to `stdout` and human diagnostics/warnings to `stderr`; SPA never logs PATs to `console.*` or telemetry (`AC-10`). |
| **XII. Admin Processes** | Drift checks (`contrapunctum check --json`) and bundle exports (`--layout-bundle`) run as deterministic one-off commands against the same codebase and config. |

### 6.2 12-Factor Agent Compliance

| Principle | Architectural Realization |
|---|---|
| **Deterministic Tooling Over Non-Deterministic CI LLMs** | Zero embedded LLM calls in `contrapunctum`. Instead, `contrapunctum check --json` provides a sub-200ms deterministic oracle (`schemaVersion`, `ok`, `diagnostics[]` sorted by `(file, line, code)`, exit codes `0`/`1`/`2`) that external coding agents and humans can consume reliably. |
| **Explicit Bounded Blast Radius** | 1-hop PR Delta extraction limits reviewer and agent context strictly to modified elements + immediate neighbors + minimal enclosing parents, preventing context-window and visual noise explosion. |
| **Clean Context & Stateless Verification** | Pure domain functions (`diffSnapshots`, `checkDrift`, `partitionReviewDrafts`) are referentially transparent with zero ambient filesystem/network state, enabling fast, hermetic unit and mutation testing. |
| **Human-in-the-Loop Constitutional Gates** | Native GitHub PR Reviews require explicit human verdict selection (`COMMENT` / `APPROVE` / `REQUEST_CHANGES`) and transparent preview of `Inline Thread` vs. `Summary-Attached` partitioning before any write API call executes. |
| **Airgap & Untrusted-Input Hygiene** | Untrusted fork PRs never trigger privileged code execution (`pnpm install` or fork scripts); `.c4` files and PR comments are treated strictly as untrusted data (`DOMPurify`, SVG sanitizer, `env:` variable passing). |

---

## 7. Security, Rate-Limit & Performance Budgets

### 7.1 Performance Budgets (Mapped to `02b` & `03c`)
- **`contrapunctum check --json`:** `< 200ms` wall-clock on a 30-node / 50-file repo (`AC-2`).
- **`contrapunctum diff <base>..<head>` (WASM SVG):** `< 300ms` on a 30-node model with 1 added edge, zero Chromium (`AC-3`).
- **SPA Cold Hydration (`layout-bundle.json`):** `< 150ms` interactive canvas render while Worker boots asynchronously (`AC-4`).
- **SPA Warm Dual-Ref Load:** `< 1s` from `(repo, base_sha, head_sha)` cache (`AC-4`).
- **GitHub REST Quota Budget:** `<= 25` REST requests on cold load of a 15-file `.c4` PR (well under the 60 req/hr unauthenticated limit) via `.c4`/config filtering, shared-SHA blob deduplication, and `If-None-Match` (`ETag`) (`AC-9`).

### 7.2 Security & AppSec Controls
- **CSP (`packages/viewer/index.html` & hosting headers):**
  `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://api.github.com; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'`
- **PAT Vault (`studio-viewer-spa`):** In-memory closure by default; explicit opt-in checkbox for `sessionStorage`; hard assertion that `localStorage`, `window.location`, and `console.*` NEVER receive the token; immediate wipe on logout or HTTP `401`.
- **XSS & SVG Defense-in-Depth:** `wasm-svg-layout` strips `<script>`, `<foreignObject>`, all `on*` event attributes, and `javascript:` / encoded control-char URIs from generated/imported SVGs; `studio-viewer-spa` passes all `.c4` Markdown/notes through `DOMPurify`.
- **GitHub Actions Fork Isolation (`cli-github-action`):**
  - `pull_request` workflow: `permissions: {}` at workflow top level, `contents: read` at job level, `persist-credentials: false`, 40-char SHA-pinned `uses:`, zero `secrets.*`.
  - `issue_comment` workflow (`/c4 diff`, `/c4 impact`): ignores non-PR issues; verifies `author_association` in `{OWNER, MEMBER, COLLABORATOR}` AND live repository permission in `{admin, maintain, write}`; passes comment body strictly via `env:`; reads fork `.c4` & config blobs via GitHub API / `git cat-file` as inert data with **zero** checkout execution or `pnpm install` of fork code.

---

## 8. Repository Architecture Standards Alignment (`04b-arch-amendment.md`)

Audit of the target repository surfaced concrete path and policy mismatches between the scaffolded Go/single-package rules (`AGENTS.md` referencing `internal/domain/` & `ports.go`, `CONTRIBUTING.md` referencing `go vet`/`go test`, `tests/architecture-boundaries.test.ts` checking only `src/domain/`, and `.github/workflows/pr-track-guard.yml` matching `internal/domain/|ports\.go`) and this TypeScript `pnpm` monorepo architecture (`packages/core/src/**` & `packages/core/src/ports.ts`).

Rather than silently violating repository standards, [`04b-arch-amendment.md`](./04b-arch-amendment.md) formally proposes three targeted amendments (`A1` TypeScript monorepo pure-domain & ISP boundary canonicalization, `A2` Browser WASM CSP & PAT hygiene standard, `A3` Untrusted fork slash-command isolation standard) for human sign-off alongside this TRD I.

---

## 9. Human Gate Sign-Off

- [x] Upstream inputs verified (`01-destination-document.md`, `02b-epic-prd.md` human-approved, `03a-wireframe.md`, `03b-design.md`, `03c-test-fixtures.md`, `AGENTS.md`)
- [x] C4 Level 1 (`04a-c4-context.excalidraw[.svg]`), C4 Level 2 (`04a-c4-containers.excalidraw[.svg]`), and Layer-2 Cross-Domain Handoff (`04a-state-handoff.excalidraw[.svg]`) authored, rendered, and verified (zero ASCII box drawings, zero Mermaid)
- [x] 5 Bounded Domains declared (`core-graph-drift`, `workspace-compiler`, `wasm-svg-layout`, `cli-github-action`, `studio-viewer-spa`) with strict `<= 4`-method ISP port contracts (`packages/core/src/ports.ts`)
- [x] Architecture Standard Amendment [`04b-arch-amendment.md`](./04b-arch-amendment.md) authored for repository standards alignment
- [ ] Operator approved (`approved_by: human`) before Stage 4 domain TRD II (`05a`) & task (`05b`) fan-out
