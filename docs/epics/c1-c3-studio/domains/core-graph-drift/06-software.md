# 06. Software Implementation Summary — `core-graph-drift` (`c1-c3-studio`)

> **Stage 5 (`6_SWE_And_Review`) · Domain:** `core-graph-drift` (`packages/core`) · **Owner:** `swe-agent`  
> **Upstream Contracts:** [`05a-trd-ii.md`](./05a-trd-ii.md), [`05b-tasks.md`](./05b-tasks.md), [`04a-trd-i-c4.md`](../../04a-trd-i-c4.md), [`04b-arch-amendment.md`](../../04b-arch-amendment.md), [`03c-test-fixtures.md`](../../03c-test-fixtures.md)

---

## 1. Implemented Modules & Domain Patterns (`packages/core`)

- **Package & Ports (`packages/core/package.json`, `packages/core/tsconfig.json`, `packages/core/src/errors.ts`, `packages/core/src/ports.ts`):**
  - `@contrapunctum/core` ESM package depending solely on `picomatch` (`picomatch/posix.js`, zero `node:*` imports).
  - `DomainError` + typed `DomainErrorCode` + `Result<T, E>` (`ok`, `err`).
  - Locked 4 consumer-owned ISP ports (`<= 4` methods each): `RefFileSystem` (3), `ModelCompiler` (2), `GraphvizLayoutEngine` (2), `ReviewPublisher` (2), plus all cross-domain DTO schemas.
- **Model (`packages/core/src/model/`):**
  - Value Objects: `Fqn`, `SourceRange` (POSIX path normalization, line validation), `SourceAnchorSet` (deduplicated, sorted, Jaccard similarity).
  - Rich Entities: `ArchElement` (`isC3Component`, `semanticEquals`, `changedFields`, `ancestorFqns`), `ArchRelation` (`canonicalKey`, `isSelfLoop`, `rewriteEndpoints`, `touches`).
  - Aggregate Root: `ArchSnapshot` (unique FQN enforcement, sorted elements/relations, `c3Components`, `ancestorsOf`, `neighbors1Hop`).
- **Semantic Diff & Blast Radius (`packages/core/src/diff/`):**
  - `RenameScoringPolicy` + `SourceAnchorRenamePolicy` (`exact 1.0` > `Jaccard` > `sameKind` > `headFqn ASC` > `baseFqn ASC`).
  - `SemanticDiffer` (2-pass matching, base relation endpoint rewrite, `SourceRange` preservation, `base..base` zero-delta).
  - `BlastRadiusExtractor` (1-hop inbound/outbound neighbor closure, minimal enclosing parents, self-loop single inclusion, 2-hop exclusion).
- **Two-Way Drift Validator (`packages/core/src/drift/`):**
  - `createGlobMatcher` using `picomatch/posix.js` with POSIX normalization.
  - `Specification<DriftEvaluationContext>`: `CompilerDiagnosticsSpec`, `ForwardSourceAnchorSpec` (`DANGLING_SOURCE`), `ReverseCoverageSpec` (`UNMAPPED_FILE` with `ignoreGlobs` precedence).
  - `DriftEvaluator` & `DriftReport` (`schemaVersion: '1.0'`, `(file, line, code, message)` deterministic sort, `exitCode(): 0 | 1`).
- **Review Hunk Partitioner & Session (`packages/core/src/review/`):**
  - `UnifiedDiffPatch` & `DiffHunk` (`RIGHT` added+context and `LEFT` deleted+context line sets, `containsLine`, `containsRange`).
  - `ReviewSession` Aggregate Root (`idle -> staging -> submitting -> published | submission_failed`, `commitId: headSha` pinning, commit-pinned GitHub blob permalinks, `422`/`401` draft retention, `requiresCredentialClear` on `401`, `markPublished` draft clear).
