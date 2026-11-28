// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PatVaultAdapter } from '../../packages/viewer/src/adapters/pat-vault-adapter.js';
import type {
  WorkerEvent,
  WorkerPipelinePort,
  WorkerReadyPayload,
  WorkerRequest,
} from '../../packages/viewer/src/domain/ports.js';
import { cleanup, createElement, fireEvent, render, screen, waitFor } from '../../packages/viewer/src/testing.js';
// @ts-expect-error root tsconfig omits --jsx; App.tsx is typechecked by packages/viewer/tsconfig.json
import { App } from '../../packages/viewer/src/ui/App.js';

function createStubPipeline(payload: WorkerReadyPayload): WorkerPipelinePort {
  const listeners = new Set<(e: WorkerEvent) => void>();
  return {
    submit(req: WorkerRequest) {
      queueMicrotask(() => {
        for (const l of listeners) {
          l({ requestId: req.requestId, phase: 'ready', payload });
        }
      });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      listeners.clear();
    },
  };
}

const FIX_AC8_PAYLOAD: WorkerReadyPayload = {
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
        fqn: 'c1.sys.c2.api.c3.billing',
        kind: 'component',
        title: 'Billing',
        parentFqn: 'c1.sys',
        tags: [],
        metadata: { source: ['src/billing/index.ts'] },
        sourceRange: { file: 'architecture/model.c4', startLine: 10, endLine: 14 },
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
        fqn: 'c1.sys.c2.api.c3.billing',
        status: 'modified',
        kind: 'component',
        title: 'Billing',
        parentFqn: 'c1.sys',
        tags: [],
        metadata: { source: ['src/billing/index.ts'] },
        sourceRange: { file: 'architecture/model.c4', startLine: 10, endLine: 14 },
      },
    ],
    relations: [],
  },
  blastRadius: {
    changedFqns: ['c1.sys.c2.api.c3.billing'],
    neighbor1HopFqns: [],
    enclosingParentFqns: ['c1.sys'],
    elements: [
      {
        fqn: 'c1.sys.c2.api.c3.billing',
        status: 'modified',
        kind: 'component',
        title: 'Billing',
        parentFqn: 'c1.sys',
        tags: [],
        metadata: { source: ['src/billing/index.ts'] },
        sourceRange: { file: 'architecture/model.c4', startLine: 10, endLine: 14 },
      },
    ],
    relations: [],
  },
  baseLayoutJson0: { name: 'base', objects: [{ name: 'c1.sys', id: 'c1.sys', pos: '50,50' }] },
  deltaLayoutJson0: {
    name: 'delta',
    objects: [{ name: 'c1.sys.c2.api.c3.billing', id: 'c1.sys.c2.api.c3.billing', pos: '120,120' }],
  },
  deltaSvg: '<svg></svg>',
  prFiles: [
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
  ],
  dynamicViews: [],
  tours: [],
};

