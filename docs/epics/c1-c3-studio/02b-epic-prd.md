# 02b. Epic PRD — `c1-c3-studio` (`contrapunctum` v0.1)

> **Stage 2 (`3_PRD_Gate`) · Owner:** `research-council` (PM + Software Architect + 4 Nominated Domain Experts)  
> **Precondition Verified:** [`01-destination-document.md`](./01-destination-document.md) is `status: approved` (`approved_by: human`)  
> **Workflow Flags:** `dev_needed: true` · `fe_needed: true` · `state_diagram_needed: true`  
> **Target Repository & Stack:** `contrapunctum` (TypeScript `>= 5.7`, Node.js `>= 22`, `pnpm` monorepo, Biome, Vitest)  
> **Gate:** Requires human approval before Stage 3 parallel fan-out (`ui-ux-agent` -> `03a-wireframe.md` & `03b-design.md`, `qa-agent` -> `03c-test-fixtures.md`, `software-principal` -> `04a-trd-i-c4.md`).

---

## 1. Research Council Synthesis

### 1.1 Product Manager (PM) Framing

- **Target Personas & Jobs-to-be-Done:**
  - **PR Reviewer:** Inspect `C1 → C3` architectural blast radius and submit line-exact GitHub PR review comments without mentally parsing raw `.c4` DSL diffs.
  - **Architecture Author / Tech Lead:** Co-evolve LikeC4 models and `dynamic view` call flows alongside application code using fast, deterministic C3 drift checks.
  - **Presentation Host / Onboarding Guide:** Lead keyboard-driven (`←` / `→` / `Space`) `C1 → C3` and sequence walkthroughs directly from live Git refs with zero slide rot.
  - **CI Maintainer:** Enforce architectural integrity and publish dark/light-safe PR delta SVGs in GitHub Actions with zero Chromium, zero backend servers, and zero CI LLMs.
- **Zero-Config Single-Repo Adoption:** Auto-discovers `architecture/**/*.c4` (fallback `**/*.c4`) and the local Git merge-base out of the box. An optional `contrapunctum.config.json` configures `coveredGlobs`, `ignoreGlobs`, `theme`, and declarative `tours`.
  - **CLI:** `contrapunctum check [--json]`, `contrapunctum diff <base>..<head>`, `contrapunctum impact <ref>`, `contrapunctum view [base..head]`.
  - **Static SPA:** Deep links `/gh/:owner/:repo/pull/:pr` and `/gh/:owner/:repo/compare/:base...:head` compile both refs 100% client-side (zero-auth for public repos; optional BYO Fine-Grained PAT for private repos or review submission).
  - **GitHub Action:** Runs deterministic `check` on PRs; allowlisted collaborators trigger `/c4 diff` and `/c4 impact` PR comments to publish delta SVGs and Studio deep links.
- **Mode Synergy & v0.1 Slice Sequencing:**
  - **One Navigation Spine:** **PR Review** and **Guided Presentation Tour** share the same `C1 → C3` canvas, drill-down stack, `dynamic view` stepper, and C3 source drawer; switching modes toggles only overlays (*Delta Diff + Comment Staging* vs. *Tour HUD + Spotlight*).
  - **Sequenced v0.1 Delivery:** (S1) Pure core differ, two-way drift `check`, `impact`, and headless WASM `diff` SVG -> (S2) Local `view` SPA (`C1 → C3`, Guided Tours, Delta overlays) -> (S3) GitHub PR URL loader + native PR review submission -> (S4) Hardened GitHub Action (`/c4 diff`, `/c4 impact`).
- **Defended Non-Goals (`v0.1`):**
  - *No `C4` (code/class-level) diagram generation:* Drill-down intentionally terminates at `C3` + `dynamic view` sequences + source diff hunks to prevent box-explosion noise.
  - *No embedded LLM agent in CI:* Humans and external coding agents consume deterministic `contrapunctum check --json` diagnostics instead of non-deterministic CI LLM rewrites.
  - *Deferred to `v0.2`:* Cross-repository Git-ref `imports`, mobile swipeable bottom-sheet + GitHub OAuth PKCE proxy, browser extension hydrating inline PR SVGs, and non-GitHub forge adapters.
