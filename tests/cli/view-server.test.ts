import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

function createTempGitRepoWithDirtyFile(): string {
  const dir = mkdtempSync(join(tmpdir(), 'contrapunctum-ac12-'));
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, stdio: 'ignore' });

  mkdirSync(join(dir, 'architecture'), { recursive: true });
  writeFileSync(join(dir, 'architecture', 'model.c4'), 'sys = system "Sys" {}\n');
  execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });

  writeFileSync(join(dir, 'architecture', 'model.c4'), 'sys = system "Sys v2" {}\n');
  execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'second'], { cwd: dir, stdio: 'ignore' });

  writeFileSync(join(dir, 'UNCOMMITTED.tmp'), 'dirty-untracked-content\n');
  return dir;
}

describe('AC-12: Local Offline Preview Server (FIX-AC12-GIT)', () => {
  const dirs: string[] = [];
  const binPath = resolve('packages/cli/dist/bin.js');

  beforeAll(() => {
    if (!existsSync(binPath)) {
      execFileSync('pnpm', ['--filter', '@contrapunctum/cli', 'run', 'build'], {
        cwd: process.cwd(),
        stdio: 'pipe',
      });
    }
  }, 30_000);

  afterEach(() => {
    while (dirs.length > 0) {
      const d = dirs.pop();
      if (d) rmSync(d, { recursive: true, force: true });
    }
  });

  it('serves 127.0.0.1 with strict CSP, rejects path traversal, preserves dirty UNCOMMITTED.tmp, and exits 0 on SIGTERM', async () => {
    const repo = createTempGitRepoWithDirtyFile();
    dirs.push(repo);

    const child = spawn(process.execPath, [binPath, 'view', 'main..HEAD', '--port', '0', '--no-open'], {
      cwd: repo,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    child.stdout.on('data', (d) => {
      stdout += String(d);
    });

    const serverUrl = await new Promise<string>((resolveUrl, rejectUrl) => {
      let buf = '';
      const timer = setTimeout(
        () => rejectUrl(new Error(`Timed out waiting for server_listening. stderr=${buf}`)),
        5000,
      );
      child.stderr.on('data', (chunk) => {
        buf += String(chunk);
        for (const line of buf.split(/\r?\n/)) {
          if (!line.trim()) continue;
          try {
            const parsed = JSON.parse(line) as { event?: string; url?: string };
            if (parsed.event === 'server_listening' && parsed.url) {
              clearTimeout(timer);
              resolveUrl(parsed.url);
              return;
            }
          } catch {
            // ignore non-JSON lines
          }
        }
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        rejectUrl(new Error(`CLI exited prematurely with code ${String(code)}; stderr=${buf}`));
      });
    });

    expect(serverUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);

    const htmlRes = await fetch(serverUrl);
    expect(htmlRes.status).toBe(200);
    const csp = htmlRes.headers.get('content-security-policy') ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(csp).toContain("object-src 'none'");

    const metaRes = await fetch(`${serverUrl}/api/local/meta`);
    expect(metaRes.status).toBe(200);
    const meta = (await metaRes.json()) as { mode: string };
    expect(meta.mode).toBe('offline-local-git');

    const traversalRes = await fetch(`${serverUrl}/api/local/file?ref=HEAD&path=../../etc/passwd`);
    expect(traversalRes.status).toBe(400);

    const fileRes = await fetch(`${serverUrl}/api/local/file?ref=HEAD&path=architecture/model.c4`);
    expect(fileRes.status).toBe(200);
    expect(await fileRes.text()).toContain('Sys v2');

    // Verify zero working-tree mutation
    expect(readFileSync(join(repo, 'UNCOMMITTED.tmp'), 'utf8')).toBe('dirty-untracked-content\n');
    const gitStatus = execFileSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' });
    expect(gitStatus.trim()).toBe('?? UNCOMMITTED.tmp');
    expect(stdout).toBe('');

    const exitPromise = new Promise<number | null>((resolveExit) => {
      child.once('exit', (code) => resolveExit(code));
    });
    child.kill('SIGTERM');
    const exitCode = await exitPromise;
    expect(exitCode).toBe(0);
  });
});
