# AGENTS.md — contrapunctum Engineering Rules

> Harness-agnostic engineering guidelines for human contributors and any AI coding assistant.

## Core Architecture Rules

1. **First-Principles Domain Modeling:** Model entities, value objects, invariants, and pure state transitions before choosing frameworks or adapters.
2. **Essential vs. Accidental Complexity:** Keep pure domain packages isolated from filesystem, subprocess, network, and persistence adapters (`internal/domain/` imports only standard value/string/error primitives).
3. **SOLID Interfaces:** Keep consumer-owned interfaces small (`<= 4` methods per interface) and owned by the domain/consumer package.
4. **TDD & Repro-First Fixes:** Write a failing test or reproduction case before implementing the fix or feature.
5. **Track Sizing:**
   - Small fixes (`<= 3` files, `< 150` LOC, zero core domain/`ports.go` edits): use `track:fix` PR.
   - Larger features or architectural changes: author clean design docs under `docs/epics/<slug>/` and label PR `track:epic`.
6. **Verification Before PR:** Run the repository test and lint commands (`go vet ./...`, `go test ./...`, or `npm/pnpm test`) before requesting review.
