import type { Bar, Factor, InstrumentProfile, NewsEvent, Timeframe } from '../types';
import { Rng, hashString } from '../rng';
import { TF_MS } from '../instruments';
import { nyMinutes, sessionOf, toNY } from '../time';

/**
 * ТІЛЬКИ ДЛЯ ТЕСТІВ. Генератор СИНТЕТИЧНИХ OHLCV-даних (застосунок його не використовує).
 * Це не реальний ринок. Моделюються стилізовані факти:
 *  - сесійний профіль волатильності (Asia тиха, London/NY активні);
 *  - режими (тренд / флет / висока волатильність) через марківське перемикання;
 *  - сплески волатильності на High/Medium-новинах;
 *  - спільні фактори (USD, EQ, METAL, …) → реалістичні кореляції між інструментами;
 *  - епізоди "маніпуляції → displacement" (зняття ліквідності з подальшим імпульсом),
 *    щоб SMC/ICT-патерни зустрічались, але без гарантованого прибутку після витрат.
 * Детермінованість: однакові (symbol, tf, endTime) → однакові бари.
 */
const YEAR_MS = 365.25 * 86_400_000;

export function isMarketOpen(ts: number): boolean {
  const ny = new Date(toNY(ts));
  const wd = ny.getUTCDay();
  const m = ny.getUTCHours() * 60 + ny.getUTCMinutes();
  if (wd === 6) return false; // субота
  if (wd === 5 && m >= 17 * 60) return false; // п'ятниця після 17:00 NY
  if (wd === 0 && m < 17 * 60) return false; // неділя до 17:00 NY
  return true;
}

/** Часові мітки відкриття барів, що закінчуються не пізніше endTime */
export function buildTimeline(tf: Timeframe, count: number, endTime: number): number[] {
  const step = TF_MS[tf];
  const out: number[] = [];
  if (tf === '1D' || tf === '1W') {
    // денні: 00:00 UTC пн–пт; тижневі: понеділок 00:00 UTC
    let d = Math.floor(endTime / 86_400_000) * 86_400_000 - 86_400_000;
    while (out.length < count) {
      const wd = new Date(d).getUTCDay();
      if (tf === '1D' ? wd >= 1 && wd <= 5 : wd === 1) out.push(d);
      d -= 86_400_000;
    }
    return out.reverse();
  }
  let t = Math.floor(endTime / step) * step - step;
  while (out.length < count) {
    if (isMarketOpen(t)) out.push(t);
    t -= step;
  }
  return out.reverse();
}

function sessionVolMult(ts: number, kind: InstrumentProfile['kind']): number {
  const s = sessionOf(ts);
  const m = nyMinutes(ts);
  if (kind === 'index') {
    if (m >= 9 * 60 + 30 && m < 11 * 60) return 2.0; // cash open
    if (s === 'NY_AM') return 1.5;
    if (s === 'NY_PM') return 1.3;
    if (s === 'LONDON') return 0.9;
    if (s === 'ASIA') return 0.45;
    return 0.7;
  }
  if (s === 'LONDON') return 1.45;
  if (s === 'NY_AM') return 1.6;
  if (s === 'NY_PM') return 0.95;
  if (s === 'ASIA') return kind === 'fx' ? 0.6 : 0.55;
  return 0.75;
}

type Regime = 0 | 1 | 2; // 0 range, 1 trend, 2 high vol

/** Спільні факторні шоки для таймлайну (однакові для всіх інструментів з тим самим ТФ і часом) */
function factorShocks(factor: Factor, timeline: number[], tf: Timeframe): Float64Array {
  const out = new Float64Array(timeline.length);
  for (let i = 0; i < timeline.length; i++) {
    const r = new Rng(hashString(`${factor}|${tf}|${timeline[i]}`));
    out[i] = r.normal();
  }
  return out;
}

export interface GenerateOptions {
  count: number;
  endTime: number;
  news?: NewsEvent[];
  seedSalt?: string;
}

