import { describe, expect, it } from 'vitest';
import { aggregateTo4H, dropIncompleteLastBar, parseYahooChart, yahooRequestFor, YAHOO_TICKERS } from '@/lib/data/yahoo';
import { INSTRUMENTS } from '@/lib/instruments';
import type { Bar } from '@/lib/types';

describe('Yahoo: розбір відповіді', () => {
  const fixture = {
    chart: {
      result: [{
        timestamp: [1700000400, 1700000100, 1700000100, 1700000700, 1700001000],
        indicators: { quote: [{
          open: [1.1, 1.09, 1.09, null, 1.12],
          high: [1.105, 1.095, 1.095, 1.11, 1.125],
          low: [1.095, 1.085, 1.085, 1.1, 1.115],
          close: [1.102, 1.092, 1.092, 1.105, 1.12],
          volume: [10, null, null, 5, 0],
        }] },
      }],
      error: null,
    },
  };
  it('відкидає null-свічки, сортує, прибирає дублікати, секунди → мс', () => {
    const b = parseYahooChart(fixture);
    expect(b.map((x) => x.time)).toEqual([1700000100_000, 1700000400_000, 1700001000_000]);
    expect(b[0]).toEqual({ time: 1700000100_000, open: 1.09, high: 1.095, low: 1.085, close: 1.092, volume: 0 });
  });
  it('нормалізує OHLC: high ≥ max(o,c), low ≤ min(o,c)', () => {
    const b = parseYahooChart({ chart: { result: [{ timestamp: [1], indicators: { quote: [{ open: [2], high: [1.5], low: [2.5], close: [3], volume: [1] }] } }] } });
    expect(b[0].high).toBe(3);
    expect(b[0].low).toBe(2);
  });
  it('помилка Yahoo → виняток; порожня відповідь → []', () => {
    expect(() => parseYahooChart({ chart: { error: { description: 'Not Found' } } })).toThrow(/Not Found/);
    expect(parseYahooChart({ chart: { result: null } })).toEqual([]);
  });
  it('останній незакритий бар відкидається', () => {
    const now = 10 * 3_600_000 + 20 * 60_000;
    const bars: Bar[] = [9, 10].map((h) => ({ time: h * 3_600_000, open: 1, high: 1, low: 1, close: 1, volume: 0 }));
    expect(dropIncompleteLastBar(bars, '1H', now)).toHaveLength(1);
    expect(dropIncompleteLastBar(bars, '1H', 12 * 3_600_000)).toHaveLength(2);
  });
});

describe('Yahoo: 4H з 1H', () => {
  it('агрегує OHLC по бакетах UTC і відкидає неповні крайні бакети', () => {
    const H = 3_600_000;
    const t0 = Date.UTC(2026, 0, 5, 1); // 01:00 — перший бакет 00–04 неповний (3 бари)
    const hourly: Bar[] = Array.from({ length: 12 }, (_, i) => ({ time: t0 + i * H, open: 100 + i, high: 101 + i, low: 99 + i, close: 100.5 + i, volume: 1 }));
    const r = aggregateTo4H(hourly);
    // бакети: 00–04 (3 бари, перший → відкинуто), 04–08 (4), 08–12 (4), 12:00 (1 бар, останній → відкинуто)
    expect(r.map((b) => new Date(b.time).getUTCHours())).toEqual([4, 8]);
    expect(r[0].open).toBe(103); // перший годинний бар бакета 04:00 — індекс 3
    expect(r[0].high).toBe(101 + 6);
    expect(r[0].low).toBe(99 + 3);
    expect(r[0].close).toBe(100.5 + 6);
    expect(r[0].volume).toBe(4);
  });
});

describe('Yahoo: мапінг', () => {
  it('кожен вбудований інструмент має тикер, кожен ТФ крім 1W має запит', () => {
    for (const i of INSTRUMENTS) expect(YAHOO_TICKERS[i.symbol]?.length).toBeGreaterThan(0);
    for (const tf of ['5M', '15M', '1H', '4H', '1D'] as const) expect(yahooRequestFor(tf)).not.toBeNull();
    expect(yahooRequestFor('4H')?.aggregate4h).toBe(true);
  });
});
