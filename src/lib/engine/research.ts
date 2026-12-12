import type { Bar, DetectorResult, Impact, NewsEvent, Regime, ResearchReport, Session, Timeframe } from '../types';
import { TF_MS } from '../instruments';

/**
 * Research: описова статистика історії. Результати показуються в UI і НЕ впливають
 * на пошук/модуляцію (щоб не було витоку Out-of-Sample у вибір параметрів).
 */
export function runResearch(
  symbol: string, tf: Timeframe, bars: Bar[], det: DetectorResult, news: NewsEvent[], endIndex = bars.length - 1,
): ResearchReport {
  const n = endIndex + 1;
  const atr = det.atr;
  const rangeAtr = (i: number) => (atr[i] > 0 ? (bars[i].high - bars[i].low) / atr[i] : 0);
  const notes: string[] = [];

  // волатильність за сесіями
  const sessAgg = new Map<string, { s: number; c: number }>();
  const wdAgg = new Map<number, { s: number; c: number }>();
  for (let i = 20; i < n; i++) {
    const key = det.session[i] ?? 'OFF';
    const a = sessAgg.get(key) ?? { s: 0, c: 0 };
    a.s += rangeAtr(i); a.c++; sessAgg.set(key, a);
    const wd = new Date(bars[i].time).getUTCDay();
    const w = wdAgg.get(wd) ?? { s: 0, c: 0 };
    w.s += rangeAtr(i); w.c++; wdAgg.set(wd, w);
  }
  const volBySession = [...sessAgg.entries()].map(([session, v]) => ({ session: session as Session | 'OFF', avgRangeAtr: v.s / v.c, bars: v.c }));
  const volByWeekday = [...wdAgg.entries()].sort((a, b) => a[0] - b[0]).map(([weekday, v]) => ({ weekday, avgRangeAtr: v.s / v.c, bars: v.c }));

  // зняття ліквідності: реакція ≥ 1 ATR у бік реверсу протягом 10 барів (до того, як ціна піде на 1 ATR проти)
  const horizon = 10;
  const swAgg = new Map<string, { c: number; ok: number }>();
  for (const sw of det.sweeps) {
    if (sw.index + horizon > endIndex) continue;
    const a = atr[sw.index];
    const entry = bars[sw.index].close;
    let ok = false;
    for (let j = sw.index + 1; j <= sw.index + horizon; j++) {
      const fav = sw.dir === 1 ? bars[j].high - entry : entry - bars[j].low;
      const adv = sw.dir === 1 ? entry - bars[j].low : bars[j].high - entry;
      if (adv >= a) break;
      if (fav >= a) { ok = true; break; }
    }
    const key = sw.source.replace(/_(H|L)$/, '').replace(/^(PDH|PDL)$/, 'PDH/PDL').replace(/^(PWH|PWL)$/, 'PWH/PWL').replace(/^(EQH|EQL)$/, 'EQH/EQL');
    const r = swAgg.get(key) ?? { c: 0, ok: 0 };
    r.c++; if (ok) r.ok++;
    swAgg.set(key, r);
  }
  const sweepStats = [...swAgg.entries()].map(([source, v]) => ({ source, count: v.c, reactionRate: v.c ? v.ok / v.c : 0 })).sort((a, b) => b.count - a.count);

  // ефективність зон: після першого дотику — реакція ≥ 1 ATR до інвалідації
  const zAgg = new Map<string, { c: number; touched: number; ok: number; sumReact: number }>();
  for (const z of det.zones) {
    if (z.confirmedAt > endIndex) continue;
    const r = zAgg.get(z.kind) ?? { c: 0, touched: 0, ok: 0, sumReact: 0 };
    r.c++;
    if (z.mitigatedAt !== undefined && z.mitigatedAt + horizon <= endIndex) {
      r.touched++;
      const t0 = z.mitigatedAt;
      const ref = z.dir === 1 ? z.top : z.bottom;
      const a = atr[t0];
      let best = 0;
      for (let j = t0; j <= t0 + horizon * 2 && j <= endIndex; j++) {
        if (z.dir === 1 ? bars[j].close < z.bottom : bars[j].close > z.top) break;
        best = Math.max(best, z.dir === 1 ? bars[j].high - ref : ref - bars[j].low);
      }
      r.sumReact += best / a;
      if (best >= a) r.ok++;
    }
    zAgg.set(z.kind, r);
  }
  const breakdownOTE = det.structure.filter((e) => e.confirmedAt <= endIndex);
  let oteC = 0, oteTouch = 0, oteOk = 0, oteSum = 0;
  for (const e of breakdownOTE) {
    const rng = Math.abs(e.legExtreme - e.legOrigin);
    const lvl = e.legExtreme - e.dir * 0.705 * rng;
    oteC++;
    for (let j = e.index + 1; j <= Math.min(endIndex, e.index + 30); j++) {
      const touched = e.dir === 1 ? bars[j].low <= lvl : bars[j].high >= lvl;
      if (e.dir === 1 ? bars[j].close < e.legOrigin : bars[j].close > e.legOrigin) break;
      if (touched) {
        oteTouch++;
        let best = 0;
        for (let k = j; k <= Math.min(endIndex, j + horizon * 2); k++) {
          if (e.dir === 1 ? bars[k].close < e.legOrigin : bars[k].close > e.legOrigin) break;
          best = Math.max(best, e.dir === 1 ? bars[k].high - lvl : lvl - bars[k].low);
        }
        oteSum += best / atr[j];
        if (best >= atr[j]) oteOk++;
        break;
      }
    }
  }
  const zoneStats = [...zAgg.entries()].map(([kind, v]) => ({ kind, count: v.c, touched: v.touched, reactionRate: v.touched ? v.ok / v.touched : 0, avgReactionAtr: v.touched ? v.sumReact / v.touched : 0 }));
  zoneStats.push({ kind: 'OTE', count: oteC, touched: oteTouch, reactionRate: oteTouch ? oteOk / oteTouch : 0, avgReactionAtr: oteTouch ? oteSum / oteTouch : 0 });

  // поведінка біля новин
  const step = TF_MS[tf];
  let baseS = 0, baseC = 0;
  for (let i = 20; i < n; i++) { baseS += rangeAtr(i); baseC++; }
  const baseline = baseC ? baseS / baseC : 1;
  const newsStats: ResearchReport['newsStats'] = [];
  for (const imp of ['High', 'Medium', 'Low'] as Impact[]) {
    let s = 0, c = 0, ev = 0;
    let j = 0;
    const list = news.filter((e) => e.impact === imp && e.time >= bars[0].time && e.time <= bars[endIndex].time + step);
    for (const e of list) {
      while (j < n - 1 && bars[j].time + step <= e.time) j++;
      if (j >= 20 && j < n) { s += rangeAtr(j); c++; }
      ev++;
    }
    newsStats.push({ impact: imp, events: ev, avgRangeAtr: c ? s / c : 0, baselineAtr: baseline });
  }

  const regimeShare: Record<Regime, number> = { TREND: 0, RANGE: 0, HIGH_VOL: 0 };
  for (let i = 0; i < n; i++) regimeShare[det.regime[i]]++;
  for (const k of Object.keys(regimeShare) as Regime[]) regimeShare[k] /= Math.max(1, n);

  const topSess = [...volBySession].filter((v) => v.session !== 'OFF').sort((a, b) => b.avgRangeAtr - a.avgRangeAtr)[0];
  if (topSess) notes.push(`Найвища волатильність у сесії ${topSess.session} (${topSess.avgRangeAtr.toFixed(2)}× ATR за бар).`);
  const bestSweep = [...sweepStats].filter((s) => s.count >= 10).sort((a, b) => b.reactionRate - a.reactionRate)[0];
  if (bestSweep) notes.push(`Найкраща реакція після зняття ${bestSweep.source}: ${(bestSweep.reactionRate * 100).toFixed(0)}% (${bestSweep.count} випадків).`);
  const bestZone = [...zoneStats].filter((z) => z.touched >= 10).sort((a, b) => b.reactionRate - a.reactionRate)[0];
  if (bestZone) notes.push(`Найефективніша зона: ${bestZone.kind} — реакція ≥1 ATR у ${(bestZone.reactionRate * 100).toFixed(0)}% дотиків.`);
  const hi = newsStats.find((x) => x.impact === 'High');
  if (hi && hi.avgRangeAtr > 0) notes.push(`High-Impact новини розширюють діапазон бару до ${(hi.avgRangeAtr / baseline).toFixed(1)}× від норми.`);
  notes.push(`Звіт описовий (${n} барів): він не використовується для вибору параметрів, тож не створює витоку OOS у пошук.`);

  return {
    symbol, timeframe: tf, bars: n, from: bars[0]?.time ?? 0, to: bars[endIndex]?.time ?? 0,
    regimeNow: det.regime[endIndex], regimeShare, volBySession, volByWeekday, sweepStats, zoneStats, newsStats,
    trendNow: det.trend[endIndex], notes,
  };
}
