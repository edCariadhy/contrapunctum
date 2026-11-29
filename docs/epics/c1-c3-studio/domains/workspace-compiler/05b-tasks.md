# 05b. Domain Task DAG (`workspace-compiler`) — `c1-c3-studio`

> **Stage 4 (`5_Domain_TRD2`) · Domain:** `workspace-compiler` (`packages/workspace`, `@contrapunctum/workspace`) · **Owner:** `tech-lead-domain`  
> **Precondition:** Paired with [`05a-trd-ii.md`](./05a-trd-ii.md), [`../../diagrams/05a-workspace-compiler-state.excalidraw`](../../diagrams/05a-workspace-compiler-state.excalidraw), and upstream human-approved [`04a-trd-i-c4.md`](../../04a-trd-i-c4.md) & [`04b-arch-amendment.md`](../../04b-arch-amendment.md).  
> **Rule:** `swe-agent` MUST follow Red-Green-Refactor TDD, MAY ONLY modify files listed in `blast_radius` below (`packages/workspace/**`, `tests/workspace/**` — zero edits to `packages/core/**`, `packages/svg/**`, `packages/cli/**`, `packages/viewer/**`, or `.github/workflows/**`), and MUST pass every `oracle` before running `bizwf handoff --epic c1-c3-studio --artifact software --domain workspace-compiler`.

---

## 1. Execution Task DAG

