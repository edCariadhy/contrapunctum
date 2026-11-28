# 03a. Wireframes & User Flows — `c1-c3-studio` (`contrapunctum` v0.1)

> **Stage 3A (`4_Arch_UX_QA`) · Owner:** `ui-ux-agent`  
> **Upstream Gate Verified:** [`02b-epic-prd.md`](./02b-epic-prd.md) (`status: approved`, `approved_by: human`)  
> **Downstream Consumers:** `software-principal` (`04a-trd-i-c4.md`) and `swe-agent`  
> **Contract:** Dual-File Excalidraw v2 JSON + rendered `.excalidraw.svg` previews (zero ASCII box-drawing wireframes), 100% `US-1..US-7` story coverage.

---

## 1. PRD Story-to-View Coverage Matrix (`US-1..US-7`)

| Story ID | Persona | Primary Surface / View | Wireframe Reference | Key States & Transitions |
|---|---|---|---|---|
| `US-1` | CI Maintainer / Architecture Author | CLI `contrapunctum check --json` & Error State Diagnostic List | [Wireframe 1](./diagrams/03a-wireframe-entry-and-states.excalidraw.svg), [Wireframe 3](./diagrams/03a-wireframe-guided-tour-and-ci.excalidraw.svg) | Valid (`exit 0`, `<200ms`), `DANGLING_SOURCE` / `UNMAPPED_FILE` / DSL fail (`exit 1`), usage/ref error (`exit 2`); surfaced in SPA Error State |
| `US-2` | PR Reviewer / CI Maintainer | Focused 1-Hop PR Delta SVG (`contrapunctum diff`) & Full-View Diff Toggle | [Wireframe 2](./diagrams/03a-wireframe-studio-pr-review.excalidraw.svg), [Wireframe 3](./diagrams/03a-wireframe-guided-tour-and-ci.excalidraw.svg) | Headless WASM `<300ms`, canonical FQN-sorted DOT, Okabe-Ito tokens + `+`/`-`/`~`/`→` badges, `base` `json0` coordinate pinning |
| `US-3` | PR Reviewer | Zero-Backend Static SPA (`/gh/:owner/:repo/pull/:pr`, `/compare/:base...:head`) + `C1 → C2 → C3` Canvas | [Wireframe 1](./diagrams/03a-wireframe-entry-and-states.excalidraw.svg), [Wireframe 2](./diagrams/03a-wireframe-studio-pr-review.excalidraw.svg) | Cold `layout-bundle.json` hydration (`<150ms`), Worker pipeline (`fetching -> parsing -> diffing -> layout -> ready`), `403`/`429` rate-limit + PAT popover |
| `US-4` | PR Reviewer | `PanelHost` Right Drawer (`Inspector`, `C3 Diff Hunks`, `Review Tray`) | [Wireframe 2](./diagrams/03a-wireframe-studio-pr-review.excalidraw.svg) | Click C3 node -> `DiffHunkViewer` -> stage draft -> deterministic `Inline Thread` vs `Summary-Attached` badge -> single `POST /pulls/{pr}/reviews` |
| `US-5` | Presentation Host / Tech Lead | Guided Presentation Tour Mode (`dynamic view` spotlighting + `TourHUD`) | [Wireframe 3](./diagrams/03a-wireframe-guided-tour-and-ci.excalidraw.svg) | `←` / `→` / `Space` / `Esc` controls, 100%/20% CSS spotlighting, synced C3 drawer, `aria-live="polite"`, `prefers-reduced-motion` |
| `US-6` | Repository Collaborator | GitHub PR `/c4 diff` & `/c4 impact` Comment Card | [Wireframe 3](./diagrams/03a-wireframe-guided-tour-and-ci.excalidraw.svg) | Sanitized dark/light-safe Delta SVG, 1-hop blast-radius summary table, Studio deep link |
| `US-7` | Developer / Architecture Author | Local Offline Studio (`contrapunctum view [base..head]`) | [Wireframe 1](./diagrams/03a-wireframe-entry-and-states.excalidraw.svg), [Wireframe 3](./diagrams/03a-wireframe-guided-tour-and-ci.excalidraw.svg) | `LocalGitFS` (`git ls-tree` + `cat-file --batch`), offline indicator, zero GitHub network calls |

