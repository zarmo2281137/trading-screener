import { NextRequest, NextResponse } from 'next/server';
import type { Timeframe } from '@/lib/types';
import { YAHOO_TICKERS, aggregateTo4H, dropIncompleteLastBar, parseYahooChart, yahooRequestFor } from '@/lib/data/yahoo';

/**
 * GET /api/market?symbol=EURUSD&tf=15M
 * Серверний проксі до chart-API Yahoo Finance (у браузері прямий запит заблокований CORS).
 * Відповідь: { source, ticker, bars: [[timeMs, o, h, l, c, v], ...], note }.
 * Кеш у пам'яті на 5 хв. Працює і локально, і на Vercel (serverless може інколи отримувати 429 від Yahoo).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TFS: Timeframe[] = ['5M', '15M', '1H', '4H', '1D'];
const cache = new Map<string, { at: number; body: unknown }>();
const TTL = 5 * 60_000;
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

export async function GET(req: NextRequest) {
  const symbol = (req.nextUrl.searchParams.get('symbol') ?? '').toUpperCase();
  const tf = (req.nextUrl.searchParams.get('tf') ?? '') as Timeframe;
  const tickers = YAHOO_TICKERS[symbol];
  const reqSpec = TFS.includes(tf) ? yahooRequestFor(tf) : null;
  if (!tickers || !reqSpec) return NextResponse.json({ error: 'Непідтримуваний символ або таймфрейм' }, { status: 400 });

  const key = `${symbol}|${tf}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return NextResponse.json(hit.body);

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
      const body = { source: 'yahoo', ticker, note, bars: bars.map((b) => [b.time, b.open, b.high, b.low, b.close, b.volume]) };
      cache.set(key, { at: Date.now(), body });
      return NextResponse.json(body);
    } catch (e) {
      errors.push(`${ticker}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return NextResponse.json({ error: `Не вдалося отримати реальні дані (${errors.join('; ')})` }, { status: 502 });
}
