import { readFile, readdir } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import type { FileEntry, RefFileSystem, ResolvedRef } from '../domain/contracts.js';
import { matchesAnyGlob } from '../domain/graph-ops.js';

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist']);

async function walkLexical(rootDir: string, currentDir: string, out: string[]): Promise<void> {
  const entries = await readdir(currentDir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(currentDir, entry.name);
    if (entry.isDirectory()) {
      await walkLexical(rootDir, full, out);
    } else if (entry.isFile()) {
      out.push(relative(rootDir, full).replace(/\\/g, '/'));
    }
  }
}

export class WorktreeSnapshotFS implements RefFileSystem {
  constructor(private readonly cwd: string) {}

  async resolveRef(ref: string): Promise<ResolvedRef> {
    return { inputRef: ref, sha: 'WORKTREE' };
  }

  async listFiles(_ref: ResolvedRef, globs?: readonly string[]): Promise<readonly FileEntry[]> {
    const paths: string[] = [];
    await walkLexical(this.cwd, this.cwd, paths);
    paths.sort((a, b) => a.localeCompare(b));
    const filtered = globs && globs.length > 0 ? paths.filter((p) => matchesAnyGlob(p, globs)) : paths;
    return filtered.map((path) => ({ path }));
  }

  async readFile(_ref: ResolvedRef, path: string): Promise<string> {
    return readFile(resolve(this.cwd, path), 'utf8');
  }
}
