# AGENTS.md — contrapunctum Engineering Rules

> Harness-agnostic engineering guidelines for human contributors and any AI coding assistant.

## Core Architecture Rules

1. **First-Principles Domain Modeling:** Model entities, value objects, invariants, and pure state transitions before choosing frameworks or adapters.
2. **Essential vs. Accidental Complexity:** Keep pure domain packages isolated from filesystem, subprocess, network, and persistence adapters (`packages/core/src/**` and `packages/cli/src/domain/**` import only standard value/string/error primitives — zero `node:*`, browser globals, `fetch`, `@likec4/*`, or `@hpcc-js/*`).
3. **SOLID Interfaces:** Keep consumer-owned interfaces small (`<= 4` methods per interface) and owned by the domain/consumer package (`packages/core/src/ports.ts`, `packages/cli/src/domain/ports.ts`).
4. **TDD & Repro-First Fixes:** Write a failing test or reproduction case before implementing the fix or feature.
5. **Track Sizing:**
   - Small fixes (`<= 3` files, `< 150` LOC, zero `packages/core/src/**` or `ports.(go|ts)` edits): use `track:fix` PR.
   - Larger features or architectural changes: author clean design docs under `docs/epics/<slug>/` and label PR `track:epic`.
6. **Verification Before PR:** Run the repository test and lint commands (`pnpm run verify`, which executes `biome check . && tsc --noEmit && vitest run`) before requesting review.
7. **Browser WASM CSP & PAT Hygiene:** Any static web bundle (`packages/viewer`) MUST ship a strict CSP (`default-src 'self'`, `script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self' https://api.github.com`, `object-src 'none'`, `frame-ancestors 'none'`). Client-side GitHub PATs MUST stay in volatile JS memory by default (opt-in `sessionStorage` only, never `localStorage`, URL, or `console.*`) and clear immediately on logout or HTTP `401`. Untrusted `.c4` Markdown MUST pass through `DOMPurify`, and SVGs MUST strip `<script>`, `<foreignObject>`, `on*`, and `javascript:` URIs.
8. **Untrusted Fork Slash-Command Isolation:** Keep untrusted PR checks on `pull_request` with top-level `permissions: {}`, job `contents: read`, `persist-credentials: false`, 40-char SHA-pinned `uses:`, and zero secrets. Privileged `issue_comment` slash-command workflows MUST ignore non-PR issues (`github.event.issue.pull_request != null`), verify BOTH `author_association` (`OWNER`, `MEMBER`, `COLLABORATOR`) AND live repository permission (`admin`, `maintain`, `write`), pass untrusted event strings strictly via `env:` variables (zero `${{ ... }}` in `run:`), and read fork `.c4`/config files strictly as inert blobs without checkout execution or `pnpm install` on fork code.