- **Measurable Success Metrics:**
  1. `contrapunctum check --json` completes in `<200ms` on a typical repository with deterministic exit codes (`0` pass, `1` drift/DSL failure, `2` config/usage error).
  2. `contrapunctum diff` renders a focused 1-hop PR Delta SVG for a 1-edge edit in a 30-node model in `<300ms` with zero Chromium/Playwright.
  3. Static SPA `/gh/:owner/:repo/pull/:pr` compiles both refs in a Web Worker and renders interactive `C1 → C3` drill-down in `<1s` warm latency with zero custom backend.
  4. Native PR Review submission succeeds with a single valid `POST /repos/{owner}/{repo}/pulls/{pr}/reviews` call combining inline `.c4`/source `ReviewThread`s and structured fallback anchors.

### 1.2 Software Architect Framing

- **Essential vs. Accidental Complexity:**
  - **Essential Complexity (`packages/core` — pure domain):** Semantic `C1–C3` graph normalization, `base..head` diffing, `metadata.source` rename matching, 1-hop blast-radius extraction, two-way drift validation, diff-hunk review partitioning, and `.c4` AST `SourceRange` anchoring. Zero `node:*`, DOM (`window`/`document`), `fetch`, or adapter imports; enforced by extending `tests/architecture-boundaries.test.ts` over `packages/core/src/**` under strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
  - **Accidental Complexity (Adapter & UI Packages):**
    - `packages/workspace`: `LocalGitFS` (zero-checkout `git ls-tree` + `git cat-file --batch`), `GitHubAPIFS` (GitHub Trees/Blobs/Pulls REST with ETag caching), and `@likec4/language-server` compiler adapter (Node direct + Browser Web Worker `postMessage` bridge).
    - `packages/svg`: Canonical DOT serializer + `@hpcc-js/wasm-graphviz` (`Graphviz.load()` -> `layout(dot, "svg" | "json0", "dot")`), explicit light/dark-safe fills, and optional pre-computed `layout-bundle.json` emission.
    - `packages/cli`: Stateless CLI (`check`, `diff`, `impact`, `view`) + GitHub Action entrypoint.
    - `packages/viewer`: Static React SPA (`@likec4/diagram` / XYFlow) hosting the dedicated compilation/layout Web Worker.
- **Consumer-Owned SOLID ISP Ports (`packages/core/src/ports.ts`, `<= 4` methods each):**
  - `RefFileSystem` (3 methods): `resolveRef(ref)`, `listFiles(ref, globs?)`, `readFile(ref, path)`.
  - `ModelCompiler` (2 methods): `compile(ref, files)`, `dispose()`.
  - `GraphvizLayoutEngine` (2 methods): `layoutSvg(dot)`, `layoutJson(dot)`.
  - `ReviewPublisher` (2 methods): `getPullRequestFiles(pr)`, `submitReview(pr, review)`.
- **Build vs. Buy:**
  - **Buy:** `@likec4/language-server` (Langium DSL parser/model/views), `@hpcc-js/wasm-graphviz` (WASM layout/SVG), `@likec4/diagram` / `likec4/react` (interactive XYFlow canvas), `picomatch` (pure-JS glob matching), `DOMPurify` (HTML/SVG sanitization).
  - **Build:** Pure semantic graph differ, `metadata.source` rename matcher, 1-hop blast-radius subgraph extractor, two-way drift checker, `LocalGitFS` & `GitHubAPIFS`, AST-to-diff-hunk review mapper, and Guided Tour camera choreography.
- **Recommended Bounded Domain Decomposition (for Stage 3C `software-principal` finalization):**
  1. `core-graph-drift` (`packages/core`): Pure semantic differ, rename matcher, blast-radius extractor, drift validator, review anchor partitioner, and port contracts.
  2. `workspace-compiler` (`packages/workspace`): `LocalGitFS`, `GitHubAPIFS`, Langium `@likec4/language-server` compilation adapter, and `.c4` AST `SourceRange` extractor.
  3. `wasm-svg-layout` (`packages/svg`): Canonical FQN-sorted DOT emitter, `@hpcc-js/wasm-graphviz` SVG + `json0` layout serializer, theme-safe tokens, and `layout-bundle.json` exporter.
  4. `cli-github-action` (`packages/cli` + `.github/`): Deterministic CLI (`check`, `diff`, `impact`, `view`) and hardened GitHub Action workflows (`/c4 diff`, `/c4 impact`).
  5. `studio-viewer-spa` (`packages/viewer`): Browser Web Worker pipeline, `@likec4/diagram` diff overlays, `C1 → C3` & `dynamic view` Guided Tour HUD, C3 diff drawer, and native GitHub PR review tray.