```yaml
version: 1
epic_id: "c1-c3-studio"
biz_id: "contrapunctum"
domain_id: "workspace-compiler"
tasks:
  - id: task_1_workspace_package_and_pure_domain
    description: "Scaffold @contrapunctum/workspace dual-runtime package (default, ./browser, ./node exports) and implement pure domain layer (errors, Value Objects, Specifications, Policies, GitHubFetchSession & CompilePipelineSession reducers, git plumbing parsers, and <=4-method internal ISP ports)"
    deps: []
    blast_radius: "packages/workspace/package.json, packages/workspace/tsconfig.json, packages/workspace/src/domain/errors.ts, packages/workspace/src/domain/value-objects.ts, packages/workspace/src/domain/specifications.ts, packages/workspace/src/domain/policies.ts, packages/workspace/src/domain/github-fetch-session.ts, packages/workspace/src/domain/compile-pipeline-session.ts, packages/workspace/src/domain/git-plumbing-parser.ts, packages/workspace/src/domain/ports.ts, packages/workspace/src/domain/index.ts, tests/workspace/domain-reducers.test.ts"
    oracle: "pnpm exec vitest run tests/workspace/domain-reducers.test.ts && pnpm run typecheck"
    done_when: "packages/workspace compiles cleanly under strict/noUncheckedIndexedAccess/exactOptionalPropertyTypes with zero node:*/fetch/@likec4 imports inside packages/workspace/src/domain/**; all internal ports have <= 4 methods; Value Objects reject unsafe refs/paths/SHAs; GitHubFetchSession enforces SHA dedup, truncated: true fallback queuing, and 0-retry RateLimited terminal state; CompilePipelineSession enforces monotonic requestId cancellation; git plumbing parsers accurately decode ls-tree -z and cat-file --batch framing"

  - id: task_2_local_git_fs_zero_checkout
    description: "Implement NodeGitPlumbingAdapter (git rev-parse, git ls-tree -r -z, git cat-file --batch with shell: false) and LocalGitFS (RefFileSystem) with real temporary Git repo FIX-AC12-GIT tests proving zero working-tree mutation and RefNotFoundError handling"
    deps: [task_1_workspace_package_and_pure_domain]
    blast_radius: "packages/workspace/src/adapters/node/node-git-plumbing.ts, packages/workspace/src/adapters/node/local-git-fs.ts, packages/workspace/src/adapters/node/index.ts, packages/workspace/src/adapters/browser/in-memory-workspace-cache.ts, packages/workspace/src/node.ts, tests/workspace/local-git-fs.test.ts"
    oracle: "pnpm exec vitest run tests/workspace/local-git-fs.test.ts"
    done_when: "FIX-AC12-GIT temp repo test resolves main and HEAD, lists and reads files via git ls-tree + git cat-file --batch without disturbing dirty untracked UNCOMMITTED.tmp or git status; blob SHA caching eliminates duplicate cat-file calls; invalid refs throw RefNotFoundError; leading '-' option injection and '..' path traversal are rejected"

  - id: task_3_github_apifs_quota_truncation_and_review_publisher
    description: "Implement browser-safe FetchHttpTransport, LocalHttpRefFS, and GitHubAPIFS (implementing both RefFileSystem and ReviewPublisher) with FIX-AC9-API (<= 25 req budget, SHA dedup, ETag If-None-Match 304, truncated: true subtree walk, 0-retry 403/429) and AC-8 review submission (commit_id, multi-line start_line/start_side, summary-only, 422/401) tests"
    deps: [task_1_workspace_package_and_pure_domain]
    blast_radius: "packages/workspace/src/adapters/browser/fetch-http-transport.ts, packages/workspace/src/adapters/browser/in-memory-workspace-cache.ts, packages/workspace/src/adapters/browser/github-api-fs.ts, packages/workspace/src/adapters/browser/local-http-ref-fs.ts, tests/workspace/github-apifs.test.ts"
    oracle: "pnpm exec vitest run tests/workspace/github-apifs.test.ts"
    done_when: "FIX-AC9-API 15-file .c4 PR cold load (12 shared SHAs + 3 changed + 200 unrelated .png/.md) finishes in <= 25 HTTP requests with shared blob SHAs fetched once; subsequent mutable requests send If-None-Match and handle 304; truncated: true triggers bounded non-recursive subtree walk discovering architecture/sub/domain.c4 (M9.2); 403 (X-RateLimit-Remaining: 0) and 429 fail fast with callCount === 1 (0 retries, M9.1) and exact resetEpochSec; submitReview sends single POST pinned to commit_id with start_line/start_side (M8.1), summary-only support (M8.3), and typed 422/401 errors with zero PAT leakage"

  - id: task_4_likec4_compiler_and_cst_source_range
    description: "Implement LikeC4ParserEnginePort adapter (@likec4/language-server virtual in-memory workspace) and LikeC4CompilerAdapter (ModelCompiler) extracting exact 1-based CST SourceRange, metadata.source, dynamic view steps, and non-crashing deterministic CompileDiagnostic[] across Node 22 and Browser"
    deps: [task_1_workspace_package_and_pure_domain]
    blast_radius: "packages/workspace/src/adapters/browser/likec4-parser-engine.ts, packages/workspace/src/adapters/browser/likec4-compiler-adapter.ts, tests/workspace/likec4-compiler.test.ts"
    oracle: "pnpm exec vitest run tests/workspace/likec4-compiler.test.ts"
    done_when: "LikeC4CompilerAdapter compiles in-memory VirtualFile[] with zero disk tempfiles; every extracted element, relation, and dynamic view step carries exact 1-based SourceRange { file, startLine >= 1, endLine >= startLine } (M1.3); metadata.source strings and arrays normalize cleanly; malformed .c4 syntax returns sorted CompileDiagnostic[] without throwing (M4.2); 30-node fixture compiles well inside <200ms budget (AC-2); dispose() cleanly releases resources and rejects post-dispose compile calls"

  - id: task_5_worker_protocol_bridge_and_dual_runtime_exports
    description: "Implement WorkerProtocolBridge (monotonic requestId cancellation M4.1, structured phase/error events M4.2, (repo, baseSha, headSha) warm comparison cache), WorkspaceAdapterFactory, and package entrypoints (index.ts, browser.ts, node.ts) with browser zero-node:* boundary verification"
    deps: [task_2_local_git_fs_zero_checkout, task_3_github_apifs_quota_truncation_and_review_publisher, task_4_likec4_compiler_and_cst_source_range]
    blast_radius: "packages/workspace/src/adapters/browser/worker-protocol-bridge.ts, packages/workspace/src/adapters/browser/index.ts, packages/workspace/src/factory.ts, packages/workspace/src/browser.ts, packages/workspace/src/node.ts, packages/workspace/src/index.ts, tests/workspace/worker-bridge-and-boundaries.test.ts"
    oracle: "pnpm exec vitest run tests/workspace/ && pnpm run verify"
    done_when: "WorkerProtocolBridge emits fetching->parsing->diffing->layout->ready events, drops stale requestId=1 responses after requestId=2 arrives (M4.1), converts malformed .c4 syntax and 403/429/401 errors into structured WorkerEvent error payloads without crashing (M4.2), serves warm (repo, baseSha, headSha) cache hits in <50ms; automated boundary test verifies 0 node:* imports in packages/workspace/src/domain/** and packages/workspace/src/adapters/browser/** + browser.ts and <= 4 methods on all internal ports; full pnpm run verify exits 0"
```

