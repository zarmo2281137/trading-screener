import type { Bar, Timeframe } from '../types';
import { INSTRUMENTS, TF_MS } from '../instruments';
import { nyOffsetHours } from '../time';

/**
 * Довга історія котирувань (переважно 5M / 15M, де Yahoo дає лише ~60 днів).
 * Чисті функції без мережі й браузерних API — використовуються і в застосунку, і в скрипті GitHub Action.
 *
 * Джерела (від найвищого пріоритету):
 *  1. local — файли користувача (Dukascopy / TradingView / MT5 CSV), збережені в IndexedDB браузера;
 *  2. repo  — історія, яку щоденний GitHub Action накопичує в public/history (Yahoo, ~60 днів за раз, дописується);
 *  3. live  — свіжі бари Yahoo з /api/market.
 * Склейка «розширенням»: кожне наступне джерело додає лише бари ДО першого або ПІСЛЯ останнього бару вже зібраної серії.
 * Так ціни різних постачальників не перемішуються всередині періоду — є щонайбільше два «шви».
 */

export type HistorySource = 'local' | 'repo' | 'live';
export interface SourcedBars { source: HistorySource; bars: Bar[]; label?: string }
export interface Seam { time: number; from: HistorySource; to: HistorySource; /** відносний розрив ціни на шві (|open нового − close попереднього| / ціна) */ gapPct: number }
export interface MergedHistory { bars: Bar[]; parts: { source: HistorySource; label?: string; count: number; from: number; to: number }[]; seams: Seam[] }

/** Об'єднання кількох файлів ОДНОГО джерела: сортування, дублікати за часом — лишається перший (з раніше переданого набору). */
export function unionBars(...sets: Bar[][]): Bar[] {
  const m = new Map<number, Bar>();
  for (const s of sets) for (const b of s) if (!m.has(b.time)) m.set(b.time, b);
  return [...m.values()].sort((a, b) => a.time - b.time);
}

/** Склейка джерел у порядку пріоритету (див. опис модуля). Вхідні масиви мають бути відсортовані за часом. */
export function extendMerge(sources: SourcedBars[]): MergedHistory {
  let out: Bar[] = [];
  const parts: MergedHistory['parts'] = [];
  const seams: Seam[] = [];
  const srcOf: HistorySource[] = [];
  for (const s of sources) {
    if (!s.bars.length) continue;
    if (!out.length) {
      out = s.bars.slice();
      for (let i = 0; i < out.length; i++) srcOf.push(s.source);
      parts.push({ source: s.source, label: s.label, count: out.length, from: out[0].time, to: out[out.length - 1].time });
      continue;
    }
    const first = out[0].time, last = out[out.length - 1].time;
    const before = s.bars.filter((b) => b.time < first);
    const after = s.bars.filter((b) => b.time > last);
    if (!before.length && !after.length) continue;
    if (before.length) {
      const a = before[before.length - 1], b = out[0];
      seams.push({ time: b.time, from: s.source, to: srcOf[0], gapPct: Math.abs(b.open - a.close) / a.close * 100 });
    }
    if (after.length) {
      const a = out[out.length - 1], b = after[0];
      seams.push({ time: b.time, from: srcOf[srcOf.length - 1], to: s.source, gapPct: Math.abs(b.open - a.close) / a.close * 100 });
    }
    out = [...before, ...out, ...after];
    srcOf.unshift(...before.map(() => s.source));
    srcOf.push(...after.map(() => s.source));
    const added = [...before, ...after];
    parts.push({ source: s.source, label: s.label, count: added.length, from: added[0].time, to: added[added.length - 1].time });
  }
  return { bars: out, parts, seams };
}

// ---------- розпізнавання файлів ----------

/** Ідентифікатори Dukascopy / альтернативні назви → символ застосунку */
const ALIASES: Record<string, string> = {
  USA30IDXUSD: 'US30', USATECHIDXUSD: 'NQ100', USA500IDXUSD: 'ES500', DEUIDXEUR: 'DAX40',
  GOLD: 'XAUUSD', SILVER: 'XAGUSD', US30: 'US30', DJ30: 'US30', NAS100: 'NQ100', USTEC: 'NQ100', NQ: 'NQ100',
  US500: 'ES500', SPX500: 'ES500', SPX: 'ES500', GER40: 'DAX40', DE40: 'DAX40', DAX: 'DAX40',
};

/** Символ застосунку з назви файлу: «xauusd-m5-bid-2023-01-01-2026-12-12.csv», «OANDA_XAUUSD, 15.csv», «EURUSD_M5_2024.csv» */
export function symbolFromFileName(name: string): string | null {
  const u = name.toUpperCase().replace(/\.[A-Z0-9]+$/, '');
  for (const [k, v] of Object.entries(ALIASES)) if (new RegExp(`(^|[^A-Z])${k}([^A-Z]|$)`).test(u)) return v;
  const syms = INSTRUMENTS.map((i) => i.symbol).sort((a, b) => b.length - a.length);
  for (const s of syms) if (u.includes(s)) return s;
  return null;
}

