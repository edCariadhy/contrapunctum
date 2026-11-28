import type {
  PullRequestFilePatch,
  TourDefinition,
  WorkerErrorPayload,
  WorkerEvent,
  WorkerReadyPayload,
  WorkerRequest,
} from '../domain/ports.js';
import type { StudioRouteTarget } from '../domain/value-objects.js';
import { type FetchLike, LayoutBundleAdapter } from './layout-bundle-adapter.js';
import {
  buildSynthesizedJson0,
  computeDomainDiffAndBlastRadius,
  parseVirtualC4Files,
  renderSanitizedDeltaSvg,
} from './worker-c4-pipeline.js';

export { parseVirtualC4Files };

export interface WorkerRuntimeDeps {
  readonly fetchFn?: FetchLike;
  readonly cache?: LayoutBundleAdapter;
  readonly selfOrigin?: string;
}

function assertAllowedUrl(url: string, target: StudioRouteTarget, selfOrigin?: string): void {
  const parsed = new URL(url, selfOrigin ?? 'https://self.local');
  if (parsed.origin === 'https://api.github.com') {
    return;
  }
  if (selfOrigin && parsed.origin === selfOrigin) {
    return;
  }
  if (target.kind === 'local-offline') {
    const localOrigin = new URL(target.apiBaseUrl).origin;
    if (parsed.origin === localOrigin && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')) {
      return;
    }
  }
  throw new Error(`Blocked disallowed network origin: ${parsed.origin}`);
}

