# 04b. Architecture Standard Amendment Request (`c1-c3-studio` · `contrapunctum` v0.1)

> **Stage 3C (`4_Arch_UX_QA`) · Owner:** `software-principal`  
> **Companion TRD I:** [`04a-trd-i-c4.md`](./04a-trd-i-c4.md)  
> **Target Governance Files:** [`AGENTS.md`](../../../AGENTS.md), [`CONTRIBUTING.md`](../../../CONTRIBUTING.md), [`tests/architecture-boundaries.test.ts`](../../../tests/architecture-boundaries.test.ts), [`.github/workflows/pr-track-guard.yml`](../../../.github/workflows/pr-track-guard.yml)  
> **Gate:** Requires explicit `human` sign-off (`approved_by: human`) before Stage 4 domain fan-out (`domains/*/05a-trd-ii.md`).

---

## 1. Executive Summary

`contrapunctum` was initialized with a Go/single-package governance scaffold (`internal/domain/`, `ports.go`, `src/domain/`, `go vet ./...`, `go test ./...`), while the approved product architecture ([`01-destination-document.md`](./01-destination-document.md), [`02b-epic-prd.md`](./02b-epic-prd.md), [`04a-trd-i-c4.md`](./04a-trd-i-c4.md)) is a **TypeScript `>= 5.7` `pnpm` workspace monorepo** (`packages/*`, `pnpm run verify`) targeting both Node.js `>= 22` and a zero-backend Browser WASM SPA.

Per Stage 3C governance rules, we MUST NOT silently ignore or bypass existing standards. This amendment preserves 100% of the **first-principles intent** of `AGENTS.md` while formally updating the concrete paths, automated guardrails, and client-side/CI security invariants for `contrapunctum`.

---

## 2. Proposed Amendments & First-Principles Justification

### Amendment A1 — Canonicalize Pure Domain & ISP Port Boundaries to `packages/core/src/**`

- **Current Standard:**
  - `AGENTS.md` Rule 2: `internal/domain/` imports only standard value/string/error primitives.
  - `AGENTS.md` Rule 5 & `CONTRIBUTING.md` §1: `track:fix` forbids edits to `internal/domain/` or `ports.go`; `CONTRIBUTING.md` §2 lists `go vet ./...` and `go test ./...`.
  - `tests/architecture-boundaries.test.ts`: Scans only `src/domain/` for `node:fs`, `node:child_process`, and `../adapters/`.
  - `.github/workflows/pr-track-guard.yml` line 41: Regex `(^|/)internal/domain/|(^|/)ports\.go$`.
- **Proposed Standard:**
  1. **Pure Domain Root:** Canonicalize pure domain isolation to `packages/core/src/**` (retaining `src/domain/` checks if present) with **zero** imports of `node:*`, browser globals (`window`, `document`, `localStorage`, `sessionStorage`), `fetch`, `@likec4/*`, `@hpcc-js/*`, or sibling `@contrapunctum/*` packages.
  2. **Consumer-Owned ISP Ports (`<= 4` methods):** Canonicalize port definitions to `packages/core/src/ports.ts` and enforce via automated test in `tests/architecture-boundaries.test.ts` that every exported interface in `packages/core/src/ports.ts` declares `<= 4` methods (`AC-12`).
  3. **PR Blast-Radius Guard & Verification Command:** Update `.github/workflows/pr-track-guard.yml` line 41 to match `(^|/)packages/core/src/|(^|/)internal/domain/|(^|/)ports\.(go|ts)$`, and update `AGENTS.md` / `CONTRIBUTING.md` to list `pnpm run verify` (`biome check . && tsc --noEmit && vitest run`) as the canonical verification command.
- **First-Principles Justification:**
  - Essential complexity in `contrapunctum` (semantic graph diffing, rename matching, 1-hop blast-radius extraction, two-way C3 drift checking, diff-hunk review partitioning) MUST execute identically in Node 22 CLI/CI and in a Browser Module Web Worker. Allowing `node:*`, DOM, or `fetch` imports inside `packages/core/src/**` breaks dual-runtime portability and turns unit tests into flaky I/O integration tests.
  - Leaving `pr-track-guard.yml` matching only `ports.go` would silently defeat the `track:fix` blast-radius guardrail for every TypeScript PR touching `packages/core/src/ports.ts`.

---

### Amendment A2 — Codify Zero-Backend Browser WASM CSP & Credential Hygiene Standard

- **Current Standard:**
  - `CONTRIBUTING.md` §3 states *"Airgap Hygiene: Never commit credentials, API keys, or personal contact data"*, but `AGENTS.md` has no browser-side CSP, WASM execution, PAT storage, or untrusted `.c4`/SVG sanitization standard.
