# contrapunctum

Git-native **C4 (`C1 → C3`) Architecture Presentation & Pull Request Review Studio** built on [LikeC4](https://github.com/likec4/likec4) and WebAssembly Graphviz.

## Overview

- **Dynamic Git-Ref & PR Drill-Down (`C1 → C3`):** Inspect system context, containers, bounded components, and step-by-step `dynamic view` call sequences across any Git commit, tag, branch, or Pull Request (`base..head`).
- **Guided Presentation Tours:** Step through architecture narratives (`←` / `→`) across C1–C3 and sequence flows with camera spotlighting and C3 source drawers.
- **Native GitHub PR Reviews:** Pin review notes onto C1–C3 elements, relationships, walkthrough steps, or linked C3 diff hunks and submit a native GitHub Pull Request Review (`ReviewThread`s anchored to exact `.c4` and source lines).
- **Deterministic Drift Guardrails:** Fast, zero-LLM `check`, `diff`, `impact`, and headless WASM SVG rendering for CI and GitHub Actions.

## Development

```sh
pnpm install
pnpm run verify
```
