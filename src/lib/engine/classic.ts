import type { Bar, ClassicKind, ClassicSetup, Concept, DetectorResult, StrategyParams, TradeStyle } from '../types';
import { bollinger, ema, highest, ichimoku, lowest, macdLine, priorDayProfile, rsi, sma, supertrend } from './indicators';

/**
 * Класичні (не-SMC) стратегії: тренд, пробій, повернення до середнього, price action.
 *
 * Сигнал формується на ЗАКРИТТІ бару t лише з барів 0..t (індикатори без зсуву вперед),
 * вхід — ринковий на відкритті бару t+1 (у бектесті). Вихід за сигналом теж визначається на закритті
 * бару і виконується за ціною закриття з проковзуванням — так само, як TIME/EOD-виходи SMC-стратегій.
 * Префікс-інваріантність перевіряє tests/classic.test.ts.
 */

export interface ClassicSignals {
  /** 1 — long, -1 — short, 0 — немає сигналу на закритті бару t */
  sig: Int8Array;
  /** 1 — закрити long на закритті t; так само exitShort */
  exitLong: Uint8Array;
  exitShort: Uint8Array;
  /** структурний SL для сигналу на t (NaN — використовувати slAtr × ATR) */
  slLong: Float64Array;
  slShort: Float64Array;
  /** чи є у стратегії власний сигнал виходу (режим exit = SIGNAL) */
  hasExit: boolean;
}

export interface ClassicInfo {
  concept: Exclude<Concept, 'SMC'>;
  title: string;
  /** коротка назва з параметрами для рядка рейтингу */
  label: (a: number, b: number) => string;
  /** правила простою мовою (для довідника на сайті) */
  rules: string;
  /** варіанти (a, b) для пошуку — класичні загальновживані значення, не підібрані під дані */
  variants: [number, number][];
  styles: TradeStyle[];
  /** структурний SL (за екстремумом патерну), а не k × ATR */
  structuralSl?: boolean;
  /** потрібні сесії (лише ТФ ≤ 1H) */
  needsSessions?: boolean;
  /** власний фільтр тренду вже вбудований (EMA200-перемикач не пропонується) */
  builtInFilter?: boolean;
  /** SL за замовчуванням, ATR */
  slAtr: number;
}

const BOTH: TradeStyle[] = ['Intraday', 'Swing'];

