/**
 * Щоденний аналіз усіх інструментів → public/daily/latest.json
 * Запуск: npm run daily   (потрібен доступ до query1/query2.finance.yahoo.com)
 * Автоматично — GitHub Action .github/workflows/daily-analysis.yml (щодня після закриття NY).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Bar, Timeframe } from '../src/lib/types';
import { INSTRUMENTS } from '../src/lib/instruments';
import { loadYahooBars } from '../src/lib/data/yahooFetch';
import { AssetDaily, DAILY_SETTINGS, DAILY_STATE_TFS, DAILY_STRATEGY_TFS, DailyReport, analyzeAsset, utcDay } from '../src/lib/engine/daily';

const OUT = resolve(process.argv[2] ?? 'public/daily/latest.json');
const TFS = [...new Set<Timeframe>([...DAILY_STATE_TFS, ...DAILY_STRATEGY_TFS])];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const t0 = Date.now();
  const assets: AssetDaily[] = [];
  for (const inst of INSTRUMENTS) {
    const data: Partial<Record<Timeframe, Bar[]>> = {};
    const errors: string[] = [];
    for (const tf of TFS) {
      try { data[tf] = (await loadYahooBars(inst.symbol, tf)).bars; } catch (e) { errors.push(`${tf}: ${e instanceof Error ? e.message : String(e)}`); }
      await sleep(400);
    }
    const a = analyzeAsset(inst.symbol, data, errors);
    assets.push(a);
    console.log(`${inst.symbol}: ${a.bias} price=${a.price} strategies=${a.strategies.length}${a.errors.length ? ` errors=${a.errors.join(' | ')}` : ''}`);
  }
  const ok = assets.filter((a) => a.states.length > 0).length;
  if (ok === 0) throw new Error('Жоден інструмент не отримав даних — файл не перезаписано');
  const report: DailyReport = { version: 1, generatedAt: Date.now(), day: utcDay(Date.now()), source: 'github-action', settings: DAILY_SETTINGS, assets };
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(report));
  console.log(`OK: ${ok}/${assets.length} інструментів → ${OUT} за ${((Date.now() - t0) / 1000).toFixed(0)} с`);
}

main().catch((e) => { console.error(e); process.exit(1); });
