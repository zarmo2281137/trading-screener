import { describe, expect, it } from 'vitest';
import { getDataset } from '@/lib/data/dataset';
import { detectSMC, indexDetector } from '@/lib/engine/smcDetector';
import { computeHtfBias } from '@/lib/engine/htf';
import { runBacktest, BacktestContext } from '@/lib/engine/backtest';
import { defaultParams } from '@/lib/engine/discovery';
import { getInstrument, TF_MS } from '@/lib/instruments';
import type { DetectorResult, StrategyParams, Timeframe } from '@/lib/types';

const END = Date.UTC(2026, 10, 20, 12);

/** Знімок подій, відомих на барі t (лише незмінні поля + стан життєвого циклу станом на t) */
function snapshot(d: DetectorResult, t: number) {
  const known = <T extends { confirmedAt: number }>(arr: T[]) => arr.filter((x) => x.confirmedAt <= t);
  const life = (v: number | undefined) => (v !== undefined && v <= t ? v : null);
  return {
    swings: known(d.swings).map((s) => [s.kind, s.index, s.confirmedAt, s.price]),
    structure: known(d.structure).map((e) => [e.type, e.dir, e.index, e.level, e.legOrigin, e.legExtreme, e.fvgInLeg, e.obId, e.sweepBefore]),
    zones: known(d.zones).map((z) => [z.kind, z.dir, z.top, z.bottom, z.index, z.confirmedAt, life(z.mitigatedAt), life(z.invalidatedAt)]),
    sweeps: known(d.sweeps).map((s) => [s.side, s.index, s.level, s.source]),
    liquidity: d.liquidity.filter((l) => l.fromIndex <= t).map((l) => [l.side, l.source, l.price, l.fromIndex, life(l.toIndex)]),
    trend: Array.from(d.trend.slice(0, t + 1)),
  };
}

describe('smcDetector — відсутність lookahead (інваріантність префікса)', () => {
  for (const [sym, tf] of [['EURUSD', '15M'], ['XAUUSD', '1H'], ['NQ100', '4H']] as [string, Timeframe][]) {
    it(`${sym} ${tf}: detect(prefix) == detect(full) для подій з confirmedAt <= t`, () => {
      const { bars } = getDataset(sym, tf, END, 2500);
      const full = detectSMC(bars, { swingN: 3 });
      for (const t of [400, 1111, 1800, 2400]) {
        const pre = detectSMC(bars.slice(0, t + 1), { swingN: 3 });
        expect(snapshot(pre, t)).toEqual(snapshot(full, t));
      }
    });
  }

  it('Swing підтверджується рівно через N барів праворуч', () => {
    const { bars } = getDataset('EURUSD', '1H', END, 1500);
    for (const N of [2, 3]) {
      const d = detectSMC(bars, { swingN: N });
      expect(d.swings.length).toBeGreaterThan(20);
      for (const s of d.swings) {
        expect(s.confirmedAt).toBe(s.index + N);
        for (let k = 1; k <= N; k++) {
          if (s.kind === 'high') {
            expect(bars[s.index].high).toBeGreaterThan(bars[s.index - k].high);
            expect(bars[s.index].high).toBeGreaterThan(bars[s.index + k].high);
          } else {
            expect(bars[s.index].low).toBeLessThan(bars[s.index - k].low);
            expect(bars[s.index].low).toBeLessThan(bars[s.index + k].low);
          }
        }
      }
    }
  });

  it('BOS/CHoCH/MSS: закриття тіла за рівнем раніше підтвердженого свінгу', () => {
    const { bars } = getDataset('GBPUSD', '15M', END, 3000);
    const d = detectSMC(bars, { swingN: 3 });
    expect(d.structure.length).toBeGreaterThan(30);
    for (const e of d.structure) {
      const sw = d.swings.find((s) => s.index === e.swingIndex && s.kind === (e.dir === 1 ? 'high' : 'low'))!;
      expect(sw.confirmedAt).toBeLessThan(e.index);
      expect(e.dir * (bars[e.index].close - e.level)).toBeGreaterThan(0);
      if (e.type === 'MSS') { expect(e.displacement).toBe(true); expect(e.fvgInLeg).not.toBeNull(); }
    }
  });

  it('FVG: тіні 1-ї та 3-ї свічок не перекриваються', () => {
    const { bars } = getDataset('USDJPY', '1H', END, 2000);
    const d = detectSMC(bars);
    for (const z of d.zones.filter((z) => z.kind === 'FVG')) {
      const c1 = bars[z.index], c3 = bars[z.index + 2];
      expect(z.confirmedAt).toBe(z.index + 2);
      if (z.dir === 1) { expect(z.bottom).toBe(c1.high); expect(z.top).toBe(c3.low); expect(c3.low).toBeGreaterThan(c1.high); }
      else { expect(z.top).toBe(c1.low); expect(z.bottom).toBe(c3.high); expect(c3.high).toBeLessThan(c1.low); }
    }
  });

  it('Sweep: тінь за рівнем і закриття назад', () => {
    const { bars } = getDataset('XAUUSD', '15M', END, 3000);
    const d = detectSMC(bars);
    expect(d.sweeps.length).toBeGreaterThan(10);
    for (const s of d.sweeps) {
      const b = bars[s.index];
      if (s.side === 'BSL') { expect(b.high).toBeGreaterThan(s.level); expect(b.close).toBeLessThan(s.level); }
      else { expect(b.low).toBeLessThan(s.level); expect(b.close).toBeGreaterThan(s.level); }
    }
  });
});

