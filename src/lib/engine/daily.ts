import type { Bar, Dir, Regime, StrategyResult, StructureType, Timeframe, Zone } from '../types';
import { STYLES_FOR_TF, getInstrument } from '../instruments';
import { detectSMC, levelActiveAt, zoneActiveAt } from './smcDetector';
import { runPipeline } from './discovery';
import { DAY_MS, periodEnd, periodStats, PeriodStats } from './period';
import { longTermVerdict } from './longterm';

/**
 * Щоденний аналіз активу: поточний стан SMC/ICT на кількох ТФ + найкращі стратегії з вінрейтом за періоди.
 * Чиста функція (без мережі) — однаково працює в GitHub Action (scripts/daily-analysis.ts) і в браузері.
 * Усе рахується лише по ЗАКРИТИХ барах (останній незакритий бар відкидає завантажувач даних).
 */
export const DAILY_STATE_TFS: Timeframe[] = ['1D', '4H', '1H'];
export const DAILY_STRATEGY_TFS: Timeframe[] = ['1H', '4H'];
export const DAILY_SETTINGS = { months: 18, riskPct: 0.3, isSplit: 0.7, maxCandidates: 8, swingN: 2 } as const;

export interface ZoneBrief { kind: Zone['kind']; dir: Dir; top: number; bottom: number; since: number; touched: boolean; distAtr: number }
export interface LevelBrief { source: string; price: number; distAtr: number }
export interface TfState {
  tf: Timeframe;
  bars: number;
  lastTime: number;
  close: number;
  atr: number;
  trend: number; // 1 / -1 / 0
  regime: Regime;
  lastEvent: { type: StructureType; dir: Dir; level: number; time: number; barsAgo: number } | null;
  /** Позиція ціни в діапазоні останніх підтверджених свінгів: 0 = низ (discount), 100 = верх (premium) */
  pdPct: number | null;
  /** Межі діапазону premium/discount (останні підтверджені swing low / high). Немає у звітах до 2026-12-12. */
  rangeLow?: number | null;
  rangeHigh?: number | null;
  zonesAbove: ZoneBrief[];
  zonesBelow: ZoneBrief[];
  liqAbove: LevelBrief | null;
  liqBelow: LevelBrief | null;
}
export interface StrategyBrief {
  tf: Timeframe; name: string; style: string;
  trades: number; winRate: number; profitFactor: number; expectancyR: number; netPct: number; maxDdPct: number;
  oosTrades: number; oosExpectancyR: number; score: number;
  wr: { m1: PeriodStats; m3: PeriodStats; m6: PeriodStats };
  lastTrade: { dir: Dir; entryTime: number; exitTime: number; r: number } | null;
  /** Net R і кількість угод за останні 12 міс (немає у звітах до фільтра «понад рік») */
  r12?: number; trades12?: number;
}
export interface AssetDaily {
  symbol: string; name: string; digits: number;
  asOf: number; price: number; chg1dPct: number | null;
  pdh: number | null; pdl: number | null;
  bias: 'BULL' | 'BEAR' | 'MIXED';
  biasScore: number; // −3..3 — сума трендів 1D/4H/1H
  states: TfState[];
  strategies: StrategyBrief[]; // до 3 на ТФ, ЛИШЕ прибуткові понад рік (engine/longterm.ts), відсортовано за Composite
  /** Скільки знайдених стратегій відкинуто фільтром «понад рік» (немає у старих звітах) */
  hiddenStrategies?: number;
  summary: string[];
  errors: string[];
}
export interface DailyReport {
  version: 1;
  generatedAt: number;
  /** День (UTC, YYYY-MM-DD), за який зроблено аналіз */
  day: string;
  source: 'github-action' | 'browser';
  settings: typeof DAILY_SETTINGS;
  assets: AssetDaily[];
}

const fmt = (v: number, d: number) => v.toFixed(d);