---

## 2. Task Details (WHY -> WHAT -> Done when -> HOW)

- [ ] **`task_1_workspace_package_and_pure_domain`** · owner: `swe-agent` · deps: `[]`
  - **WHY:** Isolates all quota accounting, path/ref safety, ETag/SHA deduplication, truncation fallback ordering, monotonic `requestId` cancellation, and Git binary-stream parsing into pure zero-I/O domain classes so they are 100% deterministic, dual-runtime safe, and hermetic to test (`AC-4`, `AC-8`, `AC-9`, `AC-12`).
  - **WHAT:**
    1. Create `packages/workspace/package.json` (`"name": "@contrapunctum/workspace"`, `"type": "module"`, dual exports `"."`, `"./browser"`, `"./node"`, dependencies `@contrapunctum/core`, `picomatch`, `@likec4/language-server`) and `packages/workspace/tsconfig.json` extending root `tsconfig.json`.
    2. Implement `packages/workspace/src/domain/errors.ts`, `value-objects.ts` (`GitRefToken`, `NormalizedRepoPath`, `BlobSha`, `RateLimitQuotaState`, `TreeWalkBudget`, `CachedHttpEntry`), `specifications.ts` (`RelevantWorkspaceFileSpec`, `RateLimitResponseSpec`, `SafeGitCommandArgSpec`), and `policies.ts` (`TreeFallbackWalkPolicy`, `AstSourceRangeExtractionPolicy`, `ReviewPayloadSerializerPolicy`).
    3. Implement Aggregate Roots `GitHubFetchSession` (`github-fetch-session.ts`) and `CompilePipelineSession` (`compile-pipeline-session.ts`), pure Git plumbing parsers (`git-plumbing-parser.ts`), and `<= 4`-method internal ports (`ports.ts`).
    4. Write Red-Green unit tests in `tests/workspace/domain-reducers.test.ts` covering every state transition, error union, SHA dedup, `truncated: true` fallback queue, 0-retry `RateLimited` lock, monotonic `requestId` cancellation, and `git ls-tree -z` / `git cat-file --batch` byte-length parsing (including multibyte UTF-8).
  - **Done when:** `tests/workspace/domain-reducers.test.ts` and `pnpm run typecheck` pass with zero errors and zero `node:*`/`fetch`/`@likec4/*` imports in `packages/workspace/src/domain/**`.
  - **HOW:** Follow [`05a-trd-ii.md`](./05a-trd-ii.md) §1, §2, §4.2, and §6. Use `TextEncoder`/`TextDecoder` (standard ES/Web API available in both Node 22 and Browsers) for UTF-8 byte-length parsing in `git-plumbing-parser.ts`—never Node `Buffer`.
  - **Oracle:** `pnpm exec vitest run tests/workspace/domain-reducers.test.ts && pnpm run typecheck`
  - **Blast radius:** `packages/workspace/package.json`, `packages/workspace/tsconfig.json`, `packages/workspace/src/domain/*.ts`, `tests/workspace/domain-reducers.test.ts`

