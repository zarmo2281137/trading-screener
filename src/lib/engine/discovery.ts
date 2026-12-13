import type {
  Bar, ClassicKind, Concept, InstrumentProfile, Metrics, ModulationStep, NewsEvent, PipelineProgress, PipelineResult, PipelineSettings,
  Session, StrategyParams, StrategyResult, Timeframe, Trade, TradeStyle,
} from '../types';
import { MIN_TRADES, STYLES_FOR_TF, TF_MS } from '../instruments';
import { detectSMC, indexDetector } from './smcDetector';
import { computeHtfBias } from './htf';
import { BacktestContext, runBacktest } from './backtest';
import { compositeScore, computeMetrics, oosConsistency, rankStrategies, smallSamplePenalty } from './metrics';
import { runResearch } from './research';
import { hashString } from '../rng';
import { CLASSIC_INFO, CONCEPT_ORDER, classicName, conceptOf } from './classic';

/**
 * Конвеєр: Research → Discovery → Modulation → Ranking.
 *
 * Захист від перенавчання:
 *  - Вікно бектесту = останні backtestMonths місяців (за замовч. 6); IS = перші isSplit барів вікна.
 *  - Discovery і Modulation бачать ЛИШЕ In-Sample.
 *  - OOS використовується один раз — для фінальної оцінки та OOS Consistency в Composite Score.
 *  - Мінімальна кількість угод (Intraday 30+, Swing 15+) на повній вибірці, ≥70% цього на IS.
 *  - Штраф малої вибірки n/(n+20) в Composite.
 *  - Модуляція — покоординатна (один параметр за раз), зміна приймається лише якщо
 *    IS-score зростає більш ніж на MIN_IMPROVEMENT і кількість угод лишається достатньою.
 *  - Реалістичні витрати (спред, комісія, проковзування, своп) у кожному прогоні.
 */

const MIN_IMPROVEMENT = 1.0;

export function defaultParams(style: TradeStyle, tf: Timeframe, s: Pick<PipelineSettings, 'newsMode' | 'newsWindowMin' | 'riskPct'>): StrategyParams {
  const step = TF_MS[tf];
  const H = 3_600_000;
  return {
    style,
    trigger: 'MSS',
    entry: 'FVG',
    requireSweep: true,
    sweepLookback: style === 'Intraday' ? 20 : 15,
    useHtfBias: true,
    killzones: style === 'Intraday' ? ['LONDON', 'NY_AM'] : 'ANY',
    usePremiumDiscount: true,
    entryLevel: 'PROXIMAL',
    slBufferAtr: 0.25,
    tpMode: 'RR',
    rr: 2,
    minRR: 2,
    partialAtR: null,
    partialPct: 0.5,
    breakevenAtR: null,
    trailAtr: null,
    orderExpiryBars: style === 'Intraday' ? Math.max(3, Math.round((3 * H) / step)) : Math.max(3, Math.round((5 * 24 * H) / step)),
    maxHoldBars: style === 'Intraday' ? Math.max(4, Math.round((20 * H) / step)) : Math.max(5, Math.round((20 * 24 * H) / Math.max(step, H))),
    newsMode: s.newsMode,
    newsWindowMin: s.newsWindowMin,
    riskPct: s.riskPct,
  };
}

export function strategyName(p: StrategyParams): string {
  if (conceptOf(p) !== 'SMC' && p.classic) return classicName(p);
  const kz = p.style === 'Intraday' ? (p.killzones === 'ANY' ? 'Any session' : p.killzones.map((k) => ({ ASIA: 'Asia', LONDON: 'LO', NY_AM: 'NY AM', NY_PM: 'NY PM' })[k]).join('/')) : 'HTF swing';
  const tp = p.tpMode === 'RR' ? `${p.rr}R` : `Liq ≥${p.minRR}R`;
  return [`${p.trigger} → ${p.entry}${p.entry === 'OTE' ? ' 0.705' : ''}`, p.requireSweep ? 'Sweep' : null, p.useHtfBias ? 'HTF Bias' : null, kz, tp]
    .filter(Boolean).join(' · ');
}

export function strategyId(symbol: string, tf: Timeframe, p: StrategyParams): string {
  return `${symbol}-${tf}-${hashString(JSON.stringify(p)).toString(36)}`;
}