### 1.3 Nominated Domain Experts Input

#### A. Principal Architecture & Graph Compiler Engineer
1. **Two-Pass Semantic Identity & Rename Matching:**
   - Normalize each Git ref into an immutable `ArchSnapshot` (`elements`, `relations`, `views`, with `.c4` `SourceRange { file, startLine, endLine }` extracted from Langium CST/AST nodes).
   - **Pass 1 (Exact FQN):** Match `base` and `head` elements with identical `fqn`.
   - **Pass 2 (`metadata.source` Anchors):** Pair unmatched `base` and `head` elements by normalized `metadata.source` path/glob overlap (exact anchor match first; deterministic tie-break by Jaccard similarity, matching `kind`, then lexical `fqn`), emitting `status: "renamed"` with `previousFqn`.
   - Rewrite `base` relation endpoints through the rename map before diffing canonical `(source, target, kind, title)` keys to prevent spurious remove+add churn.
2. **1-Hop Blast Radius & Deterministic Drift Gate:**
   - Select changed FQNs plus immediate inbound and outbound neighbors (`depth = 1`) and induced edges for focused PR Delta synthesis.
   - `contrapunctum check --json` performs a single `<200ms` pass collecting: (a) LikeC4 DSL diagnostics, (b) forward `DANGLING_SOURCE` errors when a C3 `metadata.source` path/glob matches `0` files in the ref tree, and (c) reverse `UNMAPPED_FILE` errors when a file matching `coveredGlobs` (minus `ignoreGlobs`) is claimed by `0` C3 anchors. Diagnostics sort deterministically by `(file, line, code)` on `stdout`; logs/errors go to `stderr`.

#### B. Staff Interactive Visualization & Frontend Engineer
1. **Layout-Stable PR Delta & Diff Semantics:**
   - *Focused PR Delta View (default):* Render only changed `C1–C3` nodes, 1-hop blast-radius neighbors, and minimal enclosing parent containers with canonically FQN-sorted DOT input so `@hpcc-js/wasm-graphviz` coordinates stay deterministic.
   - *Full-View Diff Mode:* Pin `base` `json0` coordinates in `@likec4/diagram` (XYFlow) for unchanged and removed nodes; place `added` nodes near neighbor centroids with local collision nudging so untouched nodes never reshuffle.
   - Use colorblind-safe Okabe-Ito tokens (WCAG AA `>= 4.5:1` across dark and light modes, identical to headless SVG fills) paired with non-color cues: **Added** (solid emerald + `+`), **Removed** (dashed rose, 65% opacity, strikethrough + `-`), **Modified** (double amber + `~`), **Renamed** (teal + `→` showing `old → new`), **1-Hop Blast Radius** (muted slate, 75% opacity, no diff pill).
2. **`C1 → C2 → C3` Camera Choreography & Guided Presentation Tours:**
   - Maintain a single mounted `<LikeC4View />` canvas with a breadcrumb viewport stack (`C1 > C2 > C3`) for smooth 200ms/300ms drill-down and reverse zoom, honoring `prefers-reduced-motion`.
   - Layout `dynamic view` once; stepping (`←` / `→` / `Space` / `Esc`) toggles CSS spotlighting (active step 100%, inactive elements 20% opacity) and eases `fitBounds` to the active source+target bounding box with zero layout jumps.
3. **Web Worker, Cold Hydration & `PanelHost` Responsive Contract:**
   - Dedicated Module Worker owns `@likec4/language-server` compilation, semantic diffing, and cached `@hpcc-js/wasm-graphviz` singleton; monotonic `requestId` cancels superseded ref switches and streams structured progress (`fetching -> parsing -> diffing -> layout -> ready`).
   - Cache ASTs and `json0` layouts by `(repo, sha)` for `<1s` warm latency; hydrate `<LikeC4View />` immediately (`<150ms`) when a CI-generated `layout-bundle.json` is present.
   - Decouple domain panels (`DiffHunkViewer`, `InspectorPanel`, `ReviewTray`) behind a `PanelHost` slot (`v0.1` desktop baseline `>= 1024×640` with `>= 60%` canvas and `360–520px` right drawer; `v0.2` swaps `PanelHost` at `<768px` to a swipeable bottom-sheet with zero store or canvas rewrites).

