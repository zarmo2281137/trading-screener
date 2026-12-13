import type {
  Bar, DetectorResult, Dir, InstrumentProfile, NewsEvent, StrategyParams, Trade, TradeExit, Zone,
} from '../types';
import { DetectorIndex, levelActiveAt, zoneActiveAt } from './smcDetector';
import { nyMinutes, rolloverNights } from '../time';
import { CLASSIC_INFO, classicSignals, ema200 } from './classic';

/**
 * Бектест-рушій (подієвий, bar-by-bar).
 *
 * Хронологія одного бару t (суворо без lookahead):
 *   1) Управління відкритою позицією на OHLC бару t (SL → partial → TP; SL має пріоритет,
 *      якщо в одному барі досяжні і SL, і TP — консервативне припущення).
 *   2) Перевірка відкладеного ліміт-ордера на барі t (скасування, якщо ціна досягла TP раніше;
 *      після заповнення — перевірка SL на тому ж барі; TP на барі заповнення не рахується).
 *   3) Після ЗАКРИТТЯ бару t: рішення на основі подій детектора з confirmedAt <= t,
 *      HTF Bias з закритих HTF-барів, розкладу новин (час і важливість відомі заздалегідь;
 *      поле `actual` НІКОЛИ не використовується). Ордер стає активним з бару t+1.
 *
 * Витрати: спред + комісія (round-turn), проковзування на стоп/ринкових виходах,
 * нічний своп (rollover 17:00 NY, середа ×3) — усе перераховується в R.
 */

export interface BacktestContext {
  bars: Bar[];
  det: DetectorResult;
  idx: DetectorIndex;
  htfBias: Int8Array; // bias на барі t (лише закриті HTF-бари)
  profile: InstrumentProfile;
  news: NewsEvent[]; // High-impact події інструмента, відсортовані
  stepMs: number;
  splitIndex: number; // перший OOS-бар
}

interface Pending {
  dir: Dir; entry: number; sl: number; tp: number; partial: number | null;
  createdAt: number; expiresAt: number; eventId: number; zoneId: number | null; sweepId: number | null;
  /** ринковий вхід на відкритті наступного бару (класичні стратегії); TP/partial рахуються від фактичного входу */
  market?: boolean;
}
interface Position {
  dir: Dir; entryRaw: number; sl0: number; sl: number; tp: number; risk: number;
  partial: number | null; partialDone: boolean; beDone: boolean; remaining: number;
  entryIndex: number; signalIndex: number; exits: TradeExit[]; slipCost: number; swapCost: number;
  best: number; eventId: number; zoneId: number | null; sweepId: number | null;
}

/** Бінарний пошук першої новини з time >= t */
function lowerBound(news: NewsEvent[], t: number): number {
  let lo = 0, hi = news.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (news[m].time < t) lo = m + 1; else hi = m;
  }
  return lo;
}
export function hasNewsIn(news: NewsEvent[], from: number, to: number): boolean {
  const k = lowerBound(news, from);
  return k < news.length && news[k].time <= to;
}

