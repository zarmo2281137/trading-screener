import type { Bar, Timeframe } from '../types';
import { resample } from './resample';
import { TF_MS } from '../instruments';

/**
 * Реальні котирування через публічне chart-API Yahoo Finance (неофіційне, без ключа).
 * Чисті функції (без мережі) — щоб їх можна було тестувати на фікстурах.
 * Мережевий запит робить лише серверний маршрут src/app/api/market/route.ts.
 *
 * Обмеження Yahoo:
 *  - 5M / 15M — лише останні ~60 днів;  1H — до ~730 днів;  1D — багаторічна історія.
 *  - 4H немає — будується агрегацією з 1H (бакети по UTC: 00/04/08/12/16/20).
 *  - Спот-метали (XAUUSD=X, XAGUSD=X) доступні не завжди → запасний тикер ф'ючерсів (GC=F, SI=F) з ролом контрактів.
 *  - FX-обсяги нульові; DAX (^GDAXI) торгується лише в години біржі → у даних є нічні розриви.
 */
export const YAHOO_TICKERS: Record<string, string[]> = {
  EURUSD: ['EURUSD=X'],
  GBPUSD: ['GBPUSD=X'],
  USDJPY: ['JPY=X'],
  XAUUSD: ['XAUUSD=X', 'GC=F'],
  XAGUSD: ['XAGUSD=X', 'SI=F'],
  NQ100: ['NQ=F'],
  ES500: ['ES=F'],
  US30: ['YM=F'],
  DAX40: ['^GDAXI'],
};

export interface YahooRequest { interval: '5m' | '15m' | '60m' | '1d'; range: string; aggregate4h: boolean }

export function yahooRequestFor(tf: Timeframe): YahooRequest | null {
  switch (tf) {
    case '5M': return { interval: '5m', range: '60d', aggregate4h: false };
    case '15M': return { interval: '15m', range: '60d', aggregate4h: false };
    case '1H': return { interval: '60m', range: '730d', aggregate4h: false };
    case '4H': return { interval: '60m', range: '730d', aggregate4h: true };
    case '1D': return { interval: '1d', range: '10y', aggregate4h: false };
    default: return null;
  }
}

export interface YahooChartJson {
  chart?: {
    result?: {
      timestamp?: number[];
      indicators?: { quote?: { open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[]; volume?: (number | null)[] }[] };
    }[] | null;
    error?: { code?: string; description?: string } | null;
  };
}

/** Розбір відповіді Yahoo: відкидає null-свічки, сортує, прибирає дублікати, нормалізує OHLC. */
export function parseYahooChart(json: YahooChartJson): Bar[] {
  const err = json.chart?.error;
  if (err) throw new Error(`Yahoo: ${err.description ?? err.code ?? 'помилка'}`);
  const r = json.chart?.result?.[0];
  const ts = r?.timestamp;
  const q = r?.indicators?.quote?.[0];
  if (!ts || !q?.open || !q.high || !q.low || !q.close) return [];
  const bars: Bar[] = [];
  for (let i = 0; i < ts.length; i++) {
    const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
    if (o == null || h == null || l == null || c == null || !(o > 0) || !(c > 0)) continue;
    bars.push({ time: ts[i] * 1000, open: o, high: Math.max(h, o, c), low: Math.min(l, o, c), close: c, volume: q.volume?.[i] ?? 0 });
  }
  bars.sort((a, b) => a.time - b.time);
  const out: Bar[] = [];
  for (const b of bars) if (!out.length || out[out.length - 1].time !== b.time) out.push(b);
  return out;
}

/** Відкидає останній бар, якщо він іще не закрився на момент now (щоб не було «живої» свічки в бектесті). */
export function dropIncompleteLastBar(bars: Bar[], tf: Timeframe, now = Date.now()): Bar[] {
  if (!bars.length) return bars;
  const last = bars[bars.length - 1];
  return last.time + TF_MS[tf] > now ? bars.slice(0, -1) : bars;
}

/** 1H → 4H (бакети по UTC). Неповні бакети на краях відкидаються (мають менше ніж 4 годинні бари). */
export function aggregateTo4H(hourly: Bar[]): Bar[] {
  const rs = resample(hourly, '4H', TF_MS['1H']);
  const counts = new Map<number, number>();
  for (const b of hourly) {
    const k = Math.floor(b.time / TF_MS['4H']) * TF_MS['4H'];
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  // FX у п'ятницю/неділю має природньо неповні бакети — лишаємо бакет, якщо в ньому ≥ 2 годинні бари, крім першого/останнього
  return rs.bars.filter((b, i) => {
    const k = Math.floor(b.time / TF_MS['4H']) * TF_MS['4H'];
    const n = counts.get(k) ?? 0;
    return i > 0 && i < rs.bars.length - 1 ? n >= 2 : n >= 4;
  }).map((b) => ({ ...b, time: Math.floor(b.time / TF_MS['4H']) * TF_MS['4H'] }));
}