export const CLASSIC_INFO: Record<ClassicKind, ClassicInfo> = {
  EMA_CROSS: {
    concept: 'TREND', title: 'Перетин EMA', label: (a, b) => `EMA ${a}/${b} cross`, variants: [[9, 21], [20, 50], [50, 200]], styles: BOTH, slAtr: 2,
    rules: 'Long, коли швидка EMA перетинає повільну знизу вгору (short — навпаки). Вихід за сигналом — зворотний перетин.',
  },
  MACD: {
    concept: 'TREND', title: 'MACD', label: (a, b) => `MACD ${a}/${b}/9 cross`, variants: [[12, 26]], styles: BOTH, slAtr: 2,
    rules: 'Long, коли лінія MACD (EMA12 − EMA26) перетинає сигнальну EMA9 знизу вгору (short — навпаки). Вихід — зворотний перетин.',
  },
  SUPERTREND: {
    concept: 'TREND', title: 'Supertrend', label: (a, b) => `Supertrend ${a}×${b}`, variants: [[10, 3], [10, 2]], styles: BOTH, slAtr: 2,
    rules: 'Long, коли Supertrend (ATR-канал) перемикається вгору — закриття вище верхньої смуги; short — навпаки. Вихід — зворотне перемикання.',
  },
  ICHIMOKU: {
    concept: 'TREND', title: 'Ichimoku (TK-cross)', label: (a, b) => `Ichimoku TK ${a}/${b}`, variants: [[9, 26]], styles: BOTH, slAtr: 2, builtInFilter: true,
    rules: 'Long, коли Tenkan перетинає Kijun знизу вгору і закриття вище хмари (хмара на барі t — з даних t − 26, без заглядання вперед). Вихід — закриття за Kijun.',
  },
  DONCHIAN: {
    concept: 'BREAKOUT', title: 'Donchian / Turtle', label: (a, b) => `Donchian ${a}/${b} (Turtle)`, variants: [[20, 10], [55, 20]], styles: BOTH, slAtr: 2,
    rules: 'Long, коли закриття вище максимуму попередніх N барів (класика «черепах»: 20 або 55). Вихід — закриття нижче мінімуму попередніх 10/20 барів.',
  },
  BB_SQUEEZE: {
    concept: 'BREAKOUT', title: 'Bollinger squeeze', label: (a, b) => `BB ${a}/${b} squeeze breakout`, variants: [[20, 2]], styles: BOTH, slAtr: 2,
    rules: 'Ширина смуг Боллінджера біля мінімуму за 120 барів (стиснення волатильності), потім закриття за верхньою/нижньою смугою. Вихід — повернення до середньої лінії.',
  },
  ORB: {
    concept: 'BREAKOUT', title: 'Opening Range Breakout', label: (a) => `ORB ${a} хв (LO/NY)`, variants: [[30, 0], [60, 0]], styles: ['Intraday'], slAtr: 1,
    structuralSl: true, needsSessions: true,
    rules: 'Діапазон перших 30/60 хв Лондона та Нью-Йорка; перше закриття за його межею — вхід у бік пробою, SL за протилежною межею. Лише 5M–1H.',
  },
  RSI2: {
    concept: 'MEANREV', title: 'RSI(2) Connors', label: (a, b) => `RSI(${a}) < ${b} над SMA200`, variants: [[2, 10], [2, 5]], styles: BOTH, slAtr: 2.5, builtInFilter: true,
    rules: 'Відкат у тренді: long, коли RSI(2) нижче 10 (5), а ціна вище SMA200; short — RSI(2) вище 90 (95) під SMA200. Вихід — закриття за SMA5.',
  },
  RSI_REV: {
    concept: 'MEANREV', title: 'RSI 30/70 розворот', label: (a, b) => `RSI(${a}) ${b}/${100 - b} reversal`, variants: [[14, 30]], styles: BOTH, slAtr: 2,
    rules: 'Long, коли RSI(14) повертається вгору через 30 (вихід із перепроданості); short — вниз через 70. Вихід — RSI перетинає 50.',
  },
  BB_REVERT: {
    concept: 'MEANREV', title: 'Bollinger повернення', label: (a, b) => `BB ${a}/${b} reversion`, variants: [[20, 2], [20, 2.5]], styles: BOTH, slAtr: 2,
    rules: 'Закриття за нижньою смугою, а наступне — знову всередині: long (short — дзеркально). Вихід — дотик середньої лінії (SMA20).',
  },
  PIN_BAR: {
    concept: 'PRICE_ACTION', title: 'Пін-бар', label: (a) => `Pin bar @ ${a}-bar extreme`, variants: [[20, 0.66]], styles: BOTH, slAtr: 1, structuralSl: true,
    rules: 'Свічка з тінню ≥ 2/3 діапазону, що оновила мінімум (максимум) 20 барів і закрилась у верхній (нижній) третині — відмова від рівня. SL за тінню.',
  },
  ENGULFING: {
    concept: 'PRICE_ACTION', title: 'Поглинання', label: (a) => `Engulfing @ ${a}-bar extreme`, variants: [[10, 0]], styles: BOTH, slAtr: 1, structuralSl: true,
    rules: 'Бичаче поглинання (тіло перекриває тіло попередньої ведмежої свічки) біля мінімуму 10 барів; ведмеже — дзеркально. SL за екстремумом пари свічок.',
  },
  AMT_VA_RETURN: {
    concept: 'AMT', title: 'Повернення у value (правило 80%)', label: (a) => `AMT: повернення у Value Area (${a} закр.)`, variants: [[1, 0], [2, 0]], styles: BOTH, slAtr: 1,
    structuralSl: true, needsSessions: true,
    rules: 'День відкрився поза Value Area попереднього дня, потім 1–2 закриття поспіль усередині неї — ринок «прийняв» старе value: вхід у бік протилежної межі. SL за екстремумом дня. Вихід за сигналом — закриття за протилежною межею VA.',
  },
  AMT_VA_ACCEPT: {
    concept: 'AMT', title: 'Прийняття за межами value', label: (a) => `AMT: прийняття поза VA (${a} закр.)`, variants: [[2, 0], [3, 0]], styles: BOTH, slAtr: 1.5,
    needsSessions: true,
    rules: 'День відкрився всередині Value Area попереднього дня, потім 2–3 закриття поспіль за її межею — баланс зламано, ринок шукає нове value (ініціативна активність): вхід у бік виходу. Вихід за сигналом — повернення всередину VA.',
  },
  AMT_FAILED_AUCTION: {
    concept: 'AMT', title: 'Невдалий аукціон', label: (_a, b) => `AMT: failed auction за ${b ? 'VAH/VAL' : 'PDH/PDL'}`, variants: [[0, 0], [0, 1]], styles: BOTH, slAtr: 1,
    structuralSl: true, needsSessions: true,
    rules: 'Ціна виходить за максимум/мінімум (або VAH/VAL) попереднього дня, але свічка закривається назад усередині Value Area — продовження аукціону не знайшло учасників: вхід назад. SL за екстремумом свічки. Вихід за сигналом — дотик POC.',
  },
  INSIDE_BAR: {
    concept: 'PRICE_ACTION', title: 'Inside bar пробій', label: () => 'Inside bar breakout', variants: [[0, 0]], styles: BOTH, slAtr: 1, structuralSl: true,
    rules: 'Свічка всередині попередньої («материнської»); вхід, коли наступна закривається за межею материнської. SL за протилежною межею материнської свічки.',
  },
};

