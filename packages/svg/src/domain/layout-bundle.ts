import type { GraphvizJson0, LayoutBundleV1 } from '@contrapunctum/core';
import { SvgDomainError } from './errors.js';
import type { LayoutBundleExporter } from './ports.js';
import type { ThemeMode, VisualDiffStatus } from './theme-palette.js';

const PT_TO_PX = 96 / 72;
const IN_TO_PX = 96;

export function round2(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return rounded === 0 ? 0 : rounded;
}

export function compareCodePoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export interface GraphvizJson0Object {
  readonly _gvid: number;
  readonly name: string;
  readonly id?: string;
  readonly pos?: string;
  readonly width?: string;
  readonly height?: string;
  readonly bb?: string;
  readonly nodes?: readonly number[];
  readonly subgraphs?: readonly number[];
  readonly [key: string]: unknown;
}

export interface GraphvizJson0Edge {
  readonly _gvid: number;
  readonly tail: number;
  readonly head: number;
  readonly id?: string;
  readonly pos?: string;
  readonly [key: string]: unknown;
}

export interface LayoutNodeBox {
  readonly fqn: string;
  readonly parentFqn: string | null;
  readonly status: VisualDiffStatus;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface LayoutEdgePath {
  readonly id: string;
  readonly sourceFqn: string;
  readonly targetFqn: string;
  readonly status: VisualDiffStatus;
  readonly points: readonly { readonly x: number; readonly y: number }[];
}

export interface NormalizedLayoutView {
  readonly viewId: string;
  readonly bounds: { readonly width: number; readonly height: number };
  readonly nodes: readonly LayoutNodeBox[];
  readonly clusters: readonly LayoutNodeBox[];
  readonly edges: readonly LayoutEdgePath[];
}

export interface EnrichedLayoutBundleV1 extends LayoutBundleV1 {
  readonly theme: ThemeMode;
  readonly normalizedViews: Readonly<Record<string, NormalizedLayoutView>>;
}

export interface BundleBuildInput {
  readonly viewId: string;
  readonly theme: ThemeMode;
  readonly baseSha: string;
  readonly headSha: string;
  readonly json0: GraphvizJson0;
  readonly nodeStatuses?: ReadonlyMap<string, VisualDiffStatus>;
  readonly nodeParents?: ReadonlyMap<string, string | null>;
  readonly edgeStatuses?: ReadonlyMap<string, VisualDiffStatus>;
}

/**
 * Immutable Value Object representing a Graphviz bounding box in points (`llx,lly,urx,ury`)
 * and converting bottom-left Graphviz coordinates into deterministic top-left screen pixels.
 */
export class BoundingBox {
  readonly llx: number;
  readonly lly: number;
  readonly urx: number;
  readonly ury: number;

  private constructor(llx: number, lly: number, urx: number, ury: number) {
    this.llx = llx;
    this.lly = lly;
    this.urx = urx;
    this.ury = ury;
  }

  static parseGraphvizBB(bb: string): BoundingBox {
    const parts = bb.trim().split(',');
    if (parts.length !== 4) {
      throw new SvgDomainError('INVALID_JSON0_BB', `Expected 4 comma-separated numbers in bb, got "${bb}"`);
    }
    const nums = parts.map((part) => Number(part.trim()));
    if (nums.some((n) => !Number.isFinite(n))) {
      throw new SvgDomainError('INVALID_JSON0_BB', `Non-finite coordinates in bb "${bb}"`);
    }
    const [llx, lly, urx, ury] = nums as [number, number, number, number];
    if (urx <= llx || ury <= lly) {
      throw new SvgDomainError('INVALID_JSON0_BB', `Non-positive bounds in bb "${bb}"`);
    }
    return new BoundingBox(llx, lly, urx, ury);
  }

  widthPoints(): number {
    return round2(this.urx - this.llx);
  }

  heightPoints(): number {
    return round2(this.ury - this.lly);
  }

  toScreenSize(): { readonly width: number; readonly height: number } {
    return {
      width: round2((this.urx - this.llx) * PT_TO_PX),
      height: round2((this.ury - this.lly) * PT_TO_PX),
    };
  }

