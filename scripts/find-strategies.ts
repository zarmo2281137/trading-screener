/**
 * Пошук стратегій рушієм (Research → Discovery → Modulation → Ranking) з додатковою
 * перевіркою на ВІДКЛАДЕНОМУ періоді (holdout), який конвеєр не бачить взагалі.
 *
 *   npx tsx scripts/find-strategies.ts <dataDir> <outDir> [holdoutMonths=6]
 *
 * dataDir містить CSV/CSV.GZ з іменами <SYMBOL>_<TF>.csv[.gz] (TF: 5M, 15M, 1H).
 * Для 1H додатково будується 4H (ресемплінг) — стиль Swing.
 *
 * Протокол (фіксований ДО перегляду holdout):
 *  1. Dev = уся історія до holdout. runPipeline(dev, backtestMonths=null, isSplit=0.7):
 *     Discovery+Modulation лише на IS, OOS — власна оцінка рушія.
 *  2. Кандидат проходить у holdout, якщо: повна dev-вибірка ≥ MIN_TRADES, OOS угод ≥ 10, OOS Expectancy > 0.
 *     Беремо до TOP_PER_RUN найкращих за рейтингом рушія.
 *  3. Holdout: ті самі параметри без змін, витрати ×1 і ×1.5.
 *  4. Робастність: R за календарними роками; ті самі параметри на всіх інших інструментах.
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import type { Bar, InstrumentProfile, StrategyParams, Timeframe, Trade } from '../src/lib/types';
import { parseCsv } from '../src/lib/data/csv';
import { resample } from '../src/lib/data/resample';
import { getInstrument, MIN_TRADES, STYLES_FOR_TF, TF_MS } from '../src/lib/instruments';
import { runPipeline, strategyName } from '../src/lib/engine/discovery';
import { detectSMC, indexDetector } from '../src/lib/engine/smcDetector';
import { computeHtfBias } from '../src/lib/engine/htf';
import { BacktestContext, runBacktest } from '../src/lib/engine/backtest';
import { computeMetrics } from '../src/lib/engine/metrics';

const [dataDir = 'data', outDir = 'research-out', hoArg = '6'] = process.argv.slice(2);
const HOLDOUT_MONTHS = Number(hoArg);
const TOP_PER_RUN = 3;
const RISK = 0.3;
const SWING_N = 2;
const MONTH = 30.4375 * 86_400_000;

type DS = { symbol: string; tf: Timeframe; bars: Bar[] };

function load(): DS[] {
  const out: DS[] = [];
  for (const f of readdirSync(dataDir).sort()) {
    const m = f.match(/^([A-Z0-9]+)_(5M|15M|1H)\.csv(\.gz)?$/);
    if (!m) continue;
    const buf = readFileSync(join(dataDir, f));
    const text = (m[3] ? gunzipSync(buf) : buf).toString('utf8');
    const bars = parseCsv(text).bars.filter((b) => b.high >= b.low && b.close > 0);
    out.push({ symbol: m[1], tf: m[2] as Timeframe, bars });
    if (m[2] === '1H') out.push({ symbol: m[1], tf: '4H', bars: resample(bars, '4H', TF_MS['1H']).bars });
  }
  return out;
}

function scaledProfile(p: InstrumentProfile, k: number): InstrumentProfile {
  const sw = (x: number) => (x < 0 ? x * k : x); // своп-витрата ×k, своп-дохід не збільшуємо
  return { ...p, spread: p.spread * k, commission: p.commission * k, slippage: p.slippage * k, swapLong: sw(p.swapLong), swapShort: sw(p.swapShort) };
}

const ctxCache = new Map<string, Omit<BacktestContext, 'profile' | 'splitIndex'>>();
function ctxFor(ds: DS, costK: number, split: number): BacktestContext {
  const key = `${ds.symbol}-${ds.tf}`;
  let c = ctxCache.get(key);
  if (!c) {
    const det = detectSMC(ds.bars, { swingN: SWING_N });
    c = { bars: ds.bars, det, idx: indexDetector(det), htfBias: computeHtfBias(ds.bars, ds.tf, 2).bias, news: [], stepMs: TF_MS[ds.tf] };
    ctxCache.set(key, c);
  }
  return { ...c, profile: scaledProfile(getInstrument(ds.symbol), costK), splitIndex: split };
}

interface Stat { n: number; wr: number; e: number; tot: number; pf: number; dd: number; t: number }
function stat(tr: Trade[]): Stat {
  const m = computeMetrics(tr, RISK);
  const n = tr.length, mu = m.expectancyR;
  const sd = n > 1 ? Math.sqrt(tr.reduce((a, x) => a + (x.r - mu) ** 2, 0) / (n - 1)) : 0;
  return { n, wr: m.winRate, e: mu, tot: mu * n, pf: m.profitFactor, dd: m.maxDrawdownPct, t: sd > 0 ? (mu * Math.sqrt(n)) / sd : 0 };
}
/** Max drawdown у R (сума R, від піку) */
function ddR(tr: Trade[]): number {
  let cum = 0, peak = 0, dd = 0;
  for (const t of [...tr].sort((a, b) => a.exitTime - b.exitTime)) { cum += t.r; peak = Math.max(peak, cum); dd = Math.max(dd, peak - cum); }
  return dd;
}
const yearOf = (ms: number) => new Date(ms).getUTCFullYear();
const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function main() {
  mkdirSync(outDir, { recursive: true });
  const all = load();
  const rows: Record<string, unknown>[] = [];
  const log: string[] = [];
  let totalTested = 0;
  for (const ds of all) {
    const { bars, symbol, tf } = ds;
    const last = bars.length - 1;
    const hoFrom = bars[last].time - HOLDOUT_MONTHS * MONTH;
    let hoStart = 0;
    while (hoStart < last && bars[hoStart].time < hoFrom) hoStart++;
    const dev = bars.slice(0, hoStart);
    if (dev.length < 500) { log.push(`${symbol} ${tf}: замало dev-барів (${dev.length}) — пропуск`); continue; }
    const t0 = Date.now();
    const res = runPipeline({
      bars: dev, profile: getInstrument(symbol), news: [],
      settings: { symbol, timeframe: tf, styles: STYLES_FOR_TF[tf], isSplit: 0.7, newsMode: 'IGNORE', newsWindowMin: 30, riskPct: RISK, maxCandidates: 8, swingN: SWING_N, backtestMonths: null },
    });
    totalTested += res.candidatesTested;
    const w = res.window;
    const period = { dev: `${day(w.startTime)}…${day(bars[hoStart - 1].time)}`, isOos: `IS ${day(w.startTime)}…${day(w.splitTime)} / OOS ${day(w.splitTime)}…${day(w.endTime)}`, holdout: `${day(bars[hoStart].time)}…${day(bars[last].time)}` };
    log.push(`${symbol} ${tf}: bars=${bars.length}, dev ${period.dev}, ${period.isOos}, holdout ${period.holdout}; тестовано ${res.candidatesTested}, пройшли фільтр ${res.candidatesPassed}, у рейтингу ${res.strategies.length} (${((Date.now() - t0) / 1000).toFixed(1)} с)`);
    const passed = res.strategies.filter((s) => s.oosMetrics.trades >= 10 && s.oosMetrics.expectancyR > 0 && s.metrics.trades >= MIN_TRADES[s.params.style]).slice(0, TOP_PER_RUN);
    for (const s of passed) {
      const base = ctxFor(ds, 1, hoStart);
      const hard = ctxFor(ds, 1.5, hoStart);
      const fullTr = runBacktest(base, s.params, 0, last);
      const hoTr = fullTr.filter((t) => t.entryIndex >= hoStart);
      const hoTrHard = runBacktest(hard, s.params, 0, last).filter((t) => t.entryIndex >= hoStart);
      const devAllHard = runBacktest(hard, s.params, 0, hoStart - 1);
      const years: Record<number, number> = {};
      for (const t of fullTr) years[yearOf(t.entryTime)] = (years[yearOf(t.entryTime)] ?? 0) + t.r;
      // перенесення на інші інструменти (той самий ТФ, ті самі параметри, повна історія, витрати ×1)
      const cross: Record<string, { n: number; e: number }> = {};
      for (const o of all) {
        if (o.tf !== tf || o.symbol === symbol) continue;
        const tr = runBacktest(ctxFor(o, 1, o.bars.length), s.params, 0, o.bars.length - 1);
        cross[o.symbol] = { n: tr.length, e: tr.length ? tr.reduce((a, t) => a + t.r, 0) / tr.length : 0 };
      }
      rows.push({
        symbol, tf, rank: s.rank, name: s.name, style: s.params.style, params: s.params, period,
        engine: { composite: s.compositeScore, is: stat(s.trades.filter((t) => t.sample === 'IS')), oos: stat(s.trades.filter((t) => t.sample === 'OOS')), dev: stat(s.trades), devDdR: ddR(s.trades) },
        devHard: stat(devAllHard),
        holdout: { ...stat(hoTr), ddR: ddR(hoTr) },
        holdoutHard: { ...stat(hoTrHard), ddR: ddR(hoTrHard) },
        years, cross,
      });
    }
  }
  log.push(`Усього протестовано комбінацій (Discovery): ${totalTested}`);
  writeFileSync(join(outDir, 'results.json'), JSON.stringify({ generatedAt: new Date().toISOString(), holdoutMonths: HOLDOUT_MONTHS, log, rows }, null, 1));
  console.log(log.join('\n'));
  console.log(`\n${rows.length} кандидатів пройшли OOS рушія → ${join(outDir, 'results.json')}`);
}

main();
void strategyName;
