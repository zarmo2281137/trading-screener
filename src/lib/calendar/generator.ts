import type { Impact, NewsEvent } from '../types';
import { Rng } from '../rng';
import { nyOffsetHours } from '../time';

/**
 * Синтетичний економічний календар (детермінований).
 * Час подій задається в NY-локальному часі й конвертується в UTC з урахуванням DST.
 * Для реальної роботи: замініть на імпорт JSON/CSV (див. parseCalendarJson).
 */
interface Spec {
  currency: string;
  title: string;
  impact: Impact;
  unit: string;
  base: number;
  noise: number;
  /** повертає дні місяця (або null) для року/місяця */
  days: (y: number, m: number) => number[];
  hour: number;
  minute: number;
  decimals: number;
}

const DAY = 86_400_000;

function nthWeekday(y: number, m: number, weekday: number, n: number): number {
  const first = new Date(Date.UTC(y, m, 1)).getUTCDay();
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
}
function allWeekdays(y: number, m: number, weekday: number): number[] {
  const res: number[] = [];
  const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  for (let d = nthWeekday(y, m, weekday, 1); d <= dim; d += 7) res.push(d);
  return res;
}
function businessDayNear(y: number, m: number, day: number): number {
  const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  let d = Math.min(day, dim);
  let wd = new Date(Date.UTC(y, m, d)).getUTCDay();
  while (wd === 0 || wd === 6) {
    d = d < dim ? d + 1 : d - 1;
    wd = new Date(Date.UTC(y, m, d)).getUTCDay();
  }
  return d;
}
const FOMC_MONTHS = [0, 2, 4, 5, 6, 8, 10, 11];
const ECB_MONTHS = [0, 2, 3, 5, 6, 8, 9, 11];
const BOE_MONTHS = [1, 2, 4, 5, 7, 8, 10, 11];
const BOJ_MONTHS = [0, 2, 3, 5, 6, 8, 9, 11];

const SPECS: Spec[] = [
  { currency: 'USD', title: 'Non-Farm Payrolls', impact: 'High', unit: 'K', base: 180, noise: 70, days: (y, m) => [nthWeekday(y, m, 5, 1)], hour: 8, minute: 30, decimals: 0 },
  { currency: 'USD', title: 'Unemployment Rate', impact: 'High', unit: '%', base: 4.1, noise: 0.15, days: (y, m) => [nthWeekday(y, m, 5, 1)], hour: 8, minute: 30, decimals: 1 },
  { currency: 'USD', title: 'CPI m/m', impact: 'High', unit: '%', base: 0.25, noise: 0.15, days: (y, m) => [businessDayNear(y, m, 12)], hour: 8, minute: 30, decimals: 1 },
  { currency: 'USD', title: 'FOMC Rate Decision', impact: 'High', unit: '%', base: 4.25, noise: 0.0, days: (y, m) => (FOMC_MONTHS.includes(m) ? [nthWeekday(y, m, 3, 3)] : []), hour: 14, minute: 0, decimals: 2 },
  { currency: 'USD', title: 'Retail Sales m/m', impact: 'Medium', unit: '%', base: 0.3, noise: 0.5, days: (y, m) => [businessDayNear(y, m, 15)], hour: 8, minute: 30, decimals: 1 },
  { currency: 'USD', title: 'ISM Manufacturing PMI', impact: 'Medium', unit: '', base: 49.5, noise: 1.5, days: (y, m) => [businessDayNear(y, m, 1)], hour: 10, minute: 0, decimals: 1 },
  { currency: 'USD', title: 'Advance GDP q/q', impact: 'Medium', unit: '%', base: 2.2, noise: 0.8, days: (y, m) => ([0, 3, 6, 9].includes(m) ? [businessDayNear(y, m, 28)] : []), hour: 8, minute: 30, decimals: 1 },
  { currency: 'USD', title: 'Unemployment Claims', impact: 'Low', unit: 'K', base: 225, noise: 15, days: (y, m) => allWeekdays(y, m, 4), hour: 8, minute: 30, decimals: 0 },
  { currency: 'EUR', title: 'ECB Main Refinancing Rate', impact: 'High', unit: '%', base: 2.15, noise: 0, days: (y, m) => (ECB_MONTHS.includes(m) ? [nthWeekday(y, m, 4, 2)] : []), hour: 8, minute: 15, decimals: 2 },
  { currency: 'EUR', title: 'CPI Flash Estimate y/y', impact: 'Medium', unit: '%', base: 2.2, noise: 0.3, days: (y, m) => [businessDayNear(y, m, 2)], hour: 5, minute: 0, decimals: 1 },
  { currency: 'EUR', title: 'HCOB Manufacturing PMI', impact: 'Medium', unit: '', base: 46, noise: 1.5, days: (y, m) => [businessDayNear(y, m, 23)], hour: 4, minute: 0, decimals: 1 },
  { currency: 'EUR', title: 'German ZEW Sentiment', impact: 'Low', unit: '', base: 10, noise: 8, days: (y, m) => [nthWeekday(y, m, 2, 3)], hour: 5, minute: 0, decimals: 1 },
  { currency: 'GBP', title: 'BoE Official Bank Rate', impact: 'High', unit: '%', base: 4.0, noise: 0, days: (y, m) => (BOE_MONTHS.includes(m) ? [nthWeekday(y, m, 4, 1)] : []), hour: 7, minute: 0, decimals: 2 },
  { currency: 'GBP', title: 'CPI y/y', impact: 'High', unit: '%', base: 2.8, noise: 0.3, days: (y, m) => [businessDayNear(y, m, 17)], hour: 2, minute: 0, decimals: 1 },
  { currency: 'GBP', title: 'Services PMI', impact: 'Medium', unit: '', base: 51, noise: 1.2, days: (y, m) => [businessDayNear(y, m, 4)], hour: 4, minute: 30, decimals: 1 },
  { currency: 'JPY', title: 'BoJ Policy Rate', impact: 'High', unit: '%', base: 0.5, noise: 0, days: (y, m) => (BOJ_MONTHS.includes(m) ? [businessDayNear(y, m, 20)] : []), hour: 23, minute: 0, decimals: 2 },
  { currency: 'JPY', title: 'Tokyo Core CPI y/y', impact: 'Low', unit: '%', base: 2.1, noise: 0.3, days: (y, m) => [businessDayNear(y, m, 26)], hour: 19, minute: 30, decimals: 1 },
  { currency: 'JPY', title: 'Tankan Manufacturing Index', impact: 'Medium', unit: '', base: 12, noise: 3, days: (y, m) => ([0, 3, 6, 9].includes(m) ? [businessDayNear(y, m, 1)] : []), hour: 19, minute: 50, decimals: 0 },
];

