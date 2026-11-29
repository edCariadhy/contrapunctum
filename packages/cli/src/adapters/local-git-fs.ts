import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { FileEntry, RefFileSystem, ResolvedRef } from '../domain/contracts.js';
import { matchesAnyGlob } from '../domain/graph-ops.js';

const execFileAsync = promisify(execFile);

export class LocalGitFS implements RefFileSystem {
  constructor(private readonly repoRoot: string) {}

  async resolveRef(ref: string): Promise<ResolvedRef> {
    const { stdout } = await execFileAsync('git', ['rev-parse', '--verify', `${ref}^{commit}`], {
      cwd: this.repoRoot,
      maxBuffer: 1024 * 1024,
    });
    return { inputRef: ref, sha: stdout.trim() };
  }

  async listFiles(ref: ResolvedRef, globs?: readonly string[]): Promise<readonly FileEntry[]> {
    const { stdout } = await execFileAsync('git', ['ls-tree', '-r', '-z', ref.sha], {
      cwd: this.repoRoot,
      maxBuffer: 16 * 1024 * 1024,
    });
    const entries: FileEntry[] = [];
    for (const record of stdout.split('\0')) {
      if (!record) continue;
      const tabIdx = record.indexOf('\t');
      if (tabIdx === -1) continue;
      const meta = record.slice(0, tabIdx).split(/\s+/);
      const path = record.slice(tabIdx + 1);
      const blobSha = meta[2];
      if (!globs || globs.length === 0 || matchesAnyGlob(path, globs)) {
        entries.push(blobSha ? { path, blobSha } : { path });
      }
    }
    entries.sort((a, b) => a.path.localeCompare(b.path));
    return entries;
  }

  async readFile(ref: ResolvedRef, path: string): Promise<string> {
    const { stdout } = await execFileAsync('git', ['cat-file', '-p', `${ref.sha}:${path}`], {
      cwd: this.repoRoot,
      maxBuffer: 16 * 1024 * 1024,
    });
    return stdout;
  }
}
