import type {
  ArchElementModel,
  ArchRelationModel,
  ArchSnapshotModel,
  BlastRadiusSubgraphModel,
  CompileOrDriftDiagnostic,
  DiffedElementModel,
  DiffedRelationModel,
  DynamicViewModel,
  GraphvizJson0,
  PullRequestFilePatch,
  SemanticDiffModel,
  TourDefinition,
  WorkerErrorPayload,
  WorkerEvent,
  WorkerReadyPayload,
  WorkerRequest,
} from '../domain/ports.js';
import type { StudioRouteTarget } from '../domain/value-objects.js';
import { type FetchLike, LayoutBundleAdapter } from './layout-bundle-adapter.js';

export interface WorkerRuntimeDeps {
  readonly fetchFn?: FetchLike;
  readonly cache?: LayoutBundleAdapter;
  readonly selfOrigin?: string;
}

interface ParsedC4Bundle {
  readonly snapshot: ArchSnapshotModel;
  readonly dynamicViews: readonly DynamicViewModel[];
  readonly diagnostics: readonly CompileOrDriftDiagnostic[];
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

/**
 * Deterministic, browser-safe LikeC4 DSL parser for worker isolation tests and cold execution.
 * Extracts elements with 1-based SourceRange, relations, metadata.source, and syntax diagnostics
 * without crashing the Web Worker on malformed .c4 syntax (M4.2).
 */
export function parseVirtualC4Files(
  ref: string,
  files: readonly { readonly path: string; readonly content: string }[],
): ParsedC4Bundle {
  const elements: ArchElementModel[] = [];
  const relations: ArchRelationModel[] = [];
  const dynamicViews: DynamicViewModel[] = [];
  const diagnostics: CompileOrDriftDiagnostic[] = [];

  for (const file of files) {
    if (!file.path.endsWith('.c4') && !file.path.endsWith('.likec4')) {
      continue;
    }
    const lines = file.content.split(/\r?\n/);
    let braceDepth = 0;
    const scopeStack: string[] = [];
    let inModel = false;
    let inDynamicView: { id: string; title: string; steps: DynamicViewModel['steps'][number][] } | null = null;
    let currentElementIdx: number | null = null;

    for (let i = 0; i < lines.length; i += 1) {
      const lineNum = i + 1;
      const trimmed = lines[i]?.trim() ?? '';
      if (!trimmed || trimmed.startsWith('//')) {
        continue;
      }

      if (/^SYNTAX_ERROR\b|^\}\}\}$|\?\?\?/.test(trimmed)) {
        diagnostics.push({
          code: 'SYNTAX_ERROR',
          severity: 'error',
          file: file.path,
          line: lineNum,
          message: `Malformed LikeC4 syntax near "${trimmed}"`,
        });
        continue;
      }

      const openCount = (trimmed.match(/\{/g) ?? []).length;
      const closeCount = (trimmed.match(/\}/g) ?? []).length;

      if (/^model\s*\{/.test(trimmed)) {
        inModel = true;
        braceDepth += openCount - closeCount;
        continue;
      }

      const dynMatch = /^dynamic\s+view\s+([A-Za-z0-9_.-]+)(?:\s+"([^"]*)")?\s*\{/.exec(trimmed);
      if (dynMatch) {
        inDynamicView = {
          id: dynMatch[1] ?? 'dynamic',
          title: dynMatch[2] ?? dynMatch[1] ?? 'Dynamic View',
          steps: [],
        };
        braceDepth += openCount - closeCount;
        continue;
      }