function nyLocalToUtc(y: number, m: number, d: number, h: number, mi: number): number {
  const naive = Date.UTC(y, m, d, h, mi);
  return naive - nyOffsetHours(naive + 5 * 3_600_000) * 3_600_000;
}

const round = (v: number, dec: number) => Math.round(v * 10 ** dec) / 10 ** dec;

/** Генерує події в [from, to]; події з часом > now мають actual = null. */
export function generateCalendar(from: number, to: number, now: number, seed = 'calendar-v1'): NewsEvent[] {
  const out: NewsEvent[] = [];
  const start = new Date(from - 31 * DAY);
  const end = new Date(to + 31 * DAY);
  for (let y = start.getUTCFullYear(); y <= end.getUTCFullYear(); y++) {
    for (let m = 0; m < 12; m++) {
      const monthStart = Date.UTC(y, m, 1);
      if (monthStart > to + 31 * DAY || Date.UTC(y, m + 1, 1) < from - 31 * DAY) continue;
      for (const s of SPECS) {
        for (const d of s.days(y, m)) {
          const t = nyLocalToUtc(y, m, d, s.hour, s.minute);
          if (t < from || t > to) continue;
          const r = new Rng(`${seed}|${s.currency}|${s.title}|${y}-${m}-${d}`);
          const prev = round(s.base + s.noise * r.normal(), s.decimals);
          const fc = round(s.base + s.noise * 0.5 * r.normal(), s.decimals);
          const act = round(fc + s.noise * 0.8 * r.normal(), s.decimals);
          out.push({
            id: `${s.currency}-${s.title}-${t}`,
            time: t,
            currency: s.currency,
            title: s.title,
            impact: s.impact,
            unit: s.unit,
            previous: prev,
            forecast: s.noise === 0 ? prev : fc,
            actual: t <= now ? (s.noise === 0 ? (r.next() < 0.25 ? round(prev + (r.next() < 0.5 ? 0.25 : -0.25), 2) : prev) : act) : null,
          });
        }
      }
    }
  }
  out.sort((a, b) => a.time - b.time);
  return out;
}

/** Імпорт календаря з JSON (масив об'єктів NewsEvent-подібних) */
export function parseCalendarJson(text: string): NewsEvent[] {
  const raw = JSON.parse(text) as Partial<NewsEvent & { date: string }>[];
  return raw
    .map((e, i) => ({
      id: e.id ?? `imp-${i}`,
      time: typeof e.time === 'number' ? e.time : Date.parse(String(e.date ?? e.time)),
      currency: String(e.currency ?? 'USD').toUpperCase(),
      title: String(e.title ?? 'Event'),
      impact: (e.impact ?? 'Low') as Impact,
      actual: e.actual ?? null,
      forecast: e.forecast ?? null,
      previous: e.previous ?? null,
      unit: e.unit ?? '',
    }))
    .filter((e) => Number.isFinite(e.time))
    .sort((a, b) => a.time - b.time);
}

export function eventsForInstrument(events: NewsEvent[], currencies: string[]): NewsEvent[] {
  return events.filter((e) => currencies.includes(e.currency));
}

export function nextHighImpact(events: NewsEvent[], now: number, currencies?: string[]): NewsEvent | null {
  for (const e of events) {
    if (e.time > now && e.impact === 'High' && (!currencies || currencies.includes(e.currency))) return e;
  }
  return null;
}
