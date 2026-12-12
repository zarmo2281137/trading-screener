import type { Session } from './types';

/**
 * Час Нью-Йорка без Intl (швидко, у воркері).
 * US DST: з 2-ї неділі березня 02:00 локально (07:00 UTC) до 1-ї неділі листопада 02:00 локально (06:00 UTC).
 */
const dstCache = new Map<number, [number, number]>();
function dstBounds(year: number): [number, number] {
  let b = dstCache.get(year);
  if (b) return b;
  const mar1 = new Date(Date.UTC(year, 2, 1));
  const firstSunMar = 1 + ((7 - mar1.getUTCDay()) % 7);
  const start = Date.UTC(year, 2, firstSunMar + 7, 7);
  const nov1 = new Date(Date.UTC(year, 10, 1));
  const firstSunNov = 1 + ((7 - nov1.getUTCDay()) % 7);
  const end = Date.UTC(year, 10, firstSunNov, 6);
  b = [start, end];
  dstCache.set(year, b);
  return b;
}

export function nyOffsetHours(ts: number): number {
  const y = new Date(ts).getUTCFullYear();
  const [s, e] = dstBounds(y);
  return ts >= s && ts < e ? -4 : -5;
}

/** NY-локальний час як "фальшивий UTC" (для getUTCHours тощо) */
export function toNY(ts: number): number {
  return ts + nyOffsetHours(ts) * 3_600_000;
}

/** Хвилини від півночі за NY */
export function nyMinutes(ts: number): number {
  const d = new Date(toNY(ts));
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/**
 * Killzones (NY time, ICT):
 *  ASIA    20:00–00:00
 *  LONDON  02:00–05:00 (London Open Killzone)
 *  NY_AM   07:00–10:00 (New York AM Killzone)
 *  NY_PM   13:30–16:00 (New York PM Killzone)
 */
export const KILLZONES: Record<Session, [number, number]> = {
  ASIA: [20 * 60, 24 * 60],
  LONDON: [2 * 60, 5 * 60],
  NY_AM: [7 * 60, 10 * 60],
  NY_PM: [13 * 60 + 30, 16 * 60],
};

export const SESSION_LABEL: Record<Session, string> = {
  ASIA: 'Asian Session',
  LONDON: 'London Open KZ',
  NY_AM: 'New York AM KZ',
  NY_PM: 'New York PM KZ',
};

/** Сесія за часом відкриття бару (для внутрішньоденних ТФ) */
export function sessionOf(ts: number): Session | null {
  const m = nyMinutes(ts);
  for (const s of Object.keys(KILLZONES) as Session[]) {
    const [a, b] = KILLZONES[s];
    if (m >= a && m < b) return s;
  }
  return null;
}

/**
 * Торговий день починається о 17:00 NY. Повертає ключ дня (кількість діб від епохи у "зсунутому" часі).
 * Сб/Нд-бари (якщо є в CSV) прив'язуються до понеділка.
 */
export function tradingDayKey(ts: number): number {
  const shifted = toNY(ts) + 7 * 3_600_000; // 17:00 NY → 00:00
  return Math.floor(shifted / 86_400_000);
}

/** Тиждень починається в неділю 17:00 NY */
export function tradingWeekKey(ts: number): number {
  const day = tradingDayKey(ts);
  // 1970-01-01 (day 0) — четвер. Зсуваємо так, щоб тиждень починався з понеділка торгового дня
  return Math.floor((day + 3) / 7);
}

/** Чи перетинає інтервал (a, b] момент rollover 17:00 NY; повертає кількість ночей з урахуванням середи ×3 */
export function rolloverNights(a: number, b: number): number {
  if (b <= a) return 0;
  let nights = 0;
  const da = tradingDayKey(a);
  const db = tradingDayKey(b);
  for (let d = da + 1; d <= db; d++) {
    // день d стартує о rollover; weekday торгового дня, що закривається (d-1)
    const weekday = ((d - 1 + 4) % 7 + 7) % 7; // 0=Нд..6=Сб для дня d-1
    if (weekday === 0 || weekday === 6) continue; // вихідні бари не нараховуються окремо
    nights += weekday === 3 ? 3 : 1; // ролловер середи покриває вихідні
  }
  return nights;
}

export function weekdayUTC(ts: number): number {
  return new Date(ts).getUTCDay();
}

export function fmtDateTime(ts: number): string {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

export function fmtDuration(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${m}хв`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}год ${m % 60 ? (m % 60) + 'хв' : ''}`.trim();
  const d = Math.floor(h / 24);
  return `${d}д ${h % 24}год`;
}
