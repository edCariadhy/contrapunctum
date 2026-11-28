import { describe, expect, it } from 'vitest';
import type { PullRequestFilePatch, WorkerReadyPayload } from '../../packages/viewer/src/domain/ports.js';
import { ReviewTrayAggregate, partitionReviewDrafts } from '../../packages/viewer/src/domain/review-tray.js';
import { StudioSessionAggregate } from '../../packages/viewer/src/domain/studio-session.js';

const FIX_AC7_PATCHES: readonly PullRequestFilePatch[] = [
  {
    filename: 'architecture/model.c4',
    status: 'modified',
    patch: [
      '@@ -10,5 +10,7 @@',
      '   c3.auth = component "Auth"',
      '-  c3.billing = component "Billing"',
      '+  c3.payments = component "Payments"',
      '+  c3.worker = component "Worker"',
      '+  c3.payments -> c3.worker "Dispatch"',
      '   c3.ledger = component "Ledger"',
      '   c3.audit = component "Audit"',
    ].join('\n'),
  },
  {
    filename: 'src/billing/index.ts',
    status: 'modified',
    patch: [
      '@@ -10,4 +10,6 @@',
      ' export function charge(amount: number) {',
      '-  if (!amount) return false;',
      '+  if (amount <= 0) {',
      '+    throw new Error("Invalid");',
      '+  }',
      '   return true;',
    ].join('\n'),
  },
];

const READY_PAYLOAD: WorkerReadyPayload = {
  repoKey: 'acme/widget',
  baseSha: 'base001',
  headSha: 'deadbeef1234567890',
  baseSnapshot: {
    ref: 'base001',
    elements: [
      {
        fqn: 'c1.sys',
        kind: 'system',
        title: 'Contrapunctum',
        parentFqn: null,
        tags: [],
        metadata: {},
        sourceRange: { file: 'architecture/model.c4', startLine: 1, endLine: 20 },
      },
    ],
    relations: [],
  },
  headSnapshot: {
    ref: 'deadbeef1234567890',
    elements: [
      {
        fqn: 'c1.sys',
        kind: 'system',
        title: 'Contrapunctum',
        parentFqn: null,
        tags: [],
        metadata: {},
        sourceRange: { file: 'architecture/model.c4', startLine: 1, endLine: 22 },
      },
      {
        fqn: 'c1.sys.c2.api.c3.payments',
        kind: 'component',
        title: 'Payments',
        parentFqn: 'c1.sys',
        tags: [],
        metadata: { source: ['src/billing/index.ts'] },
        sourceRange: { file: 'architecture/model.c4', startLine: 11, endLine: 13 },
      },
    ],
    relations: [],
  },
  diff: {
    baseRef: 'base001',
    headRef: 'deadbeef1234567890',
    elements: [
      {
        fqn: 'c1.sys',
        status: 'unchanged',
        kind: 'system',
        title: 'Contrapunctum',
        parentFqn: null,
        tags: [],
        metadata: {},
        sourceRange: { file: 'architecture/model.c4', startLine: 1, endLine: 22 },
      },
      {
        fqn: 'c1.sys.c2.api.c3.payments',
        status: 'renamed',
        previousFqn: 'c1.sys.c2.api.c3.billing',
        kind: 'component',
        title: 'Payments',
        parentFqn: 'c1.sys',
        tags: [],
        metadata: { source: ['src/billing/index.ts'] },
        sourceRange: { file: 'architecture/model.c4', startLine: 11, endLine: 13 },
      },
    ],
    relations: [],
  },
  blastRadius: {
    changedFqns: ['c1.sys.c2.api.c3.payments'],
    neighbor1HopFqns: [],
    enclosingParentFqns: ['c1.sys'],
    elements: [
      {
        fqn: 'c1.sys.c2.api.c3.payments',
        status: 'renamed',
        previousFqn: 'c1.sys.c2.api.c3.billing',
        kind: 'component',
        title: 'Payments',
        parentFqn: 'c1.sys',
        tags: [],
        metadata: { source: ['src/billing/index.ts'] },
        sourceRange: { file: 'architecture/model.c4', startLine: 11, endLine: 13 },
      },
    ],
    relations: [],
  },
  baseLayoutJson0: { name: 'base', objects: [{ name: 'c1.sys', id: 'c1.sys', pos: '100,100' }] },
  deltaLayoutJson0: {
    name: 'delta',
    objects: [{ name: 'c1.sys.c2.api.c3.payments', id: 'c1.sys.c2.api.c3.payments', pos: '150,150' }],
  },
  deltaSvg: '<svg></svg>',
  prFiles: FIX_AC7_PATCHES,
  dynamicViews: [],
  tours: [
    {
      id: 'tour',
      title: 'Walkthrough',
      steps: [{ view: 'c1_context', notes: 'Overview' }],
    },
  ],
};