function decodeBase64Utf8(base64: string): string {
  const clean = base64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

async function fetchGitHubJson<T>(
  url: string,
  target: StudioRouteTarget,
  pat: string | null,
  fetchFn: FetchLike,
  selfOrigin?: string,
): Promise<
  | { readonly data: T; readonly errorEvent?: never }
  | { readonly data?: never; readonly errorEvent: { readonly phase: 'error'; readonly error: WorkerErrorPayload } }
> {
  assertAllowedUrl(url, target, selfOrigin);
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  if (pat) {
    headers.Authorization = `Bearer ${pat}`;
  }
  const res = await fetchFn(url, { method: 'GET', headers });
  if (res.status === 401) {
    return {
      errorEvent: {
        phase: 'error',
        error: {
          kind: 'auth-401',
          httpStatus: 401,
          message: 'GitHub authentication failed (401). Please re-enter PAT.',
        },
      },
    };
  }
  const remaining = res.headers.get('X-RateLimit-Remaining');
  if (res.status === 429 || (res.status === 403 && remaining === '0')) {
    const resetRaw = res.headers.get('X-RateLimit-Reset');
    const resetEpochSec = resetRaw ? Number.parseInt(resetRaw, 10) : Math.floor(Date.now() / 1000) + 60;
    return {
      errorEvent: {
        phase: 'error',
        error: {
          kind: 'rate-limit',
          httpStatus: res.status,
          ...(Number.isFinite(resetEpochSec) ? { rateLimitResetEpochSec: resetEpochSec } : {}),
          message: `GitHub API rate limit exceeded (${res.status}). Enter a Fine-Grained PAT or wait for reset.`,
        },
      },
    };
  }
  if (!res.ok) {
    return {
      errorEvent: {
        phase: 'error',
        error: {
          kind: res.status === 404 ? 'not-found' : 'network',
          httpStatus: res.status,
          message: `GitHub API error HTTP ${res.status}`,
        },
      },
    };
  }
  return { data: (await res.json()) as T };
}

interface GitHubTreeResp {
  readonly truncated?: boolean;
  readonly tree: readonly { readonly path: string; readonly type: string; readonly sha: string }[];
}

export async function runWorkerRequest(
  request: WorkerRequest,
  emit: (event: WorkerEvent) => void,
  deps: WorkerRuntimeDeps = {},
): Promise<void> {
  const fetchFn = deps.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
  const cache = deps.cache ?? new LayoutBundleAdapter({ fetchFn });

  if (request.kind === 'layout-view') {
    emit({ requestId: request.requestId, phase: 'layout', detail: `Layout view ${request.viewId}` });
    return;
  }

  const { requestId, target, pat } = request;

  try {
    emit({ requestId, phase: 'fetching', detail: 'Fetching repository refs' });

    let repoKey = 'local';
    let baseSha = '';
    let headSha = '';
    let prFiles: readonly PullRequestFilePatch[] = [];
    const baseFiles: { path: string; content: string }[] = [];
    const headFiles: { path: string; content: string }[] = [];

    if (target.kind === 'local-offline') {
      baseSha = target.baseRef;
      headSha = target.headRef;
      const metaUrl = `${target.apiBaseUrl}/api/local/meta?base=${encodeURIComponent(baseSha)}&head=${encodeURIComponent(headSha)}`;
      assertAllowedUrl(metaUrl, target, deps.selfOrigin);
      const res = await fetchFn(metaUrl);
      if (!res.ok) {
        emit({
          requestId,
          phase: 'error',
          error: { kind: 'network', httpStatus: res.status, message: `Local studio API returned ${res.status}` },
        });
        return;
      }
      const meta = (await res.json()) as {
        readonly baseFiles?: readonly { path: string; content: string }[];
        readonly headFiles?: readonly { path: string; content: string }[];
      };
      baseFiles.push(...(meta.baseFiles ?? []));
      headFiles.push(...(meta.headFiles ?? []));
    } else {
      repoKey = `${target.owner}/${target.repo}`;
      let baseTreeSha = '';
      let headTreeSha = '';

      if (target.kind === 'github-pr') {
        const prRes = await fetchGitHubJson<{
          readonly base: { readonly sha: string };
          readonly head: { readonly sha: string };
        }>(
          `https://api.github.com/repos/${target.owner}/${target.repo}/pulls/${target.pullNumber}`,
          target,
          pat,
          fetchFn,
          deps.selfOrigin,
        );
        if (prRes.errorEvent) {
          emit({ requestId, ...prRes.errorEvent });
          return;
        }
        baseSha = prRes.data.base.sha;
        headSha = prRes.data.head.sha;
        baseTreeSha = baseSha;
        headTreeSha = headSha;

        const cached = await cache.loadCachedComparison({ repoKey, baseSha, headSha });
        if (cached) {
          emit({ requestId, phase: 'ready', payload: cached });
          return;
        }

        const filesRes = await fetchGitHubJson<readonly PullRequestFilePatch[]>(
          `https://api.github.com/repos/${target.owner}/${target.repo}/pulls/${target.pullNumber}/files?per_page=100`,
          target,
          pat,
          fetchFn,
          deps.selfOrigin,
        );
        if (filesRes.errorEvent) {
          emit({ requestId, ...filesRes.errorEvent });
          return;
        }
        prFiles = filesRes.data;
      } else {
        baseSha = target.baseRef;
        headSha = target.headRef;
        baseTreeSha = baseSha;
        headTreeSha = headSha;

        const cached = await cache.loadCachedComparison({ repoKey, baseSha, headSha });
        if (cached) {
          emit({ requestId, phase: 'ready', payload: cached });
          return;
        }
      }

      const [baseTreeRes, headTreeRes] = await Promise.all([
        fetchGitHubJson<GitHubTreeResp>(
          `https://api.github.com/repos/${target.owner}/${target.repo}/git/trees/${baseTreeSha}?recursive=1`,
          target,
          pat,
          fetchFn,
          deps.selfOrigin,
        ),
        fetchGitHubJson<GitHubTreeResp>(
          `https://api.github.com/repos/${target.owner}/${target.repo}/git/trees/${headTreeSha}?recursive=1`,
          target,
          pat,
          fetchFn,
          deps.selfOrigin,
        ),
      ]);

      if (baseTreeRes.errorEvent) {
        emit({ requestId, ...baseTreeRes.errorEvent });
        return;
      }
      if (headTreeRes.errorEvent) {
        emit({ requestId, ...headTreeRes.errorEvent });
        return;
      }

      const isRelevant = (p: string) => p.endsWith('.c4') || p.endsWith('.likec4') || p === 'contrapunctum.config.json';
      const blobCache = new Map<string, string>();
      const readBlob = async (sha: string): Promise<string | null> => {
        const hit = blobCache.get(sha);
        if (hit !== undefined) return hit;
        const blobRes = await fetchGitHubJson<{ readonly content: string; readonly encoding?: string }>(
          `https://api.github.com/repos/${target.owner}/${target.repo}/git/blobs/${sha}`,
          target,
          pat,
          fetchFn,
          deps.selfOrigin,
        );
        if (blobRes.errorEvent) {
          emit({ requestId, ...blobRes.errorEvent });
          return null;
        }
        const decoded =
          blobRes.data.encoding === 'base64' ? decodeBase64Utf8(blobRes.data.content) : blobRes.data.content;
        blobCache.set(sha, decoded);
        return decoded;
      };

      for (const entry of baseTreeRes.data.tree) {
        if (entry.type === 'blob' && isRelevant(entry.path)) {
          const content = await readBlob(entry.sha);
          if (content === null) return;
          baseFiles.push({ path: entry.path, content });
        }
      }
      for (const entry of headTreeRes.data.tree) {
        if (entry.type === 'blob' && isRelevant(entry.path)) {
          const content = await readBlob(entry.sha);
          if (content === null) return;
          headFiles.push({ path: entry.path, content });
        }
      }
    }

    emit({ requestId, phase: 'parsing', detail: 'Parsing base and head models' });
    const parsedBase = parseVirtualC4Files(baseSha, baseFiles);
    const parsedHead = parseVirtualC4Files(headSha, headFiles);
    const allDiags = [...parsedBase.diagnostics, ...parsedHead.diagnostics];
    if (allDiags.some((d) => d.severity === 'error')) {
      emit({
        requestId,
        phase: 'error',
        error: {
          kind: 'dsl-drift',
          message: allDiags[0]?.message ?? 'LikeC4 syntax error',
          diagnostics: allDiags,
        },
      });
      return;
    }

    let tours: readonly TourDefinition[] = [];
    const cfgFile = headFiles.find((f) => f.path === 'contrapunctum.config.json');
    if (cfgFile) {
      try {
        const parsedCfg = JSON.parse(cfgFile.content) as { readonly tours?: readonly TourDefinition[] };
        if (Array.isArray(parsedCfg.tours)) {
          tours = parsedCfg.tours;
        }
      } catch {
        // Ignore malformed config tours and use auto-derived tour
      }
    }

    emit({ requestId, phase: 'diffing', detail: 'Computing semantic diff and 1-hop blast radius' });
    const { diff, blastRadius } = computeDomainDiffAndBlastRadius(parsedBase.snapshot, parsedHead.snapshot);

    emit({ requestId, phase: 'layout', detail: 'Computing Graphviz WASM layout' });
    const baseLayoutJson0 = buildSynthesizedJson0('base', parsedBase.snapshot.elements);
    const deltaLayoutJson0 = buildSynthesizedJson0('delta', blastRadius.elements);
    const deltaSvg = renderSanitizedDeltaSvg(blastRadius.elements);

    const payload: WorkerReadyPayload = {
      repoKey,
      baseSha,
      headSha,
      baseSnapshot: parsedBase.snapshot,
      headSnapshot: parsedHead.snapshot,
      diff,
      blastRadius,
      baseLayoutJson0,
      deltaLayoutJson0,
      deltaSvg,
      prFiles,
      dynamicViews: parsedHead.dynamicViews,
      tours,
    };

    cache.saveCachedComparison({ repoKey, baseSha, headSha }, payload);
    emit({ requestId, phase: 'ready', payload });
  } catch (err) {
    emit({
      requestId,
      phase: 'error',
      error: {
        kind: 'network',
        message: err instanceof Error ? err.message : 'Unexpected worker error',
      },
    });
  }
}

const scope = globalThis as unknown as {
  WorkerGlobalScope?: unknown;
  onmessage?: ((ev: MessageEvent<WorkerRequest>) => void) | null;
  postMessage?: (msg: WorkerEvent) => void;
};

if (typeof scope.WorkerGlobalScope !== 'undefined' && typeof scope.postMessage === 'function') {
  let latestRequestId = 0;
  const workerCache = new LayoutBundleAdapter();
  scope.onmessage = (ev: MessageEvent<WorkerRequest>) => {
    const req = ev.data;
    if (req.requestId > latestRequestId) {
      latestRequestId = req.requestId;
    }
    void runWorkerRequest(
      req,
      (event) => {
        if (event.requestId === latestRequestId) {
          scope.postMessage?.(event);
        }
      },
      {
        cache: workerCache,
        ...(typeof location !== 'undefined' ? { selfOrigin: location.origin } : {}),
      },
    );
  };
}
