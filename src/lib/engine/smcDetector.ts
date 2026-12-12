import type {
  Bar, DetectorConfig, DetectorResult, Dir, LiquidityLevel, LiquiditySource, Regime, Session,
  StructureEvent, StructureType, SweepEvent, Swing, Zone,
} from '../types';
import { sessionOf, tradingDayKey, tradingWeekKey } from '../time';

/**
 * smcDetector — ПОТОКОВИЙ (bar-by-bar) детектор SMC/ICT строго за глосарієм.
 *
 * Гарантія відсутності lookahead: обробка бару i використовує лише бари [0..i].
 * Кожна подія отримує confirmedAt (бар, після закриття якого вона відома).
 * Поля життєвого циклу (brokenAt, mitigatedAt, invalidatedAt, sweptAt, toIndex) —
 * це індекси МАЙБУТНІХ барів відносно створення; споживач на барі t зобов'язаний
 * порівнювати їх з t (див. helpers isActiveAt / knownAt нижче).
 * Ніколи не змінюємо "ціну/межі" вже опублікованої події — лише закриваємо її й створюємо нову.
 *
 * Тест інваріантності префікса (tests/lookahead.test.ts): detect(bars[0..t]) і detect(bars)
 * дають ідентичні множини подій з confirmedAt <= t.
 */

export const DEFAULT_DETECTOR: DetectorConfig = {
  swingN: 3,
  atrPeriod: 14,
  displacementBodyAtr: 1.0,
  minFvgAtr: 0.15,
  eqTolAtr: 0.1,
  mssSweepLookback: 20,
  obLookback: 30,
};

const LEVEL_MAX_AGE = 600; // барів: старіші рівні ліквідності знімаються з моніторингу
const ZONE_MAX_AGE = 800;

export function computeATR(bars: Bar[], period: number): number[] {
  const atr = new Array<number>(bars.length);
  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const pc = i > 0 ? bars[i - 1].close : b.open;
    const tr = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
    if (i < period) {
      sum += tr;
      atr[i] = sum / (i + 1);
    } else {
      atr[i] = (atr[i - 1] * (period - 1) + tr) / period; // Wilder
    }
  }
  return atr;
}

