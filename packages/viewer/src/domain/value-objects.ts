// packages/viewer/src/domain/value-objects.ts — Immutable Viewer Value Objects
// Zero imports of react, dompurify, window, document, localStorage, sessionStorage, fetch, Worker, or node:*.

import type { Rect, ViewportTransform } from './ports.js';

export type StudioRouteTarget =
  | { readonly kind: 'github-pr'; readonly owner: string; readonly repo: string; readonly pullNumber: number }
  | {
      readonly kind: 'github-compare';
      readonly owner: string;
      readonly repo: string;
      readonly baseRef: string;
      readonly headRef: string;
    }
  | {
      readonly kind: 'local-offline';
      readonly baseRef: string;
      readonly headRef: string;
      readonly apiBaseUrl: string;
    };

export type C4Tier = 'C1' | 'C2' | 'C3';

export interface BreadcrumbFrame {
  readonly fqn: string;
  readonly label: string;
  readonly tier: C4Tier;
  readonly viewport: ViewportTransform;
}

/**
 * Immutable monotonic request identifier preventing stale Web Worker events
 * from overwriting newer user-initiated target loads (AC-4, M4.1).
 */
export class RequestToken {
  private constructor(readonly value: number) {}

  static initial(): RequestToken {
    return new RequestToken(0);
  }

  static from(value: number): RequestToken {
    if (!Number.isInteger(value) || value < 0) {
      throw new Error(`Invalid RequestToken value: ${value}`);
    }
    return new RequestToken(value);
  }

  next(): RequestToken {
    return new RequestToken(this.value + 1);
  }

  matches(incomingId: number): boolean {
    return this.value > 0 && incomingId === this.value;
  }

  isSupersededBy(other: RequestToken | number): boolean {
    const otherValue = typeof other === 'number' ? other : other.value;
    return otherValue > this.value;
  }

  equals(other: RequestToken): boolean {
    return this.value === other.value;
  }
}

/**
 * Immutable copy-on-write navigation stack tracking C1 -> C2 -> C3 drill-downs
 * and saved camera viewports so switching modes or popping breadcrumbs restores exact positions.
 */
export class BreadcrumbViewportStack {
  private constructor(private readonly _frames: readonly BreadcrumbFrame[]) {}

  static empty(): BreadcrumbViewportStack {
    return new BreadcrumbViewportStack([]);
  }

  static root(frame: BreadcrumbFrame): BreadcrumbViewportStack {
    return new BreadcrumbViewportStack([frame]);
  }

  static fromFrames(frames: readonly BreadcrumbFrame[]): BreadcrumbViewportStack {
    return new BreadcrumbViewportStack([...frames]);
  }

  frames(): readonly BreadcrumbFrame[] {
    return this._frames;
  }

  current(): BreadcrumbFrame | null {
    return this._frames[this._frames.length - 1] ?? null;
  }

  depth(): number {
    return this._frames.length;
  }

  isEmpty(): boolean {
    return this._frames.length === 0;
  }

  push(frame: BreadcrumbFrame): BreadcrumbViewportStack {
    const top = this.current();
    if (top && top.fqn === frame.fqn && top.tier === frame.tier) {
      return new BreadcrumbViewportStack([...this._frames.slice(0, -1), frame]);
    }
    return new BreadcrumbViewportStack([...this._frames, frame]);
  }

  pop(): BreadcrumbViewportStack {
    if (this._frames.length <= 1) {
      return this;
    }
    return new BreadcrumbViewportStack(this._frames.slice(0, -1));
  }

  popToIndex(index: number): BreadcrumbViewportStack {
    if (!Number.isInteger(index) || index < 0 || index >= this._frames.length) {
      throw new RangeError(`Breadcrumb index ${index} out of bounds [0, ${this._frames.length - 1}]`);
    }
    return new BreadcrumbViewportStack(this._frames.slice(0, index + 1));
  }

  withCurrentViewport(viewport: ViewportTransform): BreadcrumbViewportStack {
    const top = this.current();
    if (!top) {
      return this;
    }
    const updated: BreadcrumbFrame = { ...top, viewport };
    return new BreadcrumbViewportStack([...this._frames.slice(0, -1), updated]);
  }
}

/**
 * Immutable spatial geometry value object for a canvas node supporting AABB collision
 * detection and deterministic spiral nudging when multiple added nodes share a centroid (M5.2).
 */
export class NodeGeometry {
  private constructor(
    readonly fqn: string,
    readonly x: number,
    readonly y: number,
    readonly width: number,
    readonly height: number,
  ) {}

  static create(input: {
    readonly fqn: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  }): NodeGeometry {
    if (input.fqn.trim().length === 0) {
      throw new Error('NodeGeometry requires a non-empty fqn');
    }
    if (
      !Number.isFinite(input.x) ||
      !Number.isFinite(input.y) ||
      !Number.isFinite(input.width) ||
      !Number.isFinite(input.height) ||
      input.width <= 0 ||
      input.height <= 0
    ) {
      throw new Error(`Invalid NodeGeometry dimensions for ${input.fqn}`);
    }
    return new NodeGeometry(input.fqn, input.x, input.y, input.width, input.height);
  }

  bounds(): Rect {
    return { x: this.x, y: this.y, width: this.width, height: this.height };
  }

