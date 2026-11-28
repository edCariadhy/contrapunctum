# 01. Destination Document

## Essential Problem & Outcome

Existing C4-as-code tools (`LikeC4`, `Structurizr`) compile a single local workspace snapshot into a static documentation site, leaving three critical gaps in real-world Git and GitHub Pull Request workflows:

1. **Unreadable PR Architecture Diffs:** Auto-layout engines reshuffle untouched nodes whenever a single relationship changes, making raw image diffs noisy while raw DSL text diffs hide transitive blast radius.
2. **Passive Diagrams Disconnected from PR Code Review:** Reviewers cannot dynamically drill down from `C1` (System Context) to `C2` (Containers), `C3` (Bounded Components), `dynamic view` call sequences, and the underlying PR code hunks—nor can they pin inline GitHub PR review comments onto visual elements and have them land on exact `.c4` or source lines.
3. **Silent C3 Architectural Drift:** Without a fast, deterministic two-way check between `architecture/*.c4` and repository source entrypoints, component diagrams rot within sprints unless policed manually.

**Target Outcome (`contrapunctum`):**
Ship an open-source, zero-backend **Git-Native C4 (`C1 → C3`) Presentation & GitHub PR Review Studio** paired with a deterministic CLI and GitHub Action:

- **Zero-Backend Dynamic Studio (Static SPA + Local `contrapunctum view`):** Compiles any two Git refs (`base..head`, branches, tags, or `/gh/:owner/:repo/pull/:pr`) 100% client-side inside a Browser Web Worker using `@likec4/language-server` and `@hpcc-js/wasm-graphviz`.
- **Guided Presentation Tours & Dynamic Sequences:** Keyboard-driven (`←` / `→` / `Space`) narrative walkthroughs zooming smoothly across `C1 → C2 → C3` and step-by-step `dynamic view` flows with spotlighting and C3 source drawers.
- **Semantic PR Delta & AST-Anchored GitHub Reviews:** Synthesizes layout-stable PR Delta Views (changed `C1–C3` elements + 1-hop blast-radius neighbors, matching renames via `metadata.source` anchors) and submits native GitHub `SubmittedReview` batches (`COMMENT` / `APPROVE` / `REQUEST_CHANGES`) whose `ReviewThread`s map deterministically to `.c4` AST lines and C3-linked source diff lines.
- **Zero-LLM Deterministic Gate (`contrapunctum check --json`):** Sub-200ms CI verification enforcing LikeC4 model validity, forward C3 `metadata.source` path existence, and reverse boundary coverage (`coveredGlobs`), plus headless WASM Graphviz SVG export (`<300ms`, zero Chromium/Playwright) with dark-mode-safe fills.

## Falsification & Scope (`dev_needed`)

- **`dev_needed`:** `true` (TypeScript monorepo: pure `core` differ/checker, `svg` WASM Graphviz serializer, `workspace` local-Git & GitHub REST virtual FS adapters, `cli`/GitHub Action, and `viewer` React SPA).
- **`fe_needed`:** `true` (Interactive `C1 → C3` canvas, semantic diff overlay, Guided Presentation Tour HUD, and C3 PR diff/review drawer).

### Falsification Criteria
- **Layout-Stable Delta Clarity:** Adding 1 relationship in a 30-node model must produce a focused PR Delta SVG containing only the modified elements and 1-hop neighbors in `<300ms` without Headless Chromium.
- **Client-Side Ref Compilation:** Opening a GitHub PR (`base_sha..head_sha`) in the static SPA must compile both models in a Web Worker and render interactive `C1 → C3` drill-down with `<1s` warm latency and zero custom backend server.
- **Line-Exact GitHub Review Interop:** Staging comments on a C2/C3 element and a C3 diff hunk must submit a valid single `POST /repos/{owner}/{repo}/pulls/{pr}/reviews` payload accepted by GitHub's REST API.
- **Two-Way Drift Detection:** Adding an unmapped file matching `coveredGlobs` or deleting a file referenced in `metadata.source` must deterministically fail `contrapunctum check --json` with actionable exit code `!= 0`.

### Explicit v0.1 Scope Boundaries & Non-Goals
- **In Scope (`v0.1`):** Single-repo Git-ref comparison (`LocalGitFS` + `GitHubAPIFS`), `C1 → C3` hierarchy + `dynamic view` walkthroughs + C3 source/diff drawer, Guided Presentation Tours, native GitHub PR Review submission, headless WASM SVG exporter (light/dark safe + optional pre-computed JSON layout bundle), and allowlisted GitHub Action (`/c4 diff`, `/c4 impact`).
- **Out of Scope (`v0.1` Non-Goals):**
  - *No `C4` (code/class level) diagram generation:* Drill-down stops intentionally at `C3` + `dynamic view` sequences + source diff hunks to prevent box-explosion noise.
  - *No embedded LLM agent in CI:* Coding agents and developers rely on deterministic `contrapunctum check --json` feedback rather than non-deterministic CI LLM rewrites.
  - *Deferred to `v0.2`:* Cross-repository Git-ref `imports`, mobile swipeable bottom-sheet + GitHub OAuth PKCE proxy, desktop browser extension hydrating inline PR SVGs, and non-GitHub forge adapters.

## Nominated Research Council Experts

1. **Developer Workflow & OSS Product Lead (PM):** Evaluates zero-config single-repo adoption, GitHub PR review ergonomics vs. presentation tour workflows, and strict MVP slice sequencing.
2. **Principal Architecture & Graph Compiler Engineer:** Designs pure semantic graph diffing (`base` vs `head`), source-anchor rename matching, `@likec4/language-server` Web Worker orchestration, and strict consumer-owned port interfaces (`<= 4` methods ISP).
3. **Staff Interactive Visualization & Frontend Engineer:** Governs `@likec4/diagram` diff overlays, smooth cross-tier camera choreography for Guided Tours, C3 diff hunk drawer UX, and mobile-compatible layout contracts.
4. **GitHub Platform & AppSec Engineer:** Audits GitHub Trees/Pulls/Reviews REST constraints, rate-limit budgets, client-only credential safety, collaborator allowlisting on slash commands, and untrusted fork PR isolation.
