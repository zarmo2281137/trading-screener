/**
 * Накопичення історії 5M / 15M у репозиторії: public/history/{TF}/{SYMBOL}/{YYYY-MM}.csv + public/history/index.json
 * Yahoo віддає внутрішньоденні бари лише за ~60 днів, тому скрипт щодня дописує нові бари до вже збережених —
 * історія росте з кожним запуском (пропуск запуску до ~50 днів нічого не губить).
 *
 * Запуск: npm run history:update   (потрібен доступ до query1/query2.finance.yahoo.com)
 * Автоматично — крок у GitHub Action .github/workflows/daily-analysis.yml.
 *
 * Правила:
 *  - збережені бари не перезаписуються (Yahoo може «переписати» старі свічки — беремо першу збережену версію);
 *  - тикер серії фіксується при першому записі: якщо сьогодні Yahoo віддав інший (напр. GC=F замість XAUUSD=X),
 *    дописування пропускається, щоб у серію не потрапили ціни ф'ючерса;
 *  - незакритий останній бар відкидається (dropIncompleteLastBar у loadYahooBars).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { INSTRUMENTS } from '../src/lib/instruments';
import { loadYahooBars } from '../src/lib/data/yahooFetch';
import {
  HistoryIndex, REPO_HISTORY_TFS, alignToTf, monthOf, parseShardCsv, seriesKey, shardPath, shardToCsv, splitByMonth, unionBars,
} from '../src/lib/data/history';

const ROOT = resolve(process.argv[2] ?? 'public/history');
const INDEX = join(ROOT, 'index.json');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function readIndex(): HistoryIndex {
  if (!existsSync(INDEX)) return { version: 1, updatedAt: 0, series: {} };
  return JSON.parse(readFileSync(INDEX, 'utf8')) as HistoryIndex;
}

async function main() {
  const index = readIndex();
  let ok = 0, failed = 0;
  for (const inst of INSTRUMENTS) {
    for (const tf of REPO_HISTORY_TFS) {
      const key = seriesKey(inst.symbol, tf);
      try {
        const { ticker, bars: fresh } = await loadYahooBars(inst.symbol, tf);
        const info = index.series[key];
        if (info && info.ticker !== ticker) {
          console.log(`${key}: Yahoo віддав ${ticker}, а серія записана з ${info.ticker} — пропуск`);
          failed++;
          continue;
        }
        const incoming = alignToTf(fresh, tf);
        const byMonth = splitByMonth(incoming);
        let added = 0;
        const months = new Set(info?.months ?? []);
        for (const [month, mb] of byMonth) {
          const file = join(ROOT, shardPath(inst.symbol, tf, month));
          const old = existsSync(file) ? parseShardCsv(readFileSync(file, 'utf8')) : [];
          const merged = unionBars(old, mb); // збережене має пріоритет
          if (merged.length === old.length) { months.add(month); continue; }
          added += merged.length - old.length;
          mkdirSync(dirname(file), { recursive: true });
          writeFileSync(file, shardToCsv(merged));
          months.add(month);
        }
        const sorted = [...months].sort();
        // межі й кількість барів — з усіх шардів серії (кілька МБ тексту, секунди)
        let total = 0, from = Infinity, to = -Infinity;
        for (const m of sorted) {
          const b = parseShardCsv(readFileSync(join(ROOT, shardPath(inst.symbol, tf, m)), 'utf8'));
          total += b.length;
          if (b.length) { from = Math.min(from, b[0].time); to = Math.max(to, b[b.length - 1].time); }
        }
        index.series[key] = { ticker, months: sorted, from, to, bars: total };
        console.log(`${key}: +${added} барів (${ticker}), усього ${total}, ${monthOf(from)} … ${monthOf(to)}`);
        ok++;
      } catch (e) {
        console.log(`${key}: помилка — ${e instanceof Error ? e.message : String(e)}`);
        failed++;
      }
      await sleep(400);
    }
  }
  if (ok === 0) throw new Error('Жодна серія не оновилась — index.json не перезаписано');
  index.updatedAt = Date.now();
  mkdirSync(ROOT, { recursive: true });
  writeFileSync(INDEX, JSON.stringify(index, null, 1) + '\n');
  console.log(`OK: ${ok} серій оновлено, ${failed} пропущено → ${ROOT}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