export function detectSMC(bars: Bar[], cfg: Partial<DetectorConfig> = {}): DetectorResult {
  const C: DetectorConfig = { ...DEFAULT_DETECTOR, ...cfg };
  const n = bars.length;
  const N = C.swingN;
  const atr = computeATR(bars, C.atrPeriod);
  const stepMs = n > 1 ? bars[1].time - bars[0].time : 86_400_000;
  const intraday = stepMs < 86_400_000;
  const sessionTf = stepMs <= 3_600_000; // сесійні рівні та killzones — лише для 5M–1H

  const swings: Swing[] = [];
  const structure: StructureEvent[] = [];
  const zones: Zone[] = [];
  const liquidity: LiquidityLevel[] = [];
  const sweeps: SweepEvent[] = [];
  const trend = new Int8Array(n);
  const rangeLow = new Float64Array(n).fill(NaN);
  const rangeHigh = new Float64Array(n).fill(NaN);
  const session: (Session | null)[] = new Array(n).fill(null);
  const regime: Regime[] = new Array(n).fill('RANGE');
  const dayIndex = new Int32Array(n);
  const weekIndex = new Int32Array(n);

  let ids = 1;
  let curTrend: 0 | 1 | -1 = 0;
  let lastSH: Swing | null = null; // останній підтверджений непробитий swing high
  let lastSL: Swing | null = null;
  let lastSHAny: Swing | null = null; // останній підтверджений (для діапазону P/D)
  let lastSLAny: Swing | null = null;

  const activeLevels: LiquidityLevel[] = [];
  const activeZones: Zone[] = [];
  const obSweepSince = new Map<number, boolean>(); // OB id → чи було зняття ліквідності після підтвердження

  // для денних/тижневих/сесійних рівнів
  let curDayKey = NaN, dayHi = -Infinity, dayLo = Infinity;
  let curWeekKey = NaN, wkHi = -Infinity, wkLo = Infinity;
  let curSess: Session | null = null, sessHi = -Infinity, sessLo = Infinity;

  const addLevel = (side: 'BSL' | 'SSL', source: LiquiditySource, price: number, fromIndex: number) => {
    const lv: LiquidityLevel = { id: ids++, side, source, price, fromIndex };
    liquidity.push(lv);
    activeLevels.push(lv);
    return lv;
  };

  for (let i = 0; i < n; i++) {
    const b = bars[i];
    const a = atr[i];

    // ---------- 0. Календарні межі та рівні PDH/PDL, PWH/PWL ----------
    const dk = tradingDayKey(b.time);
    const wk = tradingWeekKey(b.time);
    dayIndex[i] = dk;
    weekIndex[i] = wk;
    if (dk !== curDayKey) {
      if (Number.isFinite(curDayKey) && intraday) {
        addLevel('BSL', 'PDH', dayHi, i);
        addLevel('SSL', 'PDL', dayLo, i);
      }
      curDayKey = dk; dayHi = -Infinity; dayLo = Infinity;
    }
    if (wk !== curWeekKey) {
      if (Number.isFinite(curWeekKey) && bars[1] && bars[1].time - bars[0].time < 7 * 86_400_000) {
        addLevel('BSL', 'PWH', wkHi, i);
        addLevel('SSL', 'PWL', wkLo, i);
      }
      curWeekKey = wk; wkHi = -Infinity; wkLo = Infinity;
    }
    // сесійні хай/лой (Asia / London / NY AM) — доступні після завершення сесії
    const s = sessionTf ? sessionOf(b.time) : null;
    session[i] = s;
    if (s !== curSess) {
      if (curSess && curSess !== 'NY_PM' && Number.isFinite(sessHi)) {
        const tag = curSess === 'ASIA' ? 'ASIA' : curSess === 'LONDON' ? 'LONDON' : 'NY';
        addLevel('BSL', `${tag}_H` as LiquiditySource, sessHi, i);
        addLevel('SSL', `${tag}_L` as LiquiditySource, sessLo, i);
      }
      curSess = s; sessHi = -Infinity; sessLo = Infinity;
    }

    // ---------- 1. Зняття ліквідності / пробій рівнів на барі i ----------
    for (let k = activeLevels.length - 1; k >= 0; k--) {
      const lv = activeLevels[k];
      if (lv.fromIndex > i) continue;
      let done = false;
      if (lv.side === 'BSL') {
        if (b.high > lv.price) {
          if (b.close < lv.price) {
            lv.sweptAt = i;
            const sw: SweepEvent = { id: ids++, side: 'BSL', dir: -1, index: i, confirmedAt: i, level: lv.price, source: lv.source, levelId: lv.id };
            sweeps.push(sw);
          } else lv.brokenAt = i;
          done = true;
        }
      } else if (b.low < lv.price) {
        if (b.close > lv.price) {
          lv.sweptAt = i;
          sweeps.push({ id: ids++, side: 'SSL', dir: 1, index: i, confirmedAt: i, level: lv.price, source: lv.source, levelId: lv.id });
        } else lv.brokenAt = i;
        done = true;
      }
      if (!done && i - lv.fromIndex > LEVEL_MAX_AGE) done = true;
      if (done) {
        lv.toIndex = i;
        activeLevels.splice(k, 1);
      }
    }
    // позначаємо свінги, рівні яких знято
    if (sweeps.length && sweeps[sweeps.length - 1].index === i) {
      for (const sw of swings) {
        if (sw.sweptAt === undefined && sw.brokenAt === undefined && sw.confirmedAt < i) {
          if (sw.kind === 'high' && b.high > sw.price && b.close < sw.price) sw.sweptAt = i;
          if (sw.kind === 'low' && b.low < sw.price && b.close > sw.price) sw.sweptAt = i;
        }
      }
    }
    const lastSweepIdx = sweeps.length;

    // ---------- 2. Життєвий цикл зон (FVG / OB / Breaker), підтверджених ДО бару i ----------
    for (let k = activeZones.length - 1; k >= 0; k--) {
      const z = activeZones[k];
      if (z.confirmedAt >= i) continue;
      if (z.mitigatedAt === undefined) {
        if ((z.dir === 1 && b.low <= z.top) || (z.dir === -1 && b.high >= z.bottom)) z.mitigatedAt = i;
      }
      // фіксуємо, чи було зняття ліквідності після підтвердження OB (для Breaker)
      if (z.kind === 'OB' && sweeps.length && sweeps[sweeps.length - 1].index === i) {
        const sw = sweeps[sweeps.length - 1];
        if (sw.dir !== z.dir) obSweepSince.set(z.id, true);
      }
      const inval = z.dir === 1 ? b.close < z.bottom : b.close > z.top;
      if (inval) {
        z.invalidatedAt = i;
        activeZones.splice(k, 1);
        if (z.kind === 'OB') {
          const body = Math.abs(b.close - b.open);
          const impulsive = body >= C.displacementBodyAtr * a;
          // Breaker: невдалий OB, імпульсно пробитий у протилежний бік після зняття ліквідності
          if (impulsive && obSweepSince.get(z.id)) {
            const br: Zone = { id: ids++, kind: 'BREAKER', dir: (-z.dir) as Dir, top: z.top, bottom: z.bottom, index: z.index, confirmedAt: i, sourceId: z.id };
            zones.push(br);
            activeZones.push(br);
          }
        }
        continue;
      }
      if (i - z.confirmedAt > ZONE_MAX_AGE) activeZones.splice(k, 1);
    }

    // ---------- 3. FVG (3 свічки: i-2, i-1, i) ----------
    if (i >= 2) {
      const c1 = bars[i - 2], c2 = bars[i - 1], c3 = b;
      if (c3.low > c1.high && c2.close > c2.open && c3.low - c1.high >= C.minFvgAtr * a) {
        const z: Zone = { id: ids++, kind: 'FVG', dir: 1, top: c3.low, bottom: c1.high, index: i - 2, confirmedAt: i };
        zones.push(z); activeZones.push(z);
      } else if (c3.high < c1.low && c2.close < c2.open && c1.low - c3.high >= C.minFvgAtr * a) {
        const z: Zone = { id: ids++, kind: 'FVG', dir: -1, top: c1.low, bottom: c3.high, index: i - 2, confirmedAt: i };
        zones.push(z); activeZones.push(z);
      }
    }

    // ---------- 4. Структура: пробій тілом (close) останнього підтвердженого свінгу ----------
    const tryBreak = (dir: Dir) => {
      const sw = dir === 1 ? lastSH : lastSL;
      if (!sw) return;
      const broke = dir === 1 ? b.close > sw.price : b.close < sw.price;
      if (!broke) return;
      sw.brokenAt = i;
      // нога імпульсу: від екстремуму після свінгу до бару пробою
      let oIdx = sw.index;
      for (let j = sw.index; j <= i; j++) {
        if (dir === 1 ? bars[j].low < bars[oIdx].low : bars[j].high > bars[oIdx].high) oIdx = j;
      }
      const origin = dir === 1 ? bars[oIdx].low : bars[oIdx].high;
      let extreme = dir === 1 ? -Infinity : Infinity;
      for (let j = oIdx; j <= i; j++) extreme = dir === 1 ? Math.max(extreme, bars[j].high) : Math.min(extreme, bars[j].low);
      // displacement: тіло >= k*ATR у напрямку пробою в межах ноги
      let disp = false, dispStart = -1;
      for (let j = oIdx; j <= i; j++) {
        const body = (bars[j].close - bars[j].open) * dir;
        if (body >= C.displacementBodyAtr * atr[j]) { disp = true; if (dispStart < 0) dispStart = j; }
      }
      // FVG у нозі (підтверджений не пізніше i, утворений після origin)
      let fvg: Zone | null = null;
      for (let k = zones.length - 1; k >= 0; k--) {
        const z = zones[k];
        if (z.confirmedAt > i) continue;
        if (z.confirmedAt < oIdx) break; // зони додаються в порядку confirmedAt
        if (z.kind === 'FVG' && z.dir === dir && z.index >= oIdx - 1) { fvg = z; break; }
      }
      // sweep протилежної ліквідності перед зламом
      let sweepId: number | null = null;
      for (let k = lastSweepIdx - 1; k >= 0; k--) {
        const swp = sweeps[k];
        if (swp.index < i - C.mssSweepLookback) break;
        if (swp.dir === dir) { sweepId = swp.id; break; }
      }
      let type: StructureType;
      if (curTrend === dir || curTrend === 0) type = 'BOS';
      else type = disp && fvg ? 'MSS' : 'CHoCH';

      const ev: StructureEvent = {
        id: ids++, type, dir, index: i, confirmedAt: i, level: sw.price, swingIndex: sw.index,
        legOriginIndex: oIdx, legOrigin: origin, legExtreme: extreme, displacement: disp,
        fvgInLeg: fvg ? fvg.id : null, sweepBefore: sweepId, obId: null,
      };
      // Order Block: остання протилежна свічка перед імпульсом, що дав BOS/MSS і залишив FVG
      if (fvg && (type === 'BOS' || type === 'MSS')) {
        const impulseStart = dispStart >= 0 ? dispStart : fvg.index + 1;
        for (let j = impulseStart - 1; j >= Math.max(0, oIdx - 3, i - C.obLookback); j--) {
          const isOpp = dir === 1 ? bars[j].close < bars[j].open : bars[j].close > bars[j].open;
          if (isOpp) {
            const ob: Zone = { id: ids++, kind: 'OB', dir, top: bars[j].high, bottom: bars[j].low, index: j, confirmedAt: i, sourceId: ev.id };
            zones.push(ob); activeZones.push(ob);
            ev.obId = ob.id;
            break;
          }
        }
      }
      structure.push(ev);
      curTrend = dir;
      if (dir === 1) lastSH = null; else lastSL = null;
    };
    tryBreak(1);
    tryBreak(-1);

    // ---------- 5. Підтвердження свінгу c = i - N (потрібні N барів праворуч) ----------
    const c = i - N;
    if (c >= N) {
      let isH = true, isL = true;
      for (let k = 1; k <= N; k++) {
        if (!(bars[c].high > bars[c - k].high && bars[c].high > bars[c + k].high)) isH = false;
        if (!(bars[c].low < bars[c - k].low && bars[c].low < bars[c + k].low)) isL = false;
      }
      if (isH) {
        const sw: Swing = { kind: 'high', index: c, confirmedAt: i, price: bars[c].high };
        swings.push(sw);
        lastSH = sw; lastSHAny = sw;
        // рівні максимуми (EQH) — сильніша BSL
        const tol = C.eqTolAtr * a;
        const eq = activeLevels.find((l) => l.side === 'BSL' && (l.source === 'SWING' || l.source === 'EQH') && Math.abs(l.price - sw.price) <= tol);
        if (eq) { eq.toIndex = i; activeLevels.splice(activeLevels.indexOf(eq), 1); addLevel('BSL', 'EQH', Math.max(eq.price, sw.price), i + 1); }
        else addLevel('BSL', 'SWING', sw.price, i + 1);
      }
      if (isL) {
        const sw: Swing = { kind: 'low', index: c, confirmedAt: i, price: bars[c].low };
        swings.push(sw);
        lastSL = sw; lastSLAny = sw;
        const tol = C.eqTolAtr * a;
        const eq = activeLevels.find((l) => l.side === 'SSL' && (l.source === 'SWING' || l.source === 'EQL') && Math.abs(l.price - sw.price) <= tol);
        if (eq) { eq.toIndex = i; activeLevels.splice(activeLevels.indexOf(eq), 1); addLevel('SSL', 'EQL', Math.min(eq.price, sw.price), i + 1); }
        else addLevel('SSL', 'SWING', sw.price, i + 1);
      }
    }

    // ---------- 6. Оновлення сесійних/денних екстремумів (після перевірок) ----------
    dayHi = Math.max(dayHi, b.high); dayLo = Math.min(dayLo, b.low);
    wkHi = Math.max(wkHi, b.high); wkLo = Math.min(wkLo, b.low);
    if (s) { sessHi = Math.max(sessHi, b.high); sessLo = Math.min(sessLo, b.low); }

    // ---------- 7. Стан після бару i ----------
    trend[i] = curTrend;
    rangeLow[i] = lastSLAny ? lastSLAny.price : NaN;
    rangeHigh[i] = lastSHAny ? lastSHAny.price : NaN;
    regime[i] = classifyRegime(bars, atr, i);
  }

  return { config: C, atr, swings, structure, zones, liquidity, sweeps, trend, rangeLow, rangeHigh, session, regime, dayIndex, weekIndex };
}

