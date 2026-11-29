---
status: in_review
review_status: ready_for_review
---
# 06. Software Implementation — `cli-github-action` (`c1-c3-studio`)

> **Stage 5 (`6_Software`) · Owner:** `swe-agent` (`cli-github-action`)  
> **Upstream Contracts:** [`05a-trd-ii.md`](./05a-trd-ii.md), [`05b-tasks.md`](./05b-tasks.md), [`04b-arch-amendment.md`](../../04b-arch-amendment.md)  
> **QA Fixtures Verified:** [`03c-test-fixtures.md`](../../03c-test-fixtures.md) (`AC-2`, `AC-3` CLI, `AC-11`, `AC-12`)

---

## 1. Summary of Implemented Artifacts

### Task `T1`: Workspace Scaffold & `04b` Governance Amendments
- [`packages/cli/package.json`](../../../../packages/cli/package.json): `@contrapunctum/cli` ESM package (`type: "module"`, `bin.contrapunctum = ./dist/bin.js`, `engines.node >= 22.0.0`).
- [`packages/cli/tsconfig.json`](../../../../packages/cli/tsconfig.json): Inherits root strict TypeScript settings (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
- [`.github/workflows/pr-track-guard.yml`](../../../../.github/workflows/pr-track-guard.yml): Updated `track:fix` guard regex to `(^|/)packages/core/src/|(^|/)internal/domain/|(^|/)ports\.(go|ts)$`.
- [`AGENTS.md`](../../../../AGENTS.md) & [`CONTRIBUTING.md`](../../../../CONTRIBUTING.md): Canonicalized pure domain root (`packages/core/src/**`, `packages/cli/src/domain/**`), `pnpm run verify`, Rule 7 (Browser WASM CSP & PAT Hygiene), and Rule 8 (Untrusted Fork Slash-Command Isolation).

### Task `T2`–`T4`: Pure Domain Core (`packages/cli/src/domain/` — Zero `node:*` Imports, All Files `<= 435` LOC)
- Value Objects: [`exit-code.ts`](../../../../packages/cli/src/domain/exit-code.ts), [`ref-spec.ts`](../../../../packages/cli/src/domain/ref-spec.ts), [`bind-address.ts`](../../../../packages/cli/src/domain/bind-address.ts), [`config.ts`](../../../../packages/cli/src/domain/config.ts), [`check-report.ts`](../../../../packages/cli/src/domain/check-report.ts).
- Consumer-Owned ISP Ports (`<= 4` methods each): [`ports.ts`](../../../../packages/cli/src/domain/ports.ts) (`CliOutputWriter`, `ConfigFileReader`, `ArtifactFileWriter`, `LocalSpaServer`, `SlashActionGitHubPort`) & [`contracts.ts`](../../../../packages/cli/src/domain/contracts.ts).
- Pure Reducers & Security Specifications: [`cli-session.ts`](../../../../packages/cli/src/domain/cli-session.ts) (`CliExecutionSession`), [`slash-command.ts`](../../../../packages/cli/src/domain/slash-command.ts) (`SlashCommandInvocation`, `SlashCommandCommentCard`), [`slash-gate.ts`](../../../../packages/cli/src/domain/slash-gate.ts) (`SlashCommandAuthorizationGate`, `Specification<T>`), [`workflow-audit.ts`](../../../../packages/cli/src/domain/workflow-audit.ts) (`WorkflowSecurityAuditor`).
- Pure Graph Operations & Command Strategies: [`graph-ops.ts`](../../../../packages/cli/src/domain/graph-ops.ts), [`handlers.ts`](../../../../packages/cli/src/domain/handlers.ts) (`CheckCommandHandler`, `DiffCommandHandler`, `ImpactCommandHandler`, `ViewCommandHandler`, `SlashActionHandler`), [`application.ts`](../../../../packages/cli/src/domain/application.ts) (`CliApplication`).

### Task `T5`: Node.js Adapters & Composition Root (`packages/cli/src/`)
- [`adapters/node-io.ts`](../../../../packages/cli/src/adapters/node-io.ts): `NodeProcessOutputWriter`, `NodeConfigFileReader`, `NodeArtifactFileWriter`.
- [`adapters/worktree-fs.ts`](../../../../packages/cli/src/adapters/worktree-fs.ts): `WorktreeSnapshotFS` (deterministic lexical workspace scan).
- [`adapters/local-git-fs.ts`](../../../../packages/cli/src/adapters/local-git-fs.ts): `LocalGitFS` (read-only `git rev-parse`, `git ls-tree`, `git cat-file -p`).
- [`adapters/local-http-server.ts`](../../../../packages/cli/src/adapters/local-http-server.ts): `NodeLocalSpaServer` (`127.0.0.1` loopback, `--port 0`, strict CSP header, path-traversal `400` guard, `closeAllConnections()`).
- [`adapters/github-action-client.ts`](../../../../packages/cli/src/adapters/github-action-client.ts): `GitHubActionClient` & `GitHubInertBlobFS`.
- [`adapters/c4-runtime.ts`](../../../../packages/cli/src/adapters/c4-runtime.ts): `NodeC4ModelCompiler` & `NodeSvgLayoutEngine` (delegating to `@contrapunctum/svg` `WasmGraphvizAdapter` with `03b-design.md` Okabe-Ito diff tokens and non-color badges).
- [`composition-root.ts`](../../../../packages/cli/src/composition-root.ts), [`bin.ts`](../../../../packages/cli/src/bin.ts), [`index.ts`](../../../../packages/cli/src/index.ts).

### Task `T6`: Hardened GitHub Actions Workflows
- [`.github/workflows/contrapunctum-drift.yml`](../../../../.github/workflows/contrapunctum-drift.yml): `pull_request` workflow with `permissions: {}`, `contents: read`, `persist-credentials: false`, 40-char SHA-pinned `uses:`, zero `secrets.*`.
- [`.github/workflows/contrapunctum-slash-commands.yml`](../../../../.github/workflows/contrapunctum-slash-commands.yml): `issue_comment` workflow with PR guard, `author_association` allowlist, Node 22 SHA-pinned setup, `env:` variable passing, zero fork `pnpm install`, and pinned CLI release invocation.

### Task `T7`: Verification & Oracle Results
- `pnpm exec biome check packages/cli tests/cli tests/architecture-boundaries.test.ts` -> **0 errors** (34 files checked).
- `pnpm --filter @contrapunctum/cli run build` -> **0 errors** (`packages/cli/dist/bin.js` bundled via `esbuild`).
- `pnpm --filter @contrapunctum/cli run typecheck` -> **0 errors** (and 0 CLI errors in root `tsc --noEmit`).
- `pnpm exec vitest run --no-file-parallelism --pool=forks --poolOptions.forks.singleFork tests/cli tests/architecture-boundaries.test.ts` -> **8 test files passed, 37 tests passed**:
  - `tests/cli/domain-value-objects.test.ts` (10 passed)
  - `tests/cli/reducers-and-specs.test.ts` (9 passed)
  - `tests/cli/command-handlers.test.ts` (4 passed)
  - `tests/cli/check-drift.test.ts` (3 passed — `AC-2`, `<200ms`, `M2.1`, `M2.2`, `M2.3`)
  - `tests/cli/diff-cli.test.ts` (1 passed — `AC-3` CLI, WASM Graphviz + Okabe-Ito tokens/badges, `<300ms`, SHA-256 determinism, `M3.3`)
  - `tests/cli/github-actions-security.test.ts` (3 passed — `AC-11`, `M11.1`, `M11.2`, `FIX-AC11-EVENTS`, `/c4 diff` SVG card)
  - `tests/cli/view-server.test.ts` (1 passed — `AC-12`, `FIX-AC12-GIT`, zero working-tree mutation, `SIGTERM` exit `0`; `beforeAll` builds `@contrapunctum/cli` if `packages/cli/dist/bin.js` is absent so clean CI `pnpm run verify` passes)
  - `tests/architecture-boundaries.test.ts` (6 passed — `packages/core` & `packages/cli` domain purity + ISP `<= 4` methods)
- Full repository verification on clean worktree (`pnpm run verify`: `biome check . && tsc --noEmit && vitest run`): **132 files linted (0 errors), `tsc --noEmit` (0 errors), 29 test files passed, 126 tests passed**.
- **PR Check Investigation:**
  - PR #5 (`cli-github-action`), PR #6 (`wasm-svg-layout`), and PR #7 (`studio-viewer-spa`) all failed `deterministic-verify` on `tests/cli/view-server.test.ts:75` (`MODULE_NOT_FOUND: packages/cli/dist/bin.js`) because CI runs `pnpm run verify` without a prior build step; fixed in `tests/cli/view-server.test.ts`.
  - PR #4 (`core-graph-drift`) failed `biome check .` (45 formatting/lint diagnostics on its branch, already resolved in `cli-github-action`).