export function* candidateGrid(style: TradeStyle, base: StrategyParams): Generator<StrategyParams> {
  const triggers: StrategyParams['trigger'][] = ['MSS', 'BOS', 'CHoCH'];
  const entries: StrategyParams['entry'][] = ['FVG', 'OB', 'BREAKER', 'OTE'];
  const kzs: (Session[] | 'ANY')[] = style === 'Intraday' ? [['LONDON'], ['NY_AM'], ['LONDON', 'NY_AM'], 'ANY'] : ['ANY'];
  const tps: Pick<StrategyParams, 'tpMode' | 'rr'>[] = [{ tpMode: 'RR', rr: 2 }, { tpMode: 'RR', rr: 3 }, { tpMode: 'LIQUIDITY', rr: 2 }];
  const pds = style === 'Swing' ? [true, false] : [true];
  for (const trigger of triggers)
    for (const entry of entries)
      for (const requireSweep of [true, false])
        for (const useHtfBias of [true, false])
          for (const killzones of kzs)
            for (const tp of tps)
              for (const usePremiumDiscount of pds)
                yield { ...base, trigger, entry, requireSweep, useHtfBias, killzones, ...tp, usePremiumDiscount };
}

/**
 * Класичні стратегії (тренд, пробій, mean reversion, price action).
 * Варіанти довжин — загальновживані «книжкові» значення (CLASSIC_INFO.variants), не підібрані під дані.
 * Перебираються лише фільтри (EMA200, HTF Bias, сесії) та спосіб виходу — як і для SMC.
 */
export function* classicGrid(style: TradeStyle, base: StrategyParams, sessions: boolean, concepts: Set<Concept>): Generator<StrategyParams> {
  const kzs: (Session[] | 'ANY')[] = style === 'Intraday' && sessions ? ['ANY', ['LONDON', 'NY_AM']] : ['ANY'];
  for (const kind of Object.keys(CLASSIC_INFO) as ClassicKind[]) {
    const info = CLASSIC_INFO[kind];
    if (!concepts.has(info.concept) || !info.styles.includes(style)) continue;
    if (info.needsSessions && !sessions) continue;
    const exits: { exit: 'RR' | 'SIGNAL'; rr: number }[] = info.concept === 'AMT'
      ? [{ exit: 'SIGNAL', rr: 2 }, { exit: 'RR', rr: 1.5 }, { exit: 'RR', rr: 2 }]
      : info.structuralSl
      ? [{ exit: 'RR', rr: 1.5 }, { exit: 'RR', rr: 2 }, { exit: 'RR', rr: 3 }]
      : info.concept === 'MEANREV'
        ? [{ exit: 'SIGNAL', rr: 2 }, { exit: 'RR', rr: 1 }, { exit: 'RR', rr: 1.5 }]
        : [{ exit: 'SIGNAL', rr: 2 }, { exit: 'RR', rr: 2 }, { exit: 'RR', rr: 3 }];
    for (const [a, b] of info.variants)
      for (const ema200 of info.builtInFilter ? [false] : [false, true])
        for (const useHtfBias of [false, true])
          for (const killzones of info.needsSessions ? ['ANY' as const] : kzs)
            for (const ex of exits)
              yield {
                ...base, concept: info.concept, classic: { kind, a, b, ema200, slAtr: info.slAtr, exit: ex.exit },
                requireSweep: false, usePremiumDiscount: false, useHtfBias, killzones, tpMode: 'RR', rr: ex.rr, minRR: Math.min(ex.rr, 1),
              };
  }
}

interface Evaluated { params: StrategyParams; trades: Trade[]; m: Metrics; score: number }

function isScore(m: Metrics): number {
  // IS-оцінка без OOS-складової (оцінюємо лише те, що бачить оптимізатор)
  return compositeScore(m, 0);
}

export interface PipelineInput {
  bars: Bar[];
  profile: InstrumentProfile;
  news: NewsEvent[];
  settings: PipelineSettings;
}

