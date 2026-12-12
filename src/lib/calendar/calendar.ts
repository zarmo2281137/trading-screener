import type { Impact, NewsEvent } from '../types';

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