/** ТФ із назви файлу: m5 / 5m / M5 / «, 5» (TradingView) / m15 / 15m / h1 … */
export function tfFromFileName(name: string): Timeframe | null {
  const u = name.toUpperCase().replace(/\.[A-Z0-9]+$/, '');
  const tests: [RegExp, Timeframe][] = [
    [/(^|[^A-Z0-9])(M15|15M|15MIN)([^A-Z0-9]|$)|,\s*15$/, '15M'],
    [/(^|[^A-Z0-9])(M5|5M|5MIN)([^A-Z0-9]|$)|,\s*5$/, '5M'],
    [/(^|[^A-Z0-9])(H4|4H|240)([^A-Z0-9]|$)|,\s*240$/, '4H'],
    [/(^|[^A-Z0-9])(H1|1H|60)([^A-Z0-9]|$)|,\s*60$/, '1H'],
    [/(^|[^A-Z0-9])(D1|1D)([^A-Z0-9]|$)|,\s*1D$/, '1D'],
  ];
  for (const [re, tf] of tests) if (re.test(u)) return tf;
  return null;
}

// ---------- часові пояси ----------

/**
 * Як трактувати час у файлі.
 *  utc — Dukascopy (dukascopy-node за замовч.), Yahoo, TradingView з unix-часом;
 *  mt5 — сервер брокера MT4/MT5 «закриття NY = 00:00»: UTC+2 узимку, UTC+3 улітку (перехід разом із США);
 *  число — фіксований зсув у годинах (час у файлі = UTC + N).
 */
export type TimeMode = 'utc' | 'mt5' | number;

/** Переводить бари з часу файлу в UTC */
export function toUtc(bars: Bar[], mode: TimeMode): Bar[] {
  if (mode === 'utc' || mode === 0) return bars;
  const H = 3_600_000;
  return bars.map((b) => {
    let off: number;
    if (mode === 'mt5') {
      // сервер = NY + 7 год; NY-зсув рахуємо в точці UTC ≈ time − 2 год (похибка лише в годину переходу)
      off = 7 + nyOffsetHours(b.time - 2 * H);
    } else off = mode;
    return { ...b, time: b.time - off * H };
  });
}

/** Здогадка часового поясу за заголовком файлу: експорт MT4/MT5 має колонки <DATE> <TIME> */
export function guessTimeMode(text: string): TimeMode {
  const head = text.slice(0, 300).toUpperCase();
  return head.includes('<DATE>') || head.includes('<TICKVOL>') ? 'mt5' : 'utc';
}

// ---------- покриття ----------

export interface Coverage { bars: number; from: number; to: number; days: number; /** розриви довші за 4 доби (не вихідні) */ gaps: { from: number; to: number; days: number }[] }

export function coverage(bars: Bar[]): Coverage | null {
  if (!bars.length) return null;
  const gaps: Coverage['gaps'] = [];
  for (let i = 1; i < bars.length; i++) {
    const d = (bars[i].time - bars[i - 1].time) / 86_400_000;
    if (d > 4) gaps.push({ from: bars[i - 1].time, to: bars[i].time, days: d });
  }
  const from = bars[0].time, to = bars[bars.length - 1].time;
  return { bars: bars.length, from, to, days: (to - from) / 86_400_000, gaps };
}

/** Відкидає бари, час яких не вирівняний на сітку ТФ (наприклад, 5M-рядки в 15M-файлі) */
export function alignToTf(bars: Bar[], tf: Timeframe): Bar[] {
  const step = TF_MS[tf];
  if (step > 3_600_000) return bars;
  return bars.filter((b) => b.time % step === 0);
}

// ---------- сховище в репозиторії: public/history/{TF}/{SYMBOL}/{YYYY-MM}.csv ----------

/** ТФ, для яких щоденний Action накопичує історію (для 1H/4H/1D Yahoo й так дає ≥ 2 роки) */
export const REPO_HISTORY_TFS: Timeframe[] = ['5M', '15M'];

export interface HistorySeriesInfo { ticker: string; months: string[]; from: number; to: number; bars: number }
export interface HistoryIndex { version: 1; updatedAt: number; series: Record<string, HistorySeriesInfo> }

export const seriesKey = (symbol: string, tf: Timeframe) => `${symbol}|${tf}`;
export const shardPath = (symbol: string, tf: Timeframe, month: string) => `${tf}/${symbol}/${month}.csv`;

export function monthOf(t: number): string {
  const d = new Date(t);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function splitByMonth(bars: Bar[]): Map<string, Bar[]> {
  const m = new Map<string, Bar[]>();
  for (const b of bars) {
    const k = monthOf(b.time);
    let arr = m.get(k);
    if (!arr) m.set(k, (arr = []));
    arr.push(b);
  }
  return m;
}

/** Компактний CSV шарду: unix-секунди + OHLC (+ обсяг, якщо ненульовий). Ціни — без зайвих знаків. */
export function shardToCsv(bars: Bar[]): string {
  const n = (v: number) => String(+v.toPrecision(8));
  return ['t,o,h,l,c,v', ...bars.map((b) => `${Math.round(b.time / 1000)},${n(b.open)},${n(b.high)},${n(b.low)},${n(b.close)},${b.volume ? Math.round(b.volume) : 0}`)].join('\n') + '\n';
}

export function parseShardCsv(text: string): Bar[] {
  const out: Bar[] = [];
  for (const line of text.split('\n')) {
    if (!line || line.charCodeAt(0) < 48 || line.charCodeAt(0) > 57) continue;
    const c = line.split(',');
    const t = Number(c[0]) * 1000, o = +c[1], h = +c[2], l = +c[3], cl = +c[4];
    if (!Number.isFinite(t) || ![o, h, l, cl].every(Number.isFinite)) continue;
    out.push({ time: t, open: o, high: h, low: l, close: cl, volume: +(c[5] ?? 0) || 0 });
  }
  return out;
}
