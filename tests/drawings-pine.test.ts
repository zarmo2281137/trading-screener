import { describe, expect, it } from 'vitest';
import { getDataset } from '@/lib/data/dataset';
import { detectSMC, indexDetector } from '@/lib/engine/smcDetector';
import { computeHtfBias } from '@/lib/engine/htf';
import { runBacktest } from '@/lib/engine/backtest';
import { defaultParams } from '@/lib/engine/discovery';
import { getInstrument, TF_MS } from '@/lib/instruments';
import { buildPineScript, PINE_LIMITS } from '@/lib/engine/pineExport';
import { Drawing, hitTestDrawings, loadDrawings, logicalToTime, saveDrawings, timeToLogical } from '@/lib/drawings';
import type { StrategyParams, StrategyResult } from '@/lib/types';

const END = Date.UTC(2026, 10, 20, 12);

function memStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
}

describe('drawings', () => {
  const { bars } = getDataset('EURUSD', '15M', END, 600);
  const step = TF_MS['15M'];

  it('час ↔ логічний індекс: round-trip, зокрема через вихідні та за правим краєм', () => {
    for (const l of [0, 1.5, 123.25, 300, 599, 610.5, -3]) {
      expect(timeToLogical(bars, logicalToTime(bars, l, step), step)).toBeCloseTo(l, 6);
    }
    expect(timeToLogical(bars, bars[42].time, step)).toBe(42);
  });

  it('збереження окремо для кожного інструменту й ТФ, биті записи відкидаються', () => {
    const s = memStorage();
    const d: Drawing = { id: 'a', kind: 'trend', p1: { time: 1, price: 1.1 }, p2: { time: 2, price: 1.2 }, color: '#4DD6FF' };
    saveDrawings('EURUSD', '15M', [d], s);
    expect(loadDrawings('EURUSD', '15M', s)).toEqual([d]);
    expect(loadDrawings('EURUSD', '1H', s)).toEqual([]);
    s.setItem('fxsmc.drawings.v1.GBPUSD.15M', JSON.stringify([d, { id: 'x', kind: 'circle' }, null]));
    expect(loadDrawings('GBPUSD', '15M', s)).toEqual([d]);
    s.setItem('fxsmc.drawings.v1.GBPUSD.1H', '{oops');
    expect(loadDrawings('GBPUSD', '1H', s)).toEqual([]);
    saveDrawings('EURUSD', '15M', [], s);
    expect(s.m.has('fxsmc.drawings.v1.EURUSD.15M')).toBe(false);
  });

  it('hit-test знаходить лінію, рівень і маркер вибраної побудови', () => {
    const v = { w: 800, plotW: 760, plotH: 500, x: (l: number) => l * 10, y: (p: number) => 1000 - p * 100 };
    const toL = (t: number) => t;
    const tr: Drawing = { id: 't', kind: 'trend', p1: { time: 0, price: 5 }, p2: { time: 50, price: 5 }, color: '#fff' };
    const hl: Drawing = { id: 'h', kind: 'hline', p1: { time: 10, price: 7 }, p2: { time: 10, price: 7 }, color: '#fff' };
    expect(hitTestDrawings([tr, hl], v, toL, 250, 502, null)).toEqual({ id: 't', part: 'body' });
    expect(hitTestDrawings([tr, hl], v, toL, 700, 301, null)).toEqual({ id: 'h', part: 'body' });
    expect(hitTestDrawings([tr, hl], v, toL, 499, 500, 't')).toEqual({ id: 't', part: 'p2' });
    expect(hitTestDrawings([tr, hl], v, toL, 250, 400, null)).toBeNull();
  });
});

describe('Pine Script експорт', () => {
  const { bars, news } = getDataset('EURUSD', '15M', END, 3000);
  const det = detectSMC(bars, { swingN: 3 });
  const prof = getInstrument('EURUSD');
  const P = { ...defaultParams('Intraday', '15M', { newsMode: 'BLOCK', newsWindowMin: 30, riskPct: 1 }), trigger: 'CHoCH', entry: 'FVG', requireSweep: false, useHtfBias: false, killzones: 'ANY' } as StrategyParams;
  const trades = runBacktest({ bars, det, idx: indexDetector(det), htfBias: computeHtfBias(bars, '15M').bias, profile: prof, news: news.filter((e) => e.impact === 'High'), stepMs: TF_MS['15M'], splitIndex: 2100 }, P);
  const strategy = { id: 's', name: 'Test "quoted"', rank: 1, symbol: 'EURUSD', timeframe: '15M', trades } as unknown as StrategyResult;
  const drawings: Drawing[] = [
    { id: 'f', kind: 'fib', p1: { time: bars[10].time, price: 1.1 }, p2: { time: bars[50].time, price: 1.2 }, color: '#FFB547' },
    { id: 'h', kind: 'hline', p1: { time: bars[5].time, price: 1.15 }, p2: { time: bars[5].time, price: 1.15 }, color: '#E8E36A' },
  ];
  const code = buildPineScript({ symbol: 'EURUSD', tf: '15M', bars, det, strategy, drawings, digits: 5 });
  const count = (re: RegExp) => (code.match(re) ?? []).length;

  it('валідний заголовок v6 і ліміти об’єктів', () => {
    expect(code).toContain('//@version=6');
    expect(code).toMatch(/indicator\("FX SMC Lab · EURUSD 15M", overlay = true/);
    const zones = count(/^\s+fZone\(\d/gm), structs = count(/^\s+fStruct\(\d/gm), liq = count(/^\s+fLiq\(\d/gm), tr = count(/^\s+fTrade\(\d/gm);
    expect(zones).toBeGreaterThan(0);
    expect(zones).toBeLessThanOrEqual(PINE_LIMITS.zones);
    expect(tr).toBe(Math.min(trades.length, PINE_LIMITS.trades));
    expect(zones + tr * 2 + 1).toBeLessThanOrEqual(500); // box
    expect(structs + liq + 9).toBeLessThanOrEqual(500); // line
    expect(structs + liq + tr + 8).toBeLessThanOrEqual(500); // label
  });

  it('час — у мс UTC з барів, лапки екрановано, побудови експортовано', () => {
    expect(code).toContain(String(bars[10].time));
    expect(code).toContain('Test \\"quoted\\"');
    expect(count(/^ {8}line\.new\(/gm)).toBe(8 + 1);
    expect(code).toContain('extend=extend.both');
    expect(code).toContain('timeframe.period == "15"');
  });

  it('відступи Pine — кратні 4 пробілам', () => {
    for (const ln of code.split('\n')) expect((ln.match(/^ */)![0].length) % 4).toBe(0);
  });
});
