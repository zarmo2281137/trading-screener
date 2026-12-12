import type { Bar, Timeframe } from '../types';
import { TF_MS } from '../instruments';

/**
 * Імпорт CSV: `Date/Time, Open, High, Low, Close, Volume`.
 * Підтримує: роздільники , ; \t; окремі колонки Date і Time;
 * формати 2024-01-02 13:00[:00], 2024.01.02 13:00, 02/01/2024 13:00 (DD/MM), ISO, Unix s/ms.
 * Час трактується як UTC.
 */
export interface CsvParseResult {
  bars: Bar[];
  detectedTf: Timeframe | null;
  warnings: string[];
}

function parseTime(s: string): number {
  const t = s.trim().replace(/"/g, '');
  if (/^\d{10}$/.test(t)) return Number(t) * 1000;
  if (/^\d{13}$/.test(t)) return Number(t);
  let m = t.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  m = t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0));
  const p = Date.parse(t.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(t) ? t : t + 'Z');
  return p;
}

export function detectTimeframe(bars: Bar[]): Timeframe | null {
  if (bars.length < 3) return null;
  const diffs: number[] = [];
  for (let i = 1; i < Math.min(bars.length, 500); i++) diffs.push(bars[i].time - bars[i - 1].time);
  diffs.sort((a, b) => a - b);
  const med = diffs[Math.floor(diffs.length / 2)];
  let best: Timeframe | null = null, err = Infinity;
  for (const tf of Object.keys(TF_MS) as Timeframe[]) {
    const e = Math.abs(Math.log(med / TF_MS[tf]));
    if (e < err) { err = e; best = tf; }
  }
  return err < 0.3 ? best : null;
}

export function parseCsv(text: string): CsvParseResult {
  const warnings: string[] = [];
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length);
  if (!lines.length) return { bars: [], detectedTf: null, warnings: ['Порожній файл'] };
  const delim = [',', ';', '\t'].map((d) => [d, lines[0].split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  let header = lines[0].split(delim).map((h) => h.trim().toLowerCase().replace(/[<>"]/g, ''));
  let start = 1;
  if (!header.some((h) => /open|close|high|low/.test(h))) {
    header = header.length >= 6 && header.length !== 7
      ? ['datetime', 'open', 'high', 'low', 'close', 'volume']
      : ['date', 'time', 'open', 'high', 'low', 'close', 'volume'];
    start = 0;
  }
  const col = (re: RegExp) => header.findIndex((h) => re.test(h));
  const iDate = col(/^(date|datetime|date\/time|timestamp|time_?stamp|gmt time|local time)$/);
  const iTime = col(/^time$/);
  const iO = col(/^o(pen)?$/), iH = col(/^h(igh)?$/), iL = col(/^l(ow)?$/), iC = col(/^c(lose)?$/);
  const iV = col(/^(v|vol|volume|tickvol|tick_volume)$/);
  const dIdx = iDate >= 0 ? iDate : 0;
  if ([iO, iH, iL, iC].some((x) => x < 0)) {
    return { bars: [], detectedTf: null, warnings: ['Не знайдено колонки Open/High/Low/Close'] };
  }
  const bars: Bar[] = [];
  let bad = 0;
  for (let k = start; k < lines.length; k++) {
    const c = lines[k].split(delim);
    const ts = parseTime(iTime >= 0 && iTime !== dIdx ? `${c[dIdx]} ${c[iTime]}` : c[dIdx]);
    const o = parseFloat(c[iO]), h = parseFloat(c[iH]), l = parseFloat(c[iL]), cl = parseFloat(c[iC]);
    const v = iV >= 0 ? parseFloat(c[iV]) : 0;
    if (!Number.isFinite(ts) || ![o, h, l, cl].every(Number.isFinite)) { bad++; continue; }
    bars.push({ time: ts, open: o, high: Math.max(h, o, cl), low: Math.min(l, o, cl), close: cl, volume: Number.isFinite(v) ? v : 0 });
  }
  if (bad) warnings.push(`Пропущено некоректних рядків: ${bad}`);
  bars.sort((a, b) => a.time - b.time);
  const dedup: Bar[] = [];
  for (const b of bars) if (!dedup.length || dedup[dedup.length - 1].time !== b.time) dedup.push(b);
  if (dedup.length !== bars.length) warnings.push(`Видалено дублікатів: ${bars.length - dedup.length}`);
  return { bars: dedup, detectedTf: detectTimeframe(dedup), warnings };
}

export function barsToCsv(bars: Bar[]): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const rows = bars.map((b) => {
    const d = new Date(b.time);
    return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())},${b.open},${b.high},${b.low},${b.close},${b.volume}`;
  });
  return ['Date/Time,Open,High,Low,Close,Volume', ...rows].join('\n');
}