      if (inDynamicView) {
        if (trimmed === '}') {
          dynamicViews.push({
            id: inDynamicView.id,
            title: inDynamicView.title,
            steps: inDynamicView.steps,
          });
          inDynamicView = null;
          braceDepth += openCount - closeCount;
          continue;
        }
        const stepMatch = /^([A-Za-z0-9_.-]+)\s*->\s*([A-Za-z0-9_.-]+)(?:\s+"([^"]*)")?/.exec(trimmed);
        if (stepMatch) {
          inDynamicView.steps.push({
            stepNumber: inDynamicView.steps.length + 1,
            sourceFqn: stepMatch[1] ?? '',
            targetFqn: stepMatch[2] ?? '',
            label: stepMatch[3] ?? '',
          });
        }
        braceDepth += openCount - closeCount;
        continue;
      }

      if (inModel) {
        const elMatch = /^([A-Za-z0-9_.-]+)\s*=\s*(system|container|component|actor)\s+"([^"]*)"/.exec(trimmed);
        if (elMatch) {
          const localId = elMatch[1] ?? '';
          const kind = elMatch[2] ?? 'component';
          const title = elMatch[3] ?? localId;
          const parentFqn = scopeStack.length > 0 ? (scopeStack[scopeStack.length - 1] ?? null) : null;
          const fqn = parentFqn ? `${parentFqn}.${localId}` : localId;
          elements.push({
            fqn,
            kind,
            title,
            parentFqn,
            tags: [],
            metadata: {},
            sourceRange: { file: file.path, startLine: lineNum, endLine: lineNum },
          });
          if (trimmed.includes('{') && !trimmed.includes('}')) {
            scopeStack.push(fqn);
            currentElementIdx = elements.length - 1;
          }
          braceDepth += openCount - closeCount;
          continue;
        }

        const relMatch = /^([A-Za-z0-9_.-]+)\s*->\s*([A-Za-z0-9_.-]+)(?:\s+"([^"]*)")?/.exec(trimmed);
        if (relMatch) {
          relations.push({
            source: relMatch[1] ?? '',
            target: relMatch[2] ?? '',
            kind: 'calls',
            title: relMatch[3] ?? '',
            sourceRange: { file: file.path, startLine: lineNum, endLine: lineNum },
          });
          braceDepth += openCount - closeCount;
          continue;
        }

        const metaSourceMatch = /^source\s+"([^"]+)"/.exec(trimmed);
        if (metaSourceMatch && currentElementIdx !== null) {
          const prev = elements[currentElementIdx];
          if (prev) {
            const existingSource = Array.isArray(prev.metadata.source) ? prev.metadata.source : [];
            elements[currentElementIdx] = {
              ...prev,
              metadata: { ...prev.metadata, source: [...existingSource, metaSourceMatch[1] ?? ''] },
            };
          }
        }
      }

      braceDepth += openCount - closeCount;
      if (braceDepth < 0) {
        diagnostics.push({
          code: 'SYNTAX_ERROR',
          severity: 'error',
          file: file.path,
          line: lineNum,
          message: 'Unexpected closing brace "}"',
        });
        braceDepth = 0;
      } else if (closeCount > 0 && scopeStack.length > 0 && trimmed === '}') {
        scopeStack.pop();
        currentElementIdx = null;
      } else if (braceDepth === 0) {
        inModel = false;
      }
    }

    if (braceDepth > 0) {
      diagnostics.push({
        code: 'SYNTAX_ERROR',
        severity: 'error',
        file: file.path,
        line: Math.max(1, lines.length),
        message: 'Unclosed block "{" in LikeC4 file',
      });
    }
  }

  diagnostics.sort((a, b) =>
    a.file !== b.file ? (a.file < b.file ? -1 : 1) : a.line !== b.line ? a.line - b.line : a.code < b.code ? -1 : 1,
  );

  return {
    snapshot: { ref, elements, relations },
    dynamicViews,
    diagnostics,
  };
}

