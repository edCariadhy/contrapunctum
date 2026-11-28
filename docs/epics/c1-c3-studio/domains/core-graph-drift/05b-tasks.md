# 05b. Domain Task DAG (`core-graph-drift`) — `c1-c3-studio`

> **Stage 4 (`5_Domain_TRD2`) · Domain:** `core-graph-drift` (`packages/core`) · **Owner:** `tech-lead-domain`  
> **Precondition:** Paired with [`05a-trd-ii.md`](./05a-trd-ii.md), [`../../diagrams/05a-core-graph-drift-state.excalidraw`](../../diagrams/05a-core-graph-drift-state.excalidraw), and upstream human-approved [`04a-trd-i-c4.md`](../../04a-trd-i-c4.md) & [`04b-arch-amendment.md`](../../04b-arch-amendment.md).  
> **Rule:** `swe-agent` MUST follow Red-Green-Refactor TDD, MAY ONLY modify files listed in `blast_radius` below (`packages/core/**`, `tests/core/**`, `tests/architecture-boundaries.test.ts` — zero edits to sibling domain packages or `.github/workflows/`), and MUST pass every `oracle` before running `bizwf handoff --epic c1-c3-studio --artifact software --domain core-graph-drift`.

---

## 1. Execution Task DAG

```yaml
version: 1
epic_id: "c1-c3-studio"
biz_id: "contrapunctum"
domain_id: "core-graph-drift"
tasks:
  - id: task_1_core_package_ports_and_value_objects
    description: "Scaffold @contrapunctum/core package, locked 4 ISP ports (ports.ts <= 4 methods each), DomainError, Value Objects (Fqn, SourceRange, SourceAnchorSet), Rich Entities (ArchElement, ArchRelation), and ArchSnapshot Aggregate Root"
    deps: []
    blast_radius: "packages/core/package.json, packages/core/tsconfig.json, packages/core/src/errors.ts, packages/core/src/ports.ts, packages/core/src/model/fqn.ts, packages/core/src/model/source-range.ts, packages/core/src/model/source-anchor-set.ts, packages/core/src/model/arch-element.ts, packages/core/src/model/arch-relation.ts, packages/core/src/model/arch-snapshot.ts, packages/core/src/model/index.ts, packages/core/src/index.ts, tests/core/model-invariants.test.ts"
    oracle: "pnpm exec vitest run tests/core/model-invariants.test.ts && pnpm run typecheck"
    done_when: "packages/core compiles cleanly under strict/noUncheckedIndexedAccess/exactOptionalPropertyTypes; ports.ts defines RefFileSystem(3), ModelCompiler(2), GraphvizLayoutEngine(2), ReviewPublisher(2); Fqn, SourceRange, SourceAnchorSet, ArchElement, ArchRelation, and ArchSnapshot reject invalid inputs and pass all model invariant unit tests with zero node:*/DOM/fetch imports"

  - id: task_2_semantic_diff_rename_and_blast_radius
    description: "Implement 2-pass SemanticDiffer (Exact FQN + SourceAnchorRenamePolicy deterministic tie-break + base relation endpoint rewrite) and 1-hop BlastRadiusExtractor with FIX-AC1-BASE/HEAD and M1.1..M1.3 tests"
    deps: [task_1_core_package_ports_and_value_objects]
    blast_radius: "packages/core/src/diff/rename-policy.ts, packages/core/src/diff/semantic-differ.ts, packages/core/src/diff/blast-radius.ts, packages/core/src/diff/index.ts, packages/core/src/index.ts, tests/core/semantic-diff.test.ts"
    oracle: "pnpm exec vitest run tests/core/semantic-diff.test.ts"
    done_when: "FIX-AC1-BASE vs FIX-AC1-HEAD classifies auth=modified, payments=renamed(previousFqn=billing), worker=added, ledger/audit/reporting=unchanged, auth->payments=unchanged (zero remove+add churn), payments->worker=added; M1.1 tie-breaking (exact 1.0 > Jaccard > kind > lexical fqn), M1.2 self-loop single inclusion & 2-hop exclusion, M1.3 SourceRange preservation, and base..base zero-delta all pass"

  - id: task_3_two_way_drift_validator_and_specs
    description: "Implement browser-safe POSIX glob helper (picomatch/posix), Specification<DriftEvaluationContext> rules (CompilerDiagnosticsSpec, ForwardSourceAnchorSpec, ReverseCoverageSpec), DriftEvaluator, and DriftReport Value Object"
    deps: [task_1_core_package_ports_and_value_objects]
    blast_radius: "packages/core/package.json, packages/core/src/drift/glob.ts, packages/core/src/drift/specifications.ts, packages/core/src/drift/drift-report.ts, packages/core/src/drift/drift-evaluator.ts, packages/core/src/drift/index.ts, packages/core/src/index.ts, tests/core/drift-validator.test.ts"
    oracle: "pnpm exec vitest run tests/core/drift-validator.test.ts"
    done_when: "Forward DANGLING_SOURCE reports .c4 file+startLine; reverse UNMAPPED_FILE enforces ignoreGlobs precedence over coveredGlobs (M2.1); diagnostics sort deterministically by (file, line, code, message) regardless of treeFiles order (M2.3); DriftReport emits exact schemaVersion 1.0 JSON and exitCode() 0|1; 30-node/50-file pure evaluation completes well under 50ms with zero node:* imports"

  - id: task_4_diff_hunk_parser_and_review_session
    description: "Implement UnifiedDiffPatch/DiffHunk parser and ReviewSession Aggregate Root reducer (idle -> staging -> submitting -> published | submission_failed) with FIX-AC7-PATCH and M7.1, M7.2, M8.1..M8.3 tests"
    deps: [task_1_core_package_ports_and_value_objects]
    blast_radius: "packages/core/src/review/unified-diff-patch.ts, packages/core/src/review/review-session.ts, packages/core/src/review/index.ts, packages/core/src/index.ts, tests/core/review-partitioner.test.ts"
    oracle: "pnpm exec vitest run tests/core/review-partitioner.test.ts"
    done_when: "FIX-AC7-PATCH classifies draftA and draftB as inline (Inline Thread) and draftC as summary (Summary-Attached with [C4: c1.sys @ architecture/model.c4:2] and commit-pinned GitHub blob permalink); M7.1 off-by-one lines 9/17 classify as summary; M7.2 deleted line 11 classifies as inline LEFT; M8.1 multi-line startLine..line emits start_line/start_side; M8.2 422/401 retains drafts and 401 emits requiresCredentialClear=true; M8.3 summary-only payload is accepted; markPublished clears drafts"

  - id: task_5_guided_tour_and_breadcrumb_reducers
    description: "Implement GuidedTourSession Aggregate Root reducer (inactive -> paused <-> playing -> exited) and BreadcrumbStack Value Object with FIX-AC6-TOUR, M6.1 clamping, M6.2 input-focus guard, and AC-5 drill-down tests"
    deps: [task_1_core_package_ports_and_value_objects]
    blast_radius: "packages/core/src/tour/guided-tour-session.ts, packages/core/src/tour/breadcrumb-stack.ts, packages/core/src/tour/index.ts, packages/core/src/index.ts, tests/core/tour-and-navigation.test.ts"
    oracle: "pnpm exec vitest run tests/core/tour-and-navigation.test.ts"
    done_when: "GuidedTourSession advances/rewinds/plays/pauses/exits cleanly, clamps boundaries at 1/N and N/N without wraparound (M6.1), ignores ArrowRight/ArrowLeft/Space when isEditableTarget=true (M6.2), returns cameraDurationMs()===0 under prefersReducedMotion, produces ariaAnnouncement() and syncedC3TargetFqn(); BreadcrumbStack supports C1->C2->C3 push and popTo(0) cleanly"

  - id: task_6_architecture_boundaries_and_full_verify
    description: "Extend tests/architecture-boundaries.test.ts per approved Amendment A1 (packages/core purity + ports.ts <= 4 methods ISP check + M12.1/M12.2 mutant-killer tests) and pass full pnpm run verify"
    deps: [task_2_semantic_diff_rename_and_blast_radius, task_3_two_way_drift_validator_and_specs, task_4_diff_hunk_parser_and_review_session, task_5_guided_tour_and_breadcrumb_reducers]
    blast_radius: "tests/architecture-boundaries.test.ts, packages/core/src/index.ts"
    oracle: "pnpm run verify"
    done_when: "tests/architecture-boundaries.test.ts fails on any node:*, window/document/localStorage/sessionStorage, fetch, @likec4/*, @hpcc-js/*, or @contrapunctum/* import in packages/core/src/** (M12.2) AND fails on any exported interface in packages/core/src/ports.ts declaring > 4 methods (M12.1); pnpm run verify (biome check . && tsc --noEmit && vitest run) exits 0 with zero warnings"
```

