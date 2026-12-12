/**
 * Завантажує котирування Yahoo в CSV (Date/Time,Open,High,Low,Close,Volume; UTC) для Python-скриптів.
 * Запуск: npx tsx scripts/fetch-yahoo-csv.ts <outDir> [TF ...]   (за замовч. 1H; потрібен доступ до Yahoo)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Timeframe } from '../src/lib/types';
import { INSTRUMENTS } from '../src/lib/instruments';
import { loadYahooBars } from '../src/lib/data/yahooFetch';

const [outDir = 'python/yearly/data', ...tfArgs] = process.argv.slice(2);
const tfs = (tfArgs.length ? tfArgs : ['1H']) as Timeframe[];
const iso = (t: number) => new Date(t).toISOString().slice(0, 16).replace('T', ' ');

async function main() {
  mkdirSync(outDir, { recursive: true });
  for (const inst of INSTRUMENTS) {
    for (const tf of tfs) {
      try {
        const { ticker, bars } = await loadYahooBars(inst.symbol, tf);
        const lines = ['Date/Time,Open,High,Low,Close,Volume', ...bars.map((b) => `${iso(b.time)},${b.open},${b.high},${b.low},${b.close},${b.volume}`)];
        writeFileSync(`${outDir}/${inst.symbol}_${tf}.csv`, lines.join('\n') + '\n');
        console.log(`${inst.symbol} ${tf}: ${ticker} ${bars.length} барів ${iso(bars[0].time)} … ${iso(bars[bars.length - 1].time)}`);
      } catch (e) {
        console.log(`${inst.symbol} ${tf}: ПОМИЛКА ${e instanceof Error ? e.message : String(e)}`);
      }
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}
main();
