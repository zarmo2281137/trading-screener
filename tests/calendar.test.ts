import { describe, expect, it } from 'vitest';
import { nextHighImpact, parseCalendarJson } from '@/lib/calendar/calendar';

describe('імпорт календаря (JSON)', () => {
  const json = JSON.stringify([
    { time: '2026-12-05T13:30:00Z', currency: 'usd', title: 'Non-Farm Payrolls', impact: 'High', actual: 227, forecast: 200, previous: 150, unit: 'K' },
    { date: '2026-12-02T09:00:00Z', currency: 'EUR', title: 'CPI', impact: 'Medium' },
    { time: 'не дата', currency: 'GBP', title: 'bad', impact: 'Low' },
  ]);
  it('парсить ISO-рядки, нормалізує валюту, сортує, відкидає некоректні', () => {
    const ev = parseCalendarJson(json);
    expect(ev.map((e) => e.title)).toEqual(['CPI', 'Non-Farm Payrolls']);
    expect(ev[1].currency).toBe('USD');
    expect(ev[1].time).toBe(Date.UTC(2026, 11, 5, 13, 30));
    expect(ev[0].actual).toBeNull();
  });
  it('nextHighImpact знаходить найближчу High-подію для валюти', () => {
    const ev = parseCalendarJson(json);
    expect(nextHighImpact(ev, Date.UTC(2026, 11, 1), ['USD'])?.title).toBe('Non-Farm Payrolls');
    expect(nextHighImpact(ev, Date.UTC(2026, 11, 1), ['EUR'])).toBeNull();
    expect(nextHighImpact([], Date.now())).toBeNull();
  });
});
