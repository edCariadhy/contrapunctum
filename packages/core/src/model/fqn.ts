import { DomainError } from '../errors.js';

export class Fqn {
  private readonly raw: string;
  private readonly parts: readonly string[];

  private constructor(raw: string, parts: readonly string[]) {
    this.raw = raw;
    this.parts = parts;
  }

  static parse(raw: string): Fqn {
    if (typeof raw !== 'string' || raw.length === 0) {
      throw new DomainError('INVALID_FQN', 'FQN must be a non-empty string');
    }
    if (/\s/.test(raw)) {
      throw new DomainError('INVALID_FQN', `FQN must not contain whitespace: "${raw}"`);
    }
    if (raw.startsWith('.') || raw.endsWith('.')) {
      throw new DomainError('INVALID_FQN', `FQN must not have leading or trailing dots: "${raw}"`);
    }
    const parts = raw.split('.');
    if (parts.some((part) => part.length === 0)) {
      throw new DomainError('INVALID_FQN', `FQN must not contain empty segments: "${raw}"`);
    }
    return new Fqn(raw, Object.freeze(parts));
  }

  toString(): string {
    return this.raw;
  }

  segments(): readonly string[] {
    return this.parts;
  }

  depth(): number {
    return this.parts.length;
  }

  parent(): Fqn | null {
    if (this.parts.length <= 1) {
      return null;
    }
    const parentParts = this.parts.slice(0, -1);
    return new Fqn(parentParts.join('.'), Object.freeze(parentParts));
  }

  ancestors(): readonly Fqn[] {
    const result: Fqn[] = [];
    for (let i = 1; i < this.parts.length; i += 1) {
      const slice = this.parts.slice(0, i);
      result.push(new Fqn(slice.join('.'), Object.freeze(slice)));
    }
    return Object.freeze(result);
  }

  isAncestorOf(other: Fqn): boolean {
    if (other.parts.length <= this.parts.length) {
      return false;
    }
    for (let i = 0; i < this.parts.length; i += 1) {
      if (this.parts[i] !== other.parts[i]) {
        return false;
      }
    }
    return true;
  }

  equals(other: Fqn): boolean {
    return this.raw === other.raw;
  }

  compareTo(other: Fqn): number {
    if (this.raw < other.raw) {
      return -1;
    }
    if (this.raw > other.raw) {
      return 1;
    }
    return 0;
  }
}
