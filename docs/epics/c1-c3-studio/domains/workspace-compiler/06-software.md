---
status: in_review
review_status: ready_for_review
---
# 06. Software Implementation Summary — `workspace-compiler` (`c1-c3-studio`)

> **Stage 5 (`6_SWE_And_Review`) · Domain:** `workspace-compiler` (`packages/workspace`, `@contrapunctum/workspace`) · **Owner:** `swe-agent`  
> **Upstream Contracts:** [`05a-trd-ii.md`](./05a-trd-ii.md), [`05b-tasks.md`](./05b-tasks.md), [`04a-trd-i-c4.md`](../../04a-trd-i-c4.md), [`04b-arch-amendment.md`](../../04b-arch-amendment.md)  
> **QA Fixtures Verified:** [`03c-test-fixtures.md`](../../03c-test-fixtures.md) (`AC-1`, `AC-2`, `AC-4`, `AC-8`, `AC-9`, `AC-12`)

---

## 1. Summary of Implemented Artifacts

### Task 1: Package Scaffold & Pure Domain Core (`packages/workspace/src/domain/` — Zero `node:*` / `fetch` / `@likec4/*` Imports)
- [`packages/workspace/package.json`](../../../../packages/workspace/package.json) & [`packages/workspace/tsconfig.json`](../../../../packages/workspace/tsconfig.json): `@contrapunctum/workspace` dual-runtime ESM package exporting `.`, `./browser`, and `./node` under `strict`, `noUncheckedIndexedAccess`, and `exactOptionalPropertyTypes`.
- [`errors.ts`](../../../../packages/workspace/src/domain/errors.ts): `WorkspaceError`, `RefNotFoundError`, `RateLimitError` (`403`/`429`, `resetEpochSec`, `remaining: 0`), `AuthUnauthorizedError` (`401`, `requiresCredentialClear: true`), `ReviewValidationError` (`422`), `CompilerDisposedError`, and `redactSecret()`.
- [`value-objects.ts`](../../../../packages/workspace/src/domain/value-objects.ts): `GitRefToken`, `NormalizedRepoPath`, `BlobSha`, `RateLimitQuotaState`, `TreeWalkBudget`, `CachedHttpEntry`.
- [`specifications.ts`](../../../../packages/workspace/src/domain/specifications.ts): Composable `Specification<T>` predicates (`RelevantWorkspaceFileSpec`, `RateLimitResponseSpec`, `SafeGitCommandArgSpec`).
- [`policies.ts`](../../../../packages/workspace/src/domain/policies.ts): `TreeFallbackWalkPolicy` (`M9.2`), `AstSourceRangeExtractionPolicy` (1-based `SourceRange`, `metadata.source` normalization, deterministic `(file, line, code, message)` diagnostic sorting), `ReviewPayloadSerializerPolicy` (`commit_id`, `start_line`/`start_side` `M8.1`, summary-only `M8.3`).
- [`github-fetch-session.ts`](../../../../packages/workspace/src/domain/github-fetch-session.ts) & [`compile-pipeline-session.ts`](../../../../packages/workspace/src/domain/compile-pipeline-session.ts): Aggregate Roots enforcing SHA deduplication, prioritized `truncated: true` subtree walk queueing, `planSingleBlobFetch()` + `recordBlobContent()` `Ready` transitions, 0-retry `RateLimited` terminal state, and monotonic `requestId` cancellation (`M4.1`).
- [`git-plumbing-parser.ts`](../../../../packages/workspace/src/domain/git-plumbing-parser.ts): Pure `TextDecoder` parsers for `git ls-tree -r -z` (`parseLsTreeNullDelimited`) and `git cat-file --batch` multibyte UTF-8 byte framing (`parseCatFileBatchOutput`).
- [`ports.ts`](../../../../packages/workspace/src/domain/ports.ts): Segregated `<= 4`-method consumer-owned ISP ports (`HttpTransportPort` [1], `GitPlumbingPort` [3], `LikeC4ParserEnginePort` [2], `WorkspaceCachePort` [4]).

### Task 2: Node Read-Only Git Plumbing (`packages/workspace/src/adapters/node/`)
- [`node-git-plumbing.ts`](../../../../packages/workspace/src/adapters/node/node-git-plumbing.ts): `NodeGitPlumbingAdapter` running `git rev-parse`, `git ls-tree -r -z --full-tree`, and `git cat-file --batch` with `shell: false` and `GIT_TERMINAL_PROMPT=0`.
- [`local-git-fs.ts`](../../../../packages/workspace/src/adapters/node/local-git-fs.ts): `LocalGitFS` implementing `@contrapunctum/core` `RefFileSystem` with immutable blob SHA caching and `preloadFiles()`, zero working-tree mutation (`FIX-AC12-GIT`), and dead glob branch removed.

