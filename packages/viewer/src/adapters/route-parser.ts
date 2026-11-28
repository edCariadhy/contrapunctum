import type { StudioRouteTarget } from '../domain/value-objects.js';

const SAFE_SEGMENT_RE = /^[A-Za-z0-9._-]+$/;
const SAFE_REF_RE = /^[A-Za-z0-9._/@-]+$/;

function isSafeSegment(seg: string | undefined): seg is string {
  return Boolean(seg && seg.length > 0 && seg !== '.' && seg !== '..' && SAFE_SEGMENT_RE.test(seg));
}

function isSafeRef(ref: string | undefined): ref is string {
  return Boolean(ref && ref.length > 0 && !ref.includes('..') && !ref.startsWith('-') && SAFE_REF_RE.test(ref));
}

/**
 * Parses SPA routes:
 * - /gh/:owner/:repo/pull/:pr
 * - /gh/:owner/:repo/compare/:base...:head
 * - /local/:base...:head
 */
export function parseStudioRoute(
  pathname: string,
  apiBaseUrl = 'http://127.0.0.1:4173',
): StudioRouteTarget | null {
  const cleanPath = pathname.split('?')[0]?.split('#')[0] ?? '';
  const segments = cleanPath.split('/').filter((s) => s.length > 0);

  if (segments[0] === 'gh') {
    const owner = segments[1];
    const repo = segments[2];
    if (!isSafeSegment(owner) || !isSafeSegment(repo)) {
      return null;
    }

    if (segments[3] === 'pull' && segments.length === 5) {
      const prRaw = segments[4];
      if (!prRaw || !/^\d+$/.test(prRaw)) {
        return null;
      }
      const pullNumber = Number.parseInt(prRaw, 10);
      if (!Number.isInteger(pullNumber) || pullNumber <= 0) {
        return null;
      }
      return { kind: 'github-pr', owner, repo, pullNumber };
    }

    if (segments[3] === 'compare' && segments.length === 5) {
      const range = segments[4] ?? '';
      const sepIdx = range.indexOf('...');
      if (sepIdx <= 0) {
        return null;
      }
      const baseRef = decodeURIComponent(range.slice(0, sepIdx));
      const headRef = decodeURIComponent(range.slice(sepIdx + 3));
      if (!isSafeRef(baseRef) || !isSafeRef(headRef)) {
        return null;
      }
      return { kind: 'github-compare', owner, repo, baseRef, headRef };
    }

    return null;
  }

  if (segments[0] === 'local' && segments.length === 2) {
    const range = segments[1] ?? '';
    const sepIdx = range.indexOf('...');
    if (sepIdx <= 0) {
      return null;
    }
    const baseRef = decodeURIComponent(range.slice(0, sepIdx));
    const headRef = decodeURIComponent(range.slice(sepIdx + 3));
    if (!isSafeRef(baseRef) || !isSafeRef(headRef)) {
      return null;
    }
    return { kind: 'local-offline', baseRef, headRef, apiBaseUrl };
  }

  return null;
}

export function formatStudioRoute(target: StudioRouteTarget): string {
  switch (target.kind) {
    case 'github-pr':
      return `/gh/${target.owner}/${target.repo}/pull/${target.pullNumber}`;
    case 'github-compare':
      return `/gh/${target.owner}/${target.repo}/compare/${encodeURIComponent(target.baseRef)}...${encodeURIComponent(target.headRef)}`;
    case 'local-offline':
      return `/local/${encodeURIComponent(target.baseRef)}...${encodeURIComponent(target.headRef)}`;
  }
}