#### C. GitHub Platform & AppSec Engineer
1. **Rate-Limit-Safe `GitHubAPIFS` & Monorepo Truncation:**
   - Fetch `GET /repos/{owner}/{repo}/pulls/{pr}`, paginated `pulls/{pr}/files`, and `git/trees/{sha}?recursive=1` for `base.sha` and `head.sha`. Filter strictly to `.c4`/`.likec4`, config files, and diffed C3 source files; deduplicate unchanged blob SHAs across `base`/`head` before fetching immutable `git/blobs/{sha}` entries.
   - Send `If-None-Match` (`ETag`) on mutable endpoints (`304 Not Modified` costs `0` quota). On `403`/`429` rate limit, fail fast with reset countdown and PAT prompt (no retry storms).
   - If `git/trees` returns `truncated: true`, fall back to bounded non-recursive subtree walks along configured architecture roots plus `pulls/{pr}/files` paths.
2. **Line-Exact GitHub PR Review Partitioning (`POST /pulls/{pr}/reviews`):**
   - GitHub rejects an entire batch review (`422`) if any inline `comments[]` item (`path`, `line`, `side: "RIGHT" | "LEFT"`, optional `start_line`/`start_side`) falls outside the PR's unified diff hunks.
   - Pin `commit_id: head.sha` and validate every staged comment client-side against parsed `@@ -a,b +c,d @@` hunks:
     - **Diff-eligible** (`.c4` AST lines or C3 source lines inside hunks) -> native inline `comments[]` (`ReviewThread`).
     - **Non-diff-hunk** (unchanged `.c4` context elements or untouched C3 files) -> deterministically aggregated into the top-level review `body` with structured `[C4: <fqn> @ <path>:<line>]` commit-pinned permalinks.
   - Clearly badge each staged draft **Inline Thread** vs. **Summary-Attached** in the review tray before submission.
3. **Client Credential Hygiene, CSP & Fork PR Isolation:**
   - Zero backend proxy and zero OAuth client secret in the SPA. BYO Fine-Grained PAT (least privilege: `Contents: Read`, `Pull requests: Read & Write` only for review submission) lives in volatile memory by default, with optional explicit `sessionStorage` toggle—never `localStorage` by default, URLs, or logs; cleared on logout or `401`.
   - Enforce strict CSP (`default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://api.github.com; object-src 'none'; frame-ancestors 'none'`). Sanitize all `.c4` Markdown via DOMPurify and strip `<script>`, `<foreignObject>`, `on*` handlers, and `javascript:` URIs from rendered SVGs.
   - CI checks run on `pull_request` with `permissions: {}` (job `contents: read`), `persist-credentials: false`, SHA-pinned actions, and zero secrets. Privileged slash commands (`issue_comment`) require `issue.pull_request`, enforce `author_association` in `{OWNER, MEMBER, COLLABORATOR}` plus live write/maintain/admin permission check, pass comment text strictly via `env:` (never `${{ github.event.comment.body }}` in shell `run:`), and **never** run `pnpm install` or untrusted fork code (executing only a pinned trusted `contrapunctum` release reading fork `.c4`/config blobs as inert data).

---

## 2. Business / User Lifecycle State Diagram

![02b Business Lifecycle — Contrapunctum C1–C3 Studio & PR Review](./diagrams/02b-state-lifecycle.excalidraw.svg)

> **Excalidraw Diagram Artifacts:**  
> - **Editable Source:** [`./diagrams/02b-state-lifecycle.excalidraw`](./diagrams/02b-state-lifecycle.excalidraw)  
> - **Rendered Preview:** [`./diagrams/02b-state-lifecycle.excalidraw.svg`](./diagrams/02b-state-lifecycle.excalidraw.svg)