---

## 2. Task Details (WHY -> WHAT -> Done when -> HOW)

- [ ] **`task_1_core_package_ports_and_value_objects`** · owner: `swe-agent` · deps: `[]`
  - **WHY:** Establishes the zero-I/O `@contrapunctum/core` package, locks the 4 consumer-owned SOLID ISP ports (`<= 4` methods each) for all 4 sibling domains, and prevents invalid FQNs, line ranges, or unnormalized paths from entering the domain (`AC-1`, `AC-12`).
  - **WHAT:**
    1. Create `packages/core/package.json` (`"name": "@contrapunctum/core"`, `"type": "module"`, `"exports": { ".": "./src/index.ts" }`, `"dependencies": { "picomatch": "^4.0.2" }`) and `packages/core/tsconfig.json` extending root `tsconfig.json`.
    2. Create `packages/core/src/errors.ts` (`DomainError` with typed `DomainErrorCode`) and `packages/core/src/ports.ts` declaring exact `RefFileSystem` (3 methods), `ModelCompiler` (2 methods), `GraphvizLayoutEngine` (2 methods), `ReviewPublisher` (2 methods), plus all locked DTO schemas from `05a-trd-ii.md` §4.1–4.2.
    3. Implement rich Value Objects (`Fqn`, `SourceRange`, `SourceAnchorSet`), rich Entities (`ArchElement`, `ArchRelation`), and the `ArchSnapshot` Aggregate Root under `packages/core/src/model/`.
    4. Write Red-Green unit tests in `tests/core/model-invariants.test.ts` validating rejection of invalid FQNs/ranges, POSIX normalization, Jaccard math, `ArchElement.semanticEquals`/`changedFields`, `ArchRelation.rewriteEndpoints`, and `ArchSnapshot` indexed lookups.
  - **Done when:** All unit tests in `tests/core/model-invariants.test.ts` and `pnpm run typecheck` pass with zero errors and zero `node:*`/DOM/`fetch` imports.
  - **HOW:** Follow [`05a-trd-ii.md`](./05a-trd-ii.md) §1.1, §2.2A, and §4. Run `pnpm install` only if `picomatch` needs workspace resolution (avoid touching unrelated lockfile packages; prefer `pnpm --filter @contrapunctum/core add picomatch` or check existing workspace install).
  - **Oracle:** `pnpm exec vitest run tests/core/model-invariants.test.ts && pnpm run typecheck`
  - **Blast radius:** `packages/core/package.json`, `packages/core/tsconfig.json`, `packages/core/src/errors.ts`, `packages/core/src/ports.ts`, `packages/core/src/model/*.ts`, `packages/core/src/index.ts`, `tests/core/model-invariants.test.ts`

