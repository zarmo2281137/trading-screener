import { describe, expect, it } from 'vitest';
import { compositeScore, computeMetrics, rankStrategies, smallSamplePenalty } from '@/lib/engine/metrics';
import { rolloverNights } from '@/lib/time';
import type { StrategyResult, Trade } from '@/lib/types';

const mk = (r: number, i: number): Trade => ({
  id: i, dir: 1, signalIndex: i, signalTime: i, entryIndex: i, entryTime: i * 1000, entry: 1, sl: 0.9, tp: 1.2, partialPrice: null,
  exits: [], exitIndex: i + 1, exitTime: i * 1000 + 500, grossR: r, costR: 0, swapR: 0, r, nights: 0, holdBars: 1, holdMs: 500,
  trigger: { type: 'MSS', eventId: 0, zoneId: null, zoneKind: 'FVG', sweepId: null }, sample: 'IS',
});

describe('metrics — формули глосарію', () => {
  const rs = [2, -1, 3, -1, -1, 0.5, -0.02];
  const m = computeMetrics(rs.map(mk), 1);
  it('Win Rate / AvgWin / AvgLoss', () => {
    expect(m.wins).toBe(3);
    expect(m.losses).toBe(4);
    expect(m.winRate).toBeCloseTo(3 / 7);
    expect(m.avgWinR).toBeCloseTo(5.5 / 3);
    expect(m.avgLossR).toBeCloseTo(3.02 / 4);
  });
  it('Expectancy = WR·AvgWin − LR·AvgLoss = середнє R', () => {
    expect(m.expectancyR).toBeCloseTo((3 / 7) * (5.5 / 3) - (4 / 7) * (3.02 / 4));
    expect(m.expectancyR).toBeCloseTo(rs.reduce((a, b) => a + b, 0) / rs.length);
  });
  it('Profit Factor = Gross Profit / |Gross Loss|', () => {
    expect(m.profitFactor).toBeCloseTo(5.5 / 3.02);
    expect(computeMetrics([mk(1, 1)], 1).profitFactor).toBe(Infinity);
  });
  it('Max Drawdown на компаундованій кривій', () => {
    // 100 → 102 → 100.98 → 104.0094 → 102.969 → 101.939 → 102.449 → 102.429
    const peak = 100 * 1.02 * 0.99 * 1.03;
    const trough = peak * 0.99 * 0.99;
    expect(m.maxDrawdownPct).toBeCloseTo(((peak - trough) / peak) * 100, 6);
  });
  it('Штраф малої вибірки', () => {
    expect(smallSamplePenalty(20)).toBeCloseTo(0.5);
    expect(smallSamplePenalty(180)).toBeCloseTo(0.9);
  });
  it('Composite монотонний за expectancy', () => {
    const a = computeMetrics(Array.from({ length: 60 }, (_, i) => mk(i % 2 ? 2 : -1, i)), 1);
    const b = computeMetrics(Array.from({ length: 60 }, (_, i) => mk(i % 2 ? 1.5 : -1, i)), 1);
    expect(compositeScore(a, 0.5)).toBeGreaterThan(compositeScore(b, 0.5));
  });
});

describe('rankStrategies — найкращі зверху', () => {
  const fake = (id: string, score: number, e: number, dd: number): StrategyResult => ({
    id, name: id, symbol: 'X', timeframe: '1H', params: {} as never, baseParams: {} as never,
    metrics: { ...computeMetrics([mk(e, 1)], 1), expectancyR: e, maxDrawdownPct: dd, netProfitPct: e * 10, winRate: 0.5, profitFactor: 1 + e },
    isMetrics: {} as never, oosMetrics: {} as never, compositeScore: score, oosConsistency: 0, smallSamplePenalty: 1, modulationLog: [], trades: [],
  });
  const list = [fake('a', 40, 0.2, 10), fake('b', 70, 0.1, 5), fake('c', 55, 0.4, 20)];
  it('composite за спаданням, rank 1..n', () => {
    const r = rankStrategies(list);
    expect(r.map((s) => s.id)).toEqual(['b', 'c', 'a']);
    expect(r.map((s) => s.rank)).toEqual([1, 2, 3]);
  });
  it('Lowest Max DD — найменша просадка зверху', () => {
    expect(rankStrategies(list, 'lowestMaxDD').map((s) => s.id)).toEqual(['b', 'a', 'c']);
  });
  it('Expectancy', () => {
    expect(rankStrategies(list, 'expectancyR').map((s) => s.id)).toEqual(['c', 'a', 'b']);
  });
});

describe('свопи — rollover 17:00 NY, середа ×3', () => {
  it('пн 12:00 UTC → вт 12:00 UTC = 1 ніч', () => {
    expect(rolloverNights(Date.UTC(2026, 10, 16, 12), Date.UTC(2026, 10, 17, 12))).toBe(1);
  });
  it('ср 12:00 UTC → чт 12:00 UTC = 3 ночі (потрійний своп)', () => {
    expect(rolloverNights(Date.UTC(2026, 10, 18, 12), Date.UTC(2026, 10, 19, 12))).toBe(3);
  });
  it('пт 12:00 UTC → пн 12:00 UTC = 1 ніч', () => {
    expect(rolloverNights(Date.UTC(2026, 10, 20, 12), Date.UTC(2026, 10, 23, 12))).toBe(1);
  });
  it('пн → пн (тиждень) = 7 ночей', () => {
    expect(rolloverNights(Date.UTC(2026, 10, 16, 12), Date.UTC(2026, 10, 23, 12))).toBe(7);
  });
});