describe('T5 ReviewTrayAggregate & StudioSessionAggregate', () => {
  it('partitions FIX-AC7-PATCH drafts deterministically including off-by-one (M7.1) and LEFT deleted lines (M7.2)', () => {
    const partitioned = partitionReviewDrafts(
      [
        {
          file: 'architecture/model.c4',
          line: 14,
          side: 'RIGHT',
          fqn: 'c1.sys.c2.api.c3.billing',
          body: 'Rename rationale?',
        },
        {
          file: 'src/billing/index.ts',
          line: 12,
          side: 'RIGHT',
          fqn: 'c1.sys.c2.api.c3.billing',
          body: 'Guard null amount',
        },
        {
          file: 'architecture/model.c4',
          line: 2,
          side: 'RIGHT',
          fqn: 'c1.sys',
          body: 'Check C1 boundary',
        },
        // M7.1 off-by-one boundaries outside @@ -10,4 +10,6 @@ (10..15)
        {
          file: 'src/billing/index.ts',
          line: 9,
          side: 'RIGHT',
          fqn: 'c1.sys.c2.api.c3.billing',
          body: 'Line 9 boundary',
        },
        {
          file: 'src/billing/index.ts',
          line: 17,
          side: 'RIGHT',
          fqn: 'c1.sys.c2.api.c3.billing',
          body: 'Line 17 boundary',
        },
        // M7.2 deleted line 11 on LEFT
        {
          file: 'src/billing/index.ts',
          line: 11,
          side: 'LEFT',
          fqn: 'c1.sys.c2.api.c3.billing',
          body: 'Old check',
        },
      ],
      FIX_AC7_PATCHES,
    );

    expect(partitioned[0]?.badge).toBe('Inline Thread');
    expect(partitioned[1]?.badge).toBe('Inline Thread');
    expect(partitioned[2]?.badge).toBe('Summary-Attached');
    expect(partitioned[2]?.toSummaryTag()).toBe('[C4: c1.sys @ architecture/model.c4:2]');
    expect(partitioned[3]?.placement).toBe('summary');
    expect(partitioned[4]?.placement).toBe('summary');
    expect(partitioned[5]?.placement).toBe('inline');
    expect(partitioned[5]?.side).toBe('LEFT');
  });

  it('builds commit-pinned review payloads with multi-line ranges (M8.1), summary-only (M8.3), and atomic 401/422 retention (M8.2)', () => {
    let tray = ReviewTrayAggregate.empty()
      .stage(
        {
          file: 'src/billing/index.ts',
          startLine: 11,
          line: 13,
          side: 'RIGHT',
          fqn: 'c1.sys.c2.api.c3.payments',
          body: 'Multi-line guard',
        },
        FIX_AC7_PATCHES,
      )
      .stage(
        {
          file: 'architecture/model.c4',
          line: 2,
          side: 'RIGHT',
          fqn: 'c1.sys',
          body: 'Check C1 boundary',
        },
        FIX_AC7_PATCHES,
      )
      .setVerdict('REQUEST_CHANGES');

    const payload = tray.buildSubmissionPayload('acme', 'widget', 'deadbeef1234567890');
    expect(payload.commit_id).toBe('deadbeef1234567890');
    expect(payload.event).toBe('REQUEST_CHANGES');
    expect(payload.comments).toEqual([
      {
        path: 'src/billing/index.ts',
        start_line: 11,
        start_side: 'RIGHT',
        line: 13,
        side: 'RIGHT',
        body: 'Multi-line guard',
      },
    ]);
    expect(payload.body).toContain(
      '[C4: c1.sys @ https://github.com/acme/widget/blob/deadbeef1234567890/architecture/model.c4#L2]',
    );

    // M8.2: 401 retains all drafts and signals PAT wipe
    const failed401 = tray.markSubmitting().rollbackFailed(401, 'Bad credentials');
    expect(failed401.shouldClearPat).toBe(true);
    expect(failed401.tray.drafts.length).toBe(2);

    // M8.2: 422 retains drafts without clearing PAT
    const failed422 = failed401.tray.markSubmitting().rollbackFailed(422, 'Validation failed');
    expect(failed422.shouldClearPat).toBe(false);
    expect(failed422.tray.drafts.length).toBe(2);

    // Commit clears drafts
    tray = failed422.tray.commitPublished({
      id: 99,
      htmlUrl: 'https://github.com/acme/widget/pull/42#pullrequestreview-99',
    });
    expect(tray.drafts.length).toBe(0);

    // M8.3: summary-only review
    const summaryTray = ReviewTrayAggregate.empty().setVerdict('REQUEST_CHANGES').setSummaryBody('Needs redesign');
    const summaryPayload = summaryTray.buildSubmissionPayload('acme', 'widget', 'deadbeef1234567890');
    expect(summaryPayload.comments).toEqual([]);
    expect(summaryPayload.body).toBe('Needs redesign');
  });

  it('enforces monotonic requestId gating, bundle hydration, and single-spine mode switching in StudioSessionAggregate', () => {
    let session = StudioSessionAggregate.initial();

    // Load target #1
    const load1 = session.dispatch({
      type: 'load-target',
      target: { kind: 'github-pr', owner: 'acme', repo: 'widget', pullNumber: 42 },
      bundleUrl: '/layout-bundle.json',
    });
    session = load1.nextState;
    expect(session.state.activeRequestId.value).toBe(1);

    // Cold bundle hydration while worker runs
    const hyd = session.dispatch({
      type: 'hydrate-bundle',
      requestId: 1,
      bundle: {
        schemaVersion: '1.0',
        repoKey: 'acme/widget',
        baseSha: 'base001',
        headSha: 'deadbeef1234567890',
        deltaSvg: '<svg/>',
        baseLayoutJson0: { name: 'base' },
        deltaLayoutJson0: { name: 'delta' },
      },
    });
    session = hyd.nextState;
    expect(session.state.screenState.kind).toBe('loading');
    if (session.state.screenState.kind === 'loading') {
      expect(session.state.screenState.hydratedFromBundle).toBe(true);
    }

    // Supersede with load target #2
    session = session.dispatch({
      type: 'load-target',
      target: { kind: 'github-pr', owner: 'acme', repo: 'widget', pullNumber: 43 },
    }).nextState;
    expect(session.state.activeRequestId.value).toBe(2);

    // Stale hydrate-bundle for requestId 1 MUST be discarded silently (M4.1)
    const staleHydrate = session.dispatch({
      type: 'hydrate-bundle',
      requestId: 1,
      bundle: {
        schemaVersion: '1.0',
        repoKey: 'acme/widget',
        baseSha: 'base001',
        headSha: 'stale_sha',
        deltaSvg: '<svg/>',
        baseLayoutJson0: { name: 'base' },
        deltaLayoutJson0: { name: 'delta' },
      },
    });
    expect(staleHydrate.effects).toEqual([]);
    expect(staleHydrate.nextState.state.hydratedBundle).toBeNull();

    // Stale event for requestId 1 MUST be discarded silently (M4.1)
    const stale = session.dispatch({
      type: 'worker-event',
      event: { requestId: 1, phase: 'ready', payload: READY_PAYLOAD },
    });
    expect(stale.effects).toEqual([]);
    expect(stale.nextState.state.screenState.kind).toBe('loading');

    // Active event for requestId 2 transitions to Ready
    session = session.dispatch({
      type: 'worker-event',
      event: { requestId: 2, phase: 'ready', payload: READY_PAYLOAD },
    }).nextState;
    expect(session.state.screenState.kind).toBe('ready');

    // Drill-down preserved across mode switch
    session = session.dispatch({
      type: 'drill-down',
      fqn: 'c1.sys.c2.api',
      label: 'API',
      tier: 'C2',
      viewport: { x: 12, y: 24, zoom: 1.5 },
    }).nextState;
    expect(session.state.navigation.depth()).toBe(2);

    // Regression (M6.2): Backspace inside textarea/input/select/contentEditable MUST NOT pop breadcrumbs in pr-review mode
    for (const ctx of [
      { key: 'Backspace', targetTagName: 'TEXTAREA' },
      { key: 'Backspace', targetTagName: 'INPUT' },
      { key: 'Backspace', targetTagName: 'SELECT' },
      { key: 'Backspace', targetTagName: 'DIV', isContentEditable: true },
    ]) {
      const ignored = session.dispatch({ type: 'handle-keyboard', ctx });
      expect(ignored.nextState.state.navigation.depth()).toBe(2);
    }

    // Backspace on non-editable canvas in pr-review mode pops breadcrumb
    const popped = session.dispatch({
      type: 'handle-keyboard',
      ctx: { key: 'Backspace', targetTagName: 'DIV' },
    });
    expect(popped.nextState.state.navigation.depth()).toBe(1);

    session = session.dispatch({ type: 'toggle-mode', mode: 'guided-tour' }).nextState;
    expect(session.state.mode).toBe('guided-tour');
    expect(session.state.navigation.depth()).toBe(2);
  });
});
