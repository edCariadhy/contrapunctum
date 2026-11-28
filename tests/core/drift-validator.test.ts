import { describe, expect, it } from 'vitest';
import { ArchSnapshot, DriftEvaluator } from '../../packages/core/src/index.js';

function build30NodeFixture(): { snapshot: ArchSnapshot; treeFiles: string[] } {
  const elements = [
    {
      fqn: 'c1.sys',
      kind: 'system',
      title: 'Sys',
      parentFqn: null,
      tags: [],
      metadata: {},
      sourceRange: { file: 'architecture/model.c4', startLine: 1, endLine: 100 },
    },
    {
      fqn: 'c1.sys.c2.api',
      kind: 'container',
      title: 'API',
      parentFqn: 'c1.sys',
      tags: [],
      metadata: {},
      sourceRange: { file: 'architecture/model.c4', startLine: 2, endLine: 95 },
    },
  ];
  const treeFiles: string[] = [];
  for (let i = 1; i <= 28; i += 1) {
    const file = `src/mod${i}/index.ts`;
    treeFiles.push(file);
    elements.push({
      fqn: `c1.sys.c2.api.c3.mod${i}`,
      kind: 'component',
      title: `Mod ${i}`,
      parentFqn: 'c1.sys.c2.api',
      tags: [],
      metadata: { source: [file] },
      sourceRange: { file: 'architecture/model.c4', startLine: i + 2, endLine: i + 2 },
    });
  }
  for (let i = 1; i <= 22; i += 1) {
    treeFiles.push(`src/mod${i}/index.test.ts`);
  }
  return {
    snapshot: ArchSnapshot.create({ ref: 'HEAD', elements, relations: [] }),
    treeFiles,
  };
}

describe('AC-2 DriftEvaluator & Two-Way C3 Drift Specs', () => {
  const evaluator = new DriftEvaluator();
  const baseConfig = {
    coveredGlobs: ['src/**/*.ts'],
    ignoreGlobs: ['**/*.test.ts', 'src/generated/**'],
  };

  it('passes valid 30-node / 50-file fixture under 50ms with schemaVersion 1.0 JSON', () => {
    const { snapshot, treeFiles } = build30NodeFixture();
    const start = performance.now();
    const report = evaluator.evaluate({
      ref: 'HEAD',
      snapshot,
      treeFiles,
      compileDiagnostics: [],
      config: baseConfig,
    });
    const elapsed = performance.now() - start;

    expect(elapsed).toBeLessThan(50);
    expect(report.exitCode()).toBe(0);
    expect(report.toJSON()).toEqual({
      schemaVersion: '1.0',
      ok: true,
      ref: 'HEAD',
      counts: { errors: 0, warnings: 0 },
      diagnostics: [],
    });
  });

  it('reports forward DANGLING_SOURCE anchored at .c4 file and startLine', () => {
    const { snapshot, treeFiles } = build30NodeFixture();
    const withoutMod5 = treeFiles.filter((f) => f !== 'src/mod5/index.ts');
    const report = evaluator.evaluate({
      ref: 'HEAD',
      snapshot,
      treeFiles: withoutMod5,
      compileDiagnostics: [],
      config: baseConfig,
    });

    expect(report.exitCode()).toBe(1);
    expect(report.ok).toBe(false);
    expect(report.diagnostics).toEqual([
      expect.objectContaining({
        code: 'DANGLING_SOURCE',
        severity: 'error',
        file: 'architecture/model.c4',
        line: 7,
        fqn: 'c1.sys.c2.api.c3.mod5',
      }),
    ]);
  });

  it('reports reverse UNMAPPED_FILE and enforces M2.1 ignoreGlobs precedence', () => {
    const { snapshot, treeFiles } = build30NodeFixture();
    const withIgnored = [...treeFiles, 'src/generated/client.ts', 'src/billing/index.test.ts'];
    const okReport = evaluator.evaluate({
      ref: 'HEAD',
      snapshot,
      treeFiles: withIgnored,
      compileDiagnostics: [],
      config: baseConfig,
    });
    expect(okReport.exitCode()).toBe(0);
    expect(okReport.diagnostics).toEqual([]);

    const withOrphan = [...withIgnored, 'src/orphan/handler.ts'];
    const failReport = evaluator.evaluate({
      ref: 'HEAD',
      snapshot,
      treeFiles: withOrphan,
      compileDiagnostics: [],
      config: baseConfig,
    });
    expect(failReport.exitCode()).toBe(1);
    expect(failReport.diagnostics).toEqual([
      expect.objectContaining({
        code: 'UNMAPPED_FILE',
        severity: 'error',
        file: 'src/orphan/handler.ts',
        line: 1,
      }),
    ]);
  });

  it('M2.3 sorts diagnostics deterministically by (file, line, code, message) regardless of treeFiles order', () => {
    const { snapshot, treeFiles } = build30NodeFixture();
    const modifiedFiles = [...treeFiles.filter((f) => f !== 'src/mod5/index.ts'), 'src/z.ts', 'src/a.ts'];
    const reportA = evaluator.evaluate({
      ref: 'HEAD',
      snapshot,
      treeFiles: modifiedFiles,
      compileDiagnostics: [
        { code: 'SYNTAX_ERROR', severity: 'error', file: 'architecture/model.c4', line: 2, message: 'Bad token' },
      ],
      config: baseConfig,
    });
    const reportB = evaluator.evaluate({
      ref: 'HEAD',
      snapshot,
      treeFiles: [...modifiedFiles].reverse(),
      compileDiagnostics: [
        { code: 'SYNTAX_ERROR', severity: 'error', file: 'architecture/model.c4', line: 2, message: 'Bad token' },
      ],
      config: baseConfig,
    });

    expect(reportA.toJSON()).toEqual(reportB.toJSON());
    expect(reportA.diagnostics.map((d) => `${d.file}:${d.line}:${d.code}`)).toEqual([
      'architecture/model.c4:2:SYNTAX_ERROR',
      'architecture/model.c4:7:DANGLING_SOURCE',
      'src/a.ts:1:UNMAPPED_FILE',
      'src/z.ts:1:UNMAPPED_FILE',
    ]);
  });
});