- [ ] **`task_2_local_git_fs_zero_checkout`** · owner: `swe-agent` · deps: `[task_1_workspace_package_and_pure_domain]`
  - **WHY:** Enables offline CLI (`check --ref`, `diff`, `impact`, `view main..HEAD`) to inspect any two local Git commits without ever running `git checkout` or mutating the developer's dirty working tree (`AC-12`, `US-7`).
  - **WHAT:**
    1. Implement `NodeGitPlumbingAdapter` (`packages/workspace/src/adapters/node/node-git-plumbing.ts`) using `node:child_process` (`execFile` / `spawn`, `shell: false`, `GIT_TERMINAL_PROMPT=0`) for `revParse`, `lsTreeRecursive`, and `catFileBatch`.
    2. Implement `InMemoryWorkspaceCache` (`packages/workspace/src/adapters/browser/in-memory-workspace-cache.ts`) implementing `WorkspaceCachePort`.
    3. Implement `LocalGitFS` (`packages/workspace/src/adapters/node/local-git-fs.ts`) implementing `@contrapunctum/core`'s `RefFileSystem`, validating all refs/paths through `GitRefToken`/`NormalizedRepoPath`, caching trees and immutable `blobSha` contents, and mapping unknown refs to `RefNotFoundError`.
    4. Write integration tests in `tests/workspace/local-git-fs.test.ts` creating a real temporary Git repository matching `FIX-AC12-GIT` (`main` + `HEAD` commits + uncommitted dirty `UNCOMMITTED.tmp`), asserting `UNCOMMITTED.tmp` and `git status --porcelain` remain byte-identical before and after `resolveRef`, `listFiles`, and `readFile`, plus testing option-injection rejection (`--upload-pack=...`) and missing ref `RefNotFoundError`.
  - **Done when:** `tests/workspace/local-git-fs.test.ts` passes 100% and cleans up temporary test directories.
  - **HOW:** Follow [`05a-trd-ii.md`](./05a-trd-ii.md) §3.1 and [`03c-test-fixtures.md`](../../03c-test-fixtures.md) §2 `AC-12`. Keep all `node:child_process` imports strictly inside `packages/workspace/src/adapters/node/**`.
  - **Oracle:** `pnpm exec vitest run tests/workspace/local-git-fs.test.ts`
  - **Blast radius:** `packages/workspace/src/adapters/node/*.ts`, `packages/workspace/src/adapters/browser/in-memory-workspace-cache.ts`, `packages/workspace/src/node.ts`, `tests/workspace/local-git-fs.test.ts`

- [ ] **`task_3_github_apifs_quota_truncation_and_review_publisher`** · owner: `swe-agent` · deps: `[task_1_workspace_package_and_pure_domain]`
  - **WHY:** Powers zero-backend GitHub PR loading within the 60 req/hr unauthenticated public quota, monorepo truncation resilience, 0-retry rate-limit safety, and single-POST native GitHub PR review publishing (`AC-8`, `AC-9`, `US-3`, `US-4`).
  - **WHAT:**
    1. Implement browser-safe `FetchHttpTransport` (`fetch-http-transport.ts`) and `LocalHttpRefFS` (`local-http-ref-fs.ts` for offline `contrapunctum view` loopback `/api/local/*` reads).
    2. Implement `GitHubAPIFS` (`github-api-fs.ts`) implementing BOTH `RefFileSystem` and `ReviewPublisher` from `@contrapunctum/core`, driven by `GitHubFetchSession`, `TreeFallbackWalkPolicy`, `ReviewPayloadSerializerPolicy`, `WorkspaceCachePort`, and single-flight `blobSha` deduplication. Decode base64 Git blobs using isomorphic `atob` + `TextDecoder` (zero Node `Buffer`).
    3. Write comprehensive hermetic tests in `tests/workspace/github-apifs.test.ts` covering exact `FIX-AC9-API` scenarios:
       - 15-file `.c4` PR (12 identical SHAs, 3 changed SHAs, 200 unrelated `.png`/`.md`) asserting total HTTP calls `<= 25` and each shared SHA fetched strictly once.
       - Subsequent mutable requests (`pulls/42`, `pulls/42/files`) sending `If-None-Match` (`ETag`) and handling HTTP `304 Not Modified`.
       - `truncated: true` tree response triggering bounded non-recursive subtree walks and discovering `architecture/sub/domain.c4` (`M9.2`).
       - HTTP `403` (`X-RateLimit-Remaining: 0`, `X-RateLimit-Reset: 1795865000`) and HTTP `429` asserting `callCount === 1` (`0` retries, `M9.1`) and exact `RateLimitError.resetEpochSec`.
       - `submitReview` asserting single `POST /repos/acme/widget/pulls/42/reviews` pinned to `commit_id: head.sha`, multi-line `start_line`/`start_side` (`M8.1`), summary-only payload (`M8.3`), `422` -> `ReviewValidationError`, `401` -> `AuthUnauthorizedError` (`requiresCredentialClear: true`, `M8.2`), and zero PAT appearance in error messages or logs.
  - **Done when:** `tests/workspace/github-apifs.test.ts` passes 100% with zero `node:*` imports in any file under `packages/workspace/src/adapters/browser/`.
  - **HOW:** Follow [`05a-trd-ii.md`](./05a-trd-ii.md) §3.2, §4.3 and [`03c-test-fixtures.md`](../../03c-test-fixtures.md) §2 `AC-8` & `AC-9`.
  - **Oracle:** `pnpm exec vitest run tests/workspace/github-apifs.test.ts`
  - **Blast radius:** `packages/workspace/src/adapters/browser/fetch-http-transport.ts`, `packages/workspace/src/adapters/browser/in-memory-workspace-cache.ts`, `packages/workspace/src/adapters/browser/github-api-fs.ts`, `packages/workspace/src/adapters/browser/local-http-ref-fs.ts`, `tests/workspace/github-apifs.test.ts`

