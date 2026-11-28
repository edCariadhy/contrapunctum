export interface WorkflowAuditViolation {
  readonly file: string;
  readonly rule: string;
  readonly message: string;
}

const SHA_PINNED_USES_RE = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)?@[0-9a-f]{40}$/;

export const WorkflowSecurityAuditor = {
  auditYaml(file: string, yamlText: string): readonly WorkflowAuditViolation[] {
    const violations: WorkflowAuditViolation[] = [];
    const lines = yamlText.split(/\r?\n/);

    // 1. Top-level permissions: {}
    if (!/^permissions:\s*\{\s*\}\s*$/m.test(yamlText)) {
      violations.push({
        file,
        rule: 'TOP_LEVEL_PERMISSIONS',
        message: 'Workflow must declare top-level "permissions: {}"',
      });
    }

    // 2. All uses: must be 40-char lowercase SHA pinned (M11.1)
    for (const line of lines) {
      const usesMatch = /^\s*(?:-\s*)?uses:\s*['"]?([^\s'"#]+)['"]?/.exec(line);
      if (usesMatch?.[1]) {
        const ref = usesMatch[1];
        if (!SHA_PINNED_USES_RE.test(ref)) {
          violations.push({
            file,
            rule: 'M11.1',
            message: `Action "${ref}" must be pinned to a 40-character lowercase SHA`,
          });
        }
      }
    }

    // 3. No secrets.* on pull_request workflows
    const hasPullRequestTrigger = /^\s*pull_request(?:_target)?\s*:/m.test(yamlText);
    if (hasPullRequestTrigger && /\$\{\{\s*secrets\./.test(yamlText)) {
      violations.push({
        file,
        rule: 'PULL_REQUEST_SECRETS',
        message: 'pull_request workflows must not reference secrets.*',
      });
    }

    // 4. actions/checkout must specify persist-credentials: false
    if (yamlText.includes('actions/checkout@') && !/persist-credentials:\s*false/.test(yamlText)) {
      violations.push({
        file,
        rule: 'PERSIST_CREDENTIALS',
        message: 'actions/checkout must set persist-credentials: false',
      });
    }

    // 5. No untrusted comment/PR interpolation inside run: blocks (M11.2)
    if (/\$\{\{\s*github\.event\.(comment\.body|issue\.title|pull_request\.title|head_ref)/.test(yamlText)) {
      // Check if it appears inside a run: step rather than env:
      let inRunBlock = false;
      let runIndent = 0;
      for (const line of lines) {
        const runMatch = /^(\s*)(?:-\s*)?run:\s*(.*)$/.exec(line);
        if (runMatch) {
          inRunBlock = true;
          runIndent = runMatch[1]?.length ?? 0;
          if (/\$\{\{\s*github\.event\.comment\.body/.test(runMatch[2] ?? '')) {
            violations.push({
              file,
              rule: 'M11.2',
              message: 'Untrusted github.event.comment.body interpolated directly in run:',
            });
          }
          continue;
        }
        if (inRunBlock) {
          const trimmed = line.trim();
          const indent = line.length - line.trimStart().length;
          if (trimmed.length > 0 && indent <= runIndent && !trimmed.startsWith('#')) {
            inRunBlock = false;
          } else if (/\$\{\{\s*github\.event\.comment\.body/.test(line)) {
            violations.push({
              file,
              rule: 'M11.2',
              message: 'Untrusted github.event.comment.body interpolated directly in run: block',
            });
          }
        }
      }
    }

    // 6. issue_comment workflows must not run pnpm install on fork code
    const isIssueComment = /^\s*issue_comment\s*:/m.test(yamlText);
    if (isIssueComment && /pnpm\s+install|npm\s+ci/.test(yamlText)) {
      violations.push({
        file,
        rule: 'FORK_INSTALL',
        message: 'issue_comment workflow must not run pnpm install or npm ci on untrusted fork checkouts',
      });
    }

    return violations;
  },
};