export function analyzeState(bars: Bar[], tf: Timeframe, swingN = 2): TfState {
  const det = detectSMC(bars, { swingN });
  const t = bars.length - 1;
  const close = bars[t].close;
  const atr = det.atr[t] || 1e-9;
  const ev = [...det.structure].reverse().find((e) => e.confirmedAt <= t) ?? null;
  const lo = det.rangeLow[t], hi = det.rangeHigh[t];
  const pdPct = Number.isFinite(lo) && Number.isFinite(hi) && hi > lo ? Math.max(0, Math.min(100, ((close - lo) / (hi - lo)) * 100)) : null;
  const live = det.zones.filter((z) => zoneActiveAt(z, t));
  const brief = (z: Zone): ZoneBrief => ({
    kind: z.kind, dir: z.dir, top: z.top, bottom: z.bottom, since: bars[z.index].time, touched: z.mitigatedAt !== undefined && z.mitigatedAt <= t,
    distAtr: (z.bottom > close ? z.bottom - close : z.top < close ? close - z.top : 0) / atr,
  });
  const zonesAbove = live.filter((z) => z.bottom > close).sort((a, b) => a.bottom - b.bottom).slice(0, 2).map(brief);
  const zonesBelow = live.filter((z) => z.top < close).sort((a, b) => b.top - a.top).slice(0, 2).map(brief);
  const inside = live.filter((z) => z.bottom <= close && z.top >= close).map(brief);
  const levels = det.liquidity.filter((l) => levelActiveAt(l, t));
  const above = levels.filter((l) => l.side === 'BSL' && l.price > close).sort((a, b) => a.price - b.price)[0];
  const below = levels.filter((l) => l.side === 'SSL' && l.price < close).sort((a, b) => b.price - a.price)[0];
  return {
    tf, bars: bars.length, lastTime: bars[t].time, close, atr, trend: det.trend[t], regime: det.regime[t],
    lastEvent: ev ? { type: ev.type, dir: ev.dir, level: ev.level, time: bars[ev.index].time, barsAgo: t - ev.index } : null,
    pdPct,
    rangeLow: Number.isFinite(lo) ? lo : null,
    rangeHigh: Number.isFinite(hi) ? hi : null,
    // зона, в якій зараз ціна, показується першою в напрямку її дії
    zonesAbove: [...inside.filter((z) => z.dir === -1), ...zonesAbove].slice(0, 2),
    zonesBelow: [...inside.filter((z) => z.dir === 1), ...zonesBelow].slice(0, 2),
    liqAbove: above ? { source: above.source, price: above.price, distAtr: (above.price - close) / atr } : null,
    liqBelow: below ? { source: below.source, price: below.price, distAtr: (close - below.price) / atr } : null,
  };
}

export function strategyBrief(s: StrategyResult, windowEnd: number): StrategyBrief {
  const endTime = periodEnd(windowEnd, s.trades);
  const y = periodStats(s.trades, endTime, 365);
  const last = s.trades.length ? s.trades[s.trades.length - 1] : null;
  return {
    tf: s.timeframe, name: s.name, style: s.params.style,
    trades: s.metrics.trades, winRate: s.metrics.winRate, profitFactor: Number.isFinite(s.metrics.profitFactor) ? s.metrics.profitFactor : 99,
    expectancyR: s.metrics.expectancyR, netPct: s.metrics.netProfitPct, maxDdPct: s.metrics.maxDrawdownPct,
    oosTrades: s.oosMetrics.trades, oosExpectancyR: s.oosMetrics.expectancyR, score: s.compositeScore,
    wr: { m1: periodStats(s.trades, endTime, 30), m3: periodStats(s.trades, endTime, 91), m6: periodStats(s.trades, endTime, 182) },
    lastTrade: last ? { dir: last.dir, entryTime: last.entryTime, exitTime: last.exitTime, r: last.r } : null,
    r12: y.sumR, trades12: y.trades,
  };
}