/** Режим ринку на барі i (лише минулі дані): HIGH_VOL / TREND / RANGE */
function classifyRegime(bars: Bar[], atr: number[], i: number): Regime {
  const L = 20;
  if (i < 100) return 'RANGE';
  let avg = 0;
  for (let k = i - 99; k <= i; k++) avg += atr[k];
  avg /= 100;
  if (atr[i] > 1.6 * avg) return 'HIGH_VOL';
  let path = 0;
  for (let k = i - L + 1; k <= i; k++) path += Math.abs(bars[k].close - bars[k - 1].close);
  const er = path > 0 ? Math.abs(bars[i].close - bars[i - L].close) / path : 0;
  return er > 0.3 ? 'TREND' : 'RANGE';
}

// ---------- Helpers для споживачів (стратегії, UI) ----------
/** Зона "жива" на барі t: підтверджена і ще не інвалідована */
export function zoneActiveAt(z: Zone, t: number): boolean {
  return z.confirmedAt <= t && (z.invalidatedAt === undefined || z.invalidatedAt > t);
}
export function levelActiveAt(l: LiquidityLevel, t: number): boolean {
  return l.fromIndex <= t && (l.toIndex === undefined || l.toIndex > t);
}

/** Індекси подій за confirmedAt для O(1)-доступу в бектесті */
export interface DetectorIndex {
  structureAt: Map<number, StructureEvent[]>;
  zoneById: Map<number, Zone>;
  sweepsSorted: SweepEvent[];
}
export function indexDetector(d: DetectorResult): DetectorIndex {
  const structureAt = new Map<number, StructureEvent[]>();
  for (const e of d.structure) {
    const arr = structureAt.get(e.confirmedAt) ?? [];
    arr.push(e);
    structureAt.set(e.confirmedAt, arr);
  }
  const zoneById = new Map<number, Zone>();
  for (const z of d.zones) zoneById.set(z.id, z);
  return { structureAt, zoneById, sweepsSorted: d.sweeps };
}
