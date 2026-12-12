import type { Bar, Timeframe } from '../types';
import { YAHOO_TICKERS, aggregateTo4H, dropIncompleteLastBar, parseYahooChart, yahooRequestFor } from './yahoo';

/**
 * Мережеве завантаження котирувань Yahoo (лише сервер / Node: у браузері заблоковано CORS).
 * Використовують маршрут /api/market і скрипт щоденного аналізу (scripts/daily-analysis.ts).
 */
const HOSTS = ['query1.finance.yahoo.com', 'query2.finance.yahoo.com'];

async function fetchChart(ticker: string, interval: string, range: string): Promise<unknown> {
  let lastErr = 'невідома помилка';
  for (const host of HOSTS) {
    const url = `https://${host}/v8/finance/chart/${encodeURIComponent(ticker)}?interval=${interval}&range=${range}&includePrePost=false&events=div%2Csplits`;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; fx-smc-lab)', Accept: 'application/json' }, cache: 'no-store', signal: AbortSignal.timeout(15000) });
      if (res.ok) return await res.json();
      lastErr = `HTTP ${res.status}`;
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(lastErr);
}

export interface YahooBars { ticker: string; note: string; bars: Bar[] }

/** Бари символу на ТФ з перебором запасних тикерів. Кидає Error з поясненням, якщо жоден не дав ≥ 200 барів. */
export async function loadYahooBars(symbol: string, tf: Timeframe): Promise<YahooBars> {
  const tickers = YAHOO_TICKERS[symbol];
  const reqSpec = yahooRequestFor(tf);
  if (!tickers || !reqSpec) throw new Error('Непідтримуваний символ або таймфрейм');
  const errors: string[] = [];
  for (const ticker of tickers) {
    try {
      const json = await fetchChart(ticker, reqSpec.interval, reqSpec.range);
      let bars = parseYahooChart(json as never);
      if (reqSpec.aggregate4h) bars = aggregateTo4H(bars);
      bars = dropIncompleteLastBar(bars, tf);
      if (bars.length < 200) { errors.push(`${ticker}: замало даних (${bars.length} барів)`); continue; }
      const note = tf === '5M' || tf === '15M' ? 'Yahoo віддає внутрішньоденні дані лише за останні ~60 днів.'
        : ticker.endsWith('=F') && !['NQ=F', 'ES=F', 'YM=F'].includes(ticker) ? `Використано ф'ючерс ${ticker} (можливі розриви при ролі контракту).`
        : ticker === '^GDAXI' ? 'DAX торгується лише в години біржі — у даних є нічні розриви.' : '';
      return { ticker, note, bars };
    } catch (e) {
      errors.push(`${ticker}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  throw new Error(`Не вдалося отримати реальні дані (${errors.join('; ')})`);
}