- **Proposed Standard (Add Rule 7 to `AGENTS.md`):**
  1. **Strict CSP:** Any static web bundle (`packages/viewer`) MUST ship a Content Security Policy containing `default-src 'self'`, `script-src 'self' 'wasm-unsafe-eval'` (never `'unsafe-eval'` or `'unsafe-inline'`), `connect-src 'self' https://api.github.com`, `object-src 'none'`, and `frame-ancestors 'none'`.
  2. **Volatile-First PAT Hygiene:** Client-side GitHub PATs MUST reside in volatile JS memory by default, persist to `sessionStorage` ONLY on explicit user opt-in, NEVER touch `localStorage`, URL query/hash, or `console.*`/telemetry, and clear immediately on logout or HTTP `401`.
  3. **Untrusted Model & SVG Sanitization:** All `.c4` Markdown/notes rendered into DOM MUST pass through `DOMPurify`, and all emitted/rendered SVGs MUST strip `<script>`, `<foreignObject>`, `on*` event attributes, and `javascript:` (including entity/control-char obfuscated) URIs.
- **First-Principles Justification:**
  - Eliminating a hosted backend removes server infrastructure and OAuth secret exposure, but places the user's Fine-Grained PAT inside the browser origin. Without mandatory CSP + zero-`localStorage` + XSS/SVG sanitization as a repository invariant, a single malicious `.c4` description in a public PR could exfiltrate a reviewer's PAT.

---

### Amendment A3 — Codify Untrusted Fork PR Slash-Command Isolation Standard

- **Current Standard:**
  - `CONTRIBUTING.md` §3 states *"Zero-Secret Untrusted CI: CI runs on `pull_request` with `permissions: {}`, `persist-credentials: false`, SHA-pinned actions, and zero secrets."*
  - It does not yet codify the security contract for privileged `issue_comment` slash commands (`/c4 diff`, `/c4 impact`) requested in `US-6` / `AC-11`.
- **Proposed Standard (Add Rule 8 to `AGENTS.md`):**
  1. Keep all untrusted PR checks strictly on `pull_request` with top-level `permissions: {}`, job `contents: read`, `persist-credentials: false`, 40-char SHA-pinned actions, and zero secrets.
  2. Privileged PR comment workflows (`issue_comment`) MUST:
     - Ignore non-PR issues (`github.event.issue.pull_request != null`).
     - Enforce BOTH `author_association` in `{OWNER, MEMBER, COLLABORATOR}` AND a live repository permission check in `{admin, maintain, write}` before performing any side effect.
     - Pass untrusted event strings (`github.event.comment.body`, branch names, PR titles) exclusively via `env:` variables (zero `${{ ... }}` interpolation inside `run:` shell scripts).
     - NEVER run `pnpm install`, `npm ci`, or execute any script from an untrusted fork checkout; read fork `.c4` and config files strictly as inert data using a trusted pinned `contrapunctum` release binary/bundle.
- **First-Principles Justification:**
  - GitHub's `issue_comment` event executes in the base repository's privileged context (with access to `GITHUB_TOKEN` write scopes). Treating fork repository contents and comment bodies as untrusted inert data prevents pwn-request and shell-injection supply-chain attacks while enabling safe `/c4 diff` and `/c4 impact` PR ergonomics.

---

## 3. Impact, Risk & Rollback Assessment

| Dimension | Assessment |
|---|---|
| **Blast Radius** | Governance docs (`AGENTS.md`, `CONTRIBUTING.md`), 1 Vitest boundary suite (`tests/architecture-boundaries.test.ts`), and 1 CI workflow regex (`.github/workflows/pr-track-guard.yml`). Zero production code breakage (repository currently has no `src/` or `packages/` code yet). |
| **Security Posture** | Strictly stronger: closes silent TypeScript `track:fix` guardrail bypasses, enforces `<= 4`-method ISP mechanically, and codifies browser WASM/PAT/XSS and fork-PR defenses before Stage 5 implementation begins. |
| **Verification Plan** | Enforced mechanically by `tests/architecture-boundaries.test.ts` (`AC-12`), `tests/viewer/security-hygiene.test.ts` (`AC-10`), `tests/cli/github-actions-security.test.ts` (`AC-11`), and `pnpm run verify`. |
| **Rollback Strategy** | All amendments are versioned in Git; rejecting or revising any item blocks Stage 4 fan-out cleanly with zero runtime migration debt. |

---

## 4. Human Gate Sign-Off

- [x] First-principles justification documented for all three amendments (`A1`, `A2`, `A3`)
- [x] Automated verification mapped to `03c-test-fixtures.md` (`AC-10`, `AC-11`, `AC-12`)
- [ ] Operator approved (`approved_by: human`) to amend `AGENTS.md`, `CONTRIBUTING.md`, `tests/architecture-boundaries.test.ts`, and `.github/workflows/pr-track-guard.yml` during Stage 5 implementation
