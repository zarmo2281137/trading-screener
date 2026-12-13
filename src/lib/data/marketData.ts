import type { Bar, Timeframe } from '../types';
import { fetchReal } from './realData';
import { loadLocalSeries } from './localHistory';
import { HistoryIndex, MergedHistory, REPO_HISTORY_TFS, coverage, extendMerge, parseShardCsv, seriesKey, shardPath } from './history';

/**
 * Єдина точка завантаження котирувань у браузері: склеює
 *   локальну історію (IndexedDB) → накопичену історію з репозиторію (public/history) → свіжі бари Yahoo.
 * Пріоритет і правило склейки — див. extendMerge у history.ts.
 */
export interface MarketData extends MergedHistory { ticker: string; note: string }

const BASE = '/history';
let indexPromise: Promise<HistoryIndex | null> | null = null;
const repoCache = new Map<string, Promise<Bar[]>>();

function loadIndex(): Promise<HistoryIndex | null> {
  if (!indexPromise) {
    indexPromise = fetch(`${BASE}/index.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? (r.json() as Promise<HistoryIndex>) : null))
      .catch(() => null);
  }
  return indexPromise;
}

/** Накопичена GitHub Action'ом історія 5M/15M (порожньо, якщо її ще немає або ТФ інший) */
export function loadRepoHistory(symbol: string, tf: Timeframe): Promise<Bar[]> {
  if (!REPO_HISTORY_TFS.includes(tf)) return Promise.resolve([]);
  const key = seriesKey(symbol, tf);
  let p = repoCache.get(key);
  if (!p) {
    p = loadIndex().then(async (idx) => {
      const info = idx?.series[key];
      if (!info) return [];
      const texts = await Promise.all(info.months.map((m) => fetch(`${BASE}/${shardPath(symbol, tf, m)}`).then((r) => (r.ok ? r.text() : '')).catch(() => '')));
      const out: Bar[] = [];
      for (const t of texts) for (const b of parseShardCsv(t)) out.push(b);
      out.sort((a, b) => a.time - b.time);
      return out;
    });
    repoCache.set(key, p);
  }
  return p;
}

/** Скинути кеш (після імпорту локальної історії) */
export function invalidateMarketCache(): void { repoCache.clear(); indexPromise = null; }

const fmtD = (t: number) => new Date(t).toISOString().slice(0, 10);

export async function loadMarketBars(symbol: string, tf: Timeframe): Promise<MarketData> {
  const [live, repo, local] = await Promise.all([
    fetchReal(symbol, tf).then((r) => ({ ok: true as const, r }), (e: Error) => ({ ok: false as const, e })),
    loadRepoHistory(symbol, tf).catch(() => [] as Bar[]),
    loadLocalSeries(symbol, tf),
  ]);
  const merged = extendMerge([
    { source: 'local', bars: local, label: 'ваші файли' },
    { source: 'repo', bars: repo, label: 'архів репозиторію' },
    { source: 'live', bars: live.ok ? live.r.bars : [], label: 'Yahoo' },
  ]);
  if (merged.bars.length < 200) {
    if (!live.ok) throw live.e;
    throw new Error(`Замало барів (${merged.bars.length})`);
  }
  const days = Math.round((merged.bars[merged.bars.length - 1].time - merged.bars[0].time) / 86_400_000);
  const extended = merged.parts.some((p) => p.source !== 'live');
  const parts = merged.parts.map((p) => `${p.label} ${fmtD(p.from)}…${fmtD(p.to)}`).join(' + ');
  const bigSeams = merged.seams.filter((s) => s.gapPct > 0.3);
  const notes: string[] = [];
  if (extended) notes.push(`Історія ${days} дн.: ${parts}.`);
  else if (live.ok && live.r.note) notes.push(live.r.note);
  if (!live.ok) notes.push(`Yahoo недоступний (${live.e.message}) — лише збережена історія.`);
  const gaps = extended ? (coverage(merged.bars)?.gaps ?? []).filter((g) => g.days > 6) : [];
  if (gaps.length) {
    const g = gaps.reduce((a, b) => (b.days > a.days ? b : a));
    notes.push(`Розриви в історії: ${gaps.length} (найбільший ${Math.round(g.days)} дн., ${fmtD(g.from)} … ${fmtD(g.to)}) — докачайте цей період, інакше він рахується як «без угод».`);
  }
  if (bigSeams.length) notes.push(`Увага: на шві джерел розрив ціни ${bigSeams.map((s) => `${s.gapPct.toFixed(2)}% (${fmtD(s.time)})`).join(', ')} — можливо, інший постачальник або ф'ючерс.`);
  return { ...merged, ticker: live.ok ? live.r.ticker : symbol, note: notes.join(' ') };
}