export function runBacktest(ctx: BacktestContext, P: StrategyParams, start = 0, end?: number): Trade[] {
  const { bars, det, idx, htfBias, profile, news, stepMs } = ctx;
  const last = Math.min(end ?? bars.length - 1, bars.length - 1);
  const trades: Trade[] = [];
  const winMs = P.newsWindowMin * 60_000;
  const intraday = P.style === 'Intraday';
  let pend: Pending | null = null;
  let pos: Position | null = null;
  let tradeId = 1;
  let sweepPtr = 0;
  const sweeps = idx.sweepsSorted;
  const C = P.concept && P.concept !== 'SMC' && P.classic ? P.classic : null;
  const cs = C ? classicSignals(bars, det, C) : null;
  const e200 = C?.ema200 ? ema200(bars) : null;
  const sigExit = !!(C && C.exit === 'SIGNAL' && cs?.hasExit);
  // класика без часткової фіксації: трейлінг (chandelier) діє з моменту входу
  const trailFromStart = !!(C && P.partialAtR === null);
  const classicLabel = C ? CLASSIC_INFO[C.kind].label(C.a, C.b) : '';

  const closePart = (t: number, price: number, pct: number, reason: TradeExit['reason'], slip: boolean) => {
    if (!pos) return;
    // gross R — від "сирої" ціни виконання; проковзування йде у витрати (costR)
    const px = slip ? price - pos.dir * profile.slippage : price;
    if (slip) pos.slipCost += profile.slippage * pct;
    const r = (pos.dir * (price - pos.entryRaw) / pos.risk) * pct;
    pos.exits.push({ time: bars[t].time + (reason === 'TIME' || reason === 'EOD' || reason === 'NEWS' ? stepMs : 0), index: t, price: px, pct, reason, r });
    // своп для цієї частини
    const nights = rolloverNights(bars[pos.entryIndex].time, bars[t].time + stepMs);
    const swapPerNight = pos.dir === 1 ? profile.swapLong : profile.swapShort;
    pos.swapCost += -swapPerNight * nights * pct;
    pos.remaining -= pct;
    if (pos.remaining <= 1e-9) finalize(t);
  };

  const finalize = (t: number) => {
    if (!pos) return;
    const grossR = pos.exits.reduce((s, e) => s + e.r, 0);
    const baseCost = (profile.spread + profile.commission + pos.slipCost) / pos.risk;
    const swapR = pos.swapCost / pos.risk;
    const costR = baseCost + swapR;
    const entryTime = bars[pos.entryIndex].time;
    const exitTime = pos.exits[pos.exits.length - 1].time;
    const ev = C ? undefined : det.structure.find((e) => e.id === pos!.eventId);
    trades.push({
      id: tradeId++, dir: pos.dir, signalIndex: pos.signalIndex, signalTime: bars[pos.signalIndex].time,
      entryIndex: pos.entryIndex, entryTime, entry: pos.entryRaw + pos.dir * profile.spread / 2,
      sl: pos.sl0, tp: Number.isFinite(pos.tp) ? pos.tp : pos.exits[pos.exits.length - 1].price, ...(Number.isFinite(pos.tp) ? {} : { noTarget: true as const }),
      partialPrice: pos.partial, exits: pos.exits,
      exitIndex: t, exitTime, grossR, costR, swapR, r: grossR - costR,
      nights: rolloverNights(entryTime, exitTime), holdBars: t - pos.entryIndex + 1, holdMs: exitTime - entryTime,
      trigger: C
        ? { type: classicLabel, eventId: -1, zoneId: null, zoneKind: 'MARKET', sweepId: null }
        : { type: ev?.type ?? P.trigger, eventId: pos.eventId, zoneId: pos.zoneId, zoneKind: P.entry, sweepId: pos.sweepId },
      sample: pos.entryIndex >= ctx.splitIndex ? 'OOS' : 'IS',
    });
    pos = null;
  };

  /** Оновлення позиції після закриття бару t: best/беззбиток/трейлінг і виходи SIGNAL/NEWS/TIME/EOD */
  const afterClose = (t: number) => {
    if (!pos) return;
    const p: Position = pos;
    const d = p.dir;
    const b = bars[t];
    const atr = det.atr[t];
    const highSide = d === 1 ? b.high : b.low;
    // оновлення після закриття бару (діє з наступного бару)
    p.best = d === 1 ? Math.max(p.best, highSide) : Math.min(p.best, highSide);
    if (P.breakevenAtR !== null && !p.beDone && d * (p.best - p.entryRaw) >= P.breakevenAtR * p.risk) {
      p.beDone = true;
      if (d * (p.entryRaw - p.sl) > 0) p.sl = p.entryRaw;
    }
    if (P.trailAtr && (p.partialDone || trailFromStart)) {
      const trail = p.best - d * P.trailAtr * atr;
      if (d * (trail - p.sl) > 0) p.sl = trail;
    }
    const closeT = b.time + stepMs;
    const held = t - p.entryIndex + 1;
    if (sigExit && (d === 1 ? cs!.exitLong[t] : cs!.exitShort[t])) {
      closePart(t, b.close, p.remaining, 'SIGNAL', true);
    } else if (P.newsMode === 'BLOCK' && hasNewsIn(news, closeT, closeT + stepMs + winMs)) {
      closePart(t, b.close, p.remaining, 'NEWS', true);
    } else if (held >= P.maxHoldBars) {
      closePart(t, b.close, p.remaining, 'TIME', true);
    } else if (intraday && stepMs < 86_400_000) {
      const m0 = nyMinutes(b.time), m1 = nyMinutes(closeT);
      if (m0 < 16 * 60 && (m1 >= 16 * 60 || m1 < m0)) closePart(t, b.close, p.remaining, 'EOD', true);
    }
  };

  for (let t = start; t <= last; t++) {
    const b = bars[t];
    const atr = det.atr[t];

    // ---------- 1. Управління позицією ----------
    if (pos && pos.entryIndex < t) {
      const p: Position = pos;
      const d = p.dir;
      const hitSL = d === 1 ? b.low <= p.sl : b.high >= p.sl;
      if (hitSL) {
        const gap = d === 1 ? b.open < p.sl : b.open > p.sl;
        const px = gap ? b.open : p.sl;
        const reason: TradeExit['reason'] = p.beDone && Math.abs(p.sl - p.entryRaw) < 1e-12 ? 'BE' : (p.partialDone || trailFromStart) && P.trailAtr && Math.abs(p.sl - p.sl0) > 1e-12 ? 'TRAIL' : 'SL';
        closePart(t, px, p.remaining, reason, true);
      } else {
        if (p.partial !== null && !p.partialDone && (d === 1 ? b.high >= p.partial : b.low <= p.partial)) {
          p.partialDone = true;
          closePart(t, p.partial, Math.min(P.partialPct, p.remaining), 'PARTIAL', false);
        }
        if (pos && (d === 1 ? b.high >= p.tp : b.low <= p.tp)) {
          closePart(t, p.tp, p.remaining, 'TP', false);
        }
      }
      if (pos) afterClose(t);
    }

    // ---------- 2. Відкладений ордер ----------
    if (!pos && pend && pend.market && pend.createdAt < t) {
      // ринковий вхід за відкриттям бару t (сигнал був на закритті t−1)
      const o: Pending = pend;
      const d = o.dir;
      pend = null;
      const entryRaw = b.open;
      const risk = d * (entryRaw - o.sl);
      const atr0 = det.atr[o.createdAt];
      // ризик перевіряється ще раз за фактичним входом (геп до SL робить R і витрати в R неадекватними)
      if (risk > 0.15 * atr0 && risk < 8 * atr0) {
        const tp = C!.exit === 'SIGNAL' && cs!.hasExit ? d * Infinity : entryRaw + d * P.rr * risk;
        const partial = P.partialAtR !== null && P.partialAtR * risk < d * (tp - entryRaw) ? entryRaw + d * P.partialAtR * risk : null;
        pos = {
          dir: d, entryRaw, sl0: o.sl, sl: o.sl, tp, risk, partial, partialDone: false, beDone: false,
          remaining: 1, entryIndex: t, signalIndex: o.createdAt, exits: [], slipCost: 0, swapCost: 0,
          best: entryRaw, eventId: -1, zoneId: null, sweepId: null,
        };
        // вхід ринковий — проковзування теж
        pos.slipCost += profile.slippage;
        // на барі входу: SL (консервативно) або TP; partial — ні (порядок усередині бару невідомий)
        if (d === 1 ? b.low <= o.sl : b.high >= o.sl) closePart(t, o.sl, 1, 'SL', true);
        else if (d === 1 ? b.high >= tp : b.low <= tp) closePart(t, tp, 1, 'TP', false);
        // позиція відкрита з початку бару — після його закриття діють ті самі правила виходу
        afterClose(t);
      }
    } else if (!pos && pend && pend.createdAt < t) {
      const o: Pending = pend;
      const d = o.dir;
      const touchedTP = d === 1 ? b.high >= o.tp : b.low <= o.tp;
      const filled = d === 1 ? b.low <= o.entry : b.high >= o.entry;
      const gapThrough = d === 1 ? b.open < o.entry : b.open > o.entry;
      if (t > o.expiresAt) pend = null;
      else if (touchedTP && !filled) pend = null; // ціна пішла до цілі без нас
      else if (touchedTP && filled && !gapThrough) pend = null; // неоднозначно → вважаємо пропущеним
      else if (filled) {
        const entryRaw = gapThrough ? b.open : o.entry;
        const risk = Math.abs(entryRaw - o.sl);
        pos = {
          dir: d, entryRaw, sl0: o.sl, sl: o.sl, tp: o.tp, risk, partial: o.partial, partialDone: false, beDone: false,
          remaining: 1, entryIndex: t, signalIndex: o.createdAt, exits: [], slipCost: 0, swapCost: 0,
          best: entryRaw, eventId: o.eventId, zoneId: o.zoneId, sweepId: o.sweepId,
        };
        pend = null;
        if (risk <= 0 || (d === 1 ? b.low <= o.sl : b.high >= o.sl)) {
          const gapSL = d === 1 ? b.open <= o.sl : b.open >= o.sl;
          closePart(t, gapSL ? b.open : o.sl, 1, 'SL', true);
        }
      } else if (intraday) {
        const m0 = nyMinutes(b.time), m1 = nyMinutes(b.time + stepMs);
        if (m0 < 16 * 60 && (m1 >= 16 * 60 || m1 < m0)) pend = null;
      }
    }

    // ---------- 3. Новий сигнал після закриття бару t ----------
    while (sweepPtr < sweeps.length && sweeps[sweepPtr].index < t - P.sweepLookback) sweepPtr++;
    if (pos || pend) continue;
    if (C && cs) {
      const d = cs.sig[t] as Dir | 0;
      if (d === 0) continue;
      if (e200 && !(d === 1 ? b.close > e200[t] : b.close < e200[t])) continue;
      if (P.useHtfBias && htfBias[t] !== d) continue;
      if (intraday && P.killzones !== 'ANY' && !P.killzones.includes(det.session[t] as never)) continue;
      const closeT = b.time + stepMs;
      if (P.newsMode === 'BLOCK' && hasNewsIn(news, closeT - winMs, closeT + winMs)) continue;
      // intraday: не відкривати позицію на останньому барі перед 16:00 NY (її одразу закрив би EOD)
      if (intraday && stepMs < 86_400_000) {
        const m1 = nyMinutes(closeT), m2 = nyMinutes(closeT + stepMs);
        if (m1 < 16 * 60 && (m2 >= 16 * 60 || m2 < m1)) continue;
      }
      const structural = d === 1 ? cs.slLong[t] : cs.slShort[t];
      const sl = Number.isNaN(structural) ? b.close - d * P.classic!.slAtr * atr : structural;
      const risk = d * (b.close - sl);
      if (!(risk > 0.15 * atr && risk < 8 * atr)) continue;
      pend = { dir: d, entry: b.close, sl, tp: NaN, partial: null, createdAt: t, expiresAt: t + 1, eventId: -1, zoneId: null, sweepId: null, market: true };
      continue;
    }
    const evs = idx.structureAt.get(t);
    if (!evs) continue;
    for (let e = evs.length - 1; e >= 0; e--) {
      const ev = evs[e];
      if (!triggerMatches(P.trigger, ev.type)) continue;
      const d = ev.dir;
      if (P.useHtfBias && htfBias[t] !== d) continue;
      if (intraday && P.killzones !== 'ANY' && !P.killzones.includes(det.session[t] as never)) continue;
      const closeT = b.time + stepMs;
      if (P.newsMode === 'BLOCK' && hasNewsIn(news, closeT - winMs, closeT + winMs)) continue;
      let sweepId: number | null = null;
      if (P.requireSweep) {
        for (let k = sweepPtr; k < sweeps.length && sweeps[k].index <= t; k++) {
          if (sweeps[k].dir === d) sweepId = sweeps[k].id;
        }
        if (sweepId === null) continue;
      }
      const setup = buildEntry(ctx, P, ev, t);
      if (!setup) continue;
      pend = {
        dir: d, entry: setup.entry, sl: setup.sl, tp: setup.tp, partial: setup.partial,
        createdAt: t, expiresAt: t + P.orderExpiryBars, eventId: ev.id, zoneId: setup.zoneId, sweepId,
      };
      break;
    }
  }
  return trades;
}

