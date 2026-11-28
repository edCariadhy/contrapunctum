import type {
  ComparisonCacheKey,
  GraphvizJson0,
  LayoutBundleLoaderPort,
  LayoutBundleV1,
  WorkerReadyPayload,
} from '../domain/ports.js';

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function normalizeLayoutBundle(raw: unknown): LayoutBundleV1 | null {
  if (!isRecord(raw) || raw.schemaVersion !== '1.0') {
    return null;
  }
  const baseSha = typeof raw.baseSha === 'string' ? raw.baseSha : '';
  const headSha = typeof raw.headSha === 'string' ? raw.headSha : '';
  if (!baseSha || !headSha) {
    return null;
  }

  // Support both viewer LayoutBundleV1 and @contrapunctum/svg EnrichedLayoutBundleV1 formats
  if (isRecord(raw.deltaLayoutJson0)) {
    return {
      schemaVersion: '1.0',
      repoKey: typeof raw.repoKey === 'string' ? raw.repoKey : 'bundle',
      baseSha,
      headSha,
      deltaSvg: typeof raw.deltaSvg === 'string' ? raw.deltaSvg : '<svg/>',
      baseLayoutJson0: isRecord(raw.baseLayoutJson0)
        ? (raw.baseLayoutJson0 as unknown as GraphvizJson0)
        : { name: 'base', objects: [] },
      deltaLayoutJson0: raw.deltaLayoutJson0 as unknown as GraphvizJson0,
    };
  }

  if (isRecord(raw.views)) {
    const prDelta = isRecord(raw.views['pr-delta'])
      ? (raw.views['pr-delta'] as unknown as GraphvizJson0)
      : { name: 'pr-delta', objects: [] };
    const baseView = isRecord(raw.views.base) ? (raw.views.base as unknown as GraphvizJson0) : prDelta;
    return {
      schemaVersion: '1.0',
      repoKey: typeof raw.repoKey === 'string' ? raw.repoKey : 'bundle',
      baseSha,
      headSha,
      deltaSvg: typeof raw.deltaSvg === 'string' ? raw.deltaSvg : '<svg/>',
      baseLayoutJson0: baseView,
      deltaLayoutJson0: prDelta,
    };
  }

  return null;
}

function makeCacheKey(key: ComparisonCacheKey): string {
  return `${key.repoKey}::${key.baseSha}::${key.headSha}`;
}

export class LayoutBundleAdapter implements LayoutBundleLoaderPort {
  private readonly comparisonCache = new Map<string, WorkerReadyPayload>();
  private readonly maxEntries: number;
  private readonly fetchFn: FetchLike;

  constructor(options?: { readonly fetchFn?: FetchLike; readonly maxCacheEntries?: number }) {
    this.fetchFn = options?.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.maxEntries = options?.maxCacheEntries ?? 16;
  }

  async loadBundle(url: string): Promise<LayoutBundleV1 | null> {
    try {
      const res = await this.fetchFn(url, { method: 'GET' });
      if (!res.ok) {
        return null;
      }
      const parsed: unknown = await res.json();
      return normalizeLayoutBundle(parsed);
    } catch {
      return null;
    }
  }

  async loadCachedComparison(key: ComparisonCacheKey): Promise<WorkerReadyPayload | null> {
    const cacheKey = makeCacheKey(key);
    const hit = this.comparisonCache.get(cacheKey);
    if (!hit) {
      return null;
    }
    // Refresh LRU order
    this.comparisonCache.delete(cacheKey);
    this.comparisonCache.set(cacheKey, hit);
    return hit;
  }

  saveCachedComparison(key: ComparisonCacheKey, payload: WorkerReadyPayload): void {
    const cacheKey = makeCacheKey(key);
    if (this.comparisonCache.has(cacheKey)) {
      this.comparisonCache.delete(cacheKey);
    } else if (this.comparisonCache.size >= this.maxEntries) {
      const oldestKey = this.comparisonCache.keys().next().value;
      if (oldestKey !== undefined) {
        this.comparisonCache.delete(oldestKey);
      }
    }
    this.comparisonCache.set(cacheKey, payload);
  }
}
