/**
 * Огляд усіх концепцій на реальних даних: npx tsx scripts/concept-survey.ts <dir з SYMBOL.csv.gz (1H)> [months] [holdoutMonths]
 * holdoutMonths > 0: останні N міс. ховаються від пошуку; стратегії, що пройшли фільтр «понад рік» на решті,
 * перевіряються «наперед» на прихованому відрізку (чесна перевірка: чи тримається відібране на нових даних).
 * Для кожного інструмента — 1H і 4H (ресемплінг), повний конвеєр з витратами, потім фільтр «прибуткова понад рік».
 * Лише звіт; на параметри рушія не впливає.
 */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import type { Concept, Timeframe } from '../src/lib/types';
import { INSTRUMENTS, STYLES_FOR_TF } from '../src/lib/instruments';
import { parseCsv } from '../src/lib/data/csv';
import { resample } from '../src/lib/data/resample';
import { runPipeline } from '../src/lib/engine/discovery';
import { longTermVerdict } from '../src/lib/engine/longterm';
import { CONCEPT_ORDER, conceptOf } from '../src/lib/engine/classic';
import { detectSMC, indexDetector } from '../src/lib/engine/smcDetector';
import { computeHtfBias } from '../src/lib/engine/htf';
import { runBacktest } from '../src/lib/engine/backtest';
import { TF_MS } from '../src/lib/instruments';

const dir = process.argv[2];
const months = Number(process.argv[3] ?? 18);
const holdM = Number(process.argv[4] ?? 0);
const agg = new Map<Concept, { found: number; pass: number; names: string[]; hoR: number; hoN: number; hoPos: number }>();
for (const c of CONCEPT_ORDER) agg.set(c, { found: 0, pass: 0, names: [], hoR: 0, hoN: 0, hoPos: 0 });
for (const inst of INSTRUMENTS) {
  let text: string;
  try { text = gunzipSync(readFileSync(join(dir, `${inst.symbol}.csv.gz`))).toString(); } catch { continue; }
  const h1 = parseCsv(text).bars;
  for (const tf of ['1H', '4H'] as Timeframe[]) {
    const all = tf === '1H' ? h1 : resample(h1, tf).bars;
    const cut = all[all.length - 1].time - holdM * 30.4375 * 86_400_000;
    const bars = holdM > 0 ? all.filter((b) => b.time < cut) : all;
    let fwd: ((p: import('../src/lib/types').StrategyParams) => number[]) | null = null;
    if (holdM > 0) {
      const det = detectSMC(all, { swingN: 2 });
      const ctx = { bars: all, det, idx: indexDetector(det), htfBias: computeHtfBias(all, tf, 2).bias, profile: inst, news: [], stepMs: TF_MS[tf], splitIndex: 0 };
      const k0 = all.findIndex((b) => b.time >= cut);
      fwd = (p) => runBacktest(ctx, p, k0).map((t) => t.r);
    }
    const r = runPipeline({ bars, profile: inst, news: [], settings: { symbol: inst.symbol, timeframe: tf, styles: STYLES_FOR_TF[tf], isSplit: 0.7, newsMode: 'IGNORE', newsWindowMin: 30, riskPct: 0.3, maxCandidates: 10, swingN: 2, backtestMonths: months } });
    for (const s of r.strategies) {
      const v = longTermVerdict(s.trades, r.window, s.oosMetrics);
      const a = agg.get(conceptOf(s.params))!;
      a.found++;
      if (v.pass) {
        a.pass++;
        let ho = '';
        if (fwd) {
          const rs = fwd(s.params), sum = rs.reduce((x, y) => x + y, 0);
          a.hoR += sum; a.hoN += rs.length; if (sum > 0) a.hoPos++;
          ho = ` → наперед ${holdM} міс: ${sum >= 0 ? '+' : ''}${sum.toFixed(1)}R / ${rs.length} уг.`;
        }
        a.names.push(`${inst.symbol} ${tf} ${s.name} (12м ${v.last12.sumR.toFixed(1)}R, ${v.last12.trades} уг.)${ho}`);
      }
    }
    console.error(`${inst.symbol} ${tf}: ${r.strategies.length} стратегій, ${r.candidatesTested} кандидатів, ${(r.durationMs / 1000).toFixed(1)} с`);
  }
}
console.log(`| Концепція | Знайдено | Прибуткові понад рік |${holdM ? ` Наперед ${holdM} міс: R / угод | у плюсі |` : ''}\n|---|---:|---:|${holdM ? '---:|---:|' : ''}`);
for (const [c, a] of agg) console.log(`| ${c} | ${a.found} | ${a.pass} |${holdM ? ` ${a.hoR >= 0 ? '+' : ''}${a.hoR.toFixed(1)} / ${a.hoN} | ${a.hoPos}/${a.pass} |` : ''}`);
for (const [c, a] of agg) for (const n of a.names) console.log(`- ${c}: ${n}`);