export function triggerMatches(want: StrategyParams['trigger'], got: string): boolean {
  if (want === 'BOS') return got === 'BOS';
  if (want === 'MSS') return got === 'MSS';
  return got === 'CHoCH' || got === 'MSS'; // CHoCH = будь-яка перша зміна характеру (MSS — її підтверджений підвид)
}

/** Побудова ліміт-входу, SL і TP від тригера на барі t */
export function buildEntry(ctx: BacktestContext, P: StrategyParams, ev: DetectorResult['structure'][number], t: number) {
  const { bars, det, idx } = ctx;
  const d = ev.dir;
  const atr = det.atr[t];
  const close = bars[t].close;
  const buf = P.slBufferAtr * atr;
  let zone: Zone | null = null;
  let entry: number, sl: number;
  const legRange = Math.abs(ev.legExtreme - ev.legOrigin);
  if (legRange <= 0) return null;

  if (P.entry === 'OTE') {
    const lvl = P.entryLevel === 'MID' ? 0.705 : 0.618;
    entry = ev.legExtreme - d * lvl * legRange;
    sl = ev.legOrigin - d * buf;
  } else {
    if (P.entry === 'FVG') zone = ev.fvgInLeg !== null ? idx.zoneById.get(ev.fvgInLeg) ?? null : null;
    else if (P.entry === 'OB') zone = ev.obId !== null ? idx.zoneById.get(ev.obId) ?? null : null;
    else {
      // BREAKER: останній живий breaker у напрямку угоди, що лежить "за" ціною
      for (let k = det.zones.length - 1; k >= 0; k--) {
        const z = det.zones[k];
        if (z.confirmedAt > t) continue;
        if (t - z.confirmedAt > 200) break;
        if (z.kind === 'BREAKER' && z.dir === d && zoneActiveAt(z, t) && (d === 1 ? z.top < close : z.bottom > close)) { zone = z; break; }
      }
    }
    if (!zone || !zoneActiveAt(zone, t)) return null;
    entry = P.entryLevel === 'MID' ? (zone.top + zone.bottom) / 2 : d === 1 ? zone.top : zone.bottom;
    const zoneFar = d === 1 ? zone.bottom : zone.top;
    sl = P.entry === 'BREAKER' ? zoneFar - d * buf : (d === 1 ? Math.min(zoneFar, ev.legOrigin) : Math.max(zoneFar, ev.legOrigin)) - d * buf;
  }
  // ліміт має бути "за" поточною ціною
  if (d * (close - entry) <= 0) return null;
  const risk = d * (entry - sl);
  if (!(risk > 0.15 * atr && risk < 8 * atr)) return null;
  // Premium/Discount: long лише в Discount ноги (< 0.5), short лише в Premium
  if (P.usePremiumDiscount) {
    const eq = ev.legOrigin + d * 0.5 * legRange;
    if (d * (entry - eq) > 0) return null;
  }
  let tp: number;
  if (P.tpMode === 'RR') tp = entry + d * P.rr * risk;
  else {
    let best: number | null = null;
    for (const l of det.liquidity) {
      if (l.side !== (d === 1 ? 'BSL' : 'SSL') || !levelActiveAt(l, t)) continue;
      const rr = (d * (l.price - entry)) / risk;
      if (rr >= P.minRR && rr <= 10 && (best === null || d * (l.price - best) < 0)) best = l.price;
    }
    if (best === null) return null;
    tp = best;
  }
  if ((d * (tp - entry)) / risk < Math.min(P.minRR, P.tpMode === 'RR' ? P.rr : P.minRR)) return null;
  const partial = P.partialAtR !== null && P.partialAtR * risk < d * (tp - entry) ? entry + d * P.partialAtR * risk : null;
  return { entry, sl, tp, partial, zoneId: zone ? zone.id : null };
}
