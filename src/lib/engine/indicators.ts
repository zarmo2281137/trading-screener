import type { Bar } from '../types';

/**
 * Класичні індикатори. Кожне значення на барі t обчислюється ЛИШЕ з барів 0..t
 * (жодного зсуву вперед), тож рішення на закритті бару t їх може використовувати.
 * Поки індикатор «прогрівається» — NaN.
 */

export function sma(src: ArrayLike<number>, n: number): Float64Array {
  const out = new Float64Array(src.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < src.length; i++) {
    sum += src[i];
    if (i >= n) sum -= src[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

/** EMA, засіяна SMA перших n значень; NaN на вході пропускаються до першого валідного вікна */
export function ema(src: ArrayLike<number>, n: number): Float64Array {
  const out = new Float64Array(src.length).fill(NaN);
  const k = 2 / (n + 1);
  let seed = 0, cnt = 0, prev = NaN;
  for (let i = 0; i < src.length; i++) {
    const v = src[i];
    if (Number.isNaN(v)) continue;
    if (Number.isNaN(prev)) {
      seed += v; cnt++;
      if (cnt === n) { prev = seed / n; out[i] = prev; }
      continue;
    }
    prev = v * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** RSI Вайлдера */
export function rsi(close: ArrayLike<number>, n: number): Float64Array {
  const out = new Float64Array(close.length).fill(NaN);
  let up = 0, dn = 0;
  for (let i = 1; i < close.length; i++) {
    const ch = close[i] - close[i - 1];
    const u = ch > 0 ? ch : 0, d = ch < 0 ? -ch : 0;
    if (i <= n) {
      up += u; dn += d;
      if (i === n) { up /= n; dn /= n; out[i] = dn === 0 ? 100 : 100 - 100 / (1 + up / dn); }
      continue;
    }
    up = (up * (n - 1) + u) / n;
    dn = (dn * (n - 1) + d) / n;
    out[i] = dn === 0 ? 100 : 100 - 100 / (1 + up / dn);
  }
  return out;
}

/** Ковзне стандартне відхилення (генеральне, як у Bollinger) */
export function stdev(src: ArrayLike<number>, n: number): Float64Array {
  const out = new Float64Array(src.length).fill(NaN);
  let s = 0, s2 = 0;
  for (let i = 0; i < src.length; i++) {
    s += src[i]; s2 += src[i] * src[i];
    if (i >= n) { s -= src[i - n]; s2 -= src[i - n] * src[i - n]; }
    if (i >= n - 1) out[i] = Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2));
  }
  return out;
}

export function bollinger(close: ArrayLike<number>, n: number, mult: number) {
  const mid = sma(close, n), sd = stdev(close, n);
  const upper = new Float64Array(close.length), lower = new Float64Array(close.length), width = new Float64Array(close.length);
  for (let i = 0; i < close.length; i++) {
    upper[i] = mid[i] + mult * sd[i];
    lower[i] = mid[i] - mult * sd[i];
    width[i] = (upper[i] - lower[i]) / mid[i];
  }
  return { mid, upper, lower, width };
}

/** ATR Вайлдера */
export function atrWilder(bars: Bar[], n: number): Float64Array {
  const out = new Float64Array(bars.length).fill(NaN);
  let a = 0;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const tr = i === 0 ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - bars[i - 1].close), Math.abs(b.low - bars[i - 1].close));
    if (i < n) { a += tr; if (i === n - 1) { a /= n; out[i] = a; } continue; }
    a = (a * (n - 1) + tr) / n;
    out[i] = a;
  }
  return out;
}

/** Найвищий high / найнижчий low за n барів, що ЗАКІНЧУЮТЬСЯ на барі i (включно) */
export function highest(bars: Bar[], n: number): Float64Array {
  const out = new Float64Array(bars.length).fill(NaN);
  for (let i = n - 1; i < bars.length; i++) {
    let m = -Infinity;
    for (let k = i - n + 1; k <= i; k++) if (bars[k].high > m) m = bars[k].high;
    out[i] = m;
  }
  return out;
}
export function lowest(bars: Bar[], n: number): Float64Array {
  const out = new Float64Array(bars.length).fill(NaN);
  for (let i = n - 1; i < bars.length; i++) {
    let m = Infinity;
    for (let k = i - n + 1; k <= i; k++) if (bars[k].low < m) m = bars[k].low;
    out[i] = m;
  }
  return out;
}

/** Supertrend: напрямок (1 / -1) і лінія на барі t */
export function supertrend(bars: Bar[], n: number, mult: number) {
  const atr = atrWilder(bars, n);
  const dir = new Int8Array(bars.length);
  const line = new Float64Array(bars.length).fill(NaN);
  let up = NaN, dn = NaN, d = 1;
  for (let i = 0; i < bars.length; i++) {
    if (Number.isNaN(atr[i])) continue;
    const hl2 = (bars[i].high + bars[i].low) / 2;
    let bu = hl2 + mult * atr[i], bl = hl2 - mult * atr[i];
    const pc = i > 0 ? bars[i - 1].close : bars[i].close;
    if (!Number.isNaN(up) && !(bu < up || pc > up)) bu = up;
    if (!Number.isNaN(dn) && !(bl > dn || pc < dn)) bl = dn;
    if (!Number.isNaN(up)) {
      if (d === 1 && bars[i].close < bl) d = -1;
      else if (d === -1 && bars[i].close > bu) d = 1;
    }
    up = bu; dn = bl;
    dir[i] = d;
    line[i] = d === 1 ? bl : bu;
  }
  return { dir, line };
}

/**
 * Ichimoku. Хмара на барі t = Senkou A/B, ПОРАХОВАНІ на барі t − shift (у класиці їх малюють на shift барів уперед),
 * тож на t використовуються лише минулі дані. Chikou (зсув назад) не використовується — це був би lookahead.
 */
export function ichimoku(bars: Bar[], tenkanN: number, kijunN: number) {
  const mid = (n: number) => {
    const h = highest(bars, n), l = lowest(bars, n);
    return h.map((v, i) => (v + l[i]) / 2);
  };
  const tenkan = mid(tenkanN), kijun = mid(kijunN), spanBraw = mid(2 * kijunN);
  const cloudTop = new Float64Array(bars.length).fill(NaN), cloudBot = new Float64Array(bars.length).fill(NaN);
  for (let i = kijunN; i < bars.length; i++) {
    const j = i - kijunN;
    const a = (tenkan[j] + kijun[j]) / 2, b = spanBraw[j];
    cloudTop[i] = Math.max(a, b);
    cloudBot[i] = Math.min(a, b);
  }
  return { tenkan, kijun, cloudTop, cloudBot };
}

/** MACD: лінія (EMA fast − EMA slow) і сигнальна EMA від неї */
export function macdLine(close: ArrayLike<number>, fast: number, slow: number, signalN: number) {
  const f = ema(close, fast), s = ema(close, slow);
  const macd = new Float64Array(close.length);
  for (let i = 0; i < close.length; i++) macd[i] = f[i] - s[i];
  return { macd, signal: ema(macd, signalN) };
}