export function runPipeline(input: PipelineInput, onProgress: (p: PipelineProgress) => void = () => {}): PipelineResult {
  const t0 = Date.now();
  const { bars, profile, settings } = input;
  const tf = settings.timeframe;
  const step = TF_MS[tf];
  // Вікно бектесту: останні N місяців (за замовчуванням 6). Бари до вікна — прогрів детектора/ATR/HTF.
  const months = settings.backtestMonths === undefined ? 6 : settings.backtestMonths;
  const last = bars.length - 1;
  let start = 0;
  if (months !== null && months > 0) {
    const from = bars[last].time - months * 30.4375 * 86_400_000;
    while (start < last && bars[start].time < from) start++;
  }
  const split = start + Math.floor((bars.length - start) * settings.isSplit);
  const relNews = input.news.filter((e) => e.impact === 'High' && profile.currencies.includes(e.currency));

  // ---------- 1. Research ----------
  onProgress({ stage: 'research', progress: 0.02, message: 'Детекція SMC/ICT структури…' });
  const det = detectSMC(bars, { swingN: settings.swingN });
  const idx = indexDetector(det);
  // HTF має в 4–16 разів менше барів, тому свінги там рахуються з N=2 (свідомо, не settings.swingN)
  const { bias } = computeHtfBias(bars, tf, 2);
  onProgress({ stage: 'research', progress: 0.08, message: 'Дослідження волатильності, ліквідності, зон, новин…' });
  const research = runResearch(settings.symbol, tf, bars, det, input.news.filter((e) => profile.currencies.includes(e.currency)));

  const ctx: BacktestContext = { bars, det, idx, htfBias: bias, profile, news: relNews, stepMs: step, splitIndex: split };

  // ---------- 2. Discovery (лише IS) ----------
  const styles = settings.styles.filter((s) => STYLES_FOR_TF[tf].includes(s));
  const evaluated: Evaluated[] = [];
  let tested = 0;
  const concepts = new Set<Concept>(settings.concepts ?? CONCEPT_ORDER);
  const sessions = step <= 3_600_000;
  const grids = styles.map((style) => {
    const base = defaultParams(style, tf, settings);
    return [...(concepts.has('SMC') ? candidateGrid(style, base) : []), ...classicGrid(style, base, sessions, concepts)];
  });
  const total = grids.reduce((s, g) => s + g.length, 0);
  for (const grid of grids) {
    for (const p of grid) {
      const trades = runBacktest(ctx, p, start, split - 1);
      tested++;
      const minIS = Math.ceil(MIN_TRADES[p.style] * 0.7);
      if (trades.length >= minIS) {
        const m = computeMetrics(trades, p.riskPct);
        // відсікаємо завідомо слабкі
        if (m.profitFactor >= 0.9 && m.expectancyR > -0.05) evaluated.push({ params: p, trades, m, score: isScore(m) });
      }
      if (tested % 24 === 0) onProgress({ stage: 'discovery', progress: 0.1 + 0.5 * (tested / total), message: `Пошук: ${tested}/${total} кандидатів, пройшли фільтр: ${evaluated.length}` });
    }
  }
  evaluated.sort((a, b) => b.score - a.score);
  // різноманітність: не більше 2 кандидатів на сімейство (SMC: style+trigger+entry; класика: style+kind);
  // ліміт модуляції — окремо на кожну концепцію (SMC: maxCandidates, інші: половина), щоб жодна родина не витіснила решту
  const picked: Evaluated[] = [];
  const famCount = new Map<string, number>();
  const conceptCount = new Map<Concept, number>();
  for (const e of evaluated) {
    const c0 = conceptOf(e.params);
    const lim = c0 === 'SMC' ? settings.maxCandidates : Math.max(2, Math.ceil(settings.maxCandidates / 2));
    if ((conceptCount.get(c0) ?? 0) >= lim) continue;
    const fam = e.params.classic ? `${e.params.style}|${e.params.classic.kind}` : `${e.params.style}|${e.params.trigger}|${e.params.entry}`;
    const c = famCount.get(fam) ?? 0;
    if (c >= 2) continue;
    famCount.set(fam, c + 1);
    conceptCount.set(c0, (conceptCount.get(c0) ?? 0) + 1);
    picked.push(e);
  }

  // ---------- 3. Modulation (лише IS) ----------
  const results: StrategyResult[] = [];
  const seen = new Set<string>();
  picked.forEach((cand, ci) => {
    onProgress({ stage: 'modulation', progress: 0.6 + 0.35 * (ci / Math.max(1, picked.length)), message: `Модуляція ${ci + 1}/${picked.length}: ${strategyName(cand.params)}` });
    const { params, log } = modulate(ctx, cand, start, split);
    const id = strategyId(settings.symbol, tf, params);
    if (seen.has(id)) return;
    seen.add(id);
    // ---------- фінальна оцінка: повна вибірка + OOS ----------
    const trades = runBacktest(ctx, params, start, last);
    const isT = trades.filter((t) => t.sample === 'IS');
    const oosT = trades.filter((t) => t.sample === 'OOS');
    const full = computeMetrics(trades, params.riskPct, bars[start].time);
    if (full.trades < MIN_TRADES[params.style]) return;
    // дедуплікація: різні правила, що дають ідентичний набір угод (напр. CHoCH→OB ≡ MSS→OB)
    const sig = trades.map((t) => `${t.entryIndex}:${t.exitIndex}:${t.r.toFixed(4)}`).join('|');
    if (seen.has(sig)) return;
    seen.add(sig);
    const ism = computeMetrics(isT, params.riskPct, bars[start].time);
    const oosm = computeMetrics(oosT, params.riskPct, bars[split]?.time);
    const cons = oosConsistency(ism.expectancyR, oosm.expectancyR, oosm.trades);
    results.push({
      id, name: strategyName(params), symbol: settings.symbol, timeframe: tf, params, baseParams: cand.params,
      metrics: full, isMetrics: ism, oosMetrics: oosm, compositeScore: compositeScore(full, cons), oosConsistency: cons,
      smallSamplePenalty: smallSamplePenalty(full.trades), modulationLog: log, trades,
    });
  });

  onProgress({ stage: 'ranking', progress: 0.97, message: 'Ранжування стратегій…' });
  const strategies = rankStrategies(results, 'composite');
  onProgress({ stage: 'done', progress: 1, message: `Готово: ${strategies.length} стратегій` });
  let gapDays = 0;
  const gaps: { from: number; to: number }[] = [];
  for (let i = start + 1; i <= last; i++) {
    const d = (bars[i].time - bars[i - 1].time) / 86_400_000;
    if (d > 4) { gapDays += d; gaps.push({ from: bars[i - 1].time, to: bars[i].time }); }
  }
  const window = { gapDays, gaps, startIndex: start, splitIndex: split, endIndex: last, startTime: bars[start].time, splitTime: bars[Math.min(split, last)].time, endTime: bars[last].time, months };
  return { research, window, strategies, candidatesTested: tested, candidatesPassed: evaluated.length, durationMs: Date.now() - t0 };
}

