import { describe, expect, it } from 'vitest';
import { LONG_TERM, longTermHint, longTermVerdict, monthlyR } from '../src/lib/engine/longterm';
import { DAY_MS } from '../src/lib/engine/period';

const END = Date.UTC(2026, 11, 11);
const START_18M = END - 548 * DAY_MS;
/** n угод, рівномірно розкладених на [from, to], з R за функцією */
function spread(n: number, from: number, to: number, r: (i: number) => number, sample: 'IS' | 'OOS' = 'IS') {
  return Array.from({ length: n }, (_, i) => ({ exitTime: from + ((i + 0.5) / n) * (to - from), r: r(i), sample }));
}

describe('longTermVerdict — «прибуткова понад рік»', () => {
  it('стабільно прибуткова стратегія на 18 міс проходить', () => {
    const tr = [
      ...spread(40, START_18M, END - 100 * DAY_MS, (i) => (i % 2 ? 1.5 : -1), 'IS'),
      ...spread(20, END - 100 * DAY_MS, END, (i) => (i % 2 ? 1.5 : -1), 'OOS'),
    ];
    const v = longTermVerdict(tr, { startTime: START_18M, endTime: END });
    expect(v.checks.filter((c) => !c.pass)).toEqual([]);
    expect(v.pass).toBe(true);
    expect(v.last12.sumR).toBeGreaterThan(0);
    expect(v.halves[0]).toBeGreaterThan(0);
    expect(v.halves[1]).toBeGreaterThan(0);
  });

  it('вікно коротше за рік — не проходить, навіть якщо все прибуткове', () => {
    const start = END - 182 * DAY_MS;
    const tr = spread(60, start, END, () => 1, 'OOS');
    const v = longTermVerdict(tr, { startTime: start, endTime: END });
    expect(v.pass).toBe(false);
    expect(v.checks.find((c) => c.key === 'span')!.pass).toBe(false);
    expect(longTermHint(v.spanDays)).toMatch(/менше за рік/);
  });

  it('прибуток лише з одного півріччя — не проходить', () => {
    const tr = [
      ...spread(20, END - 365 * DAY_MS, END - 183 * DAY_MS, () => 2, 'IS'), // старше півріччя: +40R
      ...spread(20, END - 182 * DAY_MS, END, () => -0.5, 'OOS'), // новіше: −10R
    ];
    const v = longTermVerdict(tr, { startTime: START_18M, endTime: END });
    expect(v.last12.sumR).toBeGreaterThan(0);
    expect(v.checks.find((c) => c.key === 'halves')!.pass).toBe(false);
    expect(v.pass).toBe(false);
  });

  it('замало угод за рік — не проходить', () => {
    const tr = spread(LONG_TERM.minTrades - 1, END - 360 * DAY_MS, END, () => 1, 'OOS');
    const v = longTermVerdict(tr, { startTime: START_18M, endTime: END });
    expect(v.checks.find((c) => c.key === 'trades')!.pass).toBe(false);
    expect(v.pass).toBe(false);
  });

  it('збиткова на OOS — не проходить; явна OOS-статистика має пріоритет над полем sample', () => {
    const tr = spread(60, START_18M, END, (i) => (i % 2 ? 1.5 : -1));
    expect(longTermVerdict(tr, { startTime: START_18M, endTime: END }, { trades: 15, expectancyR: -0.1 }).pass).toBe(false);
    expect(longTermVerdict(tr, { startTime: START_18M, endTime: END }, { trades: 15, expectancyR: 0.2 }).pass).toBe(true);
  });

  it('стара частина вікна збиткова сильніше, ніж прибуток за рік — не проходить', () => {
    const tr = [
      ...spread(20, START_18M, END - 400 * DAY_MS, () => -3, 'IS'),
      ...spread(40, END - 360 * DAY_MS, END, (i) => (i % 2 ? 1.5 : -1), 'OOS'),
    ];
    const v = longTermVerdict(tr, { startTime: START_18M, endTime: END });
    expect(v.checks.find((c) => c.key === 'r12')!.pass).toBe(true);
    expect(v.checks.find((c) => c.key === 'total')!.pass).toBe(false);
    expect(v.pass).toBe(false);
  });
});

describe('monthlyR', () => {
  it('групує net R за роком і місяцем закриття (UTC)', () => {
    const rows = monthlyR([
      { exitTime: Date.UTC(2025, 0, 5), r: 1 },
      { exitTime: Date.UTC(2025, 0, 20), r: -0.5 },
      { exitTime: Date.UTC(2026, 11, 1), r: 2 },
    ]);
    expect(rows.map((r) => r.year)).toEqual([2025, 2026]);
    expect(rows[0].months[0]).toBeCloseTo(0.5);
    expect(rows[0].months[1]).toBeNull();
    expect(rows[1].months[11]).toBe(2);
    expect(rows[1].total).toBe(2);
  });
});