  toScreenBox(
    pos: string,
    widthInches: string,
    heightInches: string,
  ): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
    const [cxStr, cyStr] = pos.trim().split(',');
    const cx = Number(cxStr);
    const cy = Number(cyStr);
    const wIn = Number(widthInches);
    const hIn = Number(heightInches);
    if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(wIn) || !Number.isFinite(hIn)) {
      throw new SvgDomainError(
        'INVALID_JSON0_BB',
        `Invalid node geometry pos="${pos}" w="${widthInches}" h="${heightInches}"`,
      );
    }
    const width = round2(wIn * IN_TO_PX);
    const height = round2(hIn * IN_TO_PX);
    const x = round2((cx - this.llx) * PT_TO_PX - width / 2);
    const y = round2((this.ury - cy) * PT_TO_PX - height / 2);
    return { x, y, width, height };
  }

  clusterToScreenBox(clusterBb: string): {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  } {
    const inner = BoundingBox.parseGraphvizBB(clusterBb);
    return {
      x: round2((inner.llx - this.llx) * PT_TO_PX),
      y: round2((this.ury - inner.ury) * PT_TO_PX),
      width: round2((inner.urx - inner.llx) * PT_TO_PX),
      height: round2((inner.ury - inner.lly) * PT_TO_PX),
    };
  }

  splineToScreenPoints(pos: string): readonly { readonly x: number; readonly y: number }[] {
    const tokens = pos
      .trim()
      .split(/\s+/)
      .filter((t) => t.length > 0);
    const points: { readonly x: number; readonly y: number }[] = [];
    let endPoint: { readonly x: number; readonly y: number } | null = null;
    for (const token of tokens) {
      let coords = token;
      let isEnd = false;
      if (token.startsWith('e,')) {
        coords = token.slice(2);
        isEnd = true;
      } else if (token.startsWith('s,')) {
        coords = token.slice(2);
      }
      const [pxStr, pyStr] = coords.split(',');
      const px = Number(pxStr);
      const py = Number(pyStr);
      if (Number.isFinite(px) && Number.isFinite(py)) {
        const pt = {
          x: round2((px - this.llx) * PT_TO_PX),
          y: round2((this.ury - py) * PT_TO_PX),
        };
        if (isEnd) {
          endPoint = pt;
        } else {
          points.push(pt);
        }
      }
    }
    if (endPoint !== null) {
      points.push(endPoint);
    }
    return points;
  }
}

function asJson0Objects(raw: readonly Record<string, unknown>[] | undefined): readonly GraphvizJson0Object[] {
  if (!raw) {
    return [];
  }
  return raw.filter((item): item is GraphvizJson0Object & Record<string, unknown> => {
    return typeof item._gvid === 'number' && typeof item.name === 'string';
  });
}

function asJson0Edges(raw: readonly Record<string, unknown>[] | undefined): readonly GraphvizJson0Edge[] {
  if (!raw) {
    return [];
  }
  return raw.filter((item): item is GraphvizJson0Edge & Record<string, unknown> => {
    return typeof item._gvid === 'number' && typeof item.tail === 'number' && typeof item.head === 'number';
  });
}

function canonicalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJson);
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sortedKeys = Object.keys(record).sort(compareCodePoint);
    const out: Record<string, unknown> = {};
    for (const key of sortedKeys) {
      const val = record[key];
      if (val !== undefined) {
        out[key] = canonicalizeJson(val);
      }
    }
    return out;
  }
  return value;
}

/**
 * Immutable domain document wrapping raw Graphviz `json0` and normalized
 * top-left screen coordinates in `EnrichedLayoutBundleV1`.
 */
export class LayoutBundleDocument {
  private readonly bundle: EnrichedLayoutBundleV1;

  private constructor(bundle: EnrichedLayoutBundleV1) {
    this.bundle = bundle;
  }

