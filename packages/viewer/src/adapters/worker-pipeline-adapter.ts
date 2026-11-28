import type { WorkerEvent, WorkerPipelinePort, WorkerRequest } from '../domain/ports.js';
import { type WorkerRuntimeDeps, runWorkerRequest } from './compile.worker.js';

export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  addEventListener(type: 'message', listener: (ev: MessageEvent<WorkerEvent>) => void): void;
  removeEventListener(type: 'message', listener: (ev: MessageEvent<WorkerEvent>) => void): void;
  terminate(): void;
}

export class WorkerPipelineAdapter implements WorkerPipelinePort {
  private readonly listeners = new Set<(event: WorkerEvent) => void>();
  private worker: WorkerLike | null = null;
  private disposed = false;
  private latestRequestId = 0;

  constructor(
    private readonly options?: {
      readonly workerFactory?: () => WorkerLike;
      readonly fallbackDeps?: WorkerRuntimeDeps;
    },
  ) {}

  submit(request: WorkerRequest): void {
    if (this.disposed) {
      return;
    }
    if (request.requestId > this.latestRequestId) {
      this.latestRequestId = request.requestId;
    }

    const w = this.ensureWorker();
    if (w) {
      w.postMessage(request);
      return;
    }

    // In-process async fallback when Web Worker global is unavailable (e.g., jsdom tests)
    void runWorkerRequest(
      request,
      (event) => {
        if (!this.disposed && event.requestId === this.latestRequestId) {
          this.broadcast(event);
        }
      },
      this.options?.fallbackDeps,
    );
  }

  subscribe(listener: (event: WorkerEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    this.disposed = true;
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    this.listeners.clear();
  }

  private ensureWorker(): WorkerLike | null {
    if (this.worker) {
      return this.worker;
    }
    if (this.options?.workerFactory) {
      const created = this.options.workerFactory();
      created.addEventListener('message', this.onWorkerMessage);
      this.worker = created;
      return created;
    }
    if (typeof Worker !== 'undefined') {
      const created = new Worker(new URL('./compile.worker.ts', import.meta.url), {
        type: 'module',
      }) as unknown as WorkerLike;
      created.addEventListener('message', this.onWorkerMessage);
      this.worker = created;
      return created;
    }
    return null;
  }

  private readonly onWorkerMessage = (ev: MessageEvent<WorkerEvent>) => {
    if (!this.disposed && ev.data.requestId === this.latestRequestId) {
      this.broadcast(ev.data);
    }
  };

  private broadcast(event: WorkerEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
