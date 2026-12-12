import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/market/route';

const H = 3_600_000;
function chart(n: number, startSec: number, stepSec: number) {
  const ts: number[] = [], o: number[] = [], h: number[] = [], l: number[] = [], c: number[] = [], v: number[] = [];
  for (let i = 0; i < n; i++) { ts.push(startSec + i * stepSec); const b = 1.1 + Math.sin(i / 7) * 0.01; o.push(b); h.push(b + 0.002); l.push(b - 0.002); c.push(b + 0.0005); v.push(0); }
  return { chart: { result: [{ timestamp: ts, indicators: { quote: [{ open: o, high: h, low: l, close: c, volume: v }] } }], error: null } };
}
const call = (q: string) => GET(new NextRequest(`http://localhost/api/market?${q}`));
afterEach(() => vi.unstubAllGlobals());

describe('/api/market', () => {
  it('400 для невідомого символу / ТФ', async () => {
    expect((await call('symbol=FOO&tf=1H')).status).toBe(400);
    expect((await call('symbol=EURUSD&tf=1W')).status).toBe(400);
  });
  it('200: нормалізовані бари, останній незакритий бар відкинуто', async () => {
    const start = Math.floor((Date.now() - 400 * H) / H) * H / 1000;
    const body = chart(400, start, 3600); // останній бар починається ≈ зараз − 1 год … відкривається в межах поточної години
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
    const res = await call('symbol=GBPUSD&tf=1H');
    expect(res.status).toBe(200);
    const j = await res.json();
    expect(j.ticker).toBe('GBPUSD=X');
    expect(j.bars.length).toBeGreaterThanOrEqual(398);
    expect(j.bars[0]).toHaveLength(6);
    const last = j.bars[j.bars.length - 1][0];
    expect(last + H).toBeLessThanOrEqual(Date.now());
  });
  it('запасний тикер для золота: перший без даних → GC=F', async () => {
    const start = Math.floor((Date.now() - 400 * H) / H) * H / 1000;
    const urls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (u: string) => {
      urls.push(u);
      if (u.includes('XAUUSD%3DX')) return new Response('{}', { status: 404 });
      return new Response(JSON.stringify(chart(400, start, 3600)), { status: 200 });
    }));
    const res = await call('symbol=XAUUSD&tf=1H');
    expect(res.status).toBe(200);
    expect((await res.json()).ticker).toBe('GC=F');
  });
  it('502 з поясненням, якщо Yahoo недоступний', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down'); }));
    const res = await call('symbol=USDJPY&tf=15M');
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/network down/);
  });
});