export const CONCEPT_INFO: Record<Concept, { title: string; short: string; idea: string; when: string }> = {
  SMC: {
    title: 'SMC / ICT', short: 'SMC',
    idea: 'Структура ринку (BOS / CHoCH / MSS), зняття ліквідності, вхід лімітом від зон FVG / Order Block / Breaker / OTE.',
    when: 'Будь-який режим; найбільше залежить від якості визначення свінгів.',
  },
  TREND: {
    title: 'Слідування за трендом', short: 'Тренд',
    idea: 'Входити в бік уже початого руху за ковзними середніми / ATR-каналами й тримати, доки тренд не зламається.',
    when: 'Тривалі спрямовані рухи; у боковику дає серії дрібних збитків.',
  },
  BREAKOUT: {
    title: 'Пробій діапазону', short: 'Пробій',
    idea: 'Вхід, коли ціна виходить за межі недавнього діапазону (канал Дончіана, стиснення Боллінджера, діапазон відкриття сесії).',
    when: 'Після періодів стиснення волатильності; хибні пробої — головний ризик.',
  },
  MEANREV: {
    title: 'Повернення до середнього', short: 'Mean rev.',
    idea: 'Ціна, що надто далеко відійшла від середнього (RSI, смуги Боллінджера), схильна повертатися — вхід проти короткого руху.',
    when: 'Боковик або відкати в тренді; у сильному тренді збитки можуть бути великими.',
  },
  PRICE_ACTION: {
    title: 'Price action патерни', short: 'Price action',
    idea: 'Свічкові патерни відмови та стиснення (пін-бар, поглинання, inside bar) біля локальних екстремумів.',
    when: 'Біля значущих рівнів; без контексту патерни часто випадкові.',
  },
  AMT: {
    title: 'Auction Market Theory', short: 'AMT',
    idea: 'Ринок — аукціон, що шукає справедливу ціну. Профіль попереднього дня (POC — ціна, де ринок провів найбільше часу; Value Area — 70% часу) показує прийняте value; вихід за нього або прийнятий (дисбаланс, тренд), або відхилений (повернення в баланс).',
    when: 'Внутрішньоденно на 5M–1H; профіль будується за часом на ціні (TPO), тож працює і без обсягу.',
  },
};

export const CONCEPT_ORDER: Concept[] = ['SMC', 'TREND', 'BREAKOUT', 'MEANREV', 'PRICE_ACTION', 'AMT'];

export const conceptOf = (p: Pick<StrategyParams, 'concept'>): Concept => p.concept ?? 'SMC';

const cache = new WeakMap<DetectorResult, Map<string, ClassicSignals>>();

