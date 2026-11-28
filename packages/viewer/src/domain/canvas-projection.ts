// packages/viewer/src/domain/canvas-projection.ts — Pure Canvas Projection & Dynamic Spotlight Policies
// Zero imports of react, dompurify, window, document, localStorage, sessionStorage, fetch, Worker, or node:*.

import type {
  ArchSnapshotModel,
  BlastRadiusSubgraphModel,
  DiffStatus,
  DiffedElementModel,
  DiffedRelationModel,
  DynamicViewModel,
  DynamicViewStep,
  GraphvizJson0,
  GraphvizJson0Object,
  Rect,
  SemanticDiffModel,
  SourceRange,
} from './ports.js';
import { NodeGeometry } from './value-objects.js';

export type VisualDiffBadge = '+' | '-' | '~' | '→' | '';

export interface ProjectedNode {
  readonly fqn: string;
  readonly title: string;
  readonly kind: string;
  readonly parentFqn: string | null;
  readonly status: DiffStatus;
  readonly role: 'changed' | 'neighbor-1hop' | 'enclosing-parent' | 'unchanged';
  readonly previousFqn?: string;
  readonly badge: VisualDiffBadge;
  readonly geometry: NodeGeometry;
  readonly opacity: number;
  readonly sourceRange: SourceRange;
  readonly metadata: Readonly<Record<string, string | readonly string[]>>;
  readonly tags: readonly string[];
  readonly description?: string;
}

export interface ProjectedEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly kind: string;
  readonly title: string;
  readonly status: Exclude<DiffStatus, 'modified' | 'renamed'>;
  readonly badge: '+' | '-' | '';
  readonly opacity: number;
  readonly sourceRange: SourceRange;
}

export interface ProjectedCanvasGraph {
  readonly scope: 'delta-1hop' | 'full-diff';
  readonly nodes: readonly ProjectedNode[];
  readonly edges: readonly ProjectedEdge[];
}

export interface DynamicSpotlightResult {
  readonly stepIndex: number;
  readonly activeStep: DynamicViewStep | null;
  readonly nodeOpacities: ReadonlyMap<string, number>;
  readonly edgeOpacities: ReadonlyMap<string, number>;
  readonly activeBounds: Rect | null;
}

const DEFAULT_NODE_WIDTH = 160;
const DEFAULT_NODE_HEIGHT = 72;

