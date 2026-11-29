import { describe, expect, it } from 'vitest';
import {
  DeltaOneHopProjectionPolicy,
  DynamicSpotlightPolicy,
  FullViewPinnedProjectionPolicy,
} from '../../packages/viewer/src/domain/canvas-projection.js';
import type {
  ArchSnapshotModel,
  BlastRadiusSubgraphModel,
  DynamicViewModel,
  GraphvizJson0,
  SemanticDiffModel,
} from '../../packages/viewer/src/domain/ports.js';
import { BreadcrumbViewportStack, NodeGeometry } from '../../packages/viewer/src/domain/value-objects.js';

const FIX_AC5_BASE_JSON0: GraphvizJson0 = {
  name: 'base',
  bb: '0,0,800,600',
  objects: [
    { _gvid: 0, name: 'c3.auth', id: 'c3.auth', pos: '100,200', width: '2', height: '1' },
    { _gvid: 1, name: 'c3.ledger', id: 'c3.ledger', pos: '400,200', width: '2', height: '1' },
    { _gvid: 2, name: 'c3.legacy', id: 'c3.legacy', pos: '250,400', width: '2', height: '1' },
  ],
};

const FIX_AC5_BASE_SNAPSHOT: ArchSnapshotModel = {
  ref: 'base-sha',
  elements: [
    {
      fqn: 'c3.auth',
      kind: 'component',
      title: 'Auth',
      parentFqn: null,
      tags: [],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 1, endLine: 3 },
    },
    {
      fqn: 'c3.ledger',
      kind: 'component',
      title: 'Ledger',
      parentFqn: null,
      tags: [],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 4, endLine: 6 },
    },
    {
      fqn: 'c3.legacy',
      kind: 'component',
      title: 'Legacy',
      parentFqn: null,
      tags: [],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 7, endLine: 9 },
    },
  ],
  relations: [],
};

const FIX_AC5_HEAD_SNAPSHOT: ArchSnapshotModel = {
  ref: 'head-sha',
  elements: [
    ...FIX_AC5_BASE_SNAPSHOT.elements.slice(0, 2),
    {
      fqn: 'c3.workerA',
      kind: 'component',
      title: 'Worker A',
      parentFqn: null,
      tags: [],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 10, endLine: 12 },
    },
    {
      fqn: 'c3.workerB',
      kind: 'component',
      title: 'Worker B',
      parentFqn: null,
      tags: [],
      metadata: {},
      sourceRange: { file: 'arch/model.c4', startLine: 13, endLine: 15 },
    },
  ],
  relations: [
    {
      source: 'c3.auth',
      target: 'c3.workerA',
      kind: 'enqueues',
      title: 'Job A',
      sourceRange: { file: 'arch/model.c4', startLine: 16, endLine: 16 },
    },
    {
      source: 'c3.auth',
      target: 'c3.workerB',
      kind: 'enqueues',
      title: 'Job B',
      sourceRange: { file: 'arch/model.c4', startLine: 17, endLine: 17 },
    },
  ],
};

const [baseAuth, baseLedger, baseLegacy] = FIX_AC5_BASE_SNAPSHOT.elements;
const headWorkerA = FIX_AC5_HEAD_SNAPSHOT.elements[2];
const headWorkerB = FIX_AC5_HEAD_SNAPSHOT.elements[3];
const [relA, relB] = FIX_AC5_HEAD_SNAPSHOT.relations;
if (!baseAuth || !baseLedger || !baseLegacy || !headWorkerA || !headWorkerB || !relA || !relB) {
  throw new Error('Fixture setup invariant failed');
}

const FIX_AC5_DIFF: SemanticDiffModel = {
  baseRef: 'base-sha',
  headRef: 'head-sha',
  elements: [
    { ...baseAuth, status: 'unchanged' },
    { ...baseLedger, status: 'unchanged' },
    { ...baseLegacy, status: 'removed' },
    { ...headWorkerA, status: 'added' },
    { ...headWorkerB, status: 'added' },
  ],
  relations: [
    { ...relA, status: 'added' },
    { ...relB, status: 'added' },
  ],
};