/** Покоординатна модуляція параметрів на In-Sample з логом змін */
export function modulate(ctx: BacktestContext, cand: Evaluated, start: number, split: number): { params: StrategyParams; log: ModulationStep[] } {
  let cur = { ...cand.params };
  let curM = cand.m;
  let curScore = cand.score;
  const log: ModulationStep[] = [];
  const minIS = Math.ceil(MIN_TRADES[cur.style] * 0.7);
  const snap = (m: Metrics, s: number) => ({ expectancyR: m.expectancyR, profitFactor: m.profitFactor, trades: m.trades, score: s });

  const C = cur.classic;
  const space: [keyof StrategyParams, unknown[]][] = C ? [
    // класика: розмір стопу (лише ATR-стоп), ціль, керування позицією; правила входу не змінюються
    ...(CLASSIC_INFO[C.kind].structuralSl ? [] : [['classic', [1, 1.5, 2, 3].map((k) => ({ ...C, slAtr: k }))] as [keyof StrategyParams, unknown[]]]),
    ...(C.exit === 'RR' ? [['rr', [1, 1.5, 2, 2.5, 3, 4]] as [keyof StrategyParams, unknown[]]] : []),
    ['partialAtR', [null, 1, 1.5, 2]],
    ['breakevenAtR', [null, 1, 1.5]],
    ['trailAtr', [null, 1.5, 3]],
  ] : [
    ['entryLevel', ['PROXIMAL', 'MID']],
    ['slBufferAtr', [0.1, 0.25, 0.5]],
    cur.tpMode === 'RR' ? ['rr', [1.5, 2, 2.5, 3, 4]] : ['minRR', [1.5, 2, 3]],
    ['partialAtR', [null, 1, 1.5, 2]],
    ['breakevenAtR', [null, 1, 1.5]],
    ['trailAtr', [null, 1.5]],
    ['orderExpiryBars', [Math.max(2, Math.round(cur.orderExpiryBars / 2)), cur.orderExpiryBars, cur.orderExpiryBars * 2]],
    ['usePremiumDiscount', [true, false]],
  ];
  if (cur.newsMode === 'BLOCK') space.push(['newsWindowMin', [15, 30, 60]]);

  for (let pass = 0; pass < 2; pass++) {
    let improved = false;
    for (const [key, values] of space) {
      let bestP: StrategyParams | null = null, bestM: Metrics | null = null, bestS = -Infinity, bestV: unknown;
      for (const v of values) {
        if (v === cur[key] || (key === 'classic' && JSON.stringify(v) === JSON.stringify(cur[key]))) continue;
        if (key === 'trailAtr' && v !== null && cur.partialAtR === null && !C) continue;
        const p = { ...cur, [key]: v } as StrategyParams;
        const tr = runBacktest(ctx, p, start, split - 1);
        if (tr.length < minIS) continue;
        const m = computeMetrics(tr, p.riskPct);
        const s = isScore(m);
        if (s > bestS) { bestS = s; bestP = p; bestM = m; bestV = v; }
      }
      if (!bestP || !bestM) continue;
      const accepted = bestS > curScore + MIN_IMPROVEMENT;
      log.push({ param: key, from: cur[key], to: bestV, before: snap(curM, curScore), after: snap(bestM, bestS), accepted });
      if (accepted) { cur = bestP; curM = bestM; curScore = bestS; improved = true; }
    }
    if (!improved) break;
  }
  return { params: cur, log };
}