function compareCodePoint(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function badgeForDiffStatus(status: DiffStatus): VisualDiffBadge {
  switch (status) {
    case 'added':
      return '+';
    case 'removed':
      return '-';
    case 'modified':
      return '~';
    case 'renamed':
      return '→';
    case 'unchanged':
      return '';
  }
}

export function opacityForDiffStatus(status: DiffStatus, isNeighbor = false): number {
  if (status === 'removed') {
    return 0.65;
  }
  if (status === 'unchanged' || isNeighbor) {
    return 0.75;
  }
  return 1;
}

function parseJson0ObjectRect(obj: GraphvizJson0Object): Rect | null {
  const rec = obj as unknown as Readonly<Record<string, unknown>>;
  if (typeof rec.x === 'number' && typeof rec.y === 'number' && Number.isFinite(rec.x) && Number.isFinite(rec.y)) {
    const w = typeof rec.width === 'number' && rec.width > 0 ? rec.width : DEFAULT_NODE_WIDTH;
    const h = typeof rec.height === 'number' && rec.height > 0 ? rec.height : DEFAULT_NODE_HEIGHT;
    return { x: rec.x, y: rec.y, width: w, height: h };
  }

  if (typeof obj.pos === 'string') {
    const parts = obj.pos.split(',').map((p) => Number.parseFloat(p.trim()));
    const x = parts[0];
    const y = parts[1];
    if (x !== undefined && y !== undefined && Number.isFinite(x) && Number.isFinite(y)) {
      const parsedW = obj.width !== undefined ? Number.parseFloat(obj.width) * 72 : DEFAULT_NODE_WIDTH;
      const parsedH = obj.height !== undefined ? Number.parseFloat(obj.height) * 72 : DEFAULT_NODE_HEIGHT;
      return {
        x,
        y,
        width: Number.isFinite(parsedW) && parsedW > 0 ? parsedW : DEFAULT_NODE_WIDTH,
        height: Number.isFinite(parsedH) && parsedH > 0 ? parsedH : DEFAULT_NODE_HEIGHT,
      };
    }
  }

  return null;
}

export function extractJson0Positions(json0: GraphvizJson0 | undefined): ReadonlyMap<string, Rect> {
  const map = new Map<string, Rect>();
  if (!json0?.objects) {
    return map;
  }
  for (const obj of json0.objects) {
    const key = obj.id && obj.id.length > 0 ? obj.id : obj.name;
    if (!key) continue;
    const rect = parseJson0ObjectRect(obj);
    if (rect) {
      map.set(key, rect);
    }
  }
  return map;
}

function toProjectedEdge(rel: DiffedRelationModel): ProjectedEdge {
  const badge: '+' | '-' | '' = rel.status === 'added' ? '+' : rel.status === 'removed' ? '-' : '';
  return {
    id: `${rel.source}->${rel.target}:${rel.kind}:${rel.title}`,
    source: rel.source,
    target: rel.target,
    kind: rel.kind,
    title: rel.title,
    status: rel.status,
    badge,
    opacity: rel.status === 'removed' ? 0.65 : rel.status === 'unchanged' ? 0.75 : 1,
    sourceRange: rel.sourceRange,
  };
}

export interface CanvasProjectionInput {
  readonly baseSnapshot: ArchSnapshotModel;
  readonly headSnapshot: ArchSnapshotModel;
  readonly diff: SemanticDiffModel;
  readonly blastRadius: BlastRadiusSubgraphModel;
  readonly baseLayoutJson0: GraphvizJson0;
  readonly deltaLayoutJson0: GraphvizJson0;
}

export interface CanvasProjectionStrategy {
  project(input: CanvasProjectionInput): ProjectedCanvasGraph;
}

/**
 * Projects focused 1-hop PR delta subgraphs using the delta Graphviz json0 layout.
 */
export class DeltaOneHopProjectionPolicy implements CanvasProjectionStrategy {
  project(input: CanvasProjectionInput): ProjectedCanvasGraph {
    const positions = extractJson0Positions(input.deltaLayoutJson0);
    const changedSet = new Set(input.blastRadius.changedFqns);
    const neighborSet = new Set(input.blastRadius.neighbor1HopFqns);
    const parentSet = new Set(input.blastRadius.enclosingParentFqns);

    const sortedElements = [...input.blastRadius.elements].sort((a, b) => compareCodePoint(a.fqn, b.fqn));
    const placedObstacles: NodeGeometry[] = [];
    const nodes: ProjectedNode[] = [];

    for (let idx = 0; idx < sortedElements.length; idx += 1) {
      const el = sortedElements[idx];
      if (!el) continue;
      const existing = positions.get(el.fqn);
      const rawGeometry = existing
        ? NodeGeometry.create({ fqn: el.fqn, ...existing })
        : NodeGeometry.create({
            fqn: el.fqn,
            x: (idx % 4) * 220,
            y: Math.floor(idx / 4) * 140,
            width: DEFAULT_NODE_WIDTH,
            height: DEFAULT_NODE_HEIGHT,
          }).nudgeAwayFrom(placedObstacles, 32, 16);

      placedObstacles.push(rawGeometry);
      const role: ProjectedNode['role'] = changedSet.has(el.fqn)
        ? 'changed'
        : neighborSet.has(el.fqn)
          ? 'neighbor-1hop'
          : parentSet.has(el.fqn)
            ? 'enclosing-parent'
            : 'unchanged';

      nodes.push({
        fqn: el.fqn,
        title: el.title,
        kind: el.kind,
        parentFqn: el.parentFqn,
        status: el.status,
        role,
        ...(el.previousFqn !== undefined ? { previousFqn: el.previousFqn } : {}),
        badge: badgeForDiffStatus(el.status),
        geometry: rawGeometry,
        opacity: opacityForDiffStatus(el.status, role === 'neighbor-1hop'),
        sourceRange: el.sourceRange,
        metadata: el.metadata,
        tags: el.tags,
        ...(el.description !== undefined ? { description: el.description } : {}),
      });
    }

    const edges = [...input.blastRadius.relations]
      .sort((a, b) => compareCodePoint(`${a.source}->${a.target}`, `${b.source}->${b.target}`))
      .map(toProjectedEdge);

    return {
      scope: 'delta-1hop',
      nodes,
      edges,
    };
  }
}

/**
 * Full-View Diff Mode projection policy (AC-5, M5.1, M5.2):
 * - Pins exact base json0 (x, y) coordinates (delta === 0) for all unchanged, modified, renamed, and removed nodes.
 * - Places added nodes at the arithmetic centroid of their 1-hop neighbors (or canvas origin grid if isolated)
 *   and deterministically nudges colliding AABBs so added nodes never overlap.
 */
export class FullViewPinnedProjectionPolicy implements CanvasProjectionStrategy {
  project(input: CanvasProjectionInput): ProjectedCanvasGraph {
    const basePositions = extractJson0Positions(input.baseLayoutJson0);
    const neighborSet = new Set(input.blastRadius.neighbor1HopFqns);
    const changedSet = new Set(input.blastRadius.changedFqns);

    const sortedElements = [...input.diff.elements].sort((a, b) => compareCodePoint(a.fqn, b.fqn));
    const fixedElements: DiffedElementModel[] = [];
    const addedElements: DiffedElementModel[] = [];

    for (const el of sortedElements) {
      if (el.status === 'added') {
        addedElements.push(el);
      } else {
        fixedElements.push(el);
      }
    }

    const placedByFqn = new Map<string, NodeGeometry>();
    const placedObstacles: NodeGeometry[] = [];
    const projectedMap = new Map<string, ProjectedNode>();

    // Phase 1: Pin every non-added node to its exact base json0 (x, y) coordinate (M5.1).
    for (let idx = 0; idx < fixedElements.length; idx += 1) {
      const el = fixedElements[idx];
      if (!el) continue;
      const lookupFqn = el.status === 'renamed' && el.previousFqn ? el.previousFqn : el.fqn;
      const pinned = basePositions.get(lookupFqn) ?? basePositions.get(el.fqn);

      const geometry = pinned
        ? NodeGeometry.create({ fqn: el.fqn, ...pinned })
        : NodeGeometry.create({
            fqn: el.fqn,
            x: (idx % 4) * 220,
            y: Math.floor(idx / 4) * 140,
            width: DEFAULT_NODE_WIDTH,
            height: DEFAULT_NODE_HEIGHT,
          }).nudgeAwayFrom(placedObstacles, 32, 16);

      placedByFqn.set(el.fqn, geometry);
      placedObstacles.push(geometry);

      const role: ProjectedNode['role'] = changedSet.has(el.fqn)
        ? 'changed'
        : neighborSet.has(el.fqn)
          ? 'neighbor-1hop'
          : 'unchanged';

      projectedMap.set(el.fqn, {
        fqn: el.fqn,
        title: el.title,
        kind: el.kind,
        parentFqn: el.parentFqn,
        status: el.status,
        role,
        ...(el.previousFqn !== undefined ? { previousFqn: el.previousFqn } : {}),
        badge: badgeForDiffStatus(el.status),
        geometry,
        opacity: opacityForDiffStatus(el.status, role === 'neighbor-1hop'),
        sourceRange: el.sourceRange,
        metadata: el.metadata,
        tags: el.tags,
        ...(el.description !== undefined ? { description: el.description } : {}),
      });
    }

    // Build adjacency map from diff relations + head snapshot relations for neighbor centroid placement.
    const neighborAdjacency = new Map<string, Set<string>>();
    const addEdge = (a: string, b: string) => {
      let setA = neighborAdjacency.get(a);
      if (!setA) {
        setA = new Set();
        neighborAdjacency.set(a, setA);
      }
      setA.add(b);
      let setB = neighborAdjacency.get(b);
      if (!setB) {
        setB = new Set();
        neighborAdjacency.set(b, setB);
      }
      setB.add(a);
    };

    for (const rel of input.diff.relations) {
      addEdge(rel.source, rel.target);
    }
    for (const rel of input.headSnapshot.relations) {
      addEdge(rel.source, rel.target);
    }

    // Phase 2: Place added nodes at 1-hop neighbor centroid + deterministic AABB collision nudging (M5.2).
    for (let idx = 0; idx < addedElements.length; idx += 1) {
      const el = addedElements[idx];
      if (!el) continue;

      const neighbors = [...(neighborAdjacency.get(el.fqn) ?? [])].sort(compareCodePoint);
      const placedNeighbors: NodeGeometry[] = [];
      for (const nFqn of neighbors) {
        const g = placedByFqn.get(nFqn);
        if (g) placedNeighbors.push(g);
      }

      let targetX = (idx % 4) * 200;
      let targetY = Math.floor(idx / 4) * 120;
      if (placedNeighbors.length > 0) {
        let sumX = 0;
        let sumY = 0;
        for (const n of placedNeighbors) {
          sumX += n.x;
          sumY += n.y;
        }
        targetX = Math.round((sumX / placedNeighbors.length) * 100) / 100;
        targetY = Math.round((sumY / placedNeighbors.length) * 100) / 100;
      }

      const initial = NodeGeometry.create({
        fqn: el.fqn,
        x: targetX,
        y: targetY,
        width: DEFAULT_NODE_WIDTH,
        height: DEFAULT_NODE_HEIGHT,
      });
      const resolved = initial.nudgeAwayFrom(placedObstacles, 32, 16);

      placedByFqn.set(el.fqn, resolved);
      placedObstacles.push(resolved);

      projectedMap.set(el.fqn, {
        fqn: el.fqn,
        title: el.title,
        kind: el.kind,
        parentFqn: el.parentFqn,
        status: el.status,
        role: 'changed',
        badge: '+',
        geometry: resolved,
        opacity: 1,
        sourceRange: el.sourceRange,
        metadata: el.metadata,
        tags: el.tags,
        ...(el.description !== undefined ? { description: el.description } : {}),
      });
    }

    const nodes = sortedElements
      .map((el) => projectedMap.get(el.fqn))
      .filter((n): n is ProjectedNode => n !== undefined);

    const edges = [...input.diff.relations]
      .sort((a, b) => compareCodePoint(`${a.source}->${a.target}`, `${b.source}->${b.target}`))
      .map(toProjectedEdge);

    return {
      scope: 'full-diff',
      nodes,
      edges,
    };
  }
}

/**
 * Computes single-layout dynamic view CSS spotlight opacities (1.0 active vs 0.2 inactive)
 * and fitBounds target without ever mutating node (x, y) coordinates (AC-5, M5.1).
 */
export class DynamicSpotlightPolicy {
  evaluate(
    dynamicView: DynamicViewModel,
    stepIndex: number,
    fixedPositions: ReadonlyMap<string, NodeGeometry | Rect>,
  ): DynamicSpotlightResult {
    if (dynamicView.steps.length === 0) {
      const nodeOpacities = new Map<string, number>();
      for (const fqn of fixedPositions.keys()) {
        nodeOpacities.set(fqn, 1);
      }
      return {
        stepIndex: 0,
        activeStep: null,
        nodeOpacities,
        edgeOpacities: new Map(),
        activeBounds: null,
      };
    }

    const clampedIndex = Math.max(0, Math.min(stepIndex, dynamicView.steps.length - 1));
    const activeStep = dynamicView.steps[clampedIndex] ?? null;

    const nodeOpacities = new Map<string, number>();
    for (const fqn of fixedPositions.keys()) {
      const isActive = activeStep !== null && (fqn === activeStep.sourceFqn || fqn === activeStep.targetFqn);
      nodeOpacities.set(fqn, isActive ? 1 : 0.2);
    }

    const edgeOpacities = new Map<string, number>();
    for (let idx = 0; idx < dynamicView.steps.length; idx += 1) {
      const step = dynamicView.steps[idx];
      if (!step) continue;
      const edgeKey = step.edgeId ?? `${step.sourceFqn}->${step.targetFqn}#${step.stepNumber}`;
      edgeOpacities.set(edgeKey, idx === clampedIndex ? 1 : 0.2);
    }

    const activeRects: (NodeGeometry | Rect)[] = [];
    if (activeStep) {
      const src = fixedPositions.get(activeStep.sourceFqn);
      const tgt = fixedPositions.get(activeStep.targetFqn);
      if (src) activeRects.push(src);
      if (tgt) activeRects.push(tgt);
    }

    return {
      stepIndex: clampedIndex,
      activeStep,
      nodeOpacities,
      edgeOpacities,
      activeBounds: NodeGeometry.computeUnionBounds(activeRects, 48),
    };
  }
}
