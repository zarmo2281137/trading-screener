import { describe, expect, it } from 'vitest';
import { getDataset } from '@/lib/data/dataset';
import { detectSMC, indexDetector } from '@/lib/engine/smcDetector';
import { computeHtfBias } from '@/lib/engine/htf';
import { runBacktest, BacktestContext } from '@/lib/engine/backtest';
import { defaultParams, runPipeline } from '@/lib/engine/discovery';
import { CLASSIC_INFO, computeSignals, conceptOf } from '@/lib/engine/classic';
import { ema, priorDayProfile, rsi, sma } from '@/lib/engine/indicators';
import { getInstrument, TF_MS } from '@/lib/instruments';
import type { ClassicKind, ClassicSetup, StrategyParams, Timeframe } from '@/lib/types';

const END = Date.UTC(2026, 10, 20, 12);
const KINDS = Object.keys(CLASSIC_INFO) as ClassicKind[];

describe('індикатори', () => {
  it('SMA / EMA / RSI на відомих значеннях', () => {
    const x = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(Array.from(sma(x, 3)).slice(2, 4)).toEqual([2, 3]);
    const e = ema(x, 3);
    expect(e[2]).toBeCloseTo(2); // seed = SMA
    expect(e[3]).toBeCloseTo(3); // 4·0.5 + 2·0.5
    const r = rsi(x, 3);
    expect(r[3]).toBe(100); // лише зростання
    expect(Number.isNaN(r[2])).toBe(true);
  });
});

describe('профіль ринку (AMT)', () => {
  it('VAL ≤ POC ≤ VAH у межах діапазону попереднього дня; рівні сталі протягом дня', () => {
    const { bars } = getDataset('EURUSD', '15M', END, 3000);
    const det = detectSMC(bars);
    const pr = priorDayProfile(bars, det.dayIndex);
    let checked = 0;
    for (let t = 1; t < bars.length; t++) {
      if (Number.isNaN(pr.vah[t])) continue;
      expect(pr.val[t]).toBeLessThanOrEqual(pr.poc[t]);
      expect(pr.poc[t]).toBeLessThanOrEqual(pr.vah[t]);
      expect(pr.pdl[t]).toBeLessThanOrEqual(pr.val[t] + 1e-12);
      expect(pr.vah[t]).toBeLessThanOrEqual(pr.pdh[t] + 1e-12);
      if (pr.dayStart[t] === pr.dayStart[t - 1]) expect(pr.vah[t]).toBe(pr.vah[t - 1]);
      // попередній день повністю до початку поточного
      const ds = pr.dayStart[t];
      let hi = -Infinity;
      for (let k = ds - 1; k >= 0 && det.dayIndex[k] === det.dayIndex[ds - 1]; k--) hi = Math.max(hi, bars[k].high);
      expect(pr.pdh[t]).toBe(hi);
      checked++;
    }
    expect(checked).toBeGreaterThan(2000);
  });
});

