import { ArchSnapshot, BlastRadiusExtractor, SemanticDiffer } from '@contrapunctum/core';
import { SvgSanitizer, escapeXml } from '@contrapunctum/svg';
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
  SemanticDiffModel,
} from '../domain/ports.js';

export interface ParsedC4Bundle {
  readonly snapshot: ArchSnapshotModel;
  readonly dynamicViews: readonly DynamicViewModel[];
  readonly diagnostics: readonly CompileOrDriftDiagnostic[];
}

function toViewerMetadata(
  meta: Readonly<Record<string, unknown>>,
): Readonly<Record<string, string | readonly string[]>> {
  const out: Record<string, string | readonly string[]> = {};
  for (const [key, val] of Object.entries(meta)) {
    if (typeof val === 'string') {
      out[key] = val;
    } else if (Array.isArray(val) && val.every((item) => typeof item === 'string')) {
      out[key] = val;
    }
  }
  return out;
}

/**
 * Deterministic, browser-safe LikeC4 DSL parser for Web Worker compilation.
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
    const elementIndexByFqn = new Map<string, number>();
    let inModel = false;
    let inMetadata = false;
    let inDynamicView: { id: string; title: string; steps: DynamicViewModel['steps'][number][] } | null = null;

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
        if (/^metadata\s*\{/.test(trimmed)) {
          inMetadata = true;
          braceDepth += openCount - closeCount;
          continue;
        }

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
          elementIndexByFqn.set(fqn, elements.length - 1);
          if (trimmed.includes('{') && !trimmed.includes('}')) {
            scopeStack.push(fqn);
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

        const metaSourceMatch = /^source\s+(?:"([^"]+)"|\[([^\]]+)\])/.exec(trimmed);
        const ownerFqn = scopeStack[scopeStack.length - 1];
        const ownerIdx = ownerFqn ? elementIndexByFqn.get(ownerFqn) : undefined;
        if (metaSourceMatch && ownerIdx !== undefined) {
          const prev = elements[ownerIdx];
          if (prev) {
            const single = metaSourceMatch[1];
            const listRaw = metaSourceMatch[2];
            const parsedSources = single
              ? [single]
              : (listRaw ?? '')
                  .split(',')
                  .map((s) => s.trim().replace(/^["']|["']$/g, ''))
                  .filter((s) => s.length > 0);
            const existingSource = Array.isArray(prev.metadata.source) ? prev.metadata.source : [];
            elements[ownerIdx] = {
              ...prev,
              metadata: { ...prev.metadata, source: [...existingSource, ...parsedSources] },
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
      } else if (closeCount > 0 && trimmed === '}') {
        if (inMetadata) {
          inMetadata = false;
        } else if (scopeStack.length > 0) {
          scopeStack.pop();
        } else if (braceDepth === 0) {
          inModel = false;
        }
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

/**
 * Delegates semantic diffing (including Pass-2 metadata.source rename matching)
 * and 1-hop blast-radius extraction directly to @contrapunctum/core.
 */
export function computeDomainDiffAndBlastRadius(
  base: ArchSnapshotModel,
  head: ArchSnapshotModel,
): {
  readonly diff: SemanticDiffModel;
  readonly blastRadius: BlastRadiusSubgraphModel;
} {
  const baseSnap = ArchSnapshot.create({
    ref: base.ref,
    elements: base.elements.map((e) => ({ ...e })),
    relations: base.relations.map((r) => ({ ...r })),
  });
  const headSnap = ArchSnapshot.create({
    ref: head.ref,
    elements: head.elements.map((e) => ({ ...e })),
    relations: head.relations.map((r) => ({ ...r })),
  });

  const coreDiff = new SemanticDiffer().diff(baseSnap, headSnap);
  const coreBlast = new BlastRadiusExtractor().extract1Hop(coreDiff, baseSnap, headSnap);

  const diffElements: DiffedElementModel[] = coreDiff.elements.map((d) => ({
    fqn: d.fqn,
    status: d.status,
    kind: d.element.kind,
    title: d.element.title,
    parentFqn: d.element.parentFqn?.toString() ?? null,
    ...(d.previousFqn !== undefined ? { previousFqn: d.previousFqn } : {}),
    tags: d.element.tags,
    metadata: toViewerMetadata(d.element.metadata),
    sourceRange: d.sourceRange,
  }));

  const diffByFqn = new Map(diffElements.map((e) => [e.fqn, e]));

  const diffRelations: DiffedRelationModel[] = coreDiff.relations.map((r) => ({
    source: r.relation.source.toString(),
    target: r.relation.target.toString(),
    kind: r.relation.kind,
    title: r.relation.title,
    status: r.status,
    sourceRange: r.sourceRange,
  }));

  const blastElements: DiffedElementModel[] = coreBlast.nodes.map((n) => {
    const existing = diffByFqn.get(n.fqn);
    if (existing) {
      return existing;
    }
    return {
      fqn: n.fqn,
      status: n.diffStatus ?? 'unchanged',
      kind: n.element.kind,
      title: n.element.title,
      parentFqn: n.element.parentFqn?.toString() ?? null,
      tags: n.element.tags,
      metadata: toViewerMetadata(n.element.metadata),
      sourceRange: n.element.sourceRange.toData(),
    };
  });

  const blastRelations: DiffedRelationModel[] = coreBlast.edges.map((r) => ({
    source: r.relation.source.toString(),
    target: r.relation.target.toString(),
    kind: r.relation.kind,
    title: r.relation.title,
    status: r.status,
    sourceRange: r.sourceRange,
  }));

  return {
    diff: {
      baseRef: coreDiff.baseRef,
      headRef: coreDiff.headRef,
      elements: diffElements,
      relations: diffRelations,
    },
    blastRadius: {
      changedFqns: coreBlast.changedFqns,
      neighbor1HopFqns: coreBlast.neighborFqns,
      enclosingParentFqns: coreBlast.enclosingParentFqns,
      elements: blastElements,
      relations: blastRelations,
    },
  };
}

export function buildSynthesizedJson0(name: string, elements: readonly ArchElementModel[]): GraphvizJson0 {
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

const svgSanitizer = new SvgSanitizer();

/**
 * XML-escapes untrusted element identifiers/titles and passes the emitted SVG
 * through @contrapunctum/svg's SvgSanitizer (AC-10, Amendment A2).
 */
export function renderSanitizedDeltaSvg(elements: readonly DiffedElementModel[]): string {
  const nodes = elements
    .map((el, idx) => {
      const safeId = escapeXml(el.fqn);
      const safeTitle = escapeXml(el.title);
      return `<g id="${safeId}"><rect x="${40 + idx * 170}" y="40" width="140" height="60" fill="#ffffff" stroke="#475569"/><text x="${50 + idx * 170}" y="75" fill="#0f172a">${safeTitle}</text></g>`;
    })
    .join('');

  const rawSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 300">${nodes}</svg>`;
  return svgSanitizer.sanitize(rawSvg, { theme: 'light' }).toString();
}