describe('AC-8 Native GitHub PR Review Submission & Offline Parity (T9 / FIX-AC8-REVIEW)', () => {
  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
  });

  it('stages inline + summary comments, submits commit_id-pinned review, retains drafts on 422/401, and clears on 201 (M8.1-M8.3)', async () => {
    const vault = new PatVaultAdapter();
    vault.write('test_pat_123', false);

    const submitSpy = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 422, message: 'Unprocessable' })
      .mockResolvedValueOnce({
        ok: true,
        receipt: { id: 777, htmlUrl: 'https://github.com/acme/widget/pull/42#pullrequestreview-777' },
      });

    render(
      createElement(App, {
        initialTarget: { kind: 'github-pr', owner: 'acme', repo: 'widget', pullNumber: 42 },
        workerPipeline: createStubPipeline(FIX_AC8_PAYLOAD),
        patVault: vault,
        submitReviewFn: submitSpy,
      }),
    );

    const nodeBtn = await screen.findByRole('button', { name: /Billing \(modified\)/i });
    fireEvent.click(nodeBtn);

    fireEvent.click(screen.getByRole('tab', { name: /C3 Diff Hunks/i }));
    const gutterBtn = await screen.findByRole('button', {
      name: /Comment on src\/billing\/index\.ts line 12 \(RIGHT\)/i,
    });
    fireEvent.click(gutterBtn);

    fireEvent.change(screen.getByLabelText('Diff hunk comment body'), {
      target: { value: 'Guard null amount' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Stage Comment/i }));

    expect(screen.getByTestId('review-tray').textContent).toContain('Inline Thread');

    fireEvent.click(screen.getByRole('radio', { name: 'REQUEST_CHANGES' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit Review' }));

    await waitFor(() => {
      expect(screen.getByTestId('review-submit-error').textContent).toContain('422');
    });
    expect(screen.getByTestId('review-tray').textContent).toContain('Guard null amount');

    fireEvent.click(screen.getByRole('button', { name: 'Submit Review' }));
    await waitFor(() => {
      expect(screen.getByTestId('published-receipt').textContent).toContain(
        'https://github.com/acme/widget/pull/42#pullrequestreview-777',
      );
    });
    expect(submitSpy).toHaveBeenCalledTimes(2);
    expect(submitSpy.mock.calls[0]?.[1]).toEqual({
      commit_id: 'deadbeef1234567890',
      event: 'REQUEST_CHANGES',
      body: '',
      comments: [
        {
          path: 'src/billing/index.ts',
          line: 12,
          side: 'RIGHT',
          body: 'Guard null amount',
        },
      ],
    });
  });

  it('clears PAT vault immediately on HTTP 401 while keeping staged drafts intact (M8.2)', async () => {
    const vault = new PatVaultAdapter();
    vault.write('test_pat_401', true);

    const submitSpy = vi.fn().mockResolvedValueOnce({ ok: false, status: 401, message: 'Bad credentials' });

    render(
      createElement(App, {
        initialTarget: { kind: 'github-pr', owner: 'acme', repo: 'widget', pullNumber: 42 },
        workerPipeline: createStubPipeline(FIX_AC8_PAYLOAD),
        patVault: vault,
        submitReviewFn: submitSpy,
      }),
    );

    await screen.findByRole('button', { name: /Billing \(modified\)/i });
    fireEvent.click(screen.getByRole('tab', { name: /Review Tray/i }));
    fireEvent.change(screen.getByLabelText('Overall review summary'), {
      target: { value: 'Summary-only review' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Review' }));

    await waitFor(() => {
      expect(screen.getByTestId('review-submit-error').textContent).toContain('401');
    });
    expect(vault.read()).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
    expect((screen.getByLabelText('Overall review summary') as HTMLTextAreaElement).value).toBe('Summary-only review');
  });

  it('hides GitHub Submit Review CTA in offline LocalGitFS mode (US-7, AC-12)', async () => {
    render(
      createElement(App, {
        initialTarget: {
          kind: 'local-offline',
          baseRef: 'main',
          headRef: 'HEAD',
          apiBaseUrl: 'http://127.0.0.1:4173',
        },
        workerPipeline: createStubPipeline(FIX_AC8_PAYLOAD),
      }),
    );

    await screen.findByRole('button', { name: /Billing \(modified\)/i });
    expect(screen.queryByRole('button', { name: /Submit Review/i })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /Review Tray/i }));
    expect(screen.getByTestId('offline-submit-notice')).toBeTruthy();
  });

  it('renders StudioCanvas node titles with ampersands cleanly without &amp; corruption while stripping XSS', async () => {
    const [billingEl] = FIX_AC8_PAYLOAD.blastRadius.elements;
    if (!billingEl) throw new Error('Expected billing element fixture');
    const xssPayload: WorkerReadyPayload = {
      ...FIX_AC8_PAYLOAD,
      blastRadius: {
        ...FIX_AC8_PAYLOAD.blastRadius,
        elements: [
          {
            ...billingEl,
            title: 'Auth & Billing <script>alert(1)</script>',
          },
        ],
      },
    };

    render(
      createElement(App, {
        initialTarget: { kind: 'github-pr', owner: 'acme', repo: 'widget', pullNumber: 42 },
        workerPipeline: createStubPipeline(xssPayload),
      }),
    );

    const nodeBtn = await screen.findByRole('button', { name: /Auth & Billing/i });
    expect(nodeBtn.textContent).toContain('Auth & Billing');
    expect(nodeBtn.textContent).not.toContain('&amp;');
    expect(nodeBtn.innerHTML.toLowerCase()).not.toContain('<script');
  });
});