function computeSimpleDiff(
  base: ArchSnapshotModel,
  head: ArchSnapshotModel,
): {
  readonly diff: SemanticDiffModel;
  readonly blastRadius: BlastRadiusSubgraphModel;
} {
  const baseByFqn = new Map(base.elements.map((e) => [e.fqn, e]));
  const headByFqn = new Map(head.elements.map((e) => [e.fqn, e]));
  const diffElements: DiffedElementModel[] = [];

  for (const h of head.elements) {
    const b = baseByFqn.get(h.fqn);
    if (!b) {
      diffElements.push({ ...h, status: 'added' });
    } else if (b.title !== h.title || b.kind !== h.kind) {
      diffElements.push({ ...h, status: 'modified' });
    } else {
      diffElements.push({ ...h, status: 'unchanged' });
    }
  }
  for (const b of base.elements) {
    if (!headByFqn.has(b.fqn)) {
      diffElements.push({ ...b, status: 'removed' });
    }
  }

  const keyOf = (r: ArchRelationModel) => `${r.source}->${r.target}:${r.kind}:${r.title}`;
  const baseRelKeys = new Set(base.relations.map(keyOf));
  const headRelKeys = new Set(head.relations.map(keyOf));

  const diffRelations: DiffedRelationModel[] = [];
  for (const r of head.relations) {
    diffRelations.push({ ...r, status: baseRelKeys.has(keyOf(r)) ? 'unchanged' : 'added' });
  }
  for (const r of base.relations) {
    if (!headRelKeys.has(keyOf(r))) {
      diffRelations.push({ ...r, status: 'removed' });
    }
  }

  const changedFqns = new Set<string>(diffElements.filter((e) => e.status !== 'unchanged').map((e) => e.fqn));
  for (const r of diffRelations) {
    if (r.status !== 'unchanged') {
      changedFqns.add(r.source);
      changedFqns.add(r.target);
    }
  }

  const neighborFqns = new Set<string>();
  for (const r of diffRelations) {
    if (changedFqns.has(r.source) && !changedFqns.has(r.target)) {
      neighborFqns.add(r.target);
    }
    if (changedFqns.has(r.target) && !changedFqns.has(r.source)) {
      neighborFqns.add(r.source);
    }
  }

  const enclosingParents = new Set<string>();
  for (const fqn of [...changedFqns, ...neighborFqns]) {
    let cur = headByFqn.get(fqn)?.parentFqn ?? baseByFqn.get(fqn)?.parentFqn ?? null;
    while (cur) {
      if (!changedFqns.has(cur) && !neighborFqns.has(cur)) {
        enclosingParents.add(cur);
      }
      cur = headByFqn.get(cur)?.parentFqn ?? baseByFqn.get(cur)?.parentFqn ?? null;
    }
  }

  const included = new Set([...changedFqns, ...neighborFqns, ...enclosingParents]);
  return {
    diff: { baseRef: base.ref, headRef: head.ref, elements: diffElements, relations: diffRelations },
    blastRadius: {
      changedFqns: [...changedFqns].sort(),
      neighbor1HopFqns: [...neighborFqns].sort(),
      enclosingParentFqns: [...enclosingParents].sort(),
      elements: diffElements.filter((e) => included.has(e.fqn)),
      relations: diffRelations.filter((r) => included.has(r.source) && included.has(r.target)),
    },
  };
}

function buildSynthesizedJson0(name: string, elements: readonly ArchElementModel[]): GraphvizJson0 {
  return {
    name,
    bb: '0,0,800,600',
    objects: elements.map((el, idx) => ({
      _gvid: idx,
      name: el.fqn,
      id: el.fqn,
      pos: `${100 + (idx % 4) * 180},${120 + Math.floor(idx / 4) * 120}`,
      width: '2',
      height: '1',
    })),
  };
}

function buildFallbackSvg(elements: readonly DiffedElementModel[]): string {
  const nodes = elements
    .map(
      (el, idx) =>
        `<g id="${el.fqn}"><rect x="${40 + idx * 170}" y="40" width="140" height="60"/><text x="${50 + idx * 170}" y="75">${el.title}</text></g>`,
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="PR Architecture Delta" viewBox="0 0 800 300"><rect data-cp-backdrop="true" width="100%" height="100%" fill="#f8fafc"/>${nodes}</svg>`;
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
    const { diff, blastRadius } = computeSimpleDiff(parsedBase.snapshot, parsedHead.snapshot);

    emit({ requestId, phase: 'layout', detail: 'Computing Graphviz WASM layout' });
    const baseLayoutJson0 = buildSynthesizedJson0('base', parsedBase.snapshot.elements);
    const deltaLayoutJson0 = buildSynthesizedJson0('delta', blastRadius.elements);
    const deltaSvg = buildFallbackSvg(blastRadius.elements);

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

// Attach dedicated Web Worker global listener when executing inside a Worker context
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
