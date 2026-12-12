/**
 * Статистика угод за останні N днів (вінрейт за період).
 * Угода належить періоду, якщо її ЗАКРИТО (exitTime) у проміжку (endTime − days, endTime].
 * Win = net R > 0 — так само, як у computeMetrics.
 * Це лише звітність по вже порахованих угодах: на вибір параметрів не впливає.
 */
export interface PeriodTrade { exitTime: number; r: number }
export interface PeriodStats { days: number | null; trades: number; wins: number; winRate: number; sumR: number; expectancyR: number }

export const DAY_MS = 86_400_000;

/** Кінець періоду: кінець вікна, але не раніше за останній вихід (TIME/EOD-виходи мають час закриття бару = кінець вікна + крок) */
export function periodEnd(windowEnd: number, trades: PeriodTrade[]): number {
  let e = windowEnd;
  for (const t of trades) if (t.exitTime > e) e = t.exitTime;
  return e;
}

export function periodStats(trades: PeriodTrade[], endTime: number, days: number | null): PeriodStats {
  const from = days === null ? -Infinity : endTime - days * DAY_MS;
  let n = 0, wins = 0, sumR = 0;
  for (const t of trades) {
    if (t.exitTime <= from || t.exitTime > endTime) continue;
    n++;
    sumR += t.r;
    if (t.r > 0) wins++;
  }
  return { days, trades: n, wins, winRate: n ? wins / n : 0, sumR, expectancyR: n ? sumR / n : 0 };
}

/** Варіанти періоду для вінрейту: днів (null — увесь період бектесту) */
export const WR_PERIODS: { days: number | null; label: string }[] = [
  { days: 7, label: '1 тиждень' },
  { days: 30, label: '1 міс' },
  { days: 91, label: '3 міс' },
  { days: 182, label: '6 міс' },
  { days: null, label: 'увесь період' },
];
