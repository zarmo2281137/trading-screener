import type { Bar, DetectorResult, InstrumentProfile, NewsEvent, PipelineProgress, PipelineResult, PipelineSettings } from '@/lib/types';

export type WorkerResponse =
  | { type: 'progress'; id: number; progress: PipelineProgress }
  | { type: 'result'; id: number; result: PipelineResult }
  | { type: 'detect'; id: number; det: DetectorResult }
  | { type: 'error'; id: number; message: string };

/**
 * Клієнт воркера з promise-API. Використання (лише в браузері):
 *   const client = new PipelineClient();
 *   const res = await client.run({ bars, profile, news, settings }, (p) => setProgress(p));
 */
export class PipelineClient {
  private worker: Worker;
  private seq = 0;
  private handlers = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; onProgress?: (p: PipelineProgress) => void }>();

  constructor() {
    this.worker = new Worker(new URL('./pipeline.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
      const m = ev.data;
      const h = this.handlers.get(m.id);
      if (!h) return;
      if (m.type === 'progress') h.onProgress?.(m.progress);
      else if (m.type === 'error') { this.handlers.delete(m.id); h.reject(new Error(m.message)); }
      else { this.handlers.delete(m.id); h.resolve(m.type === 'result' ? m.result : m.det); }
    };
  }

  run(input: { bars: Bar[]; profile: InstrumentProfile; news: NewsEvent[]; settings: PipelineSettings }, onProgress?: (p: PipelineProgress) => void): Promise<PipelineResult> {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.handlers.set(id, { resolve: resolve as (v: unknown) => void, reject, onProgress });
      this.worker.postMessage({ type: 'run', id, ...input });
    });
  }

  detect(bars: Bar[], swingN: number): Promise<DetectorResult> {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.handlers.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.worker.postMessage({ type: 'detect', id, bars, swingN });
    });
  }

  terminate(): void {
    this.worker.terminate();
    for (const h of this.handlers.values()) h.reject(new Error('terminated'));
    this.handlers.clear();
  }
}