| Business State | Entry Trigger | User / System Outcome | Next Transitions |
|---|---|---|---|
| **Target Selected** | User opens `/gh/:owner/:repo/pull/:pr`, `/compare/:base...:head`, local `contrapunctum view`, or CI trigger | Target repository and `base..head` ref pair identified | Compiles snapshots -> **Snapshots Validated** |
| **Snapshots Validated** | Dual-ref architecture compilation + two-way C3 drift check completes | Produces valid semantic delta + blast radius, or flags DSL / drift violations | Pass -> **Guided Tour** or **PR Delta Review**; Fail -> **Revision Requested** |
| **Guided Tour** | Presenter or reviewer launches keyboard walkthrough (`←`/`→`/`Space`) | Steps across `C1 → C2 → C3` and `dynamic view` sequences with spotlighting and C3 source context | Toggle mode <-> **PR Delta Review** |
| **PR Delta Review** | Reviewer inspects focused 1-hop PR Delta view and C3 code diff drawer | Understands architectural blast radius alongside exact source hunks | Pin visual/code comment -> **Feedback Staged**; Toggle mode <-> **Guided Tour** |
| **Feedback Staged** | Reviewer pins draft comments on C1–C3 nodes, relations, steps, or C3 diff lines | Draft tray partitions items into **Inline Thread** vs. **Summary-Attached** with verdict selector | Submit batch review -> **Review Verdict** decision |
| **Revision Requested** | Automated drift gate fails OR reviewer submits `REQUEST_CHANGES` / change notes | Actionable JSON diagnostics or GitHub PR Review threads guide author fixes | Author pushes new commit -> re-enters **Snapshots Validated** |
| **Approved & Merged** | Reviewer submits `APPROVE` (with passing drift gate) and PR merges | Architecture (`C1–C3`) and source code remain deterministically in sync | Terminal state |

---

## 3. User Stories (`US-1..US-7`)

| Story ID | As a... | I want to... | So that... | Priority |
|---|---|---|---|---|
| `US-1` | CI Maintainer / Architecture Author | Run `contrapunctum check --json` locally and in CI to verify LikeC4 model validity, forward `metadata.source` existence, and reverse `coveredGlobs` coverage in `<200ms` | Silent C3 architectural drift fails deterministically before merge without manual policing or CI LLMs | `P0` |
| `US-2` | PR Reviewer / CI Maintainer | Generate a focused, layout-stable PR Delta SVG (`contrapunctum diff <base>..<head>`) containing only modified `C1–C3` elements and 1-hop blast-radius neighbors in `<300ms` without Chromium | Adding one relationship in a 30-node model never reshuffles untouched nodes and renders clearly in both GitHub light and dark themes | `P0` |
| `US-3` | PR Reviewer | Open `/gh/:owner/:repo/pull/:pr` (or `/compare/:base...:head`) in the zero-backend static SPA and drill down interactively across `C1 → C2 → C3` and `dynamic view` sequences in `<1s` warm latency | I can review any public or PAT-authorized private GitHub PR's architecture directly in the browser without hosting a backend | `P0` |
| `US-4` | PR Reviewer | Pin draft review comments onto C1–C3 elements, relationships, walkthrough steps, or linked C3 source diff hunks and submit a single native GitHub PR Review (`COMMENT` / `APPROVE` / `REQUEST_CHANGES`) | Visual architectural feedback lands deterministically on exact `.c4` AST lines or source diff lines (with transparent summary fallback for out-of-diff context) | `P0` |
| `US-5` | Presentation Host / Tech Lead | Present live `C1 → C3` architecture and step-by-step `dynamic view` call flows using keyboard controls (`←`, `→`, `Space`, `Esc`) with spotlighting, speaker notes, and C3 source drawer | Design reviews and onboarding walkthroughs stay synchronized with Git history instead of rotting in static slide decks | `P0` |
| `US-6` | Repository Collaborator | Post `/c4 diff` or `/c4 impact` on a GitHub Pull Request and receive a sanitized, dark/light-safe PR Delta SVG, blast-radius summary, and Studio deep link | Reviewers get immediate visual architecture context right inside the PR conversation without risking untrusted fork code execution | `P1` |
| `US-7` | Developer / Architecture Author | Run `contrapunctum view [base..head]` locally against any two Git refs (branches, tags, commits, or working tree) with zero config | I can preview architecture diffs, tours, and C3 links offline before pushing a PR | `P1` |

---

## 4. Falsifiable Acceptance Criteria (`AC-1..AC-12`)

Every Acceptance Criterion below is independently verifiable by `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`):

