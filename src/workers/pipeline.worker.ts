/// <reference lib="webworker" />
import type { Bar, InstrumentProfile, NewsEvent, PipelineSettings, Timeframe } from '@/lib/types';
import { runPipeline } from '@/lib/engine/discovery';
import { detectSMC } from '@/lib/engine/smcDetector';
import { analyzeAsset } from '@/lib/engine/daily';

/**
 * Web Worker для важких розрахунків (Research → Discovery → Modulation → Ranking, детекція).
 * Протокол повідомлень: див. src/workers/protocol.ts
 */
export type WorkerRequest =
  | { type: 'run'; id: number; bars: Bar[]; profile: InstrumentProfile; news: NewsEvent[]; settings: PipelineSettings }
  | { type: 'detect'; id: number; bars: Bar[]; swingN: number }
  | { type: 'daily'; id: number; symbol: string; data: Partial<Record<Timeframe, Bar[]>>; errors: string[] };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  try {
    if (msg.type === 'run') {
      let last = 0;
      const result = runPipeline(
        { bars: msg.bars, profile: msg.profile, news: msg.news, settings: msg.settings },
        (p) => {
          const now = Date.now();
          if (now - last > 80 || p.stage === 'done') {
            last = now;
            ctx.postMessage({ type: 'progress', id: msg.id, progress: p });
          }
        },
      );
      ctx.postMessage({ type: 'result', id: msg.id, result });
    } else if (msg.type === 'detect') {
      const det = detectSMC(msg.bars, { swingN: msg.swingN });
      ctx.postMessage({ type: 'detect', id: msg.id, det });
    } else if (msg.type === 'daily') {
      ctx.postMessage({ type: 'daily', id: msg.id, asset: analyzeAsset(msg.symbol, msg.data, msg.errors) });
    }
  } catch (e) {
    ctx.postMessage({ type: 'error', id: msg.id, message: e instanceof Error ? e.message : String(e) });
  }
};
