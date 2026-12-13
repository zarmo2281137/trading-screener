import { describe, expect, it } from 'vitest';
import type { Bar } from '../src/lib/types';
import { parseCsv } from '../src/lib/data/csv';
import {
  alignToTf, coverage, extendMerge, guessTimeMode, parseShardCsv, shardToCsv, splitByMonth, symbolFromFileName, tfFromFileName, toUtc, unionBars,
} from '../src/lib/data/history';
import { longTermVerdict } from '../src/lib/engine/longterm';
import { runPipeline } from '../src/lib/engine/discovery';
import { generateBars } from '../src/lib/data/generator';
import { STYLES_FOR_TF, getInstrument } from '../src/lib/instruments';

const M5 = 300_000;
const bar = (time: number, c = 1): Bar => ({ time, open: c, high: c + 0.1, low: c - 0.1, close: c, volume: 0 });
const series = (from: number, n: number, c = 1) => Array.from({ length: n }, (_, i) => bar(from + i * M5, c));

describe('розпізнавання файлів історії', () => {
  it('символ і ТФ з назв Dukascopy / TradingView / MT5', () => {
    expect(symbolFromFileName('xauusd-m5-bid-2023-01-01-2026-12-13.csv')).toBe('XAUUSD');
    expect(tfFromFileName('xauusd-m5-bid-2023-01-01-2026-12-13.csv')).toBe('5M');
    expect(tfFromFileName('xauusd-m15-bid-2023-01-01-2026-12-13.csv')).toBe('15M');
    expect(symbolFromFileName('usa30idxusd-m15-bid-2023-01-01-2026-12-13.csv')).toBe('US30');
    expect(symbolFromFileName('usatechidxusd-m5-bid-2024-01-01.csv')).toBe('NQ100');
    expect(symbolFromFileName('deuidxeur-m5.csv')).toBe('DAX40');
    expect(symbolFromFileName('OANDA_XAUUSD, 5.csv')).toBe('XAUUSD');
    expect(tfFromFileName('OANDA_XAUUSD, 5.csv')).toBe('5M');
    expect(tfFromFileName('FX_EURUSD, 15.csv')).toBe('15M');
    expect(symbolFromFileName('EURUSD_M15_2024.csv')).toBe('EURUSD');
    expect(symbolFromFileName('random.csv')).toBeNull();
  });

  it('CSV dukascopy-node (timestamp у мс) читається як UTC', () => {
    const t = Date.UTC(2024, 0, 2, 13, 5);
    const r = parseCsv(`timestamp,open,high,low,close,volume\n${t},2060.1,2061,2059.5,2060.7,0.12\n${t + M5},2060.7,2062,2060,2061.9,0.3\n${t + 2 * M5},2061.9,2062.5,2061,2062,0.2`);
    expect(r.bars[0].time).toBe(t);
    expect(r.detectedTf).toBe('5M');
  });

  it('час сервера MT5: UTC+2 узимку, UTC+3 улітку', () => {
    expect(guessTimeMode('<DATE>\t<TIME>\t<OPEN>')).toBe('mt5');
    expect(guessTimeMode('timestamp,open')).toBe('utc');
    const winter = toUtc([bar(Date.UTC(2025, 0, 15, 2, 0))], 'mt5')[0].time;
    const summer = toUtc([bar(Date.UTC(2025, 6, 15, 2, 0))], 'mt5')[0].time;
    expect(winter).toBe(Date.UTC(2025, 0, 15, 0, 0));
    expect(summer).toBe(Date.UTC(2025, 6, 14, 23, 0));
    expect(toUtc([bar(Date.UTC(2025, 0, 15, 5))], 2)[0].time).toBe(Date.UTC(2025, 0, 15, 3));
  });

  it('alignToTf відкидає бари поза сіткою ТФ', () => {
    expect(alignToTf([bar(0), bar(M5), bar(3 * M5)], '15M').map((b) => b.time)).toEqual([0, 3 * M5]);
  });
});