describe('класичні сигнали — відсутність lookahead (інваріантність префікса)', () => {
  for (const [sym, tf] of [['EURUSD', '15M'], ['XAUUSD', '1H'], ['NQ100', '4H']] as [string, Timeframe][]) {
    it(`${sym} ${tf}: сигнали/виходи/SL на барах ≤ t не залежать від барів після t`, () => {
      const { bars } = getDataset(sym, tf, END, 2200);
      const detFull = detectSMC(bars);
      for (const kind of KINDS) {
        for (const [a, b] of CLASSIC_INFO[kind].variants) {
          const full = computeSignals(bars, detFull, { kind, a, b });
          for (const t of [700, 1500, 2100]) {
            const pre = bars.slice(0, t + 1);
            const p = computeSignals(pre, detectSMC(pre), { kind, a, b });
            const cut = <T extends ArrayLike<number>>(x: T) => Array.from(x).slice(0, t + 1).map((v) => (Number.isNaN(v) ? 'NaN' : v));
            expect(cut(p.sig), `${kind} ${a}/${b} sig @${t}`).toEqual(cut(full.sig));
            expect(cut(p.exitLong), `${kind} exitLong @${t}`).toEqual(cut(full.exitLong));
            expect(cut(p.exitShort), `${kind} exitShort @${t}`).toEqual(cut(full.exitShort));
            expect(cut(p.slLong), `${kind} slLong @${t}`).toEqual(cut(full.slLong));
            expect(cut(p.slShort), `${kind} slShort @${t}`).toEqual(cut(full.slShort));
          }
        }
      }
    });
  }

  it('кожна стратегія генерує сигнали на синтетиці (рушій не мовчить)', () => {
    const { bars } = getDataset('EURUSD', '15M', END, 4000);
    const det = detectSMC(bars);
    for (const kind of KINDS) {
      const [a, b] = CLASSIC_INFO[kind].variants[0];
      const s = computeSignals(bars, det, { kind, a, b });
      expect(s.sig.reduce((n, v) => n + (v !== 0 ? 1 : 0), 0), kind).toBeGreaterThan(0);
    }
  });
});

describe('класичний бектест', () => {
  const cases: [string, Timeframe, Partial<StrategyParams>, ClassicSetup][] = [
    ['EURUSD', '15M', { style: 'Intraday', killzones: 'ANY', rr: 2 }, { kind: 'EMA_CROSS', a: 9, b: 21, ema200: false, slAtr: 2, exit: 'RR' }],
    ['XAUUSD', '1H', { style: 'Swing', partialAtR: 1, trailAtr: 1.5 }, { kind: 'DONCHIAN', a: 20, b: 10, ema200: true, slAtr: 2, exit: 'SIGNAL' }],
    ['NQ100', '4H', { style: 'Swing', trailAtr: 3 }, { kind: 'BB_REVERT', a: 20, b: 2, ema200: false, slAtr: 2, exit: 'SIGNAL' }],
    ['GBPUSD', '15M', { style: 'Intraday', killzones: 'ANY', rr: 2 }, { kind: 'ORB', a: 30, b: 0, ema200: false, slAtr: 1, exit: 'RR' }],
    ['USDJPY', '1H', { style: 'Swing', rr: 2 }, { kind: 'PIN_BAR', a: 20, b: 0.66, ema200: false, slAtr: 1, exit: 'RR' }],
    ['EURUSD', '1H', { style: 'Swing' }, { kind: 'AMT_VA_RETURN', a: 1, b: 0, ema200: false, slAtr: 1, exit: 'SIGNAL' }],
    ['XAUUSD', '1H', { style: 'Swing', rr: 2 }, { kind: 'AMT_FAILED_AUCTION', a: 0, b: 1, ema200: false, slAtr: 1, exit: 'RR' }],
  ];
  for (const [sym, tf, over, classic] of cases) {
    const mk = (bs: ReturnType<typeof getDataset>['bars'], news: ReturnType<typeof getDataset>['news']): BacktestContext => {
      const det = detectSMC(bs);
      return { bars: bs, det, idx: indexDetector(det), htfBias: computeHtfBias(bs, tf).bias, profile: getInstrument(sym), news: news.filter((e) => e.impact === 'High'), stepMs: TF_MS[tf], splitIndex: 2100 };
    };
    it(`${sym} ${tf} ${classic.kind}: вхід на відкритті t+1, витрати, префікс-інваріантність`, () => {
      const { bars, news } = getDataset(sym, tf, END, 3000);
      const P = { ...defaultParams(over.style!, tf, { newsMode: 'BLOCK', newsWindowMin: 30, riskPct: 1 }), ...over, concept: CLASSIC_INFO[classic.kind].concept, classic } as StrategyParams;
      const prof = getInstrument(sym);
      const ctx = mk(bars, news);
      const full = runBacktest(ctx, P);
      expect(full.length).toBeGreaterThan(3);
      const sigs = computeSignals(bars, ctx.det, classic);
      for (const tr of full) {
        expect(tr.entryIndex).toBe(tr.signalIndex + 1);
        expect(tr.entry).toBeCloseTo(bars[tr.entryIndex].open + tr.dir * prof.spread / 2, 10);
        expect(tr.costR - tr.swapR).toBeGreaterThan(0); // спред+комісія+проковзування (своп може бути доходом)
        expect(tr.trigger.zoneKind).toBe('MARKET');
        expect(tr.dir * (tr.entry - tr.sl)).toBeGreaterThan(0);
        // ризик за фактичним входом у межах 0.15–8 ATR бару сигналу (геп до SL не дає «нескінченних» R)
        const risk = tr.dir * (bars[tr.entryIndex].open - tr.sl), atr = ctx.det.atr[tr.signalIndex];
        expect(risk).toBeGreaterThan(0.15 * atr);
        expect(risk).toBeLessThan(8 * atr);
        if (classic.exit === 'SIGNAL') {
          expect(tr.exits.some((e) => e.reason === 'TP')).toBe(false);
          expect(tr.noTarget).toBe(true);
          // сигнал виходу не пропускається — і на барі входу теж
          const ex = tr.dir === 1 ? sigs.exitLong : sigs.exitShort;
          for (let k = tr.entryIndex; k < tr.exitIndex; k++) expect(ex[k], `exit flag @${k} trade #${tr.id}`).toBe(0);
        }
      }
      if (classic.exit === 'SIGNAL') expect(full.some((tr) => tr.exits.some((e) => e.reason === 'SIGNAL'))).toBe(true);
      for (const t of [1200, 2000, 2700]) {
        const pre = runBacktest(mk(bars.slice(0, t + 1), news), P);
        const strip = (x: typeof pre) => x.filter((tr) => tr.exitIndex <= t).map((tr) => [tr.dir, tr.entryIndex, tr.exitIndex, tr.r.toFixed(10)]);
        expect(strip(pre)).toEqual(strip(full));
      }
    });
  }
});

