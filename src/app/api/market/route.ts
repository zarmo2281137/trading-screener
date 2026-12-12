import { NextRequest, NextResponse } from 'next/server';
import type { Timeframe } from '@/lib/types';
import { YAHOO_TICKERS, yahooRequestFor } from '@/lib/data/yahoo';
import { loadYahooBars } from '@/lib/data/yahooFetch';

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

export async function GET(req: NextRequest) {
  const symbol = (req.nextUrl.searchParams.get('symbol') ?? '').toUpperCase();
  const tf = (req.nextUrl.searchParams.get('tf') ?? '') as Timeframe;
  if (!YAHOO_TICKERS[symbol] || !TFS.includes(tf) || !yahooRequestFor(tf)) return NextResponse.json({ error: 'Непідтримуваний символ або таймфрейм' }, { status: 400 });

  const key = `${symbol}|${tf}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return NextResponse.json(hit.body);

  try {
    const { ticker, note, bars } = await loadYahooBars(symbol, tf);
    const body = { source: 'yahoo', ticker, note, bars: bars.map((b) => [b.time, b.open, b.high, b.low, b.close, b.volume]) };
    cache.set(key, { at: Date.now(), body });
    return NextResponse.json(body);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
