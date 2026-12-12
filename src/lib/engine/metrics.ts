import type { Metrics, RankCriterion, StrategyResult, Trade } from '../types';

/**
 * Метрики строго за глосарієм:
 *  Win  = угода з net R > 0; Loss = угода з net R <= 0 (BE після витрат зазвичай трохи < 0).
 *  WinRate  = wins / n;  LossRate = losses / n = 1 − WinRate
 *  AvgWin_R = середнє R прибуткових; AvgLoss_R = середнє |R| збиткових
 *  Expectancy R = WinRate·AvgWin_R − LossRate·AvgLoss_R   (тотожно = середньому net R)
 *  Profit Factor = Gross Profit / |Gross Loss|   (у R; Infinity, якщо збитків немає)
 *  Equity: фіксований % ризику від поточного капіталу: E_k = E_{k−1}·(1 + risk%·R_k)
 *  Max Drawdown % = max_k (Peak_k − E_k) / Peak_k · 100
 */
export function computeMetrics(trades: Trade[], riskPct: number, startTime?: number): Metrics {
  const n = trades.length;
  let wins = 0, losses = 0, gp = 0, gl = 0, holdMs = 0, holdBars = 0;
  let eq = 100, peak = 100, mdd = 0;
  const equity: Metrics['equity'] = [];
  const sorted = [...trades].sort((a, b) => a.exitTime - b.exitTime || a.id - b.id);
  equity.push({ time: startTime ?? (sorted[0]?.entryTime ?? 0), value: 100 });
  for (const t of sorted) {
    if (t.r > 0) { wins++; gp += t.r; } else { losses++; gl += -t.r; }
    holdMs += t.holdMs;
    holdBars += t.holdBars;
    eq *= 1 + (riskPct / 100) * t.r;
    if (eq > peak) peak = eq;
    const dd = ((peak - eq) / peak) * 100;
    if (dd > mdd) mdd = dd;
    equity.push({ time: t.exitTime, value: eq });
  }
  const winRate = n ? wins / n : 0;
  const lossRate = n ? losses / n : 0;
  const avgWinR = wins ? gp / wins : 0;
  const avgLossR = losses ? gl / losses : 0;
  return {
    trades: n, wins, losses, winRate, avgWinR, avgLossR,
    expectancyR: winRate * avgWinR - lossRate * avgLossR,
    profitFactor: gl > 0 ? gp / gl : gp > 0 ? Infinity : 0,
    grossProfitR: gp, grossLossR: gl,
    netProfitPct: eq - 100,
    maxDrawdownPct: mdd,
    avgHoldMs: n ? holdMs / n : 0,
    avgHoldBars: n ? holdBars / n : 0,
    equity,
  };
}

const clamp01 = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : x > 0 ? 1 : 0);

/** Штраф за малу вибірку (shrinkage): n / (n + k). n=30 → 0.6, n=100 → 0.83 */
export function smallSamplePenalty(n: number, k = 20): number {
  return n / (n + k);
}

/** Узгодженість OOS: відношення OOS Expectancy до IS Expectancy, обрізане до [0,1]; 0 якщо OOS ≤ 0 */
export function oosConsistency(isE: number, oosE: number, oosTrades: number): number {
  if (oosTrades < 5) return 0;
  if (oosE <= 0) return 0;
  if (isE <= 0) return 0.5; // OOS позитивний при слабкому IS — нейтрально
  return clamp01(oosE / isE);
}

/**
 * Composite Score (0..100):
 *   40 · clamp(E_adj / 0.5)            — Expectancy R зі штрафом малої вибірки (E·n/(n+20))
 * + 25 · clamp((min(PF,3) − 1) / 2)    — Profit Factor
 * + 20 · clamp(1 − MaxDD / 30)         — просадка (30% і більше = 0)
 * + 15 · OOS Consistency               — стійкість на Out-of-Sample
 * Якщо Expectancy ≤ 0 → перші два доданки 0.
 */
export function compositeScore(full: Metrics, oosCons: number): number {
  const pen = smallSamplePenalty(full.trades);
  const eAdj = full.expectancyR * pen;
  const pf = Math.min(full.profitFactor, 3);
  const score =
    40 * clamp01(eAdj / 0.5) +
    25 * clamp01((pf - 1) / 2) +
    20 * clamp01(1 - full.maxDrawdownPct / 30) +
    15 * clamp01(oosCons);
  return Math.round(score * 100) / 100;
}

/** Значення критерію (більше = краще) */
export function criterionValue(s: StrategyResult, c: RankCriterion): number {
  switch (c) {
    case 'composite': return s.compositeScore;
    case 'netProfitPct': return s.metrics.netProfitPct;
    case 'profitFactor': return Number.isFinite(s.metrics.profitFactor) ? s.metrics.profitFactor : 1e9;
    case 'expectancyR': return s.metrics.expectancyR;
    case 'winRate': return s.metrics.winRate;
    case 'lowestMaxDD': return -s.metrics.maxDrawdownPct;
  }
}

/**
 * Рейтинг: ЗАВЖДИ від найкращої до найгіршої (#1 зверху).
 * Тай-брейки: composite → expectancy → кількість угод → id (стабільність).
 */
export function rankStrategies(list: StrategyResult[], c: RankCriterion = 'composite'): StrategyResult[] {
  const out = [...list].sort((a, b) =>
    criterionValue(b, c) - criterionValue(a, c) ||
    b.compositeScore - a.compositeScore ||
    b.metrics.expectancyR - a.metrics.expectancyR ||
    b.metrics.trades - a.metrics.trades ||
    a.id.localeCompare(b.id),
  );
  return out.map((s, i) => ({ ...s, rank: i + 1 }));
}