/** Сигнали класичної стратегії (кешуються на результат детектора: ATR і сесії беруться з нього) */
export function classicSignals(bars: Bar[], det: DetectorResult, c: Pick<ClassicSetup, 'kind' | 'a' | 'b'>): ClassicSignals {
  let m = cache.get(det);
  if (!m) { m = new Map(); cache.set(det, m); }
  const key = `${c.kind}|${c.a}|${c.b}|${bars.length}`;
  let s = m.get(key);
  if (!s) { s = computeSignals(bars, det, c); m.set(key, s); }
  return s;
}

const emaCache = new WeakMap<Bar[], Float64Array>();
/** EMA200 закриттів — фільтр тренду */
export function ema200(bars: Bar[]): Float64Array {
  let e = emaCache.get(bars);
  if (!e) { e = ema(bars.map((b) => b.close), 200); emaCache.set(bars, e); }
  return e;
}

export function computeSignals(bars: Bar[], det: DetectorResult, c: Pick<ClassicSetup, 'kind' | 'a' | 'b'>): ClassicSignals {
  const n = bars.length;
  const sig = new Int8Array(n), exitLong = new Uint8Array(n), exitShort = new Uint8Array(n);
  const slLong = new Float64Array(n).fill(NaN), slShort = new Float64Array(n).fill(NaN);
  const close = bars.map((b) => b.close);
  const { a, b } = c;
  let hasExit = true;
  const crosses = (x: ArrayLike<number>, y: ArrayLike<number>, t: number) => {
    if (t < 1 || Number.isNaN(x[t - 1]) || Number.isNaN(y[t - 1]) || Number.isNaN(x[t]) || Number.isNaN(y[t])) return 0;
    if (x[t] > y[t] && x[t - 1] <= y[t - 1]) return 1;
    if (x[t] < y[t] && x[t - 1] >= y[t - 1]) return -1;
    return 0;
  };
  const atr = det.atr;

  switch (c.kind) {
    case 'EMA_CROSS':
    case 'MACD': {
      let x: Float64Array, y: Float64Array;
      if (c.kind === 'EMA_CROSS') { x = ema(close, a); y = ema(close, b); } else { const m = macdLine(close, a, b, 9); x = m.macd; y = m.signal; }
      for (let t = 1; t < n; t++) {
        const k = crosses(x, y, t);
        sig[t] = k;
        if (k === -1) exitLong[t] = 1;
        if (k === 1) exitShort[t] = 1;
      }
      break;
    }
    case 'SUPERTREND': {
      const st = supertrend(bars, a, b);
      for (let t = 1; t < n; t++) {
        if (st.dir[t - 1] === 0 || st.dir[t] === st.dir[t - 1]) continue;
        sig[t] = st.dir[t];
        if (st.dir[t] === -1) exitLong[t] = 1; else exitShort[t] = 1;
      }
      break;
    }
    case 'ICHIMOKU': {
      const ic = ichimoku(bars, a, b);
      for (let t = 1; t < n; t++) {
        const k = crosses(ic.tenkan, ic.kijun, t);
        if (k === 1 && close[t] > ic.cloudTop[t]) sig[t] = 1;
        if (k === -1 && close[t] < ic.cloudBot[t]) sig[t] = -1;
        if (close[t] < ic.kijun[t]) exitLong[t] = 1;
        if (close[t] > ic.kijun[t]) exitShort[t] = 1;
      }
      break;
    }
    case 'DONCHIAN': {
      const hi = highest(bars, a), lo = lowest(bars, a), xhi = highest(bars, b), xlo = lowest(bars, b);
      for (let t = Math.max(a, b); t < n; t++) {
        // канал попередніх барів (без поточного)
        if (close[t] > hi[t - 1]) sig[t] = 1;
        else if (close[t] < lo[t - 1]) sig[t] = -1;
        if (close[t] < xlo[t - 1]) exitLong[t] = 1;
        if (close[t] > xhi[t - 1]) exitShort[t] = 1;
      }
      break;
    }
    case 'BB_SQUEEZE': {
      const bb = bollinger(close, a, b);
      const LB = 120;
      for (let t = LB + a; t < n; t++) {
        let mn = Infinity;
        for (let k = t - LB; k < t; k++) if (bb.width[k] < mn) mn = bb.width[k];
        let squeezed = false;
        for (let k = t - 5; k < t; k++) if (bb.width[k] <= mn * 1.1) squeezed = true;
        if (squeezed && close[t] > bb.upper[t] && close[t - 1] <= bb.upper[t - 1]) sig[t] = 1;
        else if (squeezed && close[t] < bb.lower[t] && close[t - 1] >= bb.lower[t - 1]) sig[t] = -1;
        if (close[t] < bb.mid[t]) exitLong[t] = 1;
        if (close[t] > bb.mid[t]) exitShort[t] = 1;
      }
      break;
    }
    case 'ORB': {
      hasExit = false;
      // крок ТФ — мінімальна різниця часу сусідніх барів (стійко до гепів на початку даних)
      let step = Infinity;
      for (let t = 1; t < Math.min(n, 50); t++) step = Math.min(step, bars[t].time - bars[t - 1].time);
      if (!Number.isFinite(step)) step = 0;
      let sess: string | null = null, start = 0, hi = -Infinity, lo = Infinity, done = false;
      for (let t = 0; t < n; t++) {
        const s = det.session[t];
        const open = s === 'LONDON' || s === 'NY_AM';
        if (s !== sess) { sess = s; start = bars[t].time; hi = -Infinity; lo = Infinity; done = !open; }
        if (!open || done) continue;
        if (bars[t].time + step <= start + a * 60_000) { hi = Math.max(hi, bars[t].high); lo = Math.min(lo, bars[t].low); continue; }
        if (!Number.isFinite(hi)) { done = true; continue; } // ТФ ширший за діапазон відкриття
        if (close[t] > hi) { sig[t] = 1; slLong[t] = lo - 0.1 * atr[t]; done = true; }
        else if (close[t] < lo) { sig[t] = -1; slShort[t] = hi + 0.1 * atr[t]; done = true; }
      }
      break;
    }
    case 'RSI2': {
      const r = rsi(close, a), s200 = sma(close, 200), s5 = sma(close, 5);
      for (let t = 1; t < n; t++) {
        if (Number.isNaN(r[t]) || Number.isNaN(s200[t])) continue;
        if (r[t] < b && close[t] > s200[t]) sig[t] = 1;
        else if (r[t] > 100 - b && close[t] < s200[t]) sig[t] = -1;
        if (close[t] > s5[t]) exitLong[t] = 1;
        if (close[t] < s5[t]) exitShort[t] = 1;
      }
      break;
    }
    case 'RSI_REV': {
      const r = rsi(close, a);
      for (let t = 1; t < n; t++) {
        if (Number.isNaN(r[t - 1])) continue;
        if (r[t - 1] <= b && r[t] > b) sig[t] = 1;
        else if (r[t - 1] >= 100 - b && r[t] < 100 - b) sig[t] = -1;
        if (r[t] >= 50) exitLong[t] = 1;
        if (r[t] <= 50) exitShort[t] = 1;
      }
      break;
    }
    case 'BB_REVERT': {
      const bb = bollinger(close, a, b);
      for (let t = a; t < n; t++) {
        if (close[t - 1] < bb.lower[t - 1] && close[t] > bb.lower[t]) sig[t] = 1;
        else if (close[t - 1] > bb.upper[t - 1] && close[t] < bb.upper[t]) sig[t] = -1;
        if (close[t] >= bb.mid[t]) exitLong[t] = 1;
        if (close[t] <= bb.mid[t]) exitShort[t] = 1;
      }
      break;
    }
    case 'PIN_BAR': {
      hasExit = false;
      for (let t = a; t < n; t++) {
        const x = bars[t], rng = x.high - x.low;
        if (!(rng > 0.5 * atr[t])) continue;
        let pl = Infinity, ph = -Infinity;
        for (let k = t - a; k < t; k++) { pl = Math.min(pl, bars[k].low); ph = Math.max(ph, bars[k].high); }
        const lowerWick = Math.min(x.open, x.close) - x.low, upperWick = x.high - Math.max(x.open, x.close);
        if (x.low < pl && lowerWick >= b * rng && Math.min(x.open, x.close) >= x.low + (2 / 3) * rng) { sig[t] = 1; slLong[t] = x.low - 0.1 * atr[t]; }
        else if (x.high > ph && upperWick >= b * rng && Math.max(x.open, x.close) <= x.high - (2 / 3) * rng) { sig[t] = -1; slShort[t] = x.high + 0.1 * atr[t]; }
      }
      break;
    }
    case 'ENGULFING': {
      hasExit = false;
      for (let t = a + 1; t < n; t++) {
        const p = bars[t - 1], x = bars[t];
        let pl = Infinity, ph = -Infinity;
        for (let k = t - 1 - a; k < t - 1; k++) { pl = Math.min(pl, bars[k].low); ph = Math.max(ph, bars[k].high); }
        const lo2 = Math.min(p.low, x.low), hi2 = Math.max(p.high, x.high);
        if (p.close < p.open && x.close > x.open && x.close >= p.open && x.open <= p.close && lo2 <= pl) { sig[t] = 1; slLong[t] = lo2 - 0.1 * atr[t]; }
        else if (p.close > p.open && x.close < x.open && x.close <= p.open && x.open >= p.close && hi2 >= ph) { sig[t] = -1; slShort[t] = hi2 + 0.1 * atr[t]; }
      }
      break;
    }
    case 'AMT_VA_RETURN':
    case 'AMT_VA_ACCEPT':
    case 'AMT_FAILED_AUCTION': {
      const pr = priorDayProfile(bars, det.dayIndex);
      let day = -1, openSide = 0, streak = 0, done = false, dHi = -Infinity, dLo = Infinity;
      for (let t = 0; t < n; t++) {
        const H = pr.vah[t], L = pr.val[t], P = pr.poc[t];
        if (Number.isNaN(H)) continue;
        const x = bars[t];
        if (pr.dayStart[t] !== day) {
          day = pr.dayStart[t]; streak = 0; done = false; dHi = -Infinity; dLo = Infinity;
          const o = bars[day].open;
          openSide = o > H ? 1 : o < L ? -1 : 0;
        }
        dHi = Math.max(dHi, x.high); dLo = Math.min(dLo, x.low);
        const cl = close[t];
        const inside = cl <= H && cl >= L;
        if (c.kind === 'AMT_VA_RETURN') {
          if (cl > H) exitLong[t] = 1;
          if (cl < L) exitShort[t] = 1;
          if (done || openSide === 0) continue;
          streak = inside ? streak + 1 : 0;
          if (streak >= a) {
            done = true;
            if (openSide === 1) { sig[t] = -1; slShort[t] = dHi + 0.1 * atr[t]; } else { sig[t] = 1; slLong[t] = dLo - 0.1 * atr[t]; }
          }
        } else if (c.kind === 'AMT_VA_ACCEPT') {
          if (cl <= H) exitLong[t] = 1;
          if (cl >= L) exitShort[t] = 1;
          if (done || openSide !== 0) continue;
          const side = cl > H ? 1 : cl < L ? -1 : 0;
          streak = side !== 0 && (streak === 0 || Math.sign(streak) === side) ? streak + side : side;
          if (Math.abs(streak) >= a) { done = true; sig[t] = Math.sign(streak); }
        } else {
          if (cl >= P) exitLong[t] = 1;
          if (cl <= P) exitShort[t] = 1;
          if (done) continue;
          const up = b ? H : pr.pdh[t], dn = b ? L : pr.pdl[t];
          if (x.high > up && inside) { done = true; sig[t] = -1; slShort[t] = x.high + 0.1 * atr[t]; }
          else if (x.low < dn && inside) { done = true; sig[t] = 1; slLong[t] = x.low - 0.1 * atr[t]; }
        }
      }
      break;
    }
    case 'INSIDE_BAR': {
      hasExit = false;
      for (let t = 2; t < n; t++) {
        const m = bars[t - 2], ib = bars[t - 1], x = bars[t];
        if (!(ib.high < m.high && ib.low > m.low)) continue;
        if (x.close > m.high) { sig[t] = 1; slLong[t] = m.low - 0.1 * atr[t]; }
        else if (x.close < m.low) { sig[t] = -1; slShort[t] = m.high + 0.1 * atr[t]; }
      }
      break;
    }
  }
  return { sig, exitLong, exitShort, slLong, slShort, hasExit };
}

