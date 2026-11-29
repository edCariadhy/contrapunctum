import type {
  ArchSnapshot,
  BlastRadiusNode,
  BlastRadiusSubgraph,
  DiffedRelation,
  SemanticDiffResult,
  SvgRenderOptions,
} from '@contrapunctum/core';
import { SvgDomainError } from './errors.js';
import { compareCodePoint } from './layout-bundle.js';
import type { CanonicalDotDocument, DotSerializer } from './ports.js';
import { escapeXml, stripControlChars } from './svg-sanitizer.js';
import { type DiffVisualStyle, ThemePalette, type VisualDiffStatus } from './theme-palette.js';
import type { DeltaSvgRenderOptions } from './types.js';

interface GraphNodeEntry {
  readonly fqn: string;
  readonly parentFqn: string | null;
  readonly title: string;
  readonly kind: string;
  readonly status: VisualDiffStatus;
  readonly previousFqn?: string;
  readonly isCluster: boolean;
}

interface GraphEdgeEntry {
  readonly id: string;
  readonly sourceFqn: string;
  readonly targetFqn: string;
  readonly kind: string;
  readonly title: string;
  readonly status: VisualDiffStatus;
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function safeDotSlug(fqn: string): string {
  const cleaned = fqn.replace(/[^a-zA-Z0-9_]/g, '_');
  return `${cleaned}_${fnv1aHex(fqn)}`;
}

function escapeDotQuoted(value: string): string {
  return stripControlChars(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

function escapeHtmlText(value: string): string {
  return escapeXml(stripControlChars(value));
}

function resolveVisualStatus(node: BlastRadiusNode): VisualDiffStatus {
  if (node.role === 'neighbor-1hop') {
    return 'neighbor';
  }
  if (node.role === 'enclosing-parent') {
    return node.diffStatus ?? 'unchanged';
  }
  return node.diffStatus ?? 'modified';
}

function applyHexAlpha(hex: string, opacity: number): string {
  if (opacity >= 1) {
    return hex;
  }
  const clamped = Math.max(0, Math.min(1, opacity));
  const alphaHex = Math.round(clamped * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex}${alphaHex}`;
}

function formatNodeHtmlLabel(
  entry: GraphNodeEntry,
  style: DiffVisualStyle,
  includeBadges: boolean,
  textColor: string,
): string {
  const safeTitle = escapeHtmlText(entry.title);
  const safeKind = escapeHtmlText(entry.kind);

  let headline: string;
  if (!includeBadges || style.glyph.length === 0) {
    headline = style.strikethrough ? `<S>${safeTitle}</S>` : `<B>${safeTitle}</B>`;
  } else if (entry.status === 'renamed' && entry.previousFqn) {
    const prevShort = escapeHtmlText(entry.previousFqn.split('.').pop() ?? entry.previousFqn);
    headline = `<B>[${escapeHtmlText(style.glyph)}]</B> ${prevShort} → <B>${safeTitle}</B>`;
  } else if (style.strikethrough) {
    headline = `<B>[${escapeHtmlText(style.glyph)}]</B> <S>${safeTitle}</S>`;
  } else {
    headline = `<B>[${escapeHtmlText(style.glyph)}]</B> <B>${safeTitle}</B>`;
  }

  return `<<FONT POINT-SIZE="12" COLOR="${textColor}">${headline}</FONT><BR/><FONT POINT-SIZE="9" COLOR="${textColor}">${safeKind}</FONT>>`;
}

function emitNodeStatement(
  entry: GraphNodeEntry,
  palette: ThemePalette,
  includeBadges: boolean,
  indent: string,
): string {
  const style = palette.styleFor(entry.status);
  const dotId = `n_${safeDotSlug(entry.fqn)}`;
  const styleParts = ['filled', 'rounded'];
  if (style.strokeStyle === 'dashed') {
    styleParts.push('dashed');
  }
  const strokeColor = applyHexAlpha(style.stroke, style.opacity);
  const fillColor = applyHexAlpha(style.fill, style.opacity);
  const textColor = applyHexAlpha(style.text, style.opacity);

  const attrs: string[] = [
    `id="${escapeDotQuoted(entry.fqn)}"`,
    `label=${formatNodeHtmlLabel(entry, style, includeBadges, textColor)}`,
    'shape=box',
    `style="${styleParts.join(',')}"`,
    `color="${strokeColor}"`,
    `fillcolor="${fillColor}"`,
    `fontcolor="${textColor}"`,
    `penwidth=${style.strokeWidth}`,
  ];
  if (style.strokeStyle === 'double') {
    attrs.push('peripheries=2');
  }
  return `${indent}"${dotId}" [${attrs.join(', ')}];`;
}

function emitEdgeStatement(edge: GraphEdgeEntry, palette: ThemePalette, includeBadges: boolean): string {
  const style = palette.styleFor(edge.status);
  const srcId = `n_${safeDotSlug(edge.sourceFqn)}`;
  const tgtId = `n_${safeDotSlug(edge.targetFqn)}`;
  const rawLabel = includeBadges ? style.formatEdgeLabel(edge.title) : edge.title;
  const safeLabel = escapeHtmlText(rawLabel);

  const strokeColor = applyHexAlpha(style.stroke, style.opacity);
  const textColor = applyHexAlpha(style.text, style.opacity);
  const edgeStyle = edge.status === 'removed' ? 'dashed' : edge.status === 'added' ? 'bold' : 'solid';
  const attrs: string[] = [
    `id="${escapeDotQuoted(edge.id)}"`,
    `color="${strokeColor}"`,
    `fontcolor="${textColor}"`,
    `style="${edgeStyle}"`,
    `penwidth=${edge.status === 'added' || edge.status === 'modified' ? 2 : 1.25}`,
  ];
  if (safeLabel.length > 0) {
    attrs.push(`label=<<FONT POINT-SIZE="10" COLOR="${textColor}">${safeLabel}</FONT>>`);
  }
  return `  "${srcId}" -> "${tgtId}" [${attrs.join(', ')}];`;
}

/**
 * Aggregate Root & Factory owning deterministic, injection-safe Graphviz DOT emission
 * from `BlastRadiusSubgraph` or full-view `ArchSnapshot` + `SemanticDiffResult`.
 */
export class CanonicalDotGraph {
  private readonly document: CanonicalDotDocument;

  private constructor(document: CanonicalDotDocument) {
    this.document = document;
  }

  static fromBlastRadius(
    subgraph: BlastRadiusSubgraph,
    palette: ThemePalette,
    options: DeltaSvgRenderOptions | SvgRenderOptions,
    renameMap?: ReadonlyMap<string, string>,
  ): CanonicalDotGraph {
    palette.assertWcagAA();
    const includeBadges = options.includeBadges ?? true;
    const isZeroDelta = subgraph.changedFqns.length === 0 && subgraph.edges.length === 0;

    if (isZeroDelta) {
      return new CanonicalDotGraph(buildZeroDeltaDocument(palette, options));
    }

    const nodeFqns = new Set(subgraph.nodes.map((n) => n.fqn));
    const edgeEndpoints = new Set<string>();
    for (const rel of subgraph.edges) {
      const src = rel.relation.source.toString();
      const tgt = rel.relation.target.toString();
      if (!nodeFqns.has(src) || !nodeFqns.has(tgt)) {
        throw new SvgDomainError(
          'INVALID_SUBGRAPH',
          `Edge "${rel.canonicalKey}" references node outside BlastRadiusSubgraph (${src} -> ${tgt})`,
        );
      }
      edgeEndpoints.add(src);
      edgeEndpoints.add(tgt);
    }

    const childrenByParent = new Map<string, string[]>();
    for (const node of subgraph.nodes) {
      const parent = node.element.parentFqn?.toString() ?? null;
      if (parent && nodeFqns.has(parent)) {
        const list = childrenByParent.get(parent) ?? [];
        list.push(node.fqn);
        childrenByParent.set(parent, list);
      }
    }

    const entries = subgraph.nodes
      .map((node): GraphNodeEntry => {
        const fqn = node.fqn.trim();
        if (fqn.length === 0) {
          throw new SvgDomainError('INVALID_SUBGRAPH', 'BlastRadiusSubgraph node FQN cannot be empty');
        }
        const status = resolveVisualStatus(node);
        const hasChildren = (childrenByParent.get(fqn)?.length ?? 0) > 0;
        const isCluster = node.role === 'enclosing-parent' || (hasChildren && !edgeEndpoints.has(fqn));
        const previousFqn = renameMap?.get(fqn);
        return {
          fqn,
          parentFqn: node.element.parentFqn?.toString() ?? null,
          title: node.element.title,
          kind: node.element.kind,
          status,
          ...(previousFqn !== undefined ? { previousFqn } : {}),
          isCluster,
        };
      })
      .sort((a, b) => compareCodePoint(a.fqn, b.fqn));

    const edges = mapAndSortEdges(subgraph.edges);
    const doc = serializeEntriesToDot(entries, edges, palette, includeBadges, options);
    return new CanonicalDotGraph(doc);
  }

  static fromFullView(
    snapshot: ArchSnapshot,
    diff: SemanticDiffResult,
    palette: ThemePalette,
    options: DeltaSvgRenderOptions | SvgRenderOptions,
  ): CanonicalDotGraph {
    palette.assertWcagAA();
    const includeBadges = options.includeBadges ?? true;
    const statusMap = new Map<string, VisualDiffStatus>();
    const prevMap = new Map<string, string>();

    for (const el of diff.elements) {
      statusMap.set(el.fqn, el.status);
      if (el.previousFqn) {
        prevMap.set(el.fqn, el.previousFqn);
      }
    }

    const allElements = snapshot.elementsSorted();
    if (allElements.length === 0) {
      return new CanonicalDotGraph(buildZeroDeltaDocument(palette, options));
    }

    const elementFqns = new Set(allElements.map((e) => e.fqn.toString()));
    const edgeEndpoints = new Set<string>();
    for (const rel of diff.relations) {
      edgeEndpoints.add(rel.relation.source.toString());
      edgeEndpoints.add(rel.relation.target.toString());
    }

    const childrenByParent = new Map<string, string[]>();
    for (const el of allElements) {
      const parent = el.parentFqn?.toString() ?? null;
      if (parent && elementFqns.has(parent)) {
        const list = childrenByParent.get(parent) ?? [];
        list.push(el.fqn.toString());
        childrenByParent.set(parent, list);
      }
    }

    const entries: GraphNodeEntry[] = allElements
      .map((el): GraphNodeEntry => {
        const fqn = el.fqn.toString();
        const hasChildren = (childrenByParent.get(fqn)?.length ?? 0) > 0;
        const previousFqn = prevMap.get(fqn);
        return {
          fqn,
          parentFqn: el.parentFqn?.toString() ?? null,
          title: el.title,
          kind: el.kind,
          status: statusMap.get(fqn) ?? 'unchanged',
          ...(previousFqn !== undefined ? { previousFqn } : {}),
          isCluster: hasChildren && !edgeEndpoints.has(fqn),
        };
      })
      .sort((a, b) => compareCodePoint(a.fqn, b.fqn));

    const validEdges = diff.relations.filter(
      (r) => elementFqns.has(r.relation.source.toString()) && elementFqns.has(r.relation.target.toString()),
    );
    const edges = mapAndSortEdges(validEdges);
    return new CanonicalDotGraph(serializeEntriesToDot(entries, edges, palette, includeBadges, options));
  }

  toDot(): string {
    return this.document.dot;
  }

  toDocument(): CanonicalDotDocument {
    return this.document;
  }
}

function mapAndSortEdges(relations: readonly DiffedRelation[]): readonly GraphEdgeEntry[] {
  return relations
    .map((rel): GraphEdgeEntry => {
      const sourceFqn = rel.relation.source.toString();
      const targetFqn = rel.relation.target.toString();
      return {
        id: `edge:${sourceFqn}->${targetFqn}:${rel.relation.kind}:${rel.relation.title}`,
        sourceFqn,
        targetFqn,
        kind: rel.relation.kind,
        title: rel.relation.title,
        status: rel.status,
      };
    })
    .sort(
      (a, b) =>
        compareCodePoint(a.sourceFqn, b.sourceFqn) ||
        compareCodePoint(a.targetFqn, b.targetFqn) ||
        compareCodePoint(a.kind, b.kind) ||
        compareCodePoint(a.title, b.title) ||
        compareCodePoint(a.status, b.status),
    );
}

function serializeEntriesToDot(
  entries: readonly GraphNodeEntry[],
  edges: readonly GraphEdgeEntry[],
  palette: ThemePalette,
  includeBadges: boolean,
  options: DeltaSvgRenderOptions | SvgRenderOptions,
): CanonicalDotDocument {
  const byFqn = new Map(entries.map((e) => [e.fqn, e]));
  const nodeStatuses = new Map<string, VisualDiffStatus>();
  const nodeParents = new Map<string, string | null>();
  const edgeStatuses = new Map<string, VisualDiffStatus>();

  for (const entry of entries) {
    nodeStatuses.set(entry.fqn, entry.status);
    nodeParents.set(entry.fqn, entry.parentFqn);
  }
  for (const edge of edges) {
    edgeStatuses.set(edge.id, edge.status);
  }

  const childrenOf = new Map<string | null, GraphNodeEntry[]>();
  for (const entry of entries) {
    const parentKey =
      entry.parentFqn && byFqn.has(entry.parentFqn) && byFqn.get(entry.parentFqn)?.isCluster ? entry.parentFqn : null;
    const list = childrenOf.get(parentKey) ?? [];
    list.push(entry);
    childrenOf.set(parentKey, list);
  }

  const lines: string[] = [
    'digraph contrapunctum_delta {',
    '  rankdir=TB;',
    '  compound=true;',
    '  fontname="Inter, Helvetica, Arial, sans-serif";',
    `  bgcolor="${palette.bgCanvas}";`,
    '  pad="0.35";',
    '  nodesep="0.55";',
    '  ranksep="0.7";',
    '  splines="polyline";',
    '  node [fontname="Inter, Helvetica, Arial, sans-serif"];',
    '  edge [fontname="Inter, Helvetica, Arial, sans-serif"];',
  ];

  const graphLabel = 'title' in options && options.title ? escapeHtmlText(options.title) : '';
  if (graphLabel.length > 0) {
    lines.push(`  labelloc="t";`);
    lines.push(`  label=<<FONT POINT-SIZE="13" COLOR="${palette.textPrimary}"><B>${graphLabel}</B></FONT>>;`);
  }

  const emitTree = (parentKey: string | null, indent: string): void => {
    const children = (childrenOf.get(parentKey) ?? []).sort((a, b) => compareCodePoint(a.fqn, b.fqn));
    for (const child of children) {
      if (child.isCluster) {
        const clusterStyle = child.status === 'unchanged' ? palette.clusterStyle() : palette.styleFor(child.status);
        const clusterName = `cluster_${safeDotSlug(child.fqn)}`;
        const badgePrefix =
          includeBadges && clusterStyle.glyph.length > 0 ? `[${escapeHtmlText(clusterStyle.glyph)}] ` : '';
        lines.push(`${indent}subgraph "${clusterName}" {`);
        lines.push(`${indent}  id="cluster:${escapeDotQuoted(child.fqn)}";`);
        lines.push(
          `${indent}  label=<<FONT POINT-SIZE="11" COLOR="${clusterStyle.text}"><B>${badgePrefix}${escapeHtmlText(child.title)}</B></FONT>>;`,
        );
        lines.push(`${indent}  style="filled,${clusterStyle.strokeStyle === 'dashed' ? 'dashed' : 'solid'}";`);
        lines.push(`${indent}  color="${clusterStyle.stroke}";`);
        lines.push(`${indent}  fillcolor="${clusterStyle.fill}";`);
        lines.push(`${indent}  penwidth=${clusterStyle.strokeWidth};`);
        emitTree(child.fqn, `${indent}  `);
        lines.push(`${indent}}`);
      } else {
        lines.push(emitNodeStatement(child, palette, includeBadges, indent));
      }
    }
  };

  emitTree(null, '  ');

  for (const edge of edges) {
    lines.push(emitEdgeStatement(edge, palette, includeBadges));
  }

  lines.push('}');

  const canonicalNodeOrder = entries.filter((e) => !e.isCluster).map((e) => e.fqn);

  return {
    dot: lines.join('\n'),
    canonicalNodeOrder,
    isZeroDelta: false,
    nodeStatuses,
    nodeParents,
    edgeStatuses,
  };
}

function buildZeroDeltaDocument(
  palette: ThemePalette,
  options: DeltaSvgRenderOptions | SvgRenderOptions,
): CanonicalDotDocument {
  const titleText =
    'title' in options && options.title
      ? `${escapeHtmlText(options.title)} — No architectural delta between refs`
      : 'No architectural delta between refs';
  const dot = [
    'digraph contrapunctum_delta {',
    '  rankdir=TB;',
    '  fontname="Inter, Helvetica, Arial, sans-serif";',
    `  bgcolor="${palette.bgCanvas}";`,
    '  pad="0.35";',
    `  "__cp_zero_delta__" [id="__cp_zero_delta__", shape=box, style="filled,rounded", color="${palette.borderDefault}", fillcolor="${palette.bgSurface}", fontcolor="${palette.textPrimary}", label=<<FONT POINT-SIZE="12" COLOR="${palette.textPrimary}">${titleText}</FONT>>];`,
    '}',
  ].join('\n');

  return {
    dot,
    canonicalNodeOrder: [],
    isZeroDelta: true,
    nodeStatuses: new Map(),
    nodeParents: new Map(),
    edgeStatuses: new Map(),
  };
}

export class CanonicalDotSerializer implements DotSerializer {
  serializeDelta(subgraph: BlastRadiusSubgraph, options: SvgRenderOptions): CanonicalDotDocument {
    const palette = ThemePalette.forMode(options.theme);
    return CanonicalDotGraph.fromBlastRadius(subgraph, palette, options).toDocument();
  }

  serializeFullView(snapshot: ArchSnapshot, diff: SemanticDiffResult, options: SvgRenderOptions): CanonicalDotDocument {
    const palette = ThemePalette.forMode(options.theme);
    return CanonicalDotGraph.fromFullView(snapshot, diff, palette, options).toDocument();
  }
}
