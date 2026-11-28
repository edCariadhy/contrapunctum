import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NodeC4ModelCompiler, NodeSvgLayoutEngine } from '../../packages/cli/src/adapters/c4-runtime.js';
import { LocalGitFS } from '../../packages/cli/src/adapters/local-git-fs.js';
import { NodeLocalSpaServer } from '../../packages/cli/src/adapters/local-http-server.js';
import { NodeArtifactFileWriter, NodeConfigFileReader } from '../../packages/cli/src/adapters/node-io.js';
import { WorktreeSnapshotFS } from '../../packages/cli/src/adapters/worktree-fs.js';
import { createCliApplication } from '../../packages/cli/src/composition-root.js';
import { CliApplication } from '../../packages/cli/src/domain/application.js';
import type { CliOutputWriter } from '../../packages/cli/src/domain/ports.js';

function createTemp30NodeRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'contrapunctum-ac2-'));
  mkdirSync(join(dir, 'architecture'), { recursive: true });
  writeFileSync(
    join(dir, 'contrapunctum.config.json'),
    JSON.stringify({
      coveredGlobs: ['src/**/*.ts'],
      ignoreGlobs: ['**/*.test.ts', 'src/generated/**'],
    }),
  );

  const c4Lines: string[] = ['sys = system "Sys" {', '  api = container "API" {'];
  for (let i = 1; i <= 28; i++) {
    const slug = i === 1 ? 'billing' : `mod${String(i).padStart(2, '0')}`;
    const srcRel = `src/${slug}/index.ts`;
    mkdirSync(join(dir, 'src', slug), { recursive: true });
    writeFileSync(join(dir, srcRel), `export const id_${i} = ${i};\n`);
    c4Lines.push(`    ${slug} = component "${slug}" {`);
    c4Lines.push(`      source "${srcRel}"`);
    c4Lines.push('    }');
  }
  c4Lines.push('  }', '}');
  writeFileSync(join(dir, 'architecture', 'model.c4'), `${c4Lines.join('\n')}\n`);

  // Add extra non-covered / ignored files to reach ~50 files
  mkdirSync(join(dir, 'docs'), { recursive: true });
  for (let i = 1; i <= 20; i++) {
    writeFileSync(join(dir, 'docs', `note-${i}.md`), `# Note ${i}\n`);
  }
  return dir;
}

function runInProcess(cwd: string, argv: string[]) {
  let stdout = '';
  let stderr = '';
  const output: CliOutputWriter = {
    writeStdout: (c) => {
      stdout += c;
    },
    writeStderr: (c) => {
      stderr += c;
    },
  };
  const app = new CliApplication({
    output,
    configReader: new NodeConfigFileReader(cwd),
    artifactWriter: new NodeArtifactFileWriter(cwd),
    worktreeFs: new WorktreeSnapshotFS(cwd),
    gitFs: new LocalGitFS(cwd),
    compiler: new NodeC4ModelCompiler(),
    layoutEngine: new NodeSvgLayoutEngine(),
    spaServer: new NodeLocalSpaServer(join(cwd, 'dist')),
  });
  return app.run(argv).then((code) => ({ exitCode: code.toNumeric(), stdout, stderr }));
}

describe('AC-2: Deterministic Two-Way Drift Gate (FIX-AC2-REPO)', () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length > 0) {
      const d = dirs.pop();
      if (d) rmSync(d, { recursive: true, force: true });
    }
  });

  it('passes valid 30-node / 50-file repo in <200ms with canonical stdout JSON', async () => {
    const repo = createTemp30NodeRepo();
    dirs.push(repo);

    const t0 = performance.now();
    const res = await runInProcess(repo, ['check', '--json']);
    const elapsedMs = performance.now() - t0;

    expect(res.exitCode).toBe(0);
    expect(elapsedMs).toBeLessThan(200);
    expect(res.stderr).toBe('');
    expect(JSON.parse(res.stdout)).toEqual({
      schemaVersion: '1.0',
      ok: true,
      ref: 'HEAD',
      counts: { errors: 0, warnings: 0 },
      diagnostics: [],
    });
  });

  it('detects DANGLING_SOURCE and UNMAPPED_FILE with deterministic (file, line, code) sort (M2.3)', async () => {
    const repo = createTemp30NodeRepo();
    dirs.push(repo);

    unlinkSync(join(repo, 'src', 'billing', 'index.ts'));
    mkdirSync(join(repo, 'src', 'orphan'), { recursive: true });
    writeFileSync(join(repo, 'src', 'orphan', 'handler.ts'), 'export const orphan = true;\n');
    writeFileSync(join(repo, 'src', 'z.ts'), 'export const z = true;\n');

    const res = await runInProcess(repo, ['check', '--json']);
    expect(res.exitCode).toBe(1);
    const parsed = JSON.parse(res.stdout);
    expect(parsed.ok).toBe(false);
    expect(parsed.counts.errors).toBe(3);
    expect(parsed.diagnostics.map((d: { code: string; file: string }) => `${d.code}:${d.file}`)).toEqual([
      'DANGLING_SOURCE:architecture/model.c4',
      'UNMAPPED_FILE:src/orphan/handler.ts',
      'UNMAPPED_FILE:src/z.ts',
    ]);
  });

  it('respects ignoreGlobs precedence (M2.1) and separates exit 1 vs 2 (M2.2)', async () => {
    const repo = createTemp30NodeRepo();
    dirs.push(repo);

    mkdirSync(join(repo, 'src', 'generated'), { recursive: true });
    writeFileSync(join(repo, 'src', 'generated', 'client.ts'), 'export const gen = 1;\n');
    writeFileSync(join(repo, 'src', 'billing', 'index.test.ts'), 'export const t = 1;\n');

    const okRes = await runInProcess(repo, ['check', '--json']);
    expect(okRes.exitCode).toBe(0);

    // M2.2: invalid flag -> exit 2
    const badFlag = await runInProcess(repo, ['check', '--invalid-flag']);
    expect(badFlag.exitCode).toBe(2);

    // M2.2: missing ref -> exit 2
    execFileSync('git', ['init'], { cwd: repo, stdio: 'ignore' });
    const badRef = await runInProcess(repo, ['check', '--json', '--ref', 'does-not-exist']);
    expect(badRef.exitCode).toBe(2);

    // M2.2: invalid .c4 syntax -> exit 1
    writeFileSync(join(repo, 'architecture', 'model.c4'), 'SYNTAX_ERROR\n');
    const badSyntax = await runInProcess(repo, ['check', '--json']);
    expect(badSyntax.exitCode).toBe(1);
    expect(createCliApplication(repo)).toBeDefined();
  });
});
