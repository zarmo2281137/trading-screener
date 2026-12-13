import { DAY_MS, periodEnd, PeriodStats, periodStats } from './period';

/**
 * Фільтр «прибуткова понад рік» (довгострокова стабільність).
 *
 * Це ЛИШЕ звітний фільтр над уже порахованими угодами: на пошук і модуляцію не впливає,
 * параметри за ним не підбираються (OOS не використовується для оптимізації — лише як ворота «пройшла / ні»).
 * Усі R — net, тобто після спреду, комісії, проковзування і свопів.
 *
 * Стратегія проходить, якщо ВСІ умови виконані:
 *  1. Історія бектесту охоплює ≥ 12 міс (вікно ≥ 355 днів — допуск на вихідні/свята на краях).
 *     Розриви в даних > 4 дн. (склеєна історія з дірками) з цього вікна віднімаються; крім того, самі останні 12 міс
 *     мають бути покриті даними (розриви в них ≤ 10 дн.), інакше «прибуток за рік» насправді рахувався б за коротший період.
 *  2. Сума R за останні 12 міс > 0.
 *  3. Обидва півріччя останніх 12 міс прибуткові (> 0R) — прибуток не з одного вдалого відрізка.
 *  4. За останні 12 міс ≥ 20 угод — інакше «прибутковість» статистично нічого не означає.
 *  5. Сума R за все вікно > 0 (якщо вікно довше за рік — не збиткова й на довшій історії).
 *  6. Out-of-Sample: ≥ 8 угод і Expectancy > 0.
 */
export interface LongTermCriteria {
  minSpanDays: number;
  lookbackDays: number;
  minTrades: number;
  minOosTrades: number;
}
export const LONG_TERM: LongTermCriteria = { minSpanDays: 355, lookbackDays: 365, minTrades: 20, minOosTrades: 8 };

export interface LtTrade { exitTime: number; r: number; sample?: 'IS' | 'OOS' }
export interface LongTermCheck { key: 'span' | 'r12' | 'halves' | 'trades' | 'total' | 'oos'; label: string; pass: boolean; value: string }
export interface LongTermVerdict {
  pass: boolean;
  spanDays: number;
  last12: PeriodStats;
  /** R за перше (старше) і друге (новіше) півріччя останніх 12 міс */
  halves: [number, number];
  totalR: number;
  oosTrades: number;
  oosE: number;
  checks: LongTermCheck[];
}

const sg = (v: number, d = 1) => `${v >= 0 ? '+' : ''}${v.toFixed(d)}R`;

/**
 * @param window межі вікна бектесту (startTime — перший бар вікна, endTime — останній бар)
 * @param oos якщо в угодах немає поля sample — передайте OOS-статистику явно
 */
export function longTermVerdict(
  trades: LtTrade[],
  window: { startTime: number; endTime: number; gapDays?: number; gaps?: { from: number; to: number }[] },
  oos?: { trades: number; expectancyR: number },
  c: LongTermCriteria = LONG_TERM,
): LongTermVerdict {
  const end = periodEnd(window.endTime, trades);
  const gapDays = window.gapDays ?? 0;
  const spanDays = (window.endTime - window.startTime) / DAY_MS - gapDays;
  const last12 = periodStats(trades, end, c.lookbackDays);
  const half = (c.lookbackDays / 2) * DAY_MS;
  let h1 = 0, h2 = 0, total = 0;
  const from = end - c.lookbackDays * DAY_MS;
  for (const t of trades) {
    total += t.r;
    if (t.exitTime <= from || t.exitTime > end) continue;
    if (t.exitTime <= end - half) h1 += t.r; else h2 += t.r;
  }
  let oosN = oos?.trades ?? 0, oosE = oos?.expectancyR ?? 0;
  if (!oos) {
    const o = trades.filter((t) => t.sample === 'OOS');
    oosN = o.length;
    oosE = oosN ? o.reduce((s, t) => s + t.r, 0) / oosN : 0;
  }
  // дні без даних усередині останніх lookbackDays (перетин розривів з [end − lookback, end])
  const lbFrom = end - c.lookbackDays * DAY_MS;
  const gap12 = (window.gaps ?? []).reduce((s, g) => s + Math.max(0, Math.min(g.to, end) - Math.max(g.from, lbFrom)), 0) / DAY_MS;
  const spanOk = spanDays >= c.minSpanDays && c.lookbackDays - gap12 >= c.minSpanDays;
  const checks: LongTermCheck[] = [
    { key: 'span', label: 'Історія бектесту ≥ 12 міс', pass: spanOk, value: `${Math.round(spanDays)} дн.${gapDays >= 1 ? ` (без ${Math.round(gapDays)} дн. розривів${gap12 >= 1 ? `, з них ${Math.round(gap12)} в останніх 12 міс` : ''})` : ''}` },
    { key: 'r12', label: 'Прибуток за останні 12 міс > 0', pass: spanOk && last12.sumR > 0, value: sg(last12.sumR) },
    { key: 'halves', label: 'Обидва півріччя прибуткові', pass: spanOk && h1 > 0 && h2 > 0, value: `${sg(h1)} / ${sg(h2)}` },
    { key: 'trades', label: `Угод за 12 міс ≥ ${c.minTrades}`, pass: last12.trades >= c.minTrades, value: String(last12.trades) },
    { key: 'total', label: 'Прибуток за все вікно > 0', pass: total > 0, value: sg(total) },
    { key: 'oos', label: `OOS: ≥ ${c.minOosTrades} угод і Expectancy > 0`, pass: oosN >= c.minOosTrades && oosE > 0, value: `${oosN} уг., ${oosE >= 0 ? '+' : ''}${oosE.toFixed(2)}R` },
  ];
  return { pass: checks.every((x) => x.pass), spanDays, last12, halves: [h1, h2], totalR: total, oosTrades: oosN, oosE, checks };
}

/** Чому список може бути порожнім — підказка для UI за довжиною вікна */
export function longTermHint(spanDays: number | null): string {
  if (spanDays !== null && spanDays < LONG_TERM.minSpanDays)
    return `Вікно бектесту лише ${Math.round(spanDays)} дн. — менше за рік, тож жодна стратегія не може підтвердити прибутковість понад 12 міс. Оберіть 18–24 міс або всю історію (5M/15M у Yahoo мають лише ~60 днів — імпортуйте роки історії кнопкою «Історія 5M/15M»).`;
  return 'Жодна стратегія не була стабільно прибутковою понад рік після витрат. На доступних даних це очікуваний і чесний результат: порожній список краще, ніж підігнана під минуле стратегія.';
}

/** R по місяцях (UTC) за часом закриття — для теплової карти «рік × місяць» */
export function monthlyR(trades: LtTrade[]): { year: number; months: (number | null)[]; total: number }[] {
  const m = new Map<number, (number | null)[]>();
  for (const t of trades) {
    const d = new Date(t.exitTime);
    const y = d.getUTCFullYear();
    if (!m.has(y)) m.set(y, Array(12).fill(null));
    const row = m.get(y)!;
    row[d.getUTCMonth()] = (row[d.getUTCMonth()] ?? 0) + t.r;
  }
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([year, months]) => ({ year, months, total: months.reduce<number>((s, v) => s + (v ?? 0), 0) }));
}