- [ ] **`task_2_semantic_diff_rename_and_blast_radius`** · owner: `swe-agent` · deps: `[task_1_core_package_ports_and_value_objects]`
  - **WHY:** Solves the core product gap of layout-stable semantic PR diffs: eliminating false remove+add churn on component renames and isolating reviewer focus to changed elements + 1-hop blast-radius neighbors (`AC-1`, `US-1`, `US-2`).
  - **WHAT:**
    1. Implement `RenameScoringPolicy` interface and `SourceAnchorRenamePolicy` in `packages/core/src/diff/rename-policy.ts` enforcing deterministic tie-breaking (`exact 1.0` > `Jaccard` > `sameKind` > `headFqn ASC` > `baseFqn ASC`).
    2. Implement `SemanticDiffer` in `packages/core/src/diff/semantic-differ.ts` (Pass 1 Exact FQN, Pass 2 greedy 1:1 rename pairing, `base` relation endpoint rewrite, canonical relation diffing, `SourceRange` preservation).
    3. Implement `BlastRadiusExtractor` in `packages/core/src/diff/blast-radius.ts` (1-hop inbound/outbound neighbor closure, minimal enclosing parent closure, self-loop single inclusion, 2-hop exclusion, canonical FQN sort, zero-delta handling).
    4. Implement `tests/core/semantic-diff.test.ts` using exact `FIX-AC1-BASE` & `FIX-AC1-HEAD` payloads plus mutant killers `M1.1`, `M1.2`, `M1.3`, and `base..base` zero-delta.
  - **Done when:** `pnpm exec vitest run tests/core/semantic-diff.test.ts` passes 100% including all boundary & mutant-killing assertions.
  - **HOW:** Follow [`05a-trd-ii.md`](./05a-trd-ii.md) §1.2 (Invariants 1–2) and §2.2B, and cross-check every expected assertion against [`03c-test-fixtures.md`](../../03c-test-fixtures.md) §2 `AC-1`.
  - **Oracle:** `pnpm exec vitest run tests/core/semantic-diff.test.ts`
  - **Blast radius:** `packages/core/src/diff/*.ts`, `packages/core/src/index.ts`, `tests/core/semantic-diff.test.ts`

