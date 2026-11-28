import type { ContrapunctumConfig } from './config.js';
import type {
  ArchElementData,
  ArchRelationData,
  ArchSnapshotData,
  BlastRadiusSubgraph,
  DiffElementChange,
  DiffRelationChange,
  DriftDiagnostic,
  SemanticDiffResult,
} from './contracts.js';

export function globToRegExp(glob: string): RegExp {
  let regex = '^';
  let i = 0;
  while (i < glob.length) {
    const ch = glob[i] ?? '';
    const next = glob[i + 1];
    if (ch === '*' && next === '*') {
      const after = glob[i + 2];
      if (after === '/') {
        regex += '(?:.*/)?';
        i += 3;
      } else {
        regex += '.*';
        i += 2;
      }
    } else if (ch === '*') {
      regex += '[^/]*';
      i += 1;
    } else if (ch === '?') {
      regex += '[^/]';
      i += 1;
    } else if ('\\^$.|+()[]{}'.includes(ch)) {
      regex += `\\${ch}`;
      i += 1;
    } else {
      regex += ch;
      i += 1;
    }
  }
  regex += '$';
  return new RegExp(regex);
}

export function matchesAnyGlob(path: string, globs: readonly string[]): boolean {
  const normalized = path.replace(/\\/g, '/').replace(/^\.\//, '');
  return globs.some((g) => globToRegExp(g).test(normalized));
}

export function evaluateTwoWayDrift(
  snapshot: ArchSnapshotData,
  workspaceFiles: readonly string[],
  config: ContrapunctumConfig,
): readonly DriftDiagnostic[] {
  const diagnostics: DriftDiagnostic[] = [];
  const fileSet = new Set(workspaceFiles.map((f) => f.replace(/\\/g, '/').replace(/^\.\//, '')));
  const mappedSources = new Set<string>();

  for (const el of snapshot.elements) {
    const sources = el.metadata.source ?? [];
    for (const src of sources) {
      const cleanSrc = src.replace(/\\/g, '/').replace(/^\.\//, '');
      const isGlob = cleanSrc.includes('*') || cleanSrc.includes('?');
      if (isGlob) {
        const re = globToRegExp(cleanSrc);
        let matchedAny = false;
        for (const f of fileSet) {
          if (re.test(f)) {
            mappedSources.add(f);
            matchedAny = true;
          }
        }
        if (!matchedAny) {
          diagnostics.push({
            code: 'DANGLING_SOURCE',
            severity: 'error',
            file: el.sourceRange.file,
            line: el.sourceRange.startLine,
            message: `Element ${el.fqn} references missing source glob '${cleanSrc}'`,
            fqn: el.fqn,
          });
        }
      } else {
        mappedSources.add(cleanSrc);
        if (!fileSet.has(cleanSrc)) {
          diagnostics.push({
            code: 'DANGLING_SOURCE',
            severity: 'error',
            file: el.sourceRange.file,
            line: el.sourceRange.startLine,
            message: `Element ${el.fqn} references missing source path '${cleanSrc}'`,
            fqn: el.fqn,
          });
        }
      }
    }
  }

  if (config.coveredGlobs.length > 0) {
    for (const file of [...fileSet].sort()) {
      if (matchesAnyGlob(file, config.ignoreGlobs)) {
        continue;
      }
      if (matchesAnyGlob(file, config.coveredGlobs) && !mappedSources.has(file)) {
        diagnostics.push({
          code: 'UNMAPPED_FILE',
          severity: 'error',
          file,
          line: 0,
          message: `Covered file '${file}' is not anchored by any C3 component metadata.source`,
        });
      }
    }
  }

  return diagnostics;
}

function jaccard(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let inter = 0;
  for (const item of setA) {
    if (setB.has(item)) inter += 1;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

function elementChanged(a: ArchElementData, b: ArchElementData): boolean {
  if (a.kind !== b.kind || a.title !== b.title || a.parentFqn !== b.parentFqn) return true;
  if (a.tags.join('|') !== b.tags.join('|')) return true;
  const srcA = (a.metadata.source ?? []).join('|');
  const srcB = (b.metadata.source ?? []).join('|');
  return srcA !== srcB;
}

function relationKey(r: ArchRelationData, rewriteMap?: ReadonlyMap<string, string>): string {
  const src = rewriteMap?.get(r.source) ?? r.source;
  const tgt = rewriteMap?.get(r.target) ?? r.target;
  return `${src}::${tgt}::${r.kind}::${r.title}`;
}

export function diffSnapshots(base: ArchSnapshotData, head: ArchSnapshotData): SemanticDiffResult {
  const baseByFqn = new Map(base.elements.map((e) => [e.fqn, e]));
  const headByFqn = new Map(head.elements.map((e) => [e.fqn, e]));

  const unmatchedBase: ArchElementData[] = [];
  const unmatchedHead: ArchElementData[] = [];
  const elements: DiffElementChange[] = [];
  const renameMap = new Map<string, string>();

  for (const h of head.elements) {
    const b = baseByFqn.get(h.fqn);
    if (!b) {
      unmatchedHead.push(h);
    } else {
      elements.push({
        fqn: h.fqn,
        kind: h.kind,
        title: h.title,
        status: elementChanged(b, h) ? 'modified' : 'unchanged',
        sourceRange: h.sourceRange,
        sourceFiles: h.metadata.source ?? [],
      });
    }
  }

  for (const b of base.elements) {
    if (!headByFqn.has(b.fqn)) {
      unmatchedBase.push(b);
    }
  }

  const matchedHeadFqns = new Set<string>();
  for (const b of [...unmatchedBase].sort((x, y) => x.fqn.localeCompare(y.fqn))) {
    const bSrc = b.metadata.source ?? [];
    if (bSrc.length === 0) {
      elements.push({
        fqn: b.fqn,
        kind: b.kind,
        title: b.title,
        status: 'removed',
        sourceRange: b.sourceRange,
        sourceFiles: [],
      });
      continue;
    }

    const candidates = unmatchedHead
      .filter((h) => !matchedHeadFqns.has(h.fqn))
      .map((h) => ({ h, score: jaccard(bSrc, h.metadata.source ?? []) }))
      .filter((c) => c.score > 0)
      .sort((x, y) => {
        if (y.score !== x.score) return y.score - x.score;
        const kindX = x.h.kind === b.kind ? 1 : 0;
        const kindY = y.h.kind === b.kind ? 1 : 0;
        if (kindY !== kindX) return kindY - kindX;
        return x.h.fqn.localeCompare(y.h.fqn);
      });

    const best = candidates[0];
    if (best) {
      matchedHeadFqns.add(best.h.fqn);
      renameMap.set(b.fqn, best.h.fqn);
      elements.push({
        fqn: best.h.fqn,
        previousFqn: b.fqn,
        kind: best.h.kind,
        title: best.h.title,
        status: 'renamed',
        sourceRange: best.h.sourceRange,
        sourceFiles: best.h.metadata.source ?? [],
      });
    } else {
      elements.push({
        fqn: b.fqn,
        kind: b.kind,
        title: b.title,
        status: 'removed',
        sourceRange: b.sourceRange,
        sourceFiles: bSrc,
      });
    }
  }

  for (const h of unmatchedHead) {
    if (!matchedHeadFqns.has(h.fqn)) {
      elements.push({
        fqn: h.fqn,
        kind: h.kind,
        title: h.title,
        status: 'added',
        sourceRange: h.sourceRange,
        sourceFiles: h.metadata.source ?? [],
      });
    }
  }

  elements.sort((a, b) => a.fqn.localeCompare(b.fqn));

  const baseRelKeys = new Map(base.relations.map((r) => [relationKey(r, renameMap), r]));
  const headRelKeys = new Map(head.relations.map((r) => [relationKey(r), r]));
  const relations: DiffRelationChange[] = [];

  for (const [key, r] of headRelKeys) {
    relations.push({
      source: r.source,
      target: r.target,
      kind: r.kind,
      title: r.title,
      status: baseRelKeys.has(key) ? 'unchanged' : 'added',
      sourceRange: r.sourceRange,
    });
  }
  for (const [key, r] of baseRelKeys) {
    if (!headRelKeys.has(key)) {
      relations.push({
        source: renameMap.get(r.source) ?? r.source,
        target: renameMap.get(r.target) ?? r.target,
        kind: r.kind,
        title: r.title,
        status: 'removed',
        sourceRange: r.sourceRange,
      });
    }
  }

  relations.sort((a, b) => `${a.source}->${a.target}`.localeCompare(`${b.source}->${b.target}`));

  return {
    baseRef: base.ref,
    headRef: head.ref,
    elements,
    relations,
  };
}

export function extractBlastRadius(diff: SemanticDiffResult, head: ArchSnapshotData): BlastRadiusSubgraph {
  const headByFqn = new Map(head.elements.map((e) => [e.fqn, e]));
  const changedElements = diff.elements.filter((e) => e.status !== 'unchanged');
  const changedSet = new Set(changedElements.map((e) => e.fqn));

  for (const r of diff.relations) {
    if (r.status !== 'unchanged') {
      changedSet.add(r.source);
      changedSet.add(r.target);
    }
  }

  const neighborFqns = new Set<string>();
  const inducedRelations: DiffRelationChange[] = [];

  for (const r of diff.relations) {
    if (changedSet.has(r.source) || changedSet.has(r.target) || r.status !== 'unchanged') {
      inducedRelations.push(r);
      if (!changedSet.has(r.source)) neighborFqns.add(r.source);
      if (!changedSet.has(r.target)) neighborFqns.add(r.target);
    }
  }

  const enclosingSet = new Set<string>();
  for (const fqn of [...changedSet, ...neighborFqns]) {
    let cur = headByFqn.get(fqn)?.parentFqn ?? null;
    while (cur !== null) {
      if (!changedSet.has(cur) && !neighborFqns.has(cur)) {
        enclosingSet.add(cur);
      }
      cur = headByFqn.get(cur)?.parentFqn ?? null;
    }
  }

  const neighbors1Hop = [...neighborFqns]
    .sort()
    .map((fqn) => headByFqn.get(fqn))
    .filter((e): e is ArchElementData => e !== undefined);

  const enclosingParents = [...enclosingSet]
    .sort()
    .map((fqn) => headByFqn.get(fqn))
    .filter((e): e is ArchElementData => e !== undefined);

  const affectedSources = new Set<string>();
  for (const el of changedElements) {
    for (const s of el.sourceFiles) affectedSources.add(s);
  }
  for (const fqn of changedSet) {
    const el = headByFqn.get(fqn);
    if (el) {
      for (const s of el.metadata.source ?? []) affectedSources.add(s);
    }
  }

  return {
    changedElements,
    neighbors1Hop,
    enclosingParents,
    inducedRelations,
    affectedSourceFiles: [...affectedSources].sort(),
  };
}

interface OkabeItoNodeStyle {
  readonly glyph: string;
  readonly stroke: string;
  readonly fill: string;
  readonly text: string;
  readonly styleAttr: string;
}

function nodeDiffStyle(status: string, theme: 'light' | 'dark'): OkabeItoNodeStyle {
  const dark = theme === 'dark';
  switch (status) {
    case 'added':
      return {
        glyph: '+ ',
        stroke: dark ? '#34d399' : '#047857',
        fill: dark ? '#064e3b' : '#ecfdf5',
        text: dark ? '#ecfdf5' : '#065f46',
        styleAttr: 'filled',
      };
    case 'removed':
      return {
        glyph: '- ',
        stroke: dark ? '#fb7185' : '#be123c',
        fill: dark ? '#4c0519' : '#fff1f2',
        text: dark ? '#ffe4e6' : '#9f1239',
        styleAttr: 'filled,dashed',
      };
    case 'modified':
      return {
        glyph: '~ ',
        stroke: dark ? '#fbbf24' : '#b45309',
        fill: dark ? '#451a03' : '#fffbeb',
        text: dark ? '#fef3c7' : '#78350f',
        styleAttr: 'filled,bold',
      };
    case 'renamed':
      return {
        glyph: '→ ',
        stroke: dark ? '#2dd4bf' : '#0f766e',
        fill: dark ? '#042f2e' : '#f0fdfa',
        text: dark ? '#ccfbf1' : '#115e59',
        styleAttr: 'filled',
      };
    default:
      return {
        glyph: '',
        stroke: dark ? '#6e7681' : '#64748b',
        fill: dark ? '#21262d' : '#f1f5f9',
        text: dark ? '#c9d1d9' : '#334155',
        styleAttr: 'filled',
      };
  }
}

function edgeDiffStyle(status: string, theme: 'light' | 'dark'): { glyph: string; color: string; style: string } {
  const dark = theme === 'dark';
  if (status === 'added') {
    return { glyph: '+ ', color: dark ? '#34d399' : '#047857', style: 'solid' };
  }
  if (status === 'removed') {
    return { glyph: '- ', color: dark ? '#fb7185' : '#be123c', style: 'dashed' };
  }
  return { glyph: '', color: dark ? '#6e7681' : '#64748b', style: 'solid' };
}

export function toCanonicalDot(
  diff: SemanticDiffResult,
  blastRadius: BlastRadiusSubgraph,
  theme: 'light' | 'dark',
): string {
  const nodes = new Map<string, { fqn: string; label: string; status: string }>();
  for (const el of blastRadius.changedElements) {
    nodes.set(el.fqn, { fqn: el.fqn, label: el.title, status: el.status });
  }
  for (const el of blastRadius.neighbors1Hop) {
    if (!nodes.has(el.fqn)) {
      nodes.set(el.fqn, { fqn: el.fqn, label: el.title, status: 'neighbor' });
    }
  }
  for (const el of blastRadius.enclosingParents) {
    if (!nodes.has(el.fqn)) {
      nodes.set(el.fqn, { fqn: el.fqn, label: el.title, status: 'parent' });
    }
  }
  for (const r of blastRadius.inducedRelations) {
    if (!nodes.has(r.source)) {
      nodes.set(r.source, { fqn: r.source, label: r.source, status: r.status === 'added' ? 'added' : 'neighbor' });
    }
    if (!nodes.has(r.target)) {
      nodes.set(r.target, { fqn: r.target, label: r.target, status: r.status === 'added' ? 'added' : 'neighbor' });
    }
  }
  if (nodes.size === 0) {
    for (const el of diff.elements.slice(0, 1)) {
      nodes.set(el.fqn, { fqn: el.fqn, label: el.title, status: el.status });
    }
  }

  const canvasBg = theme === 'dark' ? '#0d1117' : '#f8fafc';
  const lines: string[] = [
    `digraph "contrapunctum_${theme}" {`,
    `  bgcolor="${canvasBg}";`,
    '  node [shape=box, fontname="sans-serif"];',
    '  edge [fontname="sans-serif"];',
  ];
  for (const fqn of [...nodes.keys()].sort()) {
    const n = nodes.get(fqn);
    if (n) {
      const s = nodeDiffStyle(n.status, theme);
      lines.push(
        `  "${n.fqn}" [label="${s.glyph}${n.fqn}", style="${s.styleAttr}", color="${s.stroke}", fillcolor="${s.fill}", fontcolor="${s.text}"];`,
      );
    }
  }
  for (const r of blastRadius.inducedRelations) {
    const es = edgeDiffStyle(r.status, theme);
    const lbl = r.title ? `${es.glyph}${r.title}` : es.glyph.trim();
    lines.push(
      `  "${r.source}" -> "${r.target}" [label="${lbl}", color="${es.color}", fontcolor="${es.color}", style="${es.style}"];`,
    );
  }
  lines.push('}');
  return lines.join('\n');
}