- **AC-1 (`US-1`, `US-2` — Pure Semantic Graph Diffing, Rename Matching & 1-Hop Blast Radius):**
  - *Given* `base` and `head` compiled `ArchSnapshot` graphs processed by `packages/core`:
    1. Elements with identical `fqn` MUST match in Pass 1 and classify cleanly as `unchanged` or `modified` (diffing `title`, `kind`, `parentFqn`, `tags`, and `metadata.source`).
    2. Unmatched `base` and `head` elements sharing normalized `metadata.source` anchors MUST match in Pass 2 as `renamed` (recording `previousFqn`), breaking ties deterministically by exact anchor match -> Jaccard similarity -> identical `kind` -> lexical `fqn`.
    3. `base` relationship endpoints MUST be rewritten through the rename map before diffing canonical `(source, target, kind, title)` keys so renaming an element does NOT emit spurious remove+add relation churn.
    4. The 1-hop PR Delta subgraph MUST contain every `added`, `removed`, `modified`, and `renamed` element plus all immediate inbound/outbound neighbors (`depth = 1`) and induced edges, preserving `.c4` `SourceRange { file, startLine, endLine }` on every element and relation.
- **AC-2 (`US-1` — Deterministic Two-Way Drift Gate `contrapunctum check --json`):**
  - *Given* a repository with LikeC4 `.c4` files and optional `contrapunctum.config.json`:
    1. Deleting or misnaming a file referenced in a C3 element's `metadata.source` MUST emit a `DANGLING_SOURCE` diagnostic with `.c4` file/line and exit with code `1`.
    2. Adding a source file matching `coveredGlobs` (and not excluded by `ignoreGlobs`) that is claimed by zero C3 `metadata.source` anchors MUST emit an `UNMAPPED_FILE` diagnostic and exit with code `1`.
    3. Invalid LikeC4 DSL syntax/references MUST emit parser/model diagnostics and exit with code `1`; invalid CLI flags or missing Git refs MUST exit with code `2`.
    4. Valid repositories MUST exit with code `0` in `<200ms` (on a 30-node / 50-file fixture repo) and emit deterministic JSON (`schemaVersion`, `ok`, `ref`, `counts`, `diagnostics[]` sorted by `file, line, code`) to `stdout` with zero log pollution on `stdout`.
- **AC-3 (`US-2` — Headless WASM Graphviz PR Delta SVG Export):**
  - *Given* a 30-node LikeC4 model where 1 relationship is added between `base` and `head`:
    1. `contrapunctum diff <base>..<head>` MUST render a focused PR Delta SVG containing only the changed elements, 1-hop neighbors, and minimal enclosing parents in `<300ms` using `@hpcc-js/wasm-graphviz` with zero Chromium/Playwright processes.
    2. Output SVG MUST use explicit dark-mode-safe background/text/stroke contrast (WCAG AA `>= 4.5:1`), colorblind-safe Okabe-Ito diff tokens paired with non-color badges (`+`, `-`, `~`, `→`), and deterministic canonical FQN node ordering (identical inputs produce byte-identical SVG output).
    3. Passing `--layout-bundle <path>` MUST emit a valid pre-computed `layout-bundle.json` containing `json0` node/edge coordinates for instant SPA hydration.
- **AC-4 (`US-3` — Zero-Backend Web Worker Dual-Ref Compilation):**
  - *Given* the static SPA opened at `/gh/:owner/:repo/pull/:pr` or `/gh/:owner/:repo/compare/:base...:head`:
    1. Both `base` and `head` LikeC4 models MUST compile 100% client-side inside a dedicated Browser Web Worker (`@likec4/language-server` + `@hpcc-js/wasm-graphviz`) with zero custom backend requests (`connect-src` restricted to `'self'` and `https://api.github.com`).
    2. Warm reload of an already-cached `(repo, base_sha, head_sha)` pair MUST render interactive `C1 → C3` drill-down in `<1s`.
    3. Switching refs mid-compile MUST cancel/discard stale worker responses via monotonic `requestId` so outdated state never overwrites the active view.
    4. When a pre-computed `layout-bundle.json` is supplied, the canvas MUST hydrate in `<150ms` while the Worker initializes asynchronously.
- **AC-5 (`US-2`, `US-3`, `US-5` — Layout-Stable Diff Canvas, `C1 → C3` Drill-Down & `dynamic view` Stepping):**
  - *Given* an active PR comparison in the SPA:
    1. Toggling between *Focused PR Delta View* and *Full-View Diff Mode* MUST preserve `base` coordinates for unchanged/removed nodes in Full-View Diff Mode (zero global reshuffling when 1 edge changes).
    2. Clicking a `C1` or `C2` node MUST drill down smoothly to its child tier (`C1 -> C2 -> C3`) and record a breadcrumb stack (`C1 > C2 > C3`) allowing reverse navigation back to the prior viewport.
    3. Stepping through a `dynamic view` MUST lay out the view once and only update CSS spotlighting (active step 100%, inactive 20% opacity) and camera `fitBounds` with zero node coordinate jumps.
