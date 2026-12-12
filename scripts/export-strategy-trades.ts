/**
 * Еталон для звірки Python-порту (python/mss_ob_backtest.py) з рушієм додатка.
 * Запуск: npx tsx scripts/export-strategy-trades.ts <csv> <symbol> <tf> <riskPct> [назва стратегії] [out.json]
 * Проганяє повний конвеєр (як кнопка «Запустити» в UI, новини ігноруються) і зберігає параметри та угоди
 * знайденої стратегії. Якщо стратегії з такою назвою немає в рейтингу — бектест з параметрами за замовчуванням.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { Timeframe } from '../src/lib/types';
import { parseCsv } from '../src/lib/data/csv';
import { getInstrument, TF_MS } from '../src/lib/instruments';
import { defaultParams, runPipeline, strategyName } from '../src/lib/engine/discovery';
import { detectSMC, indexDetector } from '../src/lib/engine/smcDetector';
import { computeHtfBias } from '../src/lib/engine/htf';
import { runBacktest } from '../src/lib/engine/backtest';
import { computeMetrics } from '../src/lib/engine/metrics';

const [csvPath, symbol = 'EURUSD', tf = '15M', risk = '0.25', want = 'MSS → OB · Any session · 2R', out = 'ts_trades.json'] = process.argv.slice(2);
const bars = parseCsv(readFileSync(csvPath, 'utf8')).bars;
const profile = getInstrument(symbol);
const riskPct = +risk;
const settings = { symbol, timeframe: tf as Timeframe, styles: ['Intraday' as const], isSplit: 0.7, newsMode: 'IGNORE' as const, newsWindowMin: 30, riskPct, maxCandidates: 10, swingN: 2, backtestMonths: 12 };
const res = runPipeline({ bars, profile, news: [], settings });
console.log(`bars=${bars.length} window=${new Date(res.window.startTime).toISOString()}..${new Date(res.window.endTime).toISOString()}`);
for (const s of res.strategies) console.log(`#${s.rank} ${s.name} n=${s.metrics.trades} E=${s.metrics.expectancyR.toFixed(3)} score=${s.compositeScore}`);
let found = res.strategies.find((s) => s.name === want);
let params, trades;
if (found) { params = found.params; trades = found.trades; console.log('FOUND in ranking'); }
else {
  const base = defaultParams('Intraday', tf as Timeframe, settings);
  params = { ...base, trigger: 'MSS', entry: 'OB', requireSweep: false, useHtfBias: false, killzones: 'ANY', tpMode: 'RR', rr: 2 } as typeof base;
  const det = detectSMC(bars, { swingN: 2 });
  const { bias } = computeHtfBias(bars, tf as Timeframe, 2);
  trades = runBacktest({ bars, det, idx: indexDetector(det), htfBias: bias, profile, news: [], stepMs: TF_MS[tf as Timeframe], splitIndex: res.window.splitIndex }, params, res.window.startIndex, bars.length - 1);
  console.log('NOT in ranking → default params:', strategyName(params));
}
const m = computeMetrics(trades, riskPct);
console.log(JSON.stringify(params));
console.log(`trades=${m.trades} WR=${(m.winRate * 100).toFixed(1)}% E=${m.expectancyR.toFixed(3)}R PF=${m.profitFactor.toFixed(2)} net=${m.netProfitPct.toFixed(2)}% maxDD=${m.maxDrawdownPct.toFixed(2)}%`);
writeFileSync(out, JSON.stringify({ params, window: res.window, trades: trades.map((t) => ({ dir: t.dir, signalTime: t.signalTime, entryTime: t.entryTime, exitTime: t.exitTime, entry: t.entry, sl: t.sl, tp: t.tp, grossR: t.grossR, costR: t.costR, r: t.r, reason: t.exits[t.exits.length - 1].reason })) }, null, 1));
