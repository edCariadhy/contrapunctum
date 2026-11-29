# Contributing (5-Minute Quickstart)

Thank you for contributing to **contrapunctum**! This repository uses a **tool-agnostic, GitHub-native workflow** — you can contribute via standard GitHub PRs or any local coding assistant without installing any proprietary daemon.

## 1. Choose Your Track Tier
| Track | When to Use | Blast-Radius Rules | Required Artifacts |
|---|---|---|---|
| **`track:fix`** | Small bugfix, docs, or single-module patch | `<= 3` files, `< 150` changed LOC, `0` `packages/core/src/**` or `ports.(go\|ts)` edits | `01-fix.yml` Issue + PR |
| **`track:epic`** | New feature, cross-domain change, or core domain/port update | Unbounded (requires Stage 1–3 maintainer gates) | `docs/epics/<slug>/` + Issue + PR |

## 2. Quickstart (< 5 Minutes)
1. Open the matching Issue Form (`01-fix.yml` or `01-intake.yml`).
2. Create a branch, make your change, and run the repository verification suite:
   ```sh
   pnpm run verify
   ```
3. Open a Pull Request using `.github/PULL_REQUEST_TEMPLATE.md` and check the matching track box.

## 3. Governance & Security Rules
- **Unidirectional Truth:** Git-tracked Markdown docs in `docs/epics/<slug>/` and GitHub PR reviews are authoritative.
- **Zero-Secret Untrusted CI:** CI runs on `pull_request` with `permissions: {}`, `persist-credentials: false`, SHA-pinned actions, and zero secrets.
- **Untrusted Fork Slash-Command Isolation:** Privileged `issue_comment` workflows must verify PR context, `author_association`, and live write/maintain/admin permission, pass untrusted payloads strictly via `env:`, and never run `pnpm install` or scripts from fork checkouts.
- **Airgap Hygiene:** Never commit credentials, API keys, or personal contact data.