const FIX_AC5_BLAST: BlastRadiusSubgraphModel = {
  changedFqns: ['c3.legacy', 'c3.workerA', 'c3.workerB'],
  neighbor1HopFqns: ['c3.auth'],
  enclosingParentFqns: [],
  elements: FIX_AC5_DIFF.elements.filter((e) => e.fqn !== 'c3.ledger'),
  relations: FIX_AC5_DIFF.relations,
};

describe('AC-5 Canvas Projection, Drill-Down & Dynamic Spotlight (T3 / FIX-AC5-CANVAS)', () => {
  it('pins exact base json0 coordinates (delta === 0) for unchanged and removed nodes in Full-View Diff (M5.1)', () => {
    const policy = new FullViewPinnedProjectionPolicy();
    const projected = policy.project({
      baseSnapshot: FIX_AC5_BASE_SNAPSHOT,
      headSnapshot: FIX_AC5_HEAD_SNAPSHOT,
      diff: FIX_AC5_DIFF,
      blastRadius: FIX_AC5_BLAST,
      baseLayoutJson0: FIX_AC5_BASE_JSON0,
      deltaLayoutJson0: FIX_AC5_BASE_JSON0,
    });

    const auth = projected.nodes.find((n) => n.fqn === 'c3.auth');
    const ledger = projected.nodes.find((n) => n.fqn === 'c3.ledger');
    const legacy = projected.nodes.find((n) => n.fqn === 'c3.legacy');

    expect(auth?.geometry.x).toBe(100);
    expect(auth?.geometry.y).toBe(200);
    expect(ledger?.geometry.x).toBe(400);
    expect(ledger?.geometry.y).toBe(200);
    expect(legacy?.geometry.x).toBe(250);
    expect(legacy?.geometry.y).toBe(400);
    expect(legacy?.badge).toBe('-');
    expect(legacy?.opacity).toBe(0.65);
  });

  it('deterministically nudges added nodes sharing identical neighbor centroids to non-overlapping boxes (M5.2)', () => {
    const policy = new FullViewPinnedProjectionPolicy();
    const projected = policy.project({
      baseSnapshot: FIX_AC5_BASE_SNAPSHOT,
      headSnapshot: FIX_AC5_HEAD_SNAPSHOT,
      diff: FIX_AC5_DIFF,
      blastRadius: FIX_AC5_BLAST,
      baseLayoutJson0: FIX_AC5_BASE_JSON0,
      deltaLayoutJson0: FIX_AC5_BASE_JSON0,
    });

    const workerA = projected.nodes.find((n) => n.fqn === 'c3.workerA');
    const workerB = projected.nodes.find((n) => n.fqn === 'c3.workerB');
    const auth = projected.nodes.find((n) => n.fqn === 'c3.auth');

    expect(workerA).toBeDefined();
    expect(workerB).toBeDefined();
    expect(auth).toBeDefined();

    if (!workerA || !workerB || !auth) {
      throw new Error('Expected projected nodes');
    }
    expect(workerA.geometry.overlaps(auth.geometry, 16)).toBe(false);
    expect(workerB.geometry.overlaps(auth.geometry, 16)).toBe(false);
    expect(workerA.geometry.overlaps(workerB.geometry, 16)).toBe(false);
  });

  it('projects 1-hop delta scope excluding unrelated unchanged nodes', () => {
    const policy = new DeltaOneHopProjectionPolicy();
    const projected = policy.project({
      baseSnapshot: FIX_AC5_BASE_SNAPSHOT,
      headSnapshot: FIX_AC5_HEAD_SNAPSHOT,
      diff: FIX_AC5_DIFF,
      blastRadius: FIX_AC5_BLAST,
      baseLayoutJson0: FIX_AC5_BASE_JSON0,
      deltaLayoutJson0: FIX_AC5_BASE_JSON0,
    });

    expect(projected.scope).toBe('delta-1hop');
    expect(projected.nodes.map((n) => n.fqn)).not.toContain('c3.ledger');
  });

  it('evaluates dynamic view spotlight opacities and fitBounds without mutating fixed coordinates (AC-5, M5.1)', () => {
    const dynamicView: DynamicViewModel = {
      id: 'login_flow',
      title: 'Login Flow',
      steps: [
        { stepNumber: 1, sourceFqn: 'c3.auth', targetFqn: 'c3.ledger', label: 'Verify', edgeId: 'e1' },
        { stepNumber: 2, sourceFqn: 'c3.auth', targetFqn: 'c3.workerA', label: 'Dispatch', edgeId: 'e2' },
        { stepNumber: 3, sourceFqn: 'c3.workerA', targetFqn: 'c3.workerB', label: 'Chain', edgeId: 'e3' },
        { stepNumber: 4, sourceFqn: 'c3.workerB', targetFqn: 'c3.ledger', label: 'Commit', edgeId: 'e4' },
      ],
    };

    const fixedPositions = new Map<string, NodeGeometry>([
      ['c3.auth', NodeGeometry.create({ fqn: 'c3.auth', x: 100, y: 200, width: 144, height: 72 })],
      ['c3.ledger', NodeGeometry.create({ fqn: 'c3.ledger', x: 400, y: 200, width: 144, height: 72 })],
      ['c3.workerA', NodeGeometry.create({ fqn: 'c3.workerA', x: 250, y: 360, width: 144, height: 72 })],
      ['c3.workerB', NodeGeometry.create({ fqn: 'c3.workerB', x: 500, y: 360, width: 144, height: 72 })],
    ]);

    const spotlight = new DynamicSpotlightPolicy();
    const step1 = spotlight.evaluate(dynamicView, 0, fixedPositions);
    const step2 = spotlight.evaluate(dynamicView, 1, fixedPositions);

    expect(step1.nodeOpacities.get('c3.auth')).toBe(1);
    expect(step1.nodeOpacities.get('c3.ledger')).toBe(1);
    expect(step1.nodeOpacities.get('c3.workerA')).toBe(0.2);
    expect(step1.edgeOpacities.get('e1')).toBe(1);
    expect(step1.edgeOpacities.get('e2')).toBe(0.2);

    expect(step2.nodeOpacities.get('c3.auth')).toBe(1);
    expect(step2.nodeOpacities.get('c3.workerA')).toBe(1);
    expect(step2.nodeOpacities.get('c3.ledger')).toBe(0.2);
    expect(step2.edgeOpacities.get('e2')).toBe(1);
    expect(step2.activeBounds).not.toBeNull();

    // Fixed positions never mutate across steps
    expect(fixedPositions.get('c3.auth')?.x).toBe(100);
    expect(fixedPositions.get('c3.ledger')?.x).toBe(400);
  });

  it('tracks C1 -> C2 -> C3 breadcrumb drill-down and pop back to C1', () => {
    const stack = BreadcrumbViewportStack.root({
      fqn: 'c1.sys',
      label: 'C1',
      tier: 'C1',
      viewport: { x: 0, y: 0, zoom: 1 },
    })
      .push({ fqn: 'c1.sys.c2.api', label: 'C2', tier: 'C2', viewport: { x: 20, y: 30, zoom: 1.5 } })
      .push({ fqn: 'c1.sys.c2.api.c3.auth', label: 'C3', tier: 'C3', viewport: { x: 80, y: 90, zoom: 2 } });

    expect(stack.frames().map((f) => f.label)).toEqual(['C1', 'C2', 'C3']);
    const backToC1 = stack.popToIndex(0);
    expect(backToC1.frames().map((f) => f.label)).toEqual(['C1']);
    expect(backToC1.current()?.viewport).toEqual({ x: 0, y: 0, zoom: 1 });
  });
});