describe('конвеєр з усіма концепціями', () => {
  it('класичні кандидати проходять той самий конвеєр; concepts обмежує пошук', () => {
    const { bars, news } = getDataset('XAUUSD', '1H', END, 9000);
    const base = { symbol: 'XAUUSD', timeframe: '1H' as Timeframe, styles: ['Intraday', 'Swing'] as StrategyParams['style'][], isSplit: 0.7, newsMode: 'IGNORE' as const, newsWindowMin: 30, riskPct: 1, maxCandidates: 6, swingN: 2 };
    const all = runPipeline({ bars, profile: getInstrument('XAUUSD'), news, settings: base });
    const smcOnly = runPipeline({ bars, profile: getInstrument('XAUUSD'), news, settings: { ...base, concepts: ['SMC'] } });
    expect(all.candidatesTested).toBeGreaterThan(smcOnly.candidatesTested);
    expect(smcOnly.strategies.every((s) => conceptOf(s.params) === 'SMC')).toBe(true);
    // рейтинг: #1 — найкраща, ранги 1..n
    all.strategies.forEach((s, i) => {
      expect(s.rank).toBe(i + 1);
      if (i > 0) expect(all.strategies[i - 1].compositeScore).toBeGreaterThanOrEqual(s.compositeScore);
    });
    // модуляція класичних стратегій не змінює правила входу
    for (const s of all.strategies.filter((x) => x.params.classic)) {
      const a = s.params.classic!, b = s.baseParams.classic!;
      expect([a.kind, a.a, a.b, a.ema200, a.exit]).toEqual([b.kind, b.a, b.b, b.ema200, b.exit]);
      expect(s.params.useHtfBias).toBe(s.baseParams.useHtfBias);
    }
  });
});
