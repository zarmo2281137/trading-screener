import type { Bar, Timeframe } from '../types';
import { dropIncompleteLastBar } from './yahoo';

/**
 * Клієнт реальних котирувань: запит до серверного маршруту /api/market (Yahoo Finance).
 * Кеш у пам'яті сторінки на 5 хв; одночасні однакові запити зливаються в один.
 * Синтетичних даних у застосунку немає — при помилці кидається виняток з поясненням.
 */
export interface RealData { bars: Bar[]; ticker: string; note: string }

const TTL = 5 * 60_000;
const cache = new Map<string, { at: number; value: RealData }>();
const inflight = new Map<string, Promise<RealData>>();

export function fetchReal(symbol: string, tf: Timeframe): Promise<RealData> {
  const key = `${symbol}|${tf}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return Promise.resolve(hit.value);
  const pending = inflight.get(key);
  if (pending) return pending;
  const p = fetch(`/api/market?symbol=${encodeURIComponent(symbol)}&tf=${tf}`)
    .then(async (res) => {
      let body: { error?: string; ticker?: string; note?: string; bars?: number[][] } = {};
      try { body = await res.json(); } catch { /* не JSON */ }
      if (!res.ok || !body.bars) throw new Error(body.error ?? `HTTP ${res.status}`);
      const bars = dropIncompleteLastBar(body.bars.map((r) => ({ time: r[0], open: r[1], high: r[2], low: r[3], close: r[4], volume: r[5] })), tf);
      if (bars.length < 200) throw new Error(`Замало барів (${bars.length})`);
      const value: RealData = { bars, ticker: body.ticker ?? symbol, note: body.note ?? '' };
      cache.set(key, { at: Date.now(), value });
      return value;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