- **AC-6 (`US-5` — Guided Presentation Tour HUD & Accessibility):**
  - *Given* a tour defined in `contrapunctum.config.json` (or auto-derived from `C1 → C3` + `dynamic view` steps):
    1. Pressing `→` / `←` MUST advance/rewind steps across static `C1–C3` views and `dynamic view` calls; `Space` MUST toggle play/pause; `Esc` MUST exit Tour mode cleanly back to standard inspection.
    2. The Tour HUD MUST display step index/total, speaker notes, and sync the C3 source drawer when a step targets a C3 component with `metadata.source`.
    3. Tour camera transitions MUST honor `prefers-reduced-motion`, announce step changes via `aria-live="polite"`, and remain fully operable by keyboard alone on viewports `>= 1024×640`.
- **AC-7 (`US-4` — C3 Source/Diff Hunk Drawer & Deterministic Comment Partitioning):**
  - *Given* a PR with modified `.c4` and C3-linked source files:
    1. Selecting a C3 component MUST open the `PanelHost` right drawer displaying the matched `metadata.source` files and PR diff hunks with line numbers.
    2. Staging comments on (a) a modified C2/C3 element in a changed `.c4` hunk, (b) a C3 source diff hunk line, and (c) an unchanged C1/C2 element outside the PR diff MUST deterministically classify (a) and (b) as **Inline Thread** (`path`, `line`, `side`) and (c) as **Summary-Attached** (`[C4: <fqn> @ <path>:<line>]`), displaying the classification badge on every draft before submission.
- **AC-8 (`US-4` — Native GitHub Pull Request Review Submission):**
  - *Given* staged drafts (at least one `.c4` element comment and one C3 diff hunk comment) and a valid PAT:
    1. Submitting the review tray (`COMMENT` | `APPROVE` | `REQUEST_CHANGES`) MUST issue a single `POST /repos/{owner}/{repo}/pulls/{pr}/reviews` request pinned to `commit_id: head.sha`.
    2. Every inline item in `comments[]` MUST contain valid `path`, `line`, `side` (`RIGHT` or `LEFT`, plus `start_line`/`start_side` for multi-line ranges) verified against the PR diff patches so GitHub does NOT reject the payload with `422`.
    3. Any Summary-Attached comments MUST be appended deterministically into the top-level review `body` with commit-pinned blob permalinks; on HTTP `200`/`201`, staged drafts clear and display a direct link to the published GitHub review.
- **AC-9 (`US-3` — GitHub REST Quota Efficiency & Monorepo Truncation Resilience):**
  - *Given* `GitHubAPIFS` loading a GitHub PR:
    1. Immutable `git/blobs/{sha}` entries shared between `base` and `head` MUST be fetched at most once and cached by SHA; mutable endpoints (`pulls/{pr}`, `pulls/{pr}/files`) MUST send `If-None-Match` (`ETag`) headers on subsequent checks.
    2. A 15-file `.c4` PR cold load MUST execute `<= 25` GitHub REST requests (fitting within the 60 req/hr unauthenticated public quota).
    3. When `git/trees/{sha}?recursive=1` returns `truncated: true`, `GitHubAPIFS` MUST automatically fall back to bounded non-recursive subtree walks along configured architecture roots plus `pulls/{pr}/files` without crashing or dropping `.c4` files.
    4. On HTTP `403`/`429` rate-limit responses, the UI MUST halt retries immediately and display the `X-RateLimit-Reset` countdown alongside the PAT entry action.
- **AC-10 (`US-3`, `US-4` — Client Credential Hygiene & XSS/SVG Hardening):**
  - *Given* the static SPA running in a browser:
    1. Entered PATs MUST reside only in volatile memory by default, persist to `sessionStorage` ONLY when the user explicitly opts in, NEVER be written to `localStorage`, URL query/hash, or console/telemetry logs, and clear immediately on logout or `401`.
    2. SPA build MUST ship a strict CSP (`default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://api.github.com; object-src 'none'; frame-ancestors 'none'`).
    3. Malicious `.c4` descriptions or SVG payloads containing `<script>`, `<foreignObject>`, `onload=`/`onerror=` attributes, or `javascript:` URLs MUST be stripped/escaped before DOM insertion (verified via automated XSS fixture tests).
