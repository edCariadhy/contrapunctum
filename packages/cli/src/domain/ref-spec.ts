import { CliUsageError } from './config.js';

function validateGitRefToken(token: string): void {
  if (token.length === 0) {
    throw new CliUsageError('Git ref cannot be empty');
  }
  if (token.startsWith('-')) {
    throw new CliUsageError(`Unsafe Git ref "${token}": leading "-" is forbidden`);
  }
  for (let i = 0; i < token.length; i++) {
    const code = token.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) {
      throw new CliUsageError(`Unsafe Git ref "${token}": whitespace or control characters are forbidden`);
    }
  }
  if (token.includes('..') || token.includes('\\')) {
    throw new CliUsageError(`Malformed Git ref token "${token}"`);
  }
}

export class RefSpec {
  private readonly base: string | null;
  private readonly head: string;
  private readonly separator: '..' | '...' | null;

  private constructor(base: string | null, head: string, separator: '..' | '...' | null) {
    this.base = base;
    this.head = head;
    this.separator = separator;
  }

  static parse(raw: string): RefSpec {
    const trimmed = raw;
    if (trimmed.length === 0) {
      throw new CliUsageError('Git ref or range cannot be empty');
    }

    const threeDotIdx = trimmed.indexOf('...');
    if (threeDotIdx !== -1) {
      const base = trimmed.slice(0, threeDotIdx);
      const head = trimmed.slice(threeDotIdx + 3);
      validateGitRefToken(base);
      validateGitRefToken(head);
      return new RefSpec(base, head, '...');
    }

    const twoDotIdx = trimmed.indexOf('..');
    if (twoDotIdx !== -1) {
      const base = trimmed.slice(0, twoDotIdx);
      const head = trimmed.slice(twoDotIdx + 2);
      validateGitRefToken(base);
      validateGitRefToken(head);
      return new RefSpec(base, head, '..');
    }

    validateGitRefToken(trimmed);
    return new RefSpec(null, trimmed, null);
  }

  isRange(): boolean {
    return this.base !== null;
  }

  baseRef(): string | null {
    return this.base;
  }

  headRef(): string {
    return this.head;
  }

  canonicalLabel(): string {
    if (this.base !== null && this.separator !== null) {
      return `${this.base}${this.separator}${this.head}`;
    }
    return this.head;
  }
}
