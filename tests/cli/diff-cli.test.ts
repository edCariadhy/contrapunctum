import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NodeC4ModelCompiler, NodeSvgLayoutEngine } from '../../packages/cli/src/adapters/c4-runtime.js';
import { LocalGitFS } from '../../packages/cli/src/adapters/local-git-fs.js';
import { NodeLocalSpaServer } from '../../packages/cli/src/adapters/local-http-server.js';
import { NodeArtifactFileWriter, NodeConfigFileReader } from '../../packages/cli/src/adapters/node-io.js';
import { WorktreeSnapshotFS } from '../../packages/cli/src/adapters/worktree-fs.js';
import { CliApplication } from '../../packages/cli/src/domain/application.js';

function create30NodeGitRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'contrapunctum-ac3-'));
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, stdio: 'ignore' });

  mkdirSync(join(dir, 'architecture'), { recursive: true });
  const lines = ['sys = system "Sys" {', '  api = container "API" {'];
  lines.push('    gateway = component "Gateway" {}');
  lines.push('    cache = component "Cache" {}');
  for (let i = 1; i <= 26; i++) {
    lines.push(`    svc${i} = component "Service ${i}" {}`);
  }
  lines.push('  }', '}');
  const baseC4 = `${lines.join('\n')}\n`;
  writeFileSync(join(dir, 'architecture', 'model.c4'), baseC4);
  execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'base'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['tag', 'base'], { cwd: dir, stdio: 'ignore' });

  const headC4 = `${baseC4}\nsys.api.gateway -> sys.api.cache "reads"\n`;
  writeFileSync(join(dir, 'architecture', 'model.c4'), headC4);
  execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'head'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['tag', 'head'], { cwd: dir, stdio: 'ignore' });

  return dir;
}

async function runCli(cwd: string, argv: string[]) {
  let stdout = '';
  let stderr = '';
  const app = new CliApplication({
    output: {
      writeStdout: (c) => {
        stdout += c;
      },
      writeStderr: (c) => {
        stderr += c;
      },
    },
    configReader: new NodeConfigFileReader(cwd),
    artifactWriter: new NodeArtifactFileWriter(cwd),
    worktreeFs: new WorktreeSnapshotFS(cwd),
    gitFs: new LocalGitFS(cwd),
    compiler: new NodeC4ModelCompiler(),
    layoutEngine: new NodeSvgLayoutEngine(),
    spaServer: new NodeLocalSpaServer(join(cwd, 'dist')),
  });
  const code = await app.run(argv);
  return { exitCode: code.toNumeric(), stdout, stderr };
}

describe('AC-3: Headless WASM/CLI Diff SVG Export', () => {
  const dirs: string[] = [];

  afterEach(() => {
    while (dirs.length > 0) {
      const d = dirs.pop();
      if (d) rmSync(d, { recursive: true, force: true });
    }
  });

  it('emits byte-identical delta SVG in <300ms with json0 bundle and handles base..base (M3.3)', async () => {
    const repo = create30NodeGitRepo();
    dirs.push(repo);
    const bundlePath = join(repo, 'bundle.json');

    const t0 = performance.now();
    const res1 = await runCli(repo, ['diff', 'base..head', '--format', 'svg', '--layout-bundle', bundlePath]);
    const elapsedMs = performance.now() - t0;

    expect(res1.exitCode).toBe(0);
    expect(elapsedMs).toBeLessThan(300);
    expect(res1.stdout).toContain('<svg');
    expect(res1.stdout).toContain('sys.api.gateway');
    expect(res1.stdout).toContain('sys.api.cache');
    expect(res1.stdout).toContain('+ reads');
    expect(res1.stdout).toContain('#047857');
    expect(res1.stdout).toContain('#ecfdf5');
    expect(res1.stdout).not.toContain('→');
    expect(res1.stdout).not.toContain('sys.api.svc20');

    const res2 = await runCli(repo, ['diff', 'base..head', '--format', 'svg']);
    const sha1 = createHash('sha256').update(res1.stdout).digest('hex');
    const sha2 = createHash('sha256').update(res2.stdout).digest('hex');
    expect(sha1).toBe(sha2);

    const bundle = JSON.parse(readFileSync(bundlePath, 'utf8'));
    expect(bundle.schemaVersion).toBe('1.0');
    expect(bundle.views.delta.objects.length).toBeGreaterThan(0);

    // M3.3: base..base zero-delta
    const zero = await runCli(repo, ['diff', 'base..base', '--format', 'svg']);
    expect(zero.exitCode).toBe(0);
    expect(zero.stdout).toContain('<svg');
  });
});
