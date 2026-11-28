import { describe, expect, it } from 'vitest';
import {
  BreadcrumbViewportStack,
  NodeGeometry,
  RateLimitWindow,
  RequestToken,
  StudioTargetDescriptor,
} from '../../packages/viewer/src/domain/value-objects.js';

describe('studio-viewer-spa pure domain value objects (T2)', () => {
  describe('RequestToken', () => {
    it('increments monotonically and matches only active requestId (M4.1)', () => {
      const t0 = RequestToken.initial();
      expect(t0.value).toBe(0);
      expect(t0.matches(0)).toBe(false);

      const t1 = t0.next();
      const t2 = t1.next();
      expect(t1.value).toBe(1);
      expect(t2.value).toBe(2);
      expect(t2.matches(2)).toBe(true);
      expect(t2.matches(1)).toBe(false);
      expect(t1.isSupersededBy(t2)).toBe(true);
      expect(t2.isSupersededBy(t1)).toBe(false);
    });

    it('rejects negative or non-integer tokens', () => {
      expect(() => RequestToken.from(-1)).toThrow();
      expect(() => RequestToken.from(1.5)).toThrow();
    });
  });

  describe('BreadcrumbViewportStack', () => {
    it('supports immutable C1 -> C2 -> C3 push and popToIndex(0) restoration (AC-5)', () => {
      const c1 = { fqn: 'c1.sys', label: 'System', tier: 'C1' as const, viewport: { x: 0, y: 0, zoom: 1 } };
      const c2 = { fqn: 'c1.sys.c2.api', label: 'API', tier: 'C2' as const, viewport: { x: 10, y: 20, zoom: 1.4 } };
      const c3 = {
        fqn: 'c1.sys.c2.api.c3.auth',
        label: 'Auth',
        tier: 'C3' as const,
        viewport: { x: 40, y: 60, zoom: 2 },
      };

      const s1 = BreadcrumbViewportStack.root(c1);
      const s2 = s1.push(c2);
      const s3 = s2.push(c3);

      expect(s1.depth()).toBe(1);
      expect(s3.depth()).toBe(3);
      expect(s3.frames().map((f) => f.tier)).toEqual(['C1', 'C2', 'C3']);
      expect(s3.current()?.fqn).toBe('c1.sys.c2.api.c3.auth');

      const restored = s3.popToIndex(0);
      expect(restored.depth()).toBe(1);
      expect(restored.current()).toEqual(c1);
      // Original stack remains immutable
      expect(s3.depth()).toBe(3);
    });

    it('throws on out-of-bounds popToIndex and preserves root on pop()', () => {
      const c1 = { fqn: 'c1.sys', label: 'System', tier: 'C1' as const, viewport: { x: 0, y: 0, zoom: 1 } };
      const s1 = BreadcrumbViewportStack.root(c1);
      expect(s1.pop().depth()).toBe(1);
      expect(() => s1.popToIndex(-1)).toThrow(RangeError);
      expect(() => s1.popToIndex(1)).toThrow(RangeError);
    });
  });

  describe('NodeGeometry', () => {
    it('detects AABB overlap and deterministically nudges colliding added nodes (M5.2)', () => {
      const existing = NodeGeometry.create({ fqn: 'c3.auth', x: 100, y: 200, width: 160, height: 80 });
      const workerA = NodeGeometry.create({ fqn: 'c3.workerA', x: 100, y: 200, width: 160, height: 80 });
      const workerB = NodeGeometry.create({ fqn: 'c3.workerB', x: 100, y: 200, width: 160, height: 80 });

      expect(workerA.overlaps(existing, 16)).toBe(true);
      const placedA = workerA.nudgeAwayFrom([existing], 32, 16);
      expect(placedA.overlaps(existing, 16)).toBe(false);

      const placedB = workerB.nudgeAwayFrom([existing, placedA], 32, 16);
      expect(placedB.overlaps(existing, 16)).toBe(false);
      expect(placedB.overlaps(placedA, 16)).toBe(false);
    });

    it('computes union bounding box with padding', () => {
      const a = NodeGeometry.create({ fqn: 'a', x: 10, y: 20, width: 100, height: 50 });
      const b = NodeGeometry.create({ fqn: 'b', x: 200, y: 120, width: 80, height: 40 });
      expect(NodeGeometry.computeUnionBounds([a, b], 20)).toEqual({
        x: -10,
        y: 0,
        width: 310,
        height: 180,
      });
    });
  });

  describe('RateLimitWindow & StudioTargetDescriptor', () => {
    it('formats remaining countdown deterministically and detects expiration', () => {
      const win = RateLimitWindow.create(1_795_865_000, 0);
      const nowMs = (1_795_865_000 - 125) * 1000;
      expect(win.remainingSeconds(nowMs)).toBe(125);
      expect(win.isExpired(nowMs)).toBe(false);
      expect(win.formatCountdown(nowMs)).toBe('02:05');

      const expiredMs = 1_795_865_010 * 1000;
      expect(win.remainingSeconds(expiredMs)).toBe(0);
      expect(win.isExpired(expiredMs)).toBe(true);
      expect(win.formatCountdown(expiredMs)).toBe('00:00');
    });

    it('identifies online PR vs offline local targets', () => {
      const pr = StudioTargetDescriptor.from({ kind: 'github-pr', owner: 'acme', repo: 'widget', pullNumber: 42 });
      expect(pr.isOffline()).toBe(false);
      expect(pr.isPullRequest()).toBe(true);
      expect(pr.repoKey()).toBe('acme/widget');
      expect(pr.badgeLabel()).toBe('acme/widget #42');

      const local = StudioTargetDescriptor.from({
        kind: 'local-offline',
        baseRef: 'main',
        headRef: 'HEAD',
        apiBaseUrl: 'http://127.0.0.1:4173',
      });
      expect(local.isOffline()).toBe(true);
      expect(local.repoKey()).toBe('local');
    });
  });
});
