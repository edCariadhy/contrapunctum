import { describe, expect, it } from 'vitest';
import { ArchSnapshot, BlastRadiusExtractor, SemanticDiffer } from '../../packages/core/src/index.js';
import { RenderPipelineSession } from '../../packages/svg/src/domain/render-pipeline-session.js';
import { SvgSanitizer } from '../../packages/svg/src/domain/svg-sanitizer.js';

function makeSimpleSubgraph() {
  const base = ArchSnapshot.create({
    ref: 'base',
    elements: [
      {
        fqn: 'c1.sys',
        kind: 'system',
        title: 'Sys',
        parentFqn: null,
        tags: [],
        metadata: {},
        sourceRange: { file: 'm.c4', startLine: 1, endLine: 5 },
      },
      {
        fqn: 'c1.sys.c3.a',
        kind: 'component',
        title: 'A',
        parentFqn: 'c1.sys',
        tags: [],
        metadata: {},
        sourceRange: { file: 'm.c4', startLine: 2, endLine: 3 },
      },
    ],
    relations: [],
  });
  const head = ArchSnapshot.create({
    ref: 'head',
    elements: [
      {
        fqn: 'c1.sys',
        kind: 'system',
        title: 'Sys',
        parentFqn: null,
        tags: [],
        metadata: {},
        sourceRange: { file: 'm.c4', startLine: 1, endLine: 8 },
      },
      {
        fqn: 'c1.sys.c3.a',
        kind: 'component',
        title: 'A',
        parentFqn: 'c1.sys',
        tags: [],
        metadata: {},
        sourceRange: { file: 'm.c4', startLine: 2, endLine: 3 },
      },
      {
        fqn: 'c1.sys.c3.b',
        kind: 'component',
        title: 'B',
        parentFqn: 'c1.sys',
        tags: [],
        metadata: {},
        sourceRange: { file: 'm.c4', startLine: 4, endLine: 5 },
      },
    ],
    relations: [
      {
        source: 'c1.sys.c3.a',
        target: 'c1.sys.c3.b',
        kind: 'calls',
        title: 'uses',
        sourceRange: { file: 'm.c4', startLine: 6, endLine: 6 },
      },
    ],
  });
  const differ = new SemanticDiffer();
  const extractor = new BlastRadiusExtractor();
  const diff = differ.diff(base, head);
  return { subgraph: extractor.extract1Hop(diff, base, head), diff };
}

describe('RenderPipelineSession pure state machine', () => {
  const sanitizer = new SvgSanitizer();

  it('executes Idle -> DotEmitted -> LayoutComputed -> Sanitized -> Completed cleanly', () => {
    const { subgraph, diff } = makeSimpleSubgraph();

    const s0 = RenderPipelineSession.create();
    expect(s0.phase).toBe('Idle');

    const s1 = s0.emitDot(subgraph, { theme: 'light', includeBadges: true }, diff.renameMap);
    expect(s1.phase).toBe('DotEmitted');

    const s2 = s1.recordRawLayout('<svg xmlns="http://www.w3.org/2000/svg"><text>[+] B</text></svg>', {
      name: 'pr_delta',
      bb: '0,0,200,100',
      objects: [
        { _gvid: 0, name: 'n_a', id: 'c1.sys.c3.a', pos: '50,50', width: '1', height: '0.5' },
        { _gvid: 1, name: 'n_b', id: 'c1.sys.c3.b', pos: '150,50', width: '1', height: '0.5' },
      ],
      edges: [],
    });
    expect(s2.phase).toBe('LayoutComputed');

    const s3 = s2.sanitizeSvg(sanitizer);
    expect(s3.phase).toBe('Sanitized');

    const s4 = s3.buildBundle({ viewId: 'pr-delta', baseSha: 'b1', headSha: 'h2' });
    expect(s4.phase).toBe('Completed');

    const result = s4.toResult();
    expect(result.sanitizedSvg).toContain('data-cp-backdrop="true"');
    expect(result.layoutBundle?.schemaVersion).toBe('1.0');
    expect(result.layoutBundle?.normalizedViews['pr-delta']?.nodes).toHaveLength(2);
    expect(result.isZeroDelta).toBe(false);

    const s5 = s4.reset();
    expect(s5.phase).toBe('Idle');
  });

  it('supports Finalize bypass when layout bundle is omitted', () => {
    const { subgraph } = makeSimpleSubgraph();
    const completed = RenderPipelineSession.create()
      .emitDot(subgraph, { theme: 'dark' })
      .recordRawLayout('<svg xmlns="http://www.w3.org/2000/svg"><text>[+] B</text></svg>', {
        name: 'pr_delta',
        bb: '0,0,200,100',
      })
      .sanitizeSvg(sanitizer)
      .finalize();

    expect(completed.phase).toBe('Completed');
    const result = completed.toResult();
    expect(result.layoutBundle).toBeUndefined();
    expect(result.sanitizedSvg).toContain('#0d1117');
  });

  it('rejects out-of-order commands and prevents extracting results before sanitization', () => {
    const { subgraph } = makeSimpleSubgraph();
    const idle = RenderPipelineSession.create();

    expect(() => idle.recordRawLayout('<svg></svg>', { name: 'x', bb: '0,0,10,10' })).toThrow(/INVALID_PIPELINE_STATE/);
    expect(() => idle.finalize()).toThrow(/INVALID_PIPELINE_STATE/);
    expect(() => idle.toResult()).toThrow(/INVALID_PIPELINE_STATE/);

    const dotEmitted = idle.emitDot(subgraph, { theme: 'light' });
    expect(() => dotEmitted.sanitizeSvg(sanitizer)).toThrow(/INVALID_PIPELINE_STATE/);
    expect(() => dotEmitted.recordRawLayout('not svg', { name: 'x', bb: '0,0,10,10' })).toThrow(/WASM_LAYOUT_ERROR/);
    expect(() => dotEmitted.recordRawLayout('<svg></svg>', { name: 'x', bb: 'bad' })).toThrow(/INVALID_JSON0_BB/);

    const layoutComputed = dotEmitted.recordRawLayout('<svg></svg>', { name: 'x', bb: '0,0,10,10' });
    expect(() => layoutComputed.finalize()).toThrow(/INVALID_PIPELINE_STATE/);
  });

  it('transitions to Failed on XSS_POLICY_VIOLATION when a buggy sanitizer leaks unsafe SVG', () => {
    const { subgraph } = makeSimpleSubgraph();
    const layoutComputed = RenderPipelineSession.create()
      .emitDot(subgraph, { theme: 'light' })
      .recordRawLayout('<svg><script>alert(1)</script></svg>', { name: 'x', bb: '0,0,10,10' });

    const leakySanitizer = {
      sanitize: (raw: string) => ({ toString: () => raw }) as never,
      verify: () => [],
    };

    const failed = layoutComputed.sanitizeSvg(leakySanitizer);
    expect(failed.phase).toBe('Failed');
    expect(() => failed.toResult()).toThrow(/INVALID_PIPELINE_STATE/);
  });

  it('supports explicit recordFailure and reset from Failed', () => {
    const { subgraph } = makeSimpleSubgraph();
    const failed = RenderPipelineSession.create()
      .emitDot(subgraph, { theme: 'light' })
      .recordFailure('WASM_LAYOUT_ERROR', 'OOM');
    expect(failed.phase).toBe('Failed');
    expect(failed.reset().phase).toBe('Idle');
  });
});