  center(): { readonly x: number; readonly y: number } {
    return {
      x: this.x + this.width / 2,
      y: this.y + this.height / 2,
    };
  }

  movedTo(x: number, y: number): NodeGeometry {
    return NodeGeometry.create({
      fqn: this.fqn,
      x,
      y,
      width: this.width,
      height: this.height,
    });
  }

  overlaps(other: Rect | NodeGeometry, padding = 0): boolean {
    const rect = other instanceof NodeGeometry ? other.bounds() : other;
    return (
      this.x - padding < rect.x + rect.width &&
      this.x + this.width + padding > rect.x &&
      this.y - padding < rect.y + rect.height &&
      this.y + this.height + padding > rect.y
    );
  }

  /**
   * Deterministically resolves AABB overlaps against fixed obstacle boxes using an expanding
   * 8-direction grid spiral so added nodes sharing a centroid never overlap (M5.2).
   */
  nudgeAwayFrom(obstacles: readonly (Rect | NodeGeometry)[], stepPx = 32, padding = 16): NodeGeometry {
    if (!obstacles.some((obs) => this.overlaps(obs, padding))) {
      return this;
    }

    const stepX = Math.max(stepPx, Math.ceil(this.width / 2));
    const stepY = Math.max(stepPx, Math.ceil(this.height / 2));
    const maxRing = Math.max(12, obstacles.length * 4);

    for (let ring = 1; ring <= maxRing; ring += 1) {
      for (let dy = -ring; dy <= ring; dy += 1) {
        for (let dx = -ring; dx <= ring; dx += 1) {
          if (Math.abs(dx) !== ring && Math.abs(dy) !== ring) {
            continue;
          }
          const candidate = this.movedTo(
            Math.round((this.x + dx * stepX) * 100) / 100,
            Math.round((this.y + dy * stepY) * 100) / 100,
          );
          if (!obstacles.some((obs) => candidate.overlaps(obs, padding))) {
            return candidate;
          }
        }
      }
    }

    return this.movedTo(this.x + (maxRing + 1) * stepX, this.y);
  }

  static computeUnionBounds(items: readonly (Rect | NodeGeometry)[], padding = 0): Rect | null {
    if (items.length === 0) {
      return null;
    }
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    for (const item of items) {
      const r = item instanceof NodeGeometry ? item.bounds() : item;
      if (r.x < minX) minX = r.x;
      if (r.y < minY) minY = r.y;
      if (r.x + r.width > maxX) maxX = r.x + r.width;
      if (r.y + r.height > maxY) maxY = r.y + r.height;
    }

    return {
      x: minX - padding,
      y: minY - padding,
      width: maxX - minX + padding * 2,
      height: maxY - minY + padding * 2,
    };
  }
}

/**
 * Immutable GitHub API rate-limit window value object computing deterministic
 * reset countdowns without performing extra network retries.
 */
export class RateLimitWindow {
  private constructor(
    readonly resetEpochSec: number,
    readonly remaining: number,
  ) {}

  static create(resetEpochSec: number, remaining = 0): RateLimitWindow {
    if (!Number.isFinite(resetEpochSec) || resetEpochSec < 0) {
      throw new Error(`Invalid resetEpochSec: ${resetEpochSec}`);
    }
    if (!Number.isFinite(remaining) || remaining < 0) {
      throw new Error(`Invalid remaining quota: ${remaining}`);
    }
    return new RateLimitWindow(Math.floor(resetEpochSec), Math.floor(remaining));
  }

  remainingSeconds(nowMs: number): number {
    return Math.max(0, Math.ceil(this.resetEpochSec - nowMs / 1000));
  }

  isExpired(nowMs: number): boolean {
    return this.remainingSeconds(nowMs) === 0;
  }

  formatCountdown(nowMs: number): string {
    const totalSec = this.remainingSeconds(nowMs);
    const hours = Math.floor(totalSec / 3600);
    const minutes = Math.floor((totalSec % 3600) / 60);
    const seconds = totalSec % 60;
    const mm = String(minutes).padStart(2, '0');
    const ss = String(seconds).padStart(2, '0');
    if (hours > 0) {
      return `${hours}:${mm}:${ss}`;
    }
    return `${mm}:${ss}`;
  }
}

/**
 * Immutable descriptor wrapping StudioRouteTarget with domain queries.
 */
export class StudioTargetDescriptor {
  private constructor(readonly target: StudioRouteTarget) {}

  static from(target: StudioRouteTarget): StudioTargetDescriptor {
    return new StudioTargetDescriptor(target);
  }

  isOffline(): boolean {
    return this.target.kind === 'local-offline';
  }

  isPullRequest(): boolean {
    return this.target.kind === 'github-pr';
  }

  repoKey(): string {
    if (this.target.kind === 'local-offline') {
      return 'local';
    }
    return `${this.target.owner}/${this.target.repo}`;
  }

  badgeLabel(): string {
    switch (this.target.kind) {
      case 'github-pr':
        return `${this.target.owner}/${this.target.repo} #${this.target.pullNumber}`;
      case 'github-compare':
        return `${this.target.owner}/${this.target.repo} · ${this.target.baseRef}..${this.target.headRef}`;
      case 'local-offline':
        return `Offline Local Git · ${this.target.baseRef}..${this.target.headRef}`;
    }
  }
}