describe('склейка джерел', () => {
  it('extendMerge: пріоритетне джерело не перезаписується, інші лише продовжують його краї', () => {
    const local = series(100 * M5, 50, 2);   // 100..149
    const repo = series(80 * M5, 90, 1);     // 80..169
    const live = series(160 * M5, 30, 3);    // 160..189
    const m = extendMerge([{ source: 'local', bars: local }, { source: 'repo', bars: repo }, { source: 'live', bars: live }]);
    const times = m.bars.map((b) => b.time / M5);
    expect(times[0]).toBe(80);
    expect(times[times.length - 1]).toBe(189);
    for (let i = 1; i < times.length; i++) expect(times[i]).toBe(times[i - 1] + 1);
    // усередині періоду local — лише local
    expect(m.bars.filter((b) => b.time >= 100 * M5 && b.time < 150 * M5).every((b) => b.close === 2)).toBe(true);
    // live додав лише 170..189 (160..169 уже покрито repo)
    expect(m.bars.filter((b) => b.close === 3).length).toBe(20);
    expect(m.parts.map((p) => [p.source, p.count])).toEqual([['local', 50], ['repo', 40], ['live', 20]]);
    expect(m.seams.length).toBe(3);
    expect(m.seams.every((s) => s.gapPct > 0)).toBe(true);
  });

  it('unionBars: дублікати за часом — перемагає перший набір', () => {
    const u = unionBars([bar(M5, 5)], [bar(0, 1), bar(M5, 1)]);
    expect(u.map((b) => b.close)).toEqual([1, 5]);
  });

  it('шард CSV: запис → читання без втрат, розбивка по місяцях UTC', () => {
    const bars = [bar(Date.UTC(2026, 10, 30, 23, 55), 2650.12), bar(Date.UTC(2026, 11, 1, 0, 0), 2651.5)];
    const by = splitByMonth(bars);
    expect([...by.keys()]).toEqual(['2026-11', '2026-12']);
    expect(parseShardCsv(shardToCsv(bars))).toEqual(bars);
  });

  it('coverage знаходить розриви > 4 днів, вихідні — ні', () => {
    const fri = Date.UTC(2026, 0, 2, 21, 55), sun = Date.UTC(2026, 0, 4, 22, 0), later = Date.UTC(2026, 1, 1);
    const c = coverage([bar(fri), bar(sun), bar(later)])!;
    expect(c.gaps.length).toBe(1);
    expect(Math.round(c.gaps[0].days)).toBe(27);
  });
});

describe('фільтр «понад рік» на довгій історії', () => {
  it('розриви в даних віднімаються від тривалості вікна', () => {
    const end = Date.UTC(2026, 11, 11), start = end - 400 * 86_400_000;
    expect(longTermVerdict([], { startTime: start, endTime: end }).checks[0].pass).toBe(true);
    const v = longTermVerdict([], { startTime: start, endTime: end, gapDays: 90 });
    expect(Math.round(v.spanDays)).toBe(310);
    expect(v.checks[0].pass).toBe(false);
  });

  it('15M за ~13 міс: вікно ≥ 355 дн., gapDays рахується конвеєром', () => {
    const p = getInstrument('XAUUSD');
    const bars = generateBars(p, '15M', { count: 27_000, endTime: Date.UTC(2026, 11, 11) });
    // вирізаємо 60 днів посередині — імітація недокачаного періоду
    const cutFrom = bars[0].time + 150 * 86_400_000, cutTo = cutFrom + 60 * 86_400_000;
    const holed = bars.filter((b) => b.time < cutFrom || b.time >= cutTo);
    const settings = { symbol: 'XAUUSD', timeframe: '15M' as const, styles: STYLES_FOR_TF['15M'], isSplit: 0.7, newsMode: 'IGNORE' as const, newsWindowMin: 30, riskPct: 0.3, maxCandidates: 3, swingN: 2, backtestMonths: null };
    const full = runPipeline({ bars, profile: p, news: [], settings });
    expect((full.window.endTime - full.window.startTime) / 86_400_000).toBeGreaterThan(355);
    expect(full.window.gapDays).toBe(0);
    const res = runPipeline({ bars: holed, profile: p, news: [], settings });
    expect(res.window.gapDays).toBeGreaterThan(59);
    for (const s of res.strategies) expect(longTermVerdict(s.trades, res.window, s.oosMetrics).checks[0].pass).toBe(false);
  }, 120_000);
});

describe('розриви в останніх 12 міс', () => {
  it('довга історія з діркою 4 міс у останньому році не проходить перевірку тривалості', () => {
    const D = 86_400_000, end = Date.UTC(2026, 11, 11), start = end - 3 * 365 * D;
    const gaps = [{ from: end - 200 * D, to: end - 80 * D }];
    const v = longTermVerdict([], { startTime: start, endTime: end, gapDays: 120, gaps });
    expect(v.spanDays).toBeGreaterThan(900);
    expect(v.checks[0].pass).toBe(false);
    // та сама дірка 2 роки тому — не заважає
    const old = longTermVerdict([], { startTime: start, endTime: end, gapDays: 120, gaps: [{ from: end - 800 * D, to: end - 680 * D }] });
    expect(old.checks[0].pass).toBe(true);
  });
});
