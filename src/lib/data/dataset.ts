import type { Bar, NewsEvent, Timeframe } from '../types';
import { DEFAULT_BARS, TF_MS, getInstrument } from '../instruments';
import { buildTimeline, generateBars } from './generator';
import { generateCalendar } from '../calendar/generator';

/**
 * ТІЛЬКИ ДЛЯ ТЕСТІВ: детермінований набір синтетичних даних. Застосунок його не використовує (реальні дані — realData.ts).
 * Єдина точка отримання тестових даних.
 * endTime фіксується до початку поточної години, щоб дані були стабільними протягом сесії.
 */
export function defaultEndTime(now = Date.now()): number {
  return Math.floor(now / 3_600_000) * 3_600_000;
}

export function getCalendar(from: number, to: number, now = Date.now()): NewsEvent[] {
  return generateCalendar(from, to, now);
}

export function getDataset(symbol: string, tf: Timeframe, endTime = defaultEndTime(), count = DEFAULT_BARS[tf]): { bars: Bar[]; news: NewsEvent[] } {
  const timeline = buildTimeline(tf, count, endTime);
  const from = timeline[0];
  const news = generateCalendar(from, endTime + 21 * 86_400_000, endTime);
  const bars = generateBars(getInstrument(symbol), tf, { count, endTime, news });
  return { bars, news };
}

export function stepOf(tf: Timeframe): number {
  return TF_MS[tf];
}
