import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { ArtifactFileWriter, CliOutputWriter, ConfigFileReader } from '../domain/ports.js';

export class NodeProcessOutputWriter implements CliOutputWriter {
  writeStdout(chunk: string): void {
    process.stdout.write(chunk);
  }

  writeStderr(chunk: string): void {
    process.stderr.write(chunk);
  }
}

export class NodeConfigFileReader implements ConfigFileReader {
  constructor(private readonly cwd: string) {}

  async exists(path: string): Promise<boolean> {
    try {
      await access(resolve(this.cwd, path));
      return true;
    } catch {
      return false;
    }
  }

  async readText(path: string): Promise<string> {
    return readFile(resolve(this.cwd, path), 'utf8');
  }
}

export class NodeArtifactFileWriter implements ArtifactFileWriter {
  constructor(private readonly cwd: string) {}

  async writeFile(path: string, content: string): Promise<void> {
    const abs = resolve(this.cwd, path);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, content, 'utf8');
  }
}