- [ ] **`task_3_two_way_drift_validator_and_specs`** · owner: `swe-agent` · deps: `[task_1_core_package_ports_and_value_objects]`
  - **WHY:** Powers the sub-200ms zero-LLM deterministic CI drift gate (`contrapunctum check --json`) detecting both dangling C3 source anchors and unmapped repository files (`AC-2`, `US-1`).
  - **WHAT:**
    1. Implement pure POSIX glob matching helper `packages/core/src/drift/glob.ts` using `picomatch/posix` (verify zero `node:*` imports; normalize `\` and leading `./`).
    2. Implement composable `Specification<DriftEvaluationContext>` rules in `packages/core/src/drift/specifications.ts`: `CompilerDiagnosticsSpec`, `ForwardSourceAnchorSpec` (`DANGLING_SOURCE`), and `ReverseCoverageSpec` (`UNMAPPED_FILE` with strict `ignoreGlobs` precedence).
    3. Implement `DriftReport` Value Object (`schemaVersion: '1.0'`, canonical `(file, line, code, message)` sort, `exitCode(): 0 | 1`) and `DriftEvaluator`.
    4. Implement `tests/core/drift-validator.test.ts` covering valid 30-node/50-file fixture (`< 50ms` pure check), `DANGLING_SOURCE`, `UNMAPPED_FILE`, `M2.1` `ignoreGlobs` precedence, `M2.3` reversed `treeFiles` deterministic sort, and compiler diagnostic passthrough.
  - **Done when:** `pnpm exec vitest run tests/core/drift-validator.test.ts` passes with exact `DriftReportJson` contract and zero `node:*` imports.
  - **HOW:** Follow [`05a-trd-ii.md`](./05a-trd-ii.md) §1.2 (Invariant 3) and §2.2C.
  - **Oracle:** `pnpm exec vitest run tests/core/drift-validator.test.ts`
  - **Blast radius:** `packages/core/package.json`, `packages/core/src/drift/*.ts`, `packages/core/src/index.ts`, `tests/core/drift-validator.test.ts`

- [ ] **`task_4_diff_hunk_parser_and_review_session`** · owner: `swe-agent` · deps: `[task_1_core_package_ports_and_value_objects]`
  - **WHY:** Prevents GitHub REST `422` batch review rejections by partitioning visual/code review drafts purely against parsed `@@ -a,b +c,d @@` hunks and governing transactional review submission state (`AC-7`, `AC-8`, `US-4`).
  - **WHAT:**
    1. Implement `UnifiedDiffPatch` and `DiffHunk` in `packages/core/src/review/unified-diff-patch.ts` supporting standard and single-line hunk headers, `RIGHT` (added+context) and `LEFT` (deleted+context) line sets, strict boundary rejection, and multi-line range validation.
    2. Implement `ReviewSession` Aggregate Root reducer in `packages/core/src/review/review-session.ts` matching the state diagram (`idle -> staging -> submitting -> published | submission_failed`) with `stageDraft`, `removeDraft`, `setVerdict`, `setSummaryHeader`, `partitionedDrafts`, `buildReviewPayload` (`commitId: headSha`, exact permalink format), `beginSubmission`, `markPublished` (clears drafts), and `markSubmissionFailed` (retains drafts; `requiresCredentialClear = (statusCode === 401)`).
    3. Write `tests/core/review-partitioner.test.ts` covering exact `FIX-AC7-PATCH`, `M7.1` off-by-one boundaries (`9`, `17`), `M7.2` deleted `LEFT` line `11`, `M8.1` multi-line range, `M8.2` `422`/`401` draft retention & credential clear signal, and `M8.3` summary-only review submission.
  - **Done when:** `pnpm exec vitest run tests/core/review-partitioner.test.ts` passes all fixtures and state-transition edge cases.
  - **HOW:** Follow [`05a-trd-ii.md`](./05a-trd-ii.md) §1.2 (Invariant 4), §1.3, and §2.2D, cross-checked against [`03c-test-fixtures.md`](../../03c-test-fixtures.md) §2 `AC-7` & `AC-8`.
  - **Oracle:** `pnpm exec vitest run tests/core/review-partitioner.test.ts`
  - **Blast radius:** `packages/core/src/review/*.ts`, `packages/core/src/index.ts`, `tests/core/review-partitioner.test.ts`

- [ ] **`task_5_guided_tour_and_breadcrumb_reducers`** · owner: `swe-agent` · deps: `[task_1_core_package_ports_and_value_objects]`
  - **WHY:** Keeps keyboard-driven Guided Presentation Tour navigation, boundary clamping, editable-input focus protection, accessibility announcements, and `C1 → C2 → C3` breadcrumb drill-down 100% pure and testable without DOM flakiness (`AC-5`, `AC-6`, `US-5`).
  - **WHAT:**
    1. Implement `GuidedTourSession` Aggregate Root reducer in `packages/core/src/tour/guided-tour-session.ts` (`inactive -> paused <-> playing -> exited`) with `start`, `next`, `prev`, `jumpTo`, `togglePlay`, `tick`, `exit`, `currentStep`, `progressLabel`, `ariaAnnouncement`, `cameraDurationMs`, and `syncedC3TargetFqn`.
    2. Implement `BreadcrumbStack` Value Object in `packages/core/src/tour/breadcrumb-stack.ts` (`root`, `push`, `pop`, `popTo`, `current`, `entries`, `depth`).
    3. Write `tests/core/tour-and-navigation.test.ts` covering `FIX-AC6-TOUR`, `M6.1` boundary clamping (`1/3` and `3/3`), `M6.2` editable focus guard (`<textarea>`/`<input>`), `prefersReducedMotion`, `tick()` auto-pause at final step, and `C1 -> C2 -> C3` breadcrumb push & `popTo(0)`.
  - **Done when:** `pnpm exec vitest run tests/core/tour-and-navigation.test.ts` passes 100%.
  - **HOW:** Follow [`05a-trd-ii.md`](./05a-trd-ii.md) §1.2 (Invariant 5), §1.3, and §2.2E.
  - **Oracle:** `pnpm exec vitest run tests/core/tour-and-navigation.test.ts`
  - **Blast radius:** `packages/core/src/tour/*.ts`, `packages/core/src/index.ts`, `tests/core/tour-and-navigation.test.ts`

- [ ] **`task_6_architecture_boundaries_and_full_verify`** · owner: `swe-agent` · deps: `[task_2_semantic_diff_rename_and_blast_radius, task_3_two_way_drift_validator_and_specs, task_4_diff_hunk_parser_and_review_session, task_5_guided_tour_and_breadcrumb_reducers]`
  - **WHY:** Mechanically enforces approved `04b-arch-amendment.md` Amendment A1 (`packages/core/src/**` purity + `packages/core/src/ports.ts` `<= 4` methods ISP ceiling) and validates zero regressions across lint, typecheck, and tests before Stage 5 Tech Lead code review (`AC-12`, `M12.1`, `M12.2`).
  - **WHAT:**
    1. Extend `tests/architecture-boundaries.test.ts` to recursively scan `packages/core/src/**/*.ts` (excluding `*.test.ts`) and assert zero imports/references to `node:*`, `window`, `document`, `localStorage`, `sessionStorage`, `fetch`, `@likec4/*`, `@hpcc-js/*`, or `@contrapunctum/*` (retaining existing `src/domain/` check).
    2. Add an automated TypeScript AST (using `typescript` compiler API already in root `devDependencies`) or strict interface-method counter in `tests/architecture-boundaries.test.ts` asserting every exported interface in `packages/core/src/ports.ts` declares `<= 4` methods, plus self-tests verifying the checker catches `M12.1` (5-method port) and `M12.2` (`node:fs` / `fetch` leak).
    3. Run `pnpm run verify` (`biome check . && tsc --noEmit && vitest run`) and confirm `git status` touches only `core-graph-drift` blast-radius files; record exact verification outputs in `docs/epics/c1-c3-studio/domains/core-graph-drift/06-software.md`.
  - **Done when:** `pnpm run verify` exits `0` with zero lint, type, or test failures, and `M12.1`/`M12.2` guardrails are verified.
  - **HOW:** Follow [`04b-arch-amendment.md`](../../04b-arch-amendment.md) Amendment A1 and [`03c-test-fixtures.md`](../../03c-test-fixtures.md) §2 `AC-12`. Note: `.github/workflows/pr-track-guard.yml` is owned by `cli-github-action` to keep domain blast radii disjoint.
  - **Oracle:** `pnpm run verify`
  - **Blast radius:** `tests/architecture-boundaries.test.ts`, `packages/core/src/index.ts`
