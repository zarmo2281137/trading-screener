import { describe, expect, it } from 'vitest';
import { getDataset } from '@/lib/data/dataset';
import { analyzeAsset, analyzeState } from '@/lib/engine/daily';
import { periodStats } from '@/lib/engine/period';
import type { Bar, Timeframe } from '@/lib/types';

const END = Date.UTC(2026, 10, 20, 12);
const D = 86_400_000;

describe('periodStats — вінрейт за період', () => {
  const tr = [
    { exitTime: END - 40 * D, r: 2 }, { exitTime: END - 20 * D, r: -1 }, { exitTime: END - 10 * D, r: 1.5 },
    { exitTime: END - 1 * D, r: 0 }, { exitTime: END + D, r: 5 },
  ];
  it('рахує лише угоди, закриті в (end − N днів, end]; R = 0 — не виграш', () => {
    const p = periodStats(tr, END, 30);
    expect(p.trades).toBe(3);
    expect(p.wins).toBe(1);
    expect(p.winRate).toBeCloseTo(1 / 3, 9);
    expect(p.sumR).toBeCloseTo(0.5, 9);
  });
  it('null — увесь період до end; без угод — 0', () => {
    expect(periodStats(tr, END, null).trades).toBe(4);
    expect(periodStats([], END, 30)).toMatchObject({ trades: 0, winRate: 0, expectancyR: 0 });
  });
});

describe('щоденний аналіз активу', () => {
  const data: Partial<Record<Timeframe, Bar[]>> = {};
  for (const tf of ['1D', '4H', '1H'] as Timeframe[]) data[tf] = getDataset('XAUUSD', tf, END).bars;

  it('стан по ТФ: зони вище/нижче ціни, ліквідність з правильного боку', () => {
    const s = analyzeState(data['4H']!, '4H');
    for (const z of s.zonesAbove) expect(z.top).toBeGreaterThanOrEqual(s.close);
    for (const z of s.zonesBelow) expect(z.bottom).toBeLessThanOrEqual(s.close);
    if (s.liqAbove) expect(s.liqAbove.price).toBeGreaterThan(s.close);
    if (s.liqBelow) expect(s.liqBelow.price).toBeLessThan(s.close);
    if (s.pdPct !== null) { expect(s.pdPct).toBeGreaterThanOrEqual(0); expect(s.pdPct).toBeLessThanOrEqual(100); }
  });

  it('без lookahead: стан на барі k не змінюється, якщо після нього дописати будь-які бари', () => {
    const bars = data['1H']!;
    const k = bars.length - 300;
    const full = analyzeState(bars, '1H');
    const a = analyzeState(bars.slice(0, k), '1H');
    // ті самі перші k барів + зовсім інше «майбутнє» (дзеркальний сплеск) — стан станом на бар k-1 через префікс має збігатися
    const spike = bars.slice(k).map((b, i) => ({ ...b, high: b.high * (1 + 0.01 * i), low: b.low * (1 - 0.01 * i) }));
    const withOtherFuture = analyzeState([...bars.slice(0, k), ...spike].slice(0, k), '1H');
    expect(a).toEqual(withOtherFuture);
    expect(a.lastTime).toBe(bars[k - 1].time);
    if (a.lastEvent) expect(a.lastEvent.time).toBeLessThanOrEqual(a.lastTime);
    for (const z of [...a.zonesAbove, ...a.zonesBelow]) expect(z.since).toBeLessThanOrEqual(a.lastTime);
    expect(full.lastTime).toBe(bars[bars.length - 1].time);
  });
  it('periodEnd: TIME/EOD-вихід на межі вікна не губиться', async () => {
    const { periodEnd } = await import('@/lib/engine/period');
    const tr = [{ exitTime: END + 3_600_000, r: 1 }];
    expect(periodStats(tr, periodEnd(END, tr), null).trades).toBe(1);
  });

  it('звіт: bias узгоджений з трендами, вінрейти за періоди вкладені', () => {
    const a = analyzeAsset('XAUUSD', data);
    expect(a.states.map((s) => s.tf)).toEqual(['1D', '4H', '1H']);
    expect(a.biasScore).toBe(a.states.reduce((s, x) => s + x.trend, 0));
    if (a.bias === 'BULL') expect(a.biasScore).toBeGreaterThan(0);
    if (a.bias === 'BEAR') expect(a.biasScore).toBeLessThan(0);
    expect(a.summary.length).toBeGreaterThan(0);
    for (let i = 1; i < a.strategies.length; i++) expect(a.strategies[i].score).toBeLessThanOrEqual(a.strategies[i - 1].score);
    for (const s of a.strategies) {
      expect(s.wr.m1.trades).toBeLessThanOrEqual(s.wr.m3.trades);
      expect(s.wr.m3.trades).toBeLessThanOrEqual(s.wr.m6.trades);
      expect(s.wr.m6.trades).toBeLessThanOrEqual(s.trades);
    }
    expect(JSON.parse(JSON.stringify(a)).symbol).toBe('XAUUSD'); // серіалізується в JSON без втрат структури
  });

  it('відсутні дані не ламають звіт', () => {
    const a = analyzeAsset('EURUSD', {}, ['1H: HTTP 429']);
    expect(a.states).toHaveLength(0);
    expect(a.strategies).toHaveLength(0);
    expect(a.errors).toEqual(['1H: HTTP 429']);
    expect(a.bias).toBe('MIXED');
  });
});

describe('текстовий MTF-аналіз і сценарії', async () => {
  const { buildOutlook } = await import('@/lib/engine/outlook');
  const { analyzeAsset: an } = await import('@/lib/engine/daily');
  for (const sym of ['EURUSD', 'XAUUSD', 'NQ100']) {
    it(`${sym}: цілі з правильного боку ціни, скасування — з протилежного`, () => {
      const data: Partial<Record<Timeframe, Bar[]>> = {};
      for (const tf of ['1D', '4H', '1H'] as Timeframe[]) data[tf] = getDataset(sym, tf, END).bars;
      const a = an(sym, data);
      const o = buildOutlook(a);
      expect(o.mtf).toHaveLength(a.states.length);
      expect(o.conclusion.length).toBeGreaterThan(0);
      for (const sc of o.scenarios) { expect(sc.why.length).toBeGreaterThan(0); expect(sc.confirm.length).toBeGreaterThan(0); }
      expect(o.scenarios.length).toBeGreaterThan(0);
      for (const sc of o.scenarios) {
        if (sc.dir === 1) for (const t of sc.targets) expect(t.price).toBeGreaterThan(a.price);
        if (sc.dir === -1) for (const t of sc.targets) expect(t.price).toBeLessThan(a.price);
        if (sc.invalidation && sc.dir !== 0) expect(Math.sign(sc.invalidation.price - a.price)).toBe(-sc.dir);
      }
    });
  }
  it('без даних — без сценаріїв', () => {
    expect(buildOutlook(analyzeAsset('EURUSD', {})).scenarios).toHaveLength(0);
  });
});