export function analyzeAsset(symbol: string, data: Partial<Record<Timeframe, Bar[]>>, errors: string[] = []): AssetDaily {
  const profile = getInstrument(symbol);
  const d = profile.digits;
  const states: TfState[] = [];
  for (const tf of DAILY_STATE_TFS) {
    const bars = data[tf];
    if (!bars || bars.length < 50) continue;
    try { states.push(analyzeState(bars, tf, DAILY_SETTINGS.swingN)); } catch (e) { errors.push(`${tf}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  const strategies: StrategyBrief[] = [];
  let hiddenStrategies = 0;
  for (const tf of DAILY_STRATEGY_TFS) {
    const bars = data[tf];
    if (!bars || bars.length < 200) continue;
    try {
      const res = runPipeline({
        bars, profile, news: [],
        settings: {
          symbol, timeframe: tf, styles: STYLES_FOR_TF[tf], isSplit: DAILY_SETTINGS.isSplit, newsMode: 'IGNORE', newsWindowMin: 30,
          riskPct: DAILY_SETTINGS.riskPct, maxCandidates: DAILY_SETTINGS.maxCandidates, swingN: DAILY_SETTINGS.swingN, backtestMonths: DAILY_SETTINGS.months,
        },
      });
      const ok = res.strategies.filter((s) => longTermVerdict(s.trades, res.window, s.oosMetrics).pass);
      hiddenStrategies += res.strategies.length - ok.length;
      for (const s of ok.slice(0, 3)) strategies.push(strategyBrief(s, res.window.endTime));
    } catch (e) { errors.push(`стратегії ${tf}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  strategies.sort((a, b) => b.score - a.score);

  const fastest = states.length ? states.reduce((a, b) => (b.lastTime > a.lastTime ? b : a)) : null;
  // «Попередній день» — останній денний бар, що повністю закрився ДО бару з поточною ціною.
  // (Для ф'ючерсів/індексів денний бар Yahoo відкривається не о 00:00 UTC, тож останній 1D-бар може бути тим самим днем, що й ціна.)
  const daily = data['1D'];
  const refT = fastest?.lastTime ?? Infinity;
  let prevDay: Bar | null = null;
  if (daily) for (let i = daily.length - 1; i >= 0; i--) if (daily[i].time + DAY_MS <= refT) { prevDay = daily[i]; break; }
  const price = fastest?.close ?? prevDay?.close ?? 0;
  const biasScore = states.reduce((s, x) => s + x.trend, 0);
  const bias: AssetDaily['bias'] = states.length && states.every((x) => x.trend === 1) ? 'BULL'
    : states.length && states.every((x) => x.trend === -1) ? 'BEAR' : biasScore >= 2 ? 'BULL' : biasScore <= -2 ? 'BEAR' : 'MIXED';

  const summary: string[] = [];
  const trendWord = (v: number) => (v > 0 ? 'бичача' : v < 0 ? 'ведмежа' : 'не визначена');
  if (states.length) summary.push(`Структура: ${states.map((s) => `${s.tf} ${trendWord(s.trend)}`).join(', ')}.`);
  const h = states.find((s) => s.tf === '4H') ?? states[0];
  if (h?.pdPct != null) summary.push(`${h.tf}: ціна в ${h.pdPct >= 50 ? 'premium' : 'discount'} (${h.pdPct.toFixed(0)}% діапазону).`);
  if (h?.lastEvent) summary.push(`${h.tf}: останній ${h.lastEvent.type} ${h.lastEvent.dir === 1 ? 'вгору' : 'вниз'} на ${fmt(h.lastEvent.level, d)} (${h.lastEvent.barsAgo} бар. тому).`);
  const near = h && (bias === 'BEAR' ? h.zonesAbove.find((z) => z.dir === -1) : bias === 'BULL' ? h.zonesBelow.find((z) => z.dir === 1) : undefined);
  if (near && h) summary.push(`Зона за трендом: ${h.tf} ${near.kind} ${fmt(near.bottom, d)}–${fmt(near.top, d)} (${near.distAtr.toFixed(1)} ATR${near.touched ? ', вже торкались' : ''}).`);
  if (h?.liqAbove || h?.liqBelow) summary.push(`Ліквідність ${h.tf}: ${h.liqAbove ? `BSL ${fmt(h.liqAbove.price, d)} (${h.liqAbove.source})` : '—'} / ${h.liqBelow ? `SSL ${fmt(h.liqBelow.price, d)} (${h.liqBelow.source})` : '—'}.`);
  const best = strategies[0];
  if (best) summary.push(`Найкраща стратегія (${best.tf}): ${best.name} — WR ${(best.winRate * 100).toFixed(0)}% за ${DAILY_SETTINGS.months} міс, ${best.r12 !== undefined ? `${best.r12 >= 0 ? '+' : ''}${best.r12.toFixed(1)}R за останні 12 міс, ` : ''} за останній місяць ${best.wr.m1.trades ? `${(best.wr.m1.winRate * 100).toFixed(0)}% (${best.wr.m1.trades} уг.)` : 'угод не було'}.`);
  else summary.push(hiddenStrategies > 0
    ? `Стратегій, прибуткових понад рік, немає (знайдено ${hiddenStrategies}, але жодна не пройшла перевірку на 12 міс і OOS).`
    : 'Стратегій, що пройшли фільтри якості, не знайдено.');

  return {
    symbol, name: profile.name, digits: d, asOf: fastest?.lastTime ?? prevDay?.time ?? 0, price,
    chg1dPct: prevDay && price ? (price / prevDay.close - 1) * 100 : null,
    pdh: prevDay?.high ?? null, pdl: prevDay?.low ?? null,
    bias, biasScore, states, strategies, hiddenStrategies, summary, errors,
  };
}

export function utcDay(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}