- **Guided Tour & Breadcrumbs (`packages/core/src/tour/`):**
  - `GuidedTourSession` Aggregate Root (`inactive -> paused <-> playing -> exited`, clamped `[0, N-1]` bounds, `isEditableTarget` focus guard, `prefersReducedMotion` `0ms` camera duration, `ariaAnnouncement`, `syncedC3TargetFqn`).
  - `BreadcrumbStack` Value Object (`root`, `push`, `pop`, `popTo`).
- **Architecture Guardrails (`tests/architecture-boundaries.test.ts`):**
  - Extended with `packages/core/src/**` purity scanner (`node:*`, `window`, `document`, `localStorage`, `sessionStorage`, `fetch`, `@likec4/*`, `@hpcc-js/*`, `@contrapunctum/*`) and TypeScript AST port ISP checker (`<= 4` methods), plus `M12.1` and `M12.2` mutant-killer tests.

---

## 2. Verification Results

- `pnpm exec biome check packages/core tests/core tests/architecture-boundaries.test.ts`: **Passed** (34 files checked, 0 errors).
- `pnpm exec tsc -p packages/core/tsconfig.json --noEmit`: **Passed** (0 errors).
- `pnpm exec vitest run tests/core/ tests/architecture-boundaries.test.ts`: **Passed** (6 test files, 26 tests passed):
  - `tests/core/model-invariants.test.ts`: 8/8 passed
  - `tests/core/semantic-diff.test.ts`: 4/4 passed
  - `tests/core/drift-validator.test.ts`: 4/4 passed
  - `tests/core/review-partitioner.test.ts`: 3/3 passed
  - `tests/core/tour-and-navigation.test.ts`: 3/3 passed
  - `tests/architecture-boundaries.test.ts`: 4/4 passed
- File size check (`wc -l packages/core/src/*.ts packages/core/src/*/*.ts`): All pure domain files `<= 307` LOC (below the `500` LOC ceiling).
- Note: Repo-wide `pnpm run verify` currently reports lint/type errors in sibling domains (`packages/viewer`, `tests/viewer`) that are concurrently under active implementation outside `core-graph-drift`'s blast radius.

---

## 3. Tech Lead Code Review Sign-Off (`approved_by_tech_lead`)

- **Reviewer:** `tech-lead-domain` (`core-graph-drift`)
- **Pure Domain Isolation (`AGENTS.md` Rule 2 & `04b` Amendment A1):** Verified zero `node:*`, DOM (`window`/`document`/`localStorage`/`sessionStorage`), `fetch`, `@likec4/*`, `@hpcc-js/*`, or sibling `@contrapunctum/*` imports across `packages/core/src/**`; `picomatch/posix.js` resolves strictly to pure-JS `./lib/picomatch`.
- **SOLID ISP (`<= 4` methods) & DIP (`AGENTS.md` Rule 3):** Verified `packages/core/src/ports.ts` (`RefFileSystem` 3, `ModelCompiler` 2, `GraphvizLayoutEngine` 2, `ReviewPublisher` 2) plus internal `RenameScoringPolicy` (2) and `Specification<T>` (2), mechanically enforced by TypeScript AST checks in `tests/architecture-boundaries.test.ts` (`M12.1`, `M12.2`).
- **Behavioral Richness & Aggregate Root Encapsulation:** Zero anemic `0`-method domain classes; all state transitions (`ArchSnapshot`, `ReviewSession`, `GuidedTourSession`) execute through pure validated commands returning immutable snapshots/`Result<T, DomainError>`.
- **Oracles Re-Verified:** `biome check` (34 files, 0 errors), `tsc -p packages/core/tsconfig.json --noEmit` (0 errors), `vitest run tests/core/ tests/architecture-boundaries.test.ts` (6 files, 26/26 tests passed).
- **Non-blocking note:** `ReviewSession.removeDraft` could optionally reject mutations while `phase === 'submitting'` for full symmetry with `stageDraft` in a future refinement.
- **Verdict:** **APPROVED** (`bizwf approve --epic c1-c3-studio --artifact software --domain core-graph-drift --by tech-lead`).