---

## 2. Wireframe 1 — Entry, BYO PAT & Screen States (`US-1`, `US-3`, `US-7`)

![03a Wireframe 1 — Entry, Auth (PAT) & Screen States](./diagrams/03a-wireframe-entry-and-states.excalidraw.svg)

> **Editable Source:** [`./diagrams/03a-wireframe-entry-and-states.excalidraw`](./diagrams/03a-wireframe-entry-and-states.excalidraw)  
> **Rendered Preview:** [`./diagrams/03a-wireframe-entry-and-states.excalidraw.svg`](./diagrams/03a-wireframe-entry-and-states.excalidraw.svg)

### Screen States Contract

| State | Trigger | Visible UI & Feedback | Exit / Recovery Action |
|---|---|---|---|
| **Loading (Cold Hydration)** | Opening `/gh/:owner/:repo/pull/:pr`, `/compare/:base...:head`, or `contrapunctum view` | If `layout-bundle.json` is present, render `<LikeC4View />` skeleton in `<150ms` with a non-blocking Worker status pill. Otherwise show centered stepper (`fetching -> parsing -> diffing -> layout -> ready`) announced via `aria-live="polite"`. | Switching refs increments monotonic `requestId`, cancelling stale Worker responses. |
| **Empty** | `base` and `head` produce `0` semantic changes, OR `0` `.c4` files match `coveredGlobs` | Neutral empty-state card inside canvas region explaining `0` architectural deltas (or missing `.c4` discovery). | CTA: `Switch to Full-View Mode` (when model exists) or `Open contrapunctum.config.json Guide`. |
| **Error (Rate Limit / Auth / DSL)** | HTTP `403`/`429`, HTTP `401`/`404`, or LikeC4 DSL / drift failure | **Rate limit:** Halt retries immediately; display `X-RateLimit-Reset` countdown + `Enter PAT` button.<br>**401:** Clear volatile/session PAT immediately and prompt re-entry.<br>**DSL/Drift:** Render sorted diagnostics (`file:line:code` — `DANGLING_SOURCE`, `UNMAPPED_FILE`). | User enters Fine-Grained PAT (volatile memory default; optional `sessionStorage` opt-in) or fixes `.c4` / source drift. |
| **Populated** | Worker emits `ready` (`<1s` warm cache hit) | Mounts interactive `<LikeC4View />` canvas (`>= 60%` width) + `PanelHost` right drawer (`360–520px`). | Transitions seamlessly between **PR Delta Review** and **Guided Tour** modes. |

---

## 3. Wireframe 2 — Main Studio Workspace: PR Delta Review & `PanelHost` (`US-2`, `US-3`, `US-4`, `US-7`)

![03a Wireframe 2 — Main Studio Workspace: PR Delta Review & PanelHost](./diagrams/03a-wireframe-studio-pr-review.excalidraw.svg)

> **Editable Source:** [`./diagrams/03a-wireframe-studio-pr-review.excalidraw`](./diagrams/03a-wireframe-studio-pr-review.excalidraw)  
> **Rendered Preview:** [`./diagrams/03a-wireframe-studio-pr-review.excalidraw.svg`](./diagrams/03a-wireframe-studio-pr-review.excalidraw.svg)

### Layout & Flow Details
- **Top Chrome Bar (`56px` height):**
  - **Left:** Repo/PR pill (`owner/repo #42 · base..head` or `LocalGitFS · main..HEAD` in offline mode) + Mode Switcher (`PR Delta Review` | `Guided Tour`).
  - **Center:** View Scope Toggle (`1-Hop Delta` | `Full-View Diff` — pins `base` `json0` coordinates for unchanged/removed nodes) + Theme Toggle (`Light` | `Dark`).
  - **Right:** Auth/PAT status badge, `Export SVG` button, and primary `Submit Review (N)` CTA (hidden/disabled in offline `contrapunctum view` mode).