- [ ] **`task_4_likec4_compiler_and_cst_source_range`** · owner: `swe-agent` · deps: `[task_1_workspace_package_and_pure_domain]`
  - **WHY:** Compiles virtual `.c4` / `.likec4` files in memory identically in Node 22 and Browser Web Workers, preserving exact 1-based Langium CST `SourceRange` anchors required for C3 drift diagnostics and line-exact `.c4` inline PR review comments (`AC-1`, `AC-2`, `AC-4`, `AC-7`).
  - **WHAT:**
    1. Implement `LikeC4ParserEngineAdapter` (`packages/workspace/src/adapters/browser/likec4-parser-engine.ts`) implementing `LikeC4ParserEnginePort` over `@likec4/language-server` virtual in-memory documents (`createLanguageServices` / virtual URI loader) extracting real 1-based `$cstNode.range` (`startLine`, `endLine`) for every element, relation, and `dynamic view` step (verifying zero Node-only filesystem calls so it bundles for Browser Web Workers).
    2. Implement `LikeC4CompilerAdapter` (`packages/workspace/src/adapters/browser/likec4-compiler-adapter.ts`) implementing `@contrapunctum/core`'s `ModelCompiler`, routing parsed output through pure `AstSourceRangeExtractionPolicy` and tracking `disposed` state.
    3. Write tests in `tests/workspace/likec4-compiler.test.ts` validating:
       - Exact 1-based `SourceRange { file, startLine, endLine }` extraction on elements, relations, and `dynamic view` steps (`M1.3`).
       - `metadata.source` normalization (both single string and array forms) and canonical parent FQN resolution.
       - Malformed `.c4` syntax producing structured, deterministically sorted `CompileDiagnostic[]` without throwing (`M4.2`).
       - Performance budget check on a 30-node `.c4` model well under `<200ms` (`AC-2`).
       - Clean `dispose()` teardown and post-dispose rejection.
  - **Done when:** `tests/workspace/likec4-compiler.test.ts` passes 100% with real 1-based CST line numbers and non-crashing diagnostics.
  - **HOW:** Follow [`05a-trd-ii.md`](./05a-trd-ii.md) §2, §3.2, and §4.3. If `@likec4/language-server` requires browser-safe sub-import (e.g., `@likec4/language-server/module` or `createCustomLanguageServices` with `EmptyFileSystem`), isolate that strictly inside `likec4-parser-engine.ts` so `packages/workspace/src/adapters/browser/**` stays 100% `node:*`-free.
  - **Oracle:** `pnpm exec vitest run tests/workspace/likec4-compiler.test.ts`
  - **Blast radius:** `packages/workspace/src/adapters/browser/likec4-parser-engine.ts`, `packages/workspace/src/adapters/browser/likec4-compiler-adapter.ts`, `tests/workspace/likec4-compiler.test.ts`