  static fromGraphvizJson0(input: BundleBuildInput): LayoutBundleDocument {
    if (!input.json0.bb) {
      throw new SvgDomainError('INVALID_JSON0_BB', 'Graphviz json0 output is missing root "bb"');
    }
    const rootBb = BoundingBox.parseGraphvizBB(input.json0.bb);
    const objects = asJson0Objects(input.json0.objects);
    const rawEdges = asJson0Edges(input.json0.edges);

    const gvidToFqn = new Map<number, string>();
    const nodes: LayoutNodeBox[] = [];
    const clusters: LayoutNodeBox[] = [];

    for (const obj of objects) {
      const id = obj.id;
      if (!id) {
        continue;
      }
      if (id.startsWith('cluster:')) {
        if (!obj.bb) {
          continue;
        }
        const fqn = id.slice('cluster:'.length);
        const box = rootBb.clusterToScreenBox(obj.bb);
        clusters.push({
          fqn,
          parentFqn: input.nodeParents?.get(fqn) ?? null,
          status: input.nodeStatuses?.get(fqn) ?? 'unchanged',
          ...box,
        });
        continue;
      }
      if (id === '__cp_zero_delta__') {
        continue;
      }
      gvidToFqn.set(obj._gvid, id);
      if (obj.pos && obj.width && obj.height) {
        const box = rootBb.toScreenBox(obj.pos, obj.width, obj.height);
        nodes.push({
          fqn: id,
          parentFqn: input.nodeParents?.get(id) ?? null,
          status: input.nodeStatuses?.get(id) ?? 'unchanged',
          ...box,
        });
      }
    }

    nodes.sort((a, b) => compareCodePoint(a.fqn, b.fqn));
    clusters.sort((a, b) => compareCodePoint(a.fqn, b.fqn));

    const edges: LayoutEdgePath[] = [];
    for (const edge of rawEdges) {
      const sourceFqn = gvidToFqn.get(edge.tail);
      const targetFqn = gvidToFqn.get(edge.head);
      if (!sourceFqn || !targetFqn) {
        continue;
      }
      const edgeId = edge.id ?? `${sourceFqn}->${targetFqn}`;
      const points = edge.pos ? rootBb.splineToScreenPoints(edge.pos) : [];
      edges.push({
        id: edgeId,
        sourceFqn,
        targetFqn,
        status: input.edgeStatuses?.get(edgeId) ?? 'unchanged',
        points,
      });
    }

    edges.sort(
      (a, b) =>
        compareCodePoint(a.sourceFqn, b.sourceFqn) ||
        compareCodePoint(a.targetFqn, b.targetFqn) ||
        compareCodePoint(a.id, b.id),
    );

    const normalizedView: NormalizedLayoutView = {
      viewId: input.viewId,
      bounds: rootBb.toScreenSize(),
      nodes,
      clusters,
      edges,
    };

    const canonicalJson0: GraphvizJson0 = {
      name: input.json0.name,
      bb: input.json0.bb,
      objects: [...objects].sort((a, b) => compareCodePoint(a.id ?? a.name, b.id ?? b.name)),
      edges: [...rawEdges].sort((a, b) => compareCodePoint(a.id ?? '', b.id ?? '')),
    };

    const bundle: EnrichedLayoutBundleV1 = {
      schemaVersion: '1.0',
      baseSha: input.baseSha,
      headSha: input.headSha,
      theme: input.theme,
      views: { [input.viewId]: canonicalJson0 },
      normalizedViews: { [input.viewId]: normalizedView },
    };

    return new LayoutBundleDocument(bundle);
  }

  toBundle(): EnrichedLayoutBundleV1 {
    return this.bundle;
  }

  normalizedView(viewId: string): NormalizedLayoutView | undefined {
    return this.bundle.normalizedViews[viewId];
  }

  serialize(): string {
    return JSON.stringify(canonicalizeJson(this.bundle), null, 2);
  }
}

export class CanonicalLayoutBundleExporter implements LayoutBundleExporter {
  buildBundle(input: BundleBuildInput): EnrichedLayoutBundleV1 {
    return LayoutBundleDocument.fromGraphvizJson0(input).toBundle();
  }

  serializeBundle(bundle: EnrichedLayoutBundleV1): string {
    return JSON.stringify(canonicalizeJson(bundle), null, 2);
  }
}