export function generateBars(p: InstrumentProfile, tf: Timeframe, opts: GenerateOptions): Bar[] {
  const timeline = buildTimeline(tf, opts.count, opts.endTime);
  const rng = new Rng(`${p.symbol}|${tf}|${opts.seedSalt ?? 'v1'}`);
  const intraday = TF_MS[tf] < 86_400_000;
  const step = TF_MS[tf];
  const barVol = p.annualVol * Math.sqrt((tf === '1D' ? 86_400_000 * 1.4 : tf === '1W' ? 7 * 86_400_000 : step * 1.2) / YEAR_MS);

  const factors = Object.entries(p.factorBetas) as [Factor, number][];
  const shocks = factors.map(([f]) => factorShocks(f, timeline, tf));
  const idioW = Math.sqrt(Math.max(0.05, 1 - factors.reduce((s, [, b]) => s + b * b, 0)));

  // новини → множник волатильності на барі, що містить подію (і наступному)
  const newsMult = new Float64Array(timeline.length).fill(1);
  if (opts.news?.length) {
    const rel = opts.news.filter((e) => p.currencies.includes(e.currency));
    let j = 0;
    for (let i = 0; i < timeline.length; i++) {
      const a = timeline[i], b = a + step;
      while (j < rel.length && rel[j].time < a) j++;
      let k = j;
      while (k < rel.length && rel[k].time < b) {
        const boost = rel[k].impact === 'High' ? 3.2 : rel[k].impact === 'Medium' ? 1.8 : 1.15;
        const scaled = intraday ? boost : 1 + (boost - 1) * 0.35;
        newsMult[i] = Math.max(newsMult[i], scaled);
        if (i + 1 < timeline.length) newsMult[i + 1] = Math.max(newsMult[i + 1], 1 + (scaled - 1) * 0.45);
        k++;
      }
    }
  }

  const bars: Bar[] = [];
  let price = p.startPrice * (1 + 0.04 * rng.normal());
  let regime: Regime = 1;
  let trendDir = rng.next() < 0.5 ? 1 : -1;
  let anchor = price;
  let phase: 'N' | 'M' | 'D' = 'N';
  let phaseLeft = 0;
  let phaseDir = 1;
  let prevSession: string | null = null;

  for (let i = 0; i < timeline.length; i++) {
    const ts = timeline[i];
    // режим
    const sw = rng.next();
    if (sw < 0.006) {
      regime = (rng.int(0, 2) as Regime);
      if (regime === 1) trendDir = rng.next() < 0.5 ? 1 : -1;
      anchor = price;
    }
    const sMult = intraday ? sessionVolMult(ts, p.kind) : 1;
    const rMult = regime === 2 ? 1.8 : regime === 0 ? 0.8 : 1.0;
    let sigma = barVol * sMult * rMult * newsMult[i];

    // фаза маніпуляції / displacement
    const sess = intraday ? sessionOf(ts) : null;
    const kzStart = intraday && sess !== prevSession && (sess === 'LONDON' || sess === 'NY_AM');
    prevSession = sess;
    if (phase === 'N') {
      const prob = intraday ? (kzStart ? 0.45 : 0.01) : 0.035;
      if (rng.next() < prob) {
        phase = 'M';
        phaseLeft = rng.int(2, 4);
        phaseDir = regime === 1 ? trendDir : rng.next() < 0.5 ? 1 : -1;
      }
    }
    let drift = 0;
    if (regime === 1) drift += trendDir * 0.06 * sigma;
    if (regime === 0) drift += ((anchor - price) / price) * 0.05;
    if (phase === 'M') {
      drift += -phaseDir * 0.55 * sigma;
      if (--phaseLeft <= 0) {
        phase = 'D';
        phaseLeft = rng.int(3, 6);
      }
    } else if (phase === 'D') {
      drift += phaseDir * 0.75 * sigma;
      sigma *= 1.25;
      if (--phaseLeft <= 0) phase = 'N';
    }

    let z = 0;
    for (let f = 0; f < factors.length; f++) z += factors[f][1] * shocks[f][i];
    z += idioW * rng.normal();
    // товсті хвости
    if (rng.next() < 0.01) z *= 2.5;

    const open = i === 0 ? price : bars[i - 1].close * (1 + (intraday ? 0 : 0.08 * sigma * rng.normal()));
    const ret = drift + sigma * z;
    const close = open * (1 + ret);
    // внутрішньобаровий шлях
    let hi = Math.max(open, close), lo = Math.min(open, close);
    let x = open;
    const sub = 6;
    for (let k = 1; k < sub; k++) {
      const target = open + ((close - open) * k) / sub;
      x = target + open * sigma * 0.45 * rng.normal();
      if (x > hi) hi = x;
      if (x < lo) lo = x;
    }
    hi += Math.abs(open * sigma * 0.12 * rng.normal());
    lo -= Math.abs(open * sigma * 0.12 * rng.normal());
    const vol = Math.round((800 + 400 * rng.next()) * sMult * newsMult[i] * (1 + Math.abs(z)) * (step / 300_000) ** 0.6);
    const dg = p.digits;
    const r = (v: number) => Math.round(v * 10 ** dg) / 10 ** dg;
    bars.push({ time: ts, open: r(open), high: r(hi), low: r(lo), close: r(close), volume: vol });
    price = close;
  }
  // Якір: останнє закриття ≈ startPrice (±1.5%), однаково для всіх ТФ.
  // Масштабування множником зберігає всі дохідності та патерни, але тримає ціну на реалістичному рівні.
  const last = bars[bars.length - 1]?.close;
  if (last && last > 0) {
    const target = p.startPrice * (1 + 0.015 * new Rng(`${p.symbol}|anchor`).normal());
    const k = target / last;
    const dg = p.digits;
    const r = (v: number) => Math.round(v * k * 10 ** dg) / 10 ** dg;
    for (const b of bars) { b.open = r(b.open); b.high = r(b.high); b.low = r(b.low); b.close = r(b.close); }
  }
  // гарантуємо коректність OHLC після округлення
  for (const b of bars) {
    b.high = Math.max(b.high, b.open, b.close);
    b.low = Math.min(b.low, b.open, b.close);
  }
  return bars;
}