describe('backtest — відсутність lookahead', () => {
  const cases: [string, Timeframe, Partial<StrategyParams>][] = [
    ['EURUSD', '15M', { style: 'Intraday', trigger: 'CHoCH', entry: 'FVG', requireSweep: false, useHtfBias: false, killzones: 'ANY' }],
    ['XAUUSD', '1H', { style: 'Swing', trigger: 'BOS', entry: 'FVG', requireSweep: false, useHtfBias: false, usePremiumDiscount: false, partialAtR: 1, breakevenAtR: 1, trailAtr: 1.5 }],
    ['NQ100', '4H', { style: 'Swing', trigger: 'CHoCH', entry: 'OTE', requireSweep: false, tpMode: 'LIQUIDITY', minRR: 2 }],
  ];
  for (const [sym, tf, over] of cases) {
    it(`${sym} ${tf}: угоди, закриті до t, не змінюються при обрізанні даних після t`, () => {
      const { bars, news } = getDataset(sym, tf, END, 3000);
      const prof = getInstrument(sym);
      const P = { ...defaultParams(over.style!, tf, { newsMode: 'BLOCK', newsWindowMin: 30, riskPct: 1 }), ...over } as StrategyParams;
      const mk = (bs: typeof bars): BacktestContext => {
        const det = detectSMC(bs);
        return { bars: bs, det, idx: indexDetector(det), htfBias: computeHtfBias(bs, tf).bias, profile: prof, news: news.filter((e) => e.impact === 'High'), stepMs: TF_MS[tf], splitIndex: 2100 };
      };
      const fullTrades = runBacktest(mk(bars), P);
      expect(fullTrades.length).toBeGreaterThan(3);
      for (const t of [1200, 2000, 2700]) {
        const pre = runBacktest(mk(bars.slice(0, t + 1)), P);
        const strip = (x: typeof pre) => x.filter((tr) => tr.exitIndex <= t).map((tr) => [tr.dir, tr.entryIndex, tr.exitIndex, tr.r.toFixed(10)]);
        expect(strip(pre)).toEqual(strip(fullTrades));
      }
    });
  }

  it('HTF Bias використовує лише закриті HTF-бари', () => {
    const { bars } = getDataset('EURUSD', '15M', END, 3000);
    const full = computeHtfBias(bars, '15M').bias;
    for (const t of [500, 1500, 2900]) {
      const pre = computeHtfBias(bars.slice(0, t + 1), '15M').bias;
      expect(Array.from(pre)).toEqual(Array.from(full.slice(0, t + 1)));
    }
  });
});