- **AC-11 (`US-6` — Hardened GitHub Action & Allowlisted Slash Commands):**
  - *Given* the repository's GitHub Action workflows for CI checks and `/c4 diff` / `/c4 impact`:
    1. PR drift check workflows MUST trigger on `pull_request` with top-level `permissions: {}`, job `contents: read`, `persist-credentials: false`, SHA-pinned actions, and zero write secrets.
    2. Slash-command workflows (`issue_comment`) MUST ignore non-PR issues, verify `author_association` in `{OWNER, MEMBER, COLLABORATOR}` AND live repository permission in `{admin, maintain, write}`, reject unauthorized commenters without side effects, pass comment body exclusively via `env:` (zero `${{ github.event.comment.body }}` shell interpolation), and NEVER execute untrusted fork code (`pnpm install` or fork scripts).
    3. Authorized `/c4 diff` and `/c4 impact` invocations MUST post a sanitized delta SVG / blast-radius summary and Studio deep link back to the PR.
- **AC-12 (`US-7` — Local Offline Preview & Pure Domain Architecture Guardrails):**
  - *Given* a local Git repository with two refs (`main..HEAD`):
    1. `contrapunctum view main..HEAD` MUST serve the SPA locally against `LocalGitFS` (`git ls-tree` + `git cat-file --batch`, zero working-tree mutation/checkout) and work 100% offline.
    2. `tests/architecture-boundaries.test.ts` MUST enforce zero `node:*`, DOM, `fetch`, or adapter imports inside `packages/core/src/**`, all consumer-owned ports MUST have `<= 4` methods, and `pnpm run verify` (`biome check .`, `tsc --noEmit`, `vitest run`) MUST pass with exit code `0`.

---

## 5. Non-Functional & 12-Factor Constraints

- **Zero Backend & Stateless Execution (`12-Factor #6, #9`):** No hosted server, database, or OAuth proxy in `v0.1`. Both CLI and GitHub Action are stateless processes; the SPA runs 100% client-side in Browser + Web Worker.
- **Performance Budgets:** `contrapunctum check --json` `<200ms`; headless WASM PR Delta SVG `<300ms` (30-node model, zero Chromium); SPA warm dual-ref load `<1s`; cold hydration from `layout-bundle.json` `<150ms`.
- **Accessibility & Visual Parity:** WCAG AA `>= 4.5:1` contrast across light and dark modes, Okabe-Ito colorblind-safe diff indicators paired with shape/glyph cues (`+`, `-`, `~`, `→`), keyboard-only navigation, `prefers-reduced-motion`, and `aria-live="polite"` announcements.
- **Explicit Configuration & Logs (`12-Factor #3, #11`):** Zero hardcoded secrets; CLI reads config from flags, optional `contrapunctum.config.json`, and `GITHUB_TOKEN` env var; machine-readable JSON writes exclusively to `stdout` and diagnostics/logs to `stderr`.
- **Responsive Future-Proofing (`v0.2` Seam):** `v0.1` targets desktop viewports (`>= 1024×640`) with domain panels isolated behind `PanelHost` so `v0.2` mobile bottom-sheet (`<768px`) requires zero changes to core stores or diagram canvas.

---

## 6. Human Gate Sign-Off

- [x] `01-destination-document.md` verified `status: approved` (`approved_by: human`)
- [x] Research Council convened across PM, Software Architect, and all 4 nominated Domain Experts (`Developer Workflow & OSS Product Lead`, `Principal Architecture & Graph Compiler Engineer`, `Staff Interactive Visualization & Frontend Engineer`, `GitHub Platform & AppSec Engineer`)
- [x] `dev_needed: true`, `fe_needed: true`, and `state_diagram_needed: true` confirmed; paired Business Lifecycle diagram [`./diagrams/02b-state-lifecycle.excalidraw`](./diagrams/02b-state-lifecycle.excalidraw) + [`.excalidraw.svg`](./diagrams/02b-state-lifecycle.excalidraw.svg) authored and verified (`SD-1..SD-3`, zero ASCII `+---`, zero Mermaid)
- [x] All 7 User Stories (`US-1..US-7`) map to 12 falsifiable Acceptance Criteria (`AC-1..AC-12`)
- [ ] Operator approved (`approved_by: human`) before Stage 3 parallel fan-out (`03a-wireframe.md`, `03b-design.md`, `03c-test-fixtures.md`, `04a-trd-i-c4.md`)