- [ ] **`task_5_worker_protocol_bridge_and_dual_runtime_exports`** · owner: `swe-agent` · deps: `[task_2_local_git_fs_zero_checkout, task_3_github_apifs_quota_truncation_and_review_publisher, task_4_likec4_compiler_and_cst_source_range]`
  - **WHY:** Provides the clean Browser Module Web Worker `postMessage` bridge (monotonic `requestId` cancellation, warm comparison cache, structured errors) and locks the dual-runtime package exports (`@contrapunctum/workspace`, `./browser`, `./node`) so `packages/viewer` and `packages/cli` integrate with zero friction (`AC-4`, `AC-12`).
  - **WHAT:**
    1. Implement `WorkerProtocolBridge` (`packages/workspace/src/adapters/browser/worker-protocol-bridge.ts`) driven by `CompilePipelineSession`, emitting exact `WorkerEvent` phases (`fetching`, `parsing`, `diffing`, `layout`, `ready`, `error`) aligned with `studio-viewer-spa/05a-trd-ii.md` §4, dropping superseded `requestId` responses (`M4.1`), caching `(repoKey, baseSha, headSha)` warm comparisons (`AC-4`), and wrapping DSL/rate-limit/auth/network failures into structured `WorkerErrorPayload` without crashing (`M4.2`).
    2. Implement `WorkspaceAdapterFactory` (`packages/workspace/src/factory.ts`) and finalize barrel exports (`packages/workspace/src/browser.ts`, `packages/workspace/src/node.ts`, `packages/workspace/src/index.ts`, `packages/workspace/src/adapters/browser/index.ts`).
    3. Write `tests/workspace/worker-bridge-and-boundaries.test.ts` covering:
       - `M4.1`: `requestId: 1` (slow 150ms) superseded by `requestId: 2` (fast 10ms) -> `requestId: 1` late resolution is dropped silently and never overwrites `requestId: 2`.
       - `M4.2`: malformed `.c4` syntax in `head` produces `phase: 'error'` with `kind: 'dsl-drift'` and sorted `diagnostics[]` while subsequent requests continue working normally.
       - Warm cache hit for `(repo, baseSha, headSha)` resolves without re-fetching.
       - Static boundary check asserting **zero** `node:*` / `Buffer` imports across `packages/workspace/src/domain/**`, `packages/workspace/src/adapters/browser/**`, and `packages/workspace/src/browser.ts`, and asserting every exported interface in `packages/workspace/src/domain/ports.ts` has `<= 4` methods.
    4. Run full `pnpm run verify` (`biome check . && tsc --noEmit && vitest run`) and confirm `git status` touches only `workspace-compiler` blast-radius files; record exact verification outputs in `docs/epics/c1-c3-studio/domains/workspace-compiler/06-software.md`.
  - **Done when:** All `tests/workspace/*.test.ts` tests and `pnpm run verify` exit `0` with zero warnings or boundary violations.
  - **HOW:** Follow [`05a-trd-ii.md`](./05a-trd-ii.md) §3.2, §4.3, and §7, cross-checked against [`studio-viewer-spa/05a-trd-ii.md`](../studio-viewer-spa/05a-trd-ii.md) §4.
  - **Oracle:** `pnpm exec vitest run tests/workspace/ && pnpm run verify`
  - **Blast radius:** `packages/workspace/src/adapters/browser/worker-protocol-bridge.ts`, `packages/workspace/src/adapters/browser/index.ts`, `packages/workspace/src/factory.ts`, `packages/workspace/src/browser.ts`, `packages/workspace/src/node.ts`, `packages/workspace/src/index.ts`, `tests/workspace/worker-bridge-and-boundaries.test.ts`
