import type { Bar, Timeframe } from '../types';
import { TF_MS } from '../instruments';
import { nyOffsetHours, tradingDayKey, tradingWeekKey } from '../time';

/**
 * Ресемплінг LTF → HTF без підглядання.
 *  closedHtfAt[t] — індекс останнього HTF-бару, який ГАРАНТОВАНО закритий
 *  на момент закриття LTF-бару t (або -1).
 *  HTF-бар k закритий на t, якщо час закриття LTF-бару t (time + ltfStep) >= кінця бакета k.
 *  Це рішення приймається лише за часом бару t — без доступу до бару t+1.
 */
export interface Resampled {
  bars: Bar[];
  lastMember: number[];
  closedHtfAt: Int32Array;
}

const H = 3_600_000;
const DAY = 86_400_000;

function bucketKey(ts: number, tf: Timeframe): number {
  if (tf === '1D') return tradingDayKey(ts);
  if (tf === '1W') return tradingWeekKey(ts);
  return Math.floor(ts / TF_MS[tf]);
}

/** UTC-час початку торгового дня з ключем dayKey (17:00 NY попереднього календарного дня) */
function dayKeyStart(dayKey: number): number {
  const approx = dayKey * DAY - 7 * H + 5 * H;
  return dayKey * DAY - 7 * H - nyOffsetHours(approx) * H;
}

function bucketEnd(key: number, tf: Timeframe): number {
  if (tf === '1D') return dayKeyStart(key + 1);
  // тиждень закривається в п'ятницю 17:00 NY = початок торгового дня з міткою "субота"
  if (tf === '1W') return dayKeyStart((key + 1) * 7 - 3 - 2);
  return (key + 1) * TF_MS[tf];
}

export function resample(ltf: Bar[], htf: Timeframe, ltfStepMs?: number): Resampled {
  const step = ltfStepMs ?? (ltf.length > 1 ? medianStep(ltf) : TF_MS['1H']);
  const bars: Bar[] = [];
  const lastMember: number[] = [];
  const keys: number[] = [];
  const memberOf = new Int32Array(ltf.length);
  let key = NaN;
  for (let i = 0; i < ltf.length; i++) {
    const b = ltf[i];
    const k = bucketKey(b.time, htf);
    if (k !== key) {
      bars.push({ ...b });
      lastMember.push(i);
      keys.push(k);
      key = k;
    } else {
      const cur = bars[bars.length - 1];
      cur.high = Math.max(cur.high, b.high);
      cur.low = Math.min(cur.low, b.low);
      cur.close = b.close;
      cur.volume += b.volume;
      lastMember[lastMember.length - 1] = i;
    }
    memberOf[i] = bars.length - 1;
  }
  const closedHtfAt = new Int32Array(ltf.length);
  for (let t = 0; t < ltf.length; t++) {
    const k = memberOf[t];
    const closed = ltf[t].time + step >= bucketEnd(keys[k], htf);
    closedHtfAt[t] = closed ? k : k - 1;
  }
  return { bars, lastMember, closedHtfAt };
}

function medianStep(bars: Bar[]): number {
  const d: number[] = [];
  for (let i = 1; i < Math.min(bars.length, 300); i++) d.push(bars[i].time - bars[i - 1].time);
  d.sort((a, b) => a - b);
  return d[Math.floor(d.length / 2)];
}
