import type { Rect, ViewportCameraPort, ViewportTransform } from '../domain/ports.js';

export interface CameraTargetCallbacks {
  readonly onFitBounds?: (bounds: Rect, durationMs: number) => void;
  readonly onSetViewport?: (viewport: ViewportTransform, durationMs: number) => void;
}

export class CameraAdapter implements ViewportCameraPort {
  constructor(private readonly callbacks: CameraTargetCallbacks = {}) {}

  fitBounds(bounds: Rect, durationMs: number): void {
    const effectiveDuration = this.prefersReducedMotion() ? 0 : durationMs;
    this.callbacks.onFitBounds?.(bounds, effectiveDuration);
  }

  setViewport(viewport: ViewportTransform, durationMs: number): void {
    const effectiveDuration = this.prefersReducedMotion() ? 0 : durationMs;
    this.callbacks.onSetViewport?.(viewport, effectiveDuration);
  }

  prefersReducedMotion(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
}
