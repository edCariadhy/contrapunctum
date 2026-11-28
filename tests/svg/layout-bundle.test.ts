import { describe, expect, it } from 'vitest';
import {
  BoundingBox,
  LayoutBundleDocument,
} from '../../packages/svg/src/domain/layout-bundle.js';

describe('BoundingBox & LayoutBundleDocument', () => {
  it('parses valid Graphviz bb strings and rejects malformed/non-positive bounds', () => {
    const bb = BoundingBox.parseGraphvizBB('0,0,360,180');
    expect(bb.widthPoints()).toBe(360);
    expect(bb.heightPoints()).toBe(180);
    expect(bb.toScreenSize()).toEqual({ width: 480, height: 240 });

    for (const invalid of ['', '0,0,100', '0,0,abc,100', '100,0,50,100', '0,50,100,50']) {
      expect(() => BoundingBox.parseGraphvizBB(invalid)).toThrow(/INVALID_JSON0_BB/);
    }
  });

  it('converts bottom-left json0 coordinates into deterministic 2-decimal top-left screen boxes', () => {
    const json0 = {
      name: 'pr_delta',
      bb: '0,0,300,200',
      objects: [
        {
          _gvid: 2,
          name: 'n_cache',
          id: 'c1.sys.c2.api.c3.cache',
          pos: '225,50',
          width: '1.5',
          height: '0.5',
        },
        {
          _gvid: 1,
          name: 'n_gateway',
          id: 'c1.sys.c2.api.c3.gateway',
          pos: '75,150',
          width: '1.5',
          height: '0.5',
        },
        {
          _gvid: 0,
          name: 'cluster_c1_sys_c2_api',
          id: 'cluster:c1.sys.c2.api',
          bb: '20,20,280,180',
        },
      ],
      edges: [
        {
          _gvid: 0,
          tail: 1,
          head: 2,
          id: 'edge:c1.sys.c2.api.c3.gateway->c1.sys.c2.api.c3.cache',
          pos: 'e,171,68 129,132 150,100',
        },
      ],
    };

    const doc = LayoutBundleDocument.fromGraphvizJson0({
      viewId: 'pr-delta',
      theme: 'light',
      baseSha: 'base123',
      headSha: 'head456',
      json0,
      nodeStatuses: new Map([
        ['c1.sys.c2.api.c3.gateway', 'neighbor'],
        ['c1.sys.c2.api.c3.cache', 'added'],
      ]),
      nodeParents: new Map([
        ['c1.sys.c2.api.c3.gateway', 'c1.sys.c2.api'],
        ['c1.sys.c2.api.c3.cache', 'c1.sys.c2.api'],
      ]),
      edgeStatuses: new Map([
        ['edge:c1.sys.c2.api.c3.gateway->c1.sys.c2.api.c3.cache', 'added'],
      ]),
    });

    const bundle = doc.toBundle();
    expect(bundle.schemaVersion).toBe('1.0');
    expect(bundle.baseSha).toBe('base123');
    expect(bundle.headSha).toBe('head456');

    const view = doc.normalizedView('pr-delta');
    expect(view).toBeDefined();
    expect(view?.bounds).toEqual({ width: 400, height: 266.67 });

    // Sorted canonically by fqn: cache < gateway
    expect(view?.nodes.map((n) => n.fqn)).toEqual([
      'c1.sys.c2.api.c3.cache',
      'c1.sys.c2.api.c3.gateway',
    ]);

    // gateway: cx=75 -> 75*(96/72)=100, w=1.5*96=144 -> x=100-72=28
    // cy=150 -> (200-150)*(96/72)=66.67, h=0.5*96=48 -> y=66.67-24=42.67
    expect(view?.nodes[1]).toEqual({
      fqn: 'c1.sys.c2.api.c3.gateway',
      parentFqn: 'c1.sys.c2.api',
      status: 'neighbor',
      x: 28,
      y: 42.67,
      width: 144,
      height: 48,
    });

    // cluster: llx=20,lly=20,urx=280,ury=180
    // x = 20*96/72 = 26.67, y = (200-180)*96/72 = 26.67, width = 260*96/72 = 346.67, height = 160*96/72 = 213.33
    expect(view?.clusters[0]).toEqual({
      fqn: 'c1.sys.c2.api',
      parentFqn: null,
      status: 'unchanged',
      x: 26.67,
      y: 26.67,
      width: 346.67,
      height: 213.33,
    });

    expect(view?.edges[0]?.points.length).toBeGreaterThanOrEqual(2);
  });

  it('produces byte-identical serialized JSON across shuffled json0 object/edge orders', () => {
    const makeJson0 = (reverse: boolean) => {
      const objects = [
        { _gvid: 0, name: 'a', id: 'c1.a', pos: '50,50', width: '1', height: '0.5' },
        { _gvid: 1, name: 'b', id: 'c1.b', pos: '150,50', width: '1', height: '0.5' },
      ];
      return {
        name: 'pr_delta',
        bb: '0,0,200,100',
        objects: reverse ? [...objects].reverse() : objects,
        edges: [],
      };
    };

    const docA = LayoutBundleDocument.fromGraphvizJson0({
      viewId: 'pr-delta',
      theme: 'light',
      baseSha: 'a',
      headSha: 'b',
      json0: makeJson0(false),
    });
    const docB = LayoutBundleDocument.fromGraphvizJson0({
      viewId: 'pr-delta',
      theme: 'light',
      baseSha: 'a',
      headSha: 'b',
      json0: makeJson0(true),
    });

    expect(docA.serialize()).toBe(docB.serialize());
  });
});