/** Назва класичної стратегії для рейтингу */
export function classicName(p: StrategyParams): string {
  const c = p.classic!;
  const info = CLASSIC_INFO[c.kind];
  const kz = p.style === 'Intraday' && p.killzones !== 'ANY' ? p.killzones.map((k) => ({ ASIA: 'Asia', LONDON: 'LO', NY_AM: 'NY AM', NY_PM: 'NY PM' })[k]).join('/') : null;
  const ex = c.exit === 'SIGNAL' ? 'вихід за сигналом' : `${p.rr}R`;
  return [info.label(c.a, c.b), c.ema200 ? 'EMA200' : null, p.useHtfBias ? 'HTF Bias' : null, kz, ex].filter(Boolean).join(' · ');
}

/** Лінії індикаторів класичної стратегії для графіка (ті самі, що бачить рушій). Осцилятори (RSI, MACD) не малюються на ціні. */
export function indicatorLines(bars: Bar[], c: ClassicSetup, day?: ArrayLike<number>): { name: string; color: string; values: Float64Array; dashed?: boolean }[] {
  const close = bars.map((b) => b.close);
  const out: { name: string; color: string; values: Float64Array; dashed?: boolean }[] = [];
  switch (c.kind) {
    case 'EMA_CROSS': out.push({ name: `EMA ${c.a}`, color: '#38BDF8', values: ema(close, c.a) }, { name: `EMA ${c.b}`, color: '#F59E0B', values: ema(close, c.b) }); break;
    case 'SUPERTREND': out.push({ name: 'Supertrend', color: '#38BDF8', values: supertrend(bars, c.a, c.b).line }); break;
    case 'ICHIMOKU': {
      const ic = ichimoku(bars, c.a, c.b);
      out.push({ name: 'Tenkan', color: '#38BDF8', values: ic.tenkan }, { name: 'Kijun', color: '#F59E0B', values: ic.kijun },
        { name: 'Хмара ↑', color: '#3DFFB466', values: ic.cloudTop, dashed: true }, { name: 'Хмара ↓', color: '#FF4D6D66', values: ic.cloudBot, dashed: true });
      break;
    }
    case 'DONCHIAN': {
      const hi = highest(bars, c.a), lo = lowest(bars, c.a);
      // канал попередніх барів — зсув на 1, як у правилі входу
      const sh = (x: Float64Array) => { const o = new Float64Array(x.length).fill(NaN); for (let i = 1; i < x.length; i++) o[i] = x[i - 1]; return o; };
      out.push({ name: `Donchian ${c.a} ↑`, color: '#F59E0B', values: sh(hi) }, { name: `Donchian ${c.a} ↓`, color: '#F59E0B', values: sh(lo) });
      break;
    }
    case 'BB_SQUEEZE': case 'BB_REVERT': {
      const bb = bollinger(close, c.a, c.b);
      out.push({ name: 'BB ↑', color: '#A78BFA', values: bb.upper }, { name: `SMA ${c.a}`, color: '#A78BFA88', values: bb.mid, dashed: true }, { name: 'BB ↓', color: '#A78BFA', values: bb.lower });
      break;
    }
    case 'AMT_VA_RETURN': case 'AMT_VA_ACCEPT': case 'AMT_FAILED_AUCTION': {
      // рівні профілю — лише для ТФ ≤ 1H (там, де стратегія працює)
      const step = bars.length > 1 ? bars[1].time - bars[0].time : 0;
      if (step > 0 && step <= 3_600_000 && day) {
        const pr = priorDayProfile(bars, day);
        out.push({ name: 'VAH', color: '#2DD4BF', values: pr.vah }, { name: 'POC', color: '#F59E0B', values: pr.poc, dashed: true }, { name: 'VAL', color: '#2DD4BF', values: pr.val });
      }
      break;
    }
    case 'RSI2': out.push({ name: 'SMA 200', color: '#F59E0B', values: sma(close, 200) }, { name: 'SMA 5', color: '#38BDF8', values: sma(close, 5) }); break;
    default: break;
  }
  if (c.ema200) out.push({ name: 'EMA 200', color: '#E5E7EB88', values: ema200(bars), dashed: true });
  return out;
}