### Task 3: Browser-Safe GitHub REST & Loopback HTTP Adapters (`packages/workspace/src/adapters/browser/`)
- [`fetch-http-transport.ts`](../../../../packages/workspace/src/adapters/browser/fetch-http-transport.ts) & [`local-http-ref-fs.ts`](../../../../packages/workspace/src/adapters/browser/local-http-ref-fs.ts): Origin-restricted `FetchHttpTransport` and loopback `LocalHttpRefFS`.
- [`in-memory-workspace-cache.ts`](../../../../packages/workspace/src/adapters/browser/in-memory-workspace-cache.ts): Bounded LRU cache for blobs, HTTP ETags, and compiled comparison snapshots.
- [`github-api-fs.ts`](../../../../packages/workspace/src/adapters/browser/github-api-fs.ts): `GitHubAPIFS` implementing `RefFileSystem` and `ReviewPublisher` with single-flight `BlobSha` deduplication, `planSingleBlobFetch()` + `recordBlobContent()` transitioning `GitHubFetchSession` cleanly to `Ready`, `If-None-Match` ETag `304` handling, `truncated: true` bounded subtree walks (`M9.2`), 0-retry `403`/`429` fail-fast (`M9.1`), isomorphic `atob` + `TextDecoder` base64 decoding, and single-`POST` `submitReview` (`M8.1`–`M8.3`) with PAT redaction.

### Task 4: Virtual LikeC4 Langium Compiler (`packages/workspace/src/adapters/browser/`)
- [`likec4-parser-engine.ts`](../../../../packages/workspace/src/adapters/browser/likec4-parser-engine.ts) & [`likec4-compiler-adapter.ts`](../../../../packages/workspace/src/adapters/browser/likec4-compiler-adapter.ts): In-memory virtual Langium workspace over `@likec4/language-server/module` + `@likec4/language-server/filesystem` (`NoFileSystem`), serialized via an internal promise mutex (`parseQueue`) so concurrent `compile()` calls never collide on `file:///workspace/<path>` URIs, extracting real 1-based `$cstNode` ranges (`ModelLocator`) for elements, relations, and `dynamic view` steps (`M1.3`), purging `IndexManager` documents between compilations, and isolating syntax errors into sorted `CompileDiagnostic[]` (`M4.2`).

### Task 5: Web Worker Bridge, Factory & Dual-Runtime Entrypoints
- [`worker-protocol-bridge.ts`](../../../../packages/workspace/src/adapters/browser/worker-protocol-bridge.ts): `WorkerProtocolBridge` driven by `CompilePipelineSession` (`fetching` -> `parsing` -> `diffing` -> `layout` -> `ready` | `error`), running `base`/`head` `compile()` and `layoutEngine` calls sequentially (honoring single Emscripten heap re-entrancy and faster `requestId` cancellation `M4.1`), warm comparison caching, and structured non-crashing error payloads (`M4.2`).
- [`factory.ts`](../../../../packages/workspace/src/factory.ts), [`browser.ts`](../../../../packages/workspace/src/browser.ts), [`node.ts`](../../../../packages/workspace/src/node.ts), [`index.ts`](../../../../packages/workspace/src/index.ts): `WorkspaceAdapterFactory` and strict browser/node export separation.

---

## 2. Verification & Revision Fixes Applied

1. **Langium Concurrency / URI Collision Fixed:** Added `parseQueue` promise mutex in `LikeC4ParserEngineAdapter.parseVirtualFiles()`, serialized `base`/`head` `compile()` and `layoutEngine` calls in `WorkerProtocolBridge.handleRequest()`, and verified both concurrent `Promise.all([compile(base), compile(head)])` and real-compiler `WorkerProtocolBridge` dual-ref comparison.
2. **`GitHubFetchSession` `Ready` Transition Fixed:** Added `GitHubFetchSession.planSingleBlobFetch()` and routed `GitHubAPIFS.readFile()` / `fetchBlobSingleFlight()` completion through `session.recordBlobContent(blobSha, content)`; verified `apiFs.getFetchSession().getCurrentPhase() === 'Ready'` in `FIX-AC9-API`.
3. **Minor Cleanup:** Removed unreachable `(!globs.length && spec.isSatisfiedBy(repoPath))` branch in `LocalGitFS.listFiles()`.

- `pnpm exec biome check packages/workspace tests/workspace`: **Passed** (`0` errors, `32` files checked).
- `pnpm exec tsc -p packages/workspace/tsconfig.json --noEmit`: **Passed** (`0` errors).
- `vitest run --pool=forks --poolOptions.forks.singleFork tests/workspace/ tests/architecture-boundaries.test.ts tests/core/`: **Passed** (`11` test files, `60/60` tests passed):
  - `tests/workspace/domain-reducers.test.ts`: `13/13` passed
  - `tests/workspace/local-git-fs.test.ts`: `3/3` passed (`FIX-AC12-GIT` dirty working tree & `UNCOMMITTED.tmp` preserved)
  - `tests/workspace/github-apifs.test.ts`: `6/6` passed (`FIX-AC9-API` `22 <= 25` requests, `Ready` terminal phase verified, ETag `304`, `truncated: true` `M9.2`, 0-retry `403`/`429` `M9.1`, `AC-8` / `M8.1`–`M8.3`)
  - `tests/workspace/likec4-compiler.test.ts`: `5/5` passed (`M1.3` 1-based CST `SourceRange`, `M4.2` syntax diagnostics, `AC-2` 30-node warm compile `<200ms`, `dispose()`, concurrent `Promise.all` serialization)
  - `tests/workspace/worker-bridge-and-boundaries.test.ts`: `7/7` passed (`M4.1`, `M4.2`, `<50ms` warm cache, real-compiler dual-ref comparison with sequential layout verification, `0` `node:*`/`Buffer`/`window`/`document` in `domain/**` + `adapters/browser/**` + `browser.ts`, `<= 4` port methods)
  - `tests/core/` + `tests/architecture-boundaries.test.ts`: `26/26` passed
- File size check: All source files in `packages/workspace/src/**` remain `<= 442` LOC (under the `500` LOC ceiling).