- **Interactive Canvas (`>= 60%` viewport width on `>= 1024×640`):**
  - **Breadcrumb Viewport Stack:** `C1 System > C2 ApiGateway > C3 AuthModule` with back navigation; clicking any `C1` or `C2` container drills down (`200ms`/`300ms` easing, respects `prefers-reduced-motion`).
  - **Diff Visual Grammar:** Every changed node/edge carries both an Okabe-Ito colorblind-safe token and a non-color glyph (`+` Added, `-` Removed with dashed stroke & 65% opacity, `~` Modified with double stroke, `→` Renamed showing `old → new`, and muted 75% opacity for 1-hop neighbors).
- **`PanelHost` Right Drawer (`360–520px` fixed seam on `v0.1` desktop; `v0.2` swaps to `<768px` bottom-sheet with zero store/canvas rewrites):**
  - **Tab 1 — `Inspector`:** Selected element/relation metadata, `.c4` `SourceRange { file, startLine, endLine }`, and 1-hop inbound/outbound neighbor links.
  - **Tab 2 — `C3 Diff Hunks` (`DiffHunkViewer`):** Lists matched `metadata.source` files and unified diff hunks (`@@ -a,b +c,d @@`) with clickable line/range gutters to stage a review comment.
  - **Tab 3 — `Review Tray (N)` (`ReviewTray`):**
    - Displays every staged draft with a deterministic partition badge: **`Inline Thread`** (`.c4` AST lines or C3 source lines inside PR diff hunks) vs. **`Summary-Attached`** (out-of-diff context formatted as `[C4: <fqn> @ <path>:<line>]` in the top-level review `body`).
    - Verdict selector (`COMMENT` | `APPROVE` | `REQUEST_CHANGES`) + single `POST /repos/{owner}/{repo}/pulls/{pr}/reviews` submission pinned to `commit_id: head.sha`.

---

## 4. Wireframe 3 — Guided Tour, CLI Drift Gate & GitHub `/c4` Comment (`US-1`, `US-5`, `US-6`, `US-7`)

![03a Wireframe 3 — Guided Tour Mode, CLI Offline/Drift & GitHub /c4 Comment](./diagrams/03a-wireframe-guided-tour-and-ci.excalidraw.svg)

> **Editable Source:** [`./diagrams/03a-wireframe-guided-tour-and-ci.excalidraw`](./diagrams/03a-wireframe-guided-tour-and-ci.excalidraw)  
> **Rendered Preview:** [`./diagrams/03a-wireframe-guided-tour-and-ci.excalidraw.svg`](./diagrams/03a-wireframe-guided-tour-and-ci.excalidraw.svg)

### Mode & Surface Transitions
1. **Guided Presentation Tour (`US-5`):**
   - Shares the exact same mounted `<LikeC4View />` canvas and `PanelHost` C3 source drawer as **PR Delta Review**.
   - `dynamic view` lays out once; stepping (`→`, `←`, `Space` play/pause, `Esc` exit) updates CSS spotlighting (`100%` opacity on active source/target/edge, `20%` opacity on inactive elements) and eases camera `fitBounds` with zero node coordinate jumps.
   - `TourHUD` displays `Step i / N`, speaker notes, keyboard hints, and announces step transitions via `aria-live="polite"`.
2. **CLI & Local Offline Surfaces (`US-1`, `US-7`):**
   - `contrapunctum check --json`: Emits deterministic sorted JSON (`schemaVersion`, `ok`, `ref`, `counts`, `diagnostics[]`) to `stdout` and logs to `stderr`; exit codes `0` (pass), `1` (drift/DSL failure), `2` (config/usage error).
   - `contrapunctum view [base..head]`: Serves the static SPA locally over `LocalGitFS` (`git ls-tree` + `git cat-file --batch`, zero working-tree checkout) with an `Offline Local Git` badge.
3. **GitHub PR `/c4 diff` & `/c4 impact` Comment Card (`US-2`, `US-6`):**
   - Triggered only for allowlisted collaborators (`OWNER`, `MEMBER`, `COLLABORATOR` + live write/maintain/admin check) with zero untrusted fork code execution.
   - Posts a sanitized dark/light-safe PR Delta SVG, 1-hop blast-radius summary table, and a direct Studio deep link (`/gh/:owner/:repo/pull/:pr`).
