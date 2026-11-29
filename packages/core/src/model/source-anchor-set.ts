import { normalizePosixPath } from './source-range.js';

export type PathMatchFn = (candidatePath: string) => boolean;

export class SourceAnchorSet {
  private readonly items: readonly string[];

  private constructor(items: readonly string[]) {
    this.items = items;
  }

  static fromMetadata(raw: string | readonly string[] | undefined): SourceAnchorSet {
    if (raw === undefined) {
      return new SourceAnchorSet(Object.freeze([]));
    }
    const rawList = typeof raw === 'string' ? [raw] : raw;
    const unique = new Set<string>();
    for (const entry of rawList) {
      const normalized = normalizePosixPath(entry);
      if (normalized.length > 0) {
        unique.add(normalized);
      }
    }
    const sorted = Array.from(unique).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return new SourceAnchorSet(Object.freeze(sorted));
  }

  isEmpty(): boolean {
    return this.items.length === 0;
  }

  size(): number {
    return this.items.length;
  }

  values(): readonly string[] {
    return this.items;
  }

  exactEquals(other: SourceAnchorSet): boolean {
    if (this.items.length !== other.items.length) {
      return false;
    }
    for (let i = 0; i < this.items.length; i += 1) {
      if (this.items[i] !== other.items[i]) {
        return false;
      }
    }
    return true;
  }

  jaccardSimilarity(other: SourceAnchorSet): number {
    if (this.items.length === 0 && other.items.length === 0) {
      return 0;
    }
    const otherSet = new Set(other.items);
    let intersection = 0;
    for (const item of this.items) {
      if (otherSet.has(item)) {
        intersection += 1;
      }
    }
    const union = this.items.length + other.items.length - intersection;
    return union === 0 ? 0 : intersection / union;
  }

  matchesPath(path: string, matcher: PathMatchFn): boolean {
    const normalized = normalizePosixPath(path);
    return matcher(normalized);
  }
}
