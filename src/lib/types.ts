/**
 * Спільні типи проєкту. Усі часові мітки — Unix ms (UTC).
 * Кожна подія детектора має два індекси:
 *   index        — бар, на якому подія "намальована" (напр. свічка свінгу);
 *   confirmedAt  — бар, ПІСЛЯ ЗАКРИТТЯ якого подія стає відомою.
 * Стратегія на барі t може використовувати лише події з confirmedAt <= t.
 */

export type Timeframe = '5M' | '15M' | '1H' | '4H' | '1D' | '1W';
export type TradeStyle = 'Intraday' | 'Swing';
export type Dir = 1 | -1; // 1 = bullish / long, -1 = bearish / short

export interface Bar {
  time: number; // open time, ms UTC
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface InstrumentProfile {
  symbol: string;
  name: string;
  kind: 'fx' | 'metal' | 'index';
  digits: number;
  pip: number; // розмір "пункту" у ціні
  startPrice: number;
  annualVol: number; // річна волатильність для генератора (0.08 = 8%)
  spread: number; // у ціні
  commission: number; // round-turn, у ціні (еквівалент)
  slippage: number; // на кожен ринковий/стоп-вихід, у ціні
  swapLong: number; // за 1 ніч, у ціні (від'ємне = списання)
  swapShort: number;
  currencies: string[]; // валюти, новини яких впливають на інструмент
  factorBetas: Partial<Record<Factor, number>>; // для генератора кореляцій
}

export type Factor = 'USD' | 'EQ' | 'METAL' | 'JPY' | 'EUR' | 'GBP';

// ---------- SMC / ICT ----------
export interface Swing {
  kind: 'high' | 'low';
  index: number;
  confirmedAt: number; // index + N
  price: number;
  brokenAt?: number; // бар закриття тіла за рівнем
  sweptAt?: number; // бар, де рівень було знято тінню
}

export type StructureType = 'BOS' | 'CHoCH' | 'MSS';
export interface StructureEvent {
  id: number;
  type: StructureType;
  dir: Dir;
  index: number; // бар пробою
  confirmedAt: number; // = index (закриття бару)
  level: number; // рівень зламаного свінгу
  swingIndex: number;
  legOriginIndex: number; // екстремум, з якого почався імпульс
  legOrigin: number; // ціна екстремуму (мін. для bull, макс. для bear)
  legExtreme: number; // макс. (bull) / мін. (bear) ноги на момент пробою
  displacement: boolean;
  fvgInLeg: number | null; // id FVG, що утворився в нозі
  sweepBefore: number | null; // id sweep-події, що передувала (для MSS)
  obId: number | null;
}

export interface Zone {
  id: number;
  kind: 'FVG' | 'OB' | 'BREAKER';
  dir: Dir;
  top: number;
  bottom: number;
  index: number; // свічка, що "малює" зону (для FVG — перша з трьох)
  confirmedAt: number;
  mitigatedAt?: number; // перший дотик після підтвердження
  invalidatedAt?: number; // закриття за дальньою межею
  sourceId?: number; // для BREAKER — id OB; для OB — id структурної події
}

export type LiquiditySource =
  | 'SWING'
  | 'EQH'
  | 'EQL'
  | 'PDH'
  | 'PDL'
  | 'PWH'
  | 'PWL'
  | 'ASIA_H'
  | 'ASIA_L'
  | 'LONDON_H'
  | 'LONDON_L'
  | 'NY_H'
  | 'NY_L';

export interface LiquidityLevel {
  id: number;
  side: 'BSL' | 'SSL';
  source: LiquiditySource;
  price: number;
  fromIndex: number; // з якого бару рівень відомий (confirmedAt)
  toIndex?: number; // до якого бару рівень діяв (знятий або пробитий)
  sweptAt?: number;
  brokenAt?: number;
}

export interface SweepEvent {
  id: number;
  side: 'BSL' | 'SSL'; // яку ліквідність знято
  dir: Dir; // очікуваний напрямок реакції: SSL sweep → 1, BSL sweep → -1
  index: number;
  confirmedAt: number;
  level: number;
  source: LiquiditySource;
  levelId: number;
}

export type Session = 'ASIA' | 'LONDON' | 'NY_AM' | 'NY_PM';
export type Regime = 'TREND' | 'RANGE' | 'HIGH_VOL';

export interface DetectorConfig {
  swingN: number; // 2 або 3
  atrPeriod: number;
  displacementBodyAtr: number; // тіло >= k*ATR
  minFvgAtr: number; // мін. розмір FVG у ATR (фільтр шуму)
  eqTolAtr: number; // допуск рівних хаїв/лоїв
  mssSweepLookback: number; // скільки барів назад шукати sweep перед MSS
  obLookback: number;
}

export interface DetectorResult {
  config: DetectorConfig;
  atr: number[];
  swings: Swing[];
  structure: StructureEvent[];
  zones: Zone[];
  liquidity: LiquidityLevel[];
  sweeps: SweepEvent[];
  /** тренд після закриття бару t (1 / -1 / 0) — лише з підтверджених подій */
  trend: Int8Array;
  /** діапазон Premium/Discount на барі t: останній підтверджений swing low/high */
  rangeLow: Float64Array;
  rangeHigh: Float64Array;
  session: (Session | null)[];
  regime: Regime[];
  /** індекси барів, що відкривають новий торговий день / тиждень (17:00 NY) */
  dayIndex: Int32Array;
  weekIndex: Int32Array;
}

// ---------- Календар ----------
export type Impact = 'High' | 'Medium' | 'Low';
export interface NewsEvent {
  id: string;
  time: number;
  currency: string;
  title: string;
  impact: Impact;
  actual: number | null; // null — ще не вийшла
  forecast: number | null;
  previous: number | null;
  unit: string;
}

// ---------- Стратегії ----------
export type TriggerType = 'MSS' | 'BOS' | 'CHoCH';
export type EntryModel = 'FVG' | 'OB' | 'BREAKER' | 'OTE';
export type TpMode = 'RR' | 'LIQUIDITY';
export type NewsMode = 'IGNORE' | 'BLOCK';

/**
 * Концепція (родина) стратегії. SMC — правила структури/зон (trigger + entry).
 * Решта — класичні індикаторні та price-action підходи (див. engine/classic.ts).
 */
export type Concept = 'SMC' | 'TREND' | 'BREAKOUT' | 'MEANREV' | 'PRICE_ACTION' | 'AMT';

export type ClassicKind =
  | 'EMA_CROSS' | 'MACD' | 'SUPERTREND' | 'ICHIMOKU'
  | 'DONCHIAN' | 'BB_SQUEEZE' | 'ORB'
  | 'RSI2' | 'RSI_REV' | 'BB_REVERT'
  | 'PIN_BAR' | 'ENGULFING' | 'INSIDE_BAR'
  | 'AMT_VA_RETURN' | 'AMT_VA_ACCEPT' | 'AMT_FAILED_AUCTION';

/** Параметри класичної (не-SMC) стратегії. Вхід — ринковий на відкритті бару t+1 після сигналу на закритті t. */
export interface ClassicSetup {
  kind: ClassicKind;
  /** основні довжини / множники (значення залежать від kind, див. CLASSIC_INFO) */
  a: number;
  b: number;
  /** фільтр тренду: ціна вище/нижче EMA200 на закритті бару сигналу */
  ema200: boolean;
  /** SL = k × ATR від ціни закриття бару сигналу (для price action / ORB — за екстремум патерну + 0.1 ATR) */
  slAtr: number;
  /** вихід: RR — фіксована ціль у R; SIGNAL — протилежний / власний сигнал виходу (без цілі) */
  exit: 'RR' | 'SIGNAL';
}

export interface StrategyParams {
  style: TradeStyle;
  /** Родина стратегії; відсутнє = 'SMC' (сумісність зі старими результатами) */
  concept?: Concept;
  /** Лише для concept ≠ 'SMC' */
  classic?: ClassicSetup;
  trigger: TriggerType;
  entry: EntryModel;
  requireSweep: boolean;
  sweepLookback: number;
  useHtfBias: boolean;
  killzones: Session[] | 'ANY'; // лише для Intraday
  usePremiumDiscount: boolean;
  entryLevel: 'PROXIMAL' | 'MID'; // край зони або 50% (CE)
  slBufferAtr: number;
  tpMode: TpMode;
  rr: number; // ціль у R для tpMode=RR
  minRR: number; // мін. R:R для LIQUIDITY
  partialAtR: number | null; // часткова фіксація 50% на xR
  partialPct: number;
  breakevenAtR: number | null;
  trailAtr: number | null; // трейлінг після partial (ATR), null — вимк.
  orderExpiryBars: number;
  maxHoldBars: number;
  newsMode: NewsMode;
  newsWindowMin: number;
  riskPct: number; // % капіталу на угоду
}

export interface TradeExit {
  time: number;
  index: number;
  price: number;
  pct: number; // частка позиції 0..1
  reason: 'TP' | 'SL' | 'BE' | 'PARTIAL' | 'TIME' | 'NEWS' | 'TRAIL' | 'EOD' | 'SIGNAL';
  r: number; // R цієї частини (до витрат), зважено на pct
}

export interface Trade {
  id: number;
  dir: Dir;
  signalIndex: number;
  signalTime: number;
  entryIndex: number;
  entryTime: number;
  entry: number; // ефективна ціна входу (з витратами)
  sl: number; // початковий SL
  tp: number;
  /** true — фіксованої цілі не було (вихід за сигналом); tp тоді = ціна останнього виходу, лише для малювання */
  noTarget?: boolean;
  partialPrice: number | null;
  exits: TradeExit[];
  exitIndex: number;
  exitTime: number;
  grossR: number; // до витрат
  costR: number; // спред+комісія+проковзування+своп, у R (додатне = витрата)
  swapR: number; // частина витрат від свопу (може бути від'ємна = дохід)
  r: number; // net R
  nights: number;
  holdBars: number;
  holdMs: number;
  /** type — тип SMC-події або назва класичного сигналу (напр. 'EMA 20/50 cross'); zoneKind 'MARKET' — ринковий вхід */
  trigger: { type: string; eventId: number; zoneId: number | null; zoneKind: EntryModel | 'MARKET'; sweepId: number | null };
  sample: 'IS' | 'OOS';
}

export interface Metrics {
  trades: number;
  wins: number;
  losses: number;
  winRate: number; // 0..1
  avgWinR: number;
  avgLossR: number; // модуль
  expectancyR: number;
  profitFactor: number; // Infinity якщо збитків немає
  grossProfitR: number;
  grossLossR: number; // модуль
  netProfitPct: number;
  maxDrawdownPct: number;
  avgHoldMs: number;
  avgHoldBars: number;
  equity: { time: number; value: number }[];
}

export type RankCriterion =
  | 'composite'
  | 'netProfitPct'
  | 'profitFactor'
  | 'expectancyR'
  | 'winRate'
  | 'lowestMaxDD';

export interface ModulationStep {
  param: keyof StrategyParams;
  from: unknown;
  to: unknown;
  before: { expectancyR: number; profitFactor: number; trades: number; score: number };
  after: { expectancyR: number; profitFactor: number; trades: number; score: number };
  accepted: boolean;
}

export interface StrategyResult {
  id: string;
  name: string;
  symbol: string;
  timeframe: Timeframe;
  params: StrategyParams;
  baseParams: StrategyParams;
  metrics: Metrics; // повна вибірка
  isMetrics: Metrics;
  oosMetrics: Metrics;
  compositeScore: number;
  oosConsistency: number; // 0..1
  smallSamplePenalty: number; // множник 0..1
  modulationLog: ModulationStep[];
  trades: Trade[];
  rank?: number;
}

export interface ResearchReport {
  symbol: string;
  timeframe: Timeframe;
  bars: number;
  from: number;
  to: number;
  regimeNow: Regime;
  regimeShare: Record<Regime, number>;
  volBySession: { session: Session | 'OFF'; avgRangeAtr: number; bars: number }[];
  volByWeekday: { weekday: number; avgRangeAtr: number; bars: number }[];
  sweepStats: { source: string; count: number; reactionRate: number }[];
  zoneStats: { kind: string; count: number; touched: number; reactionRate: number; avgReactionAtr: number }[];
  newsStats: { impact: Impact; events: number; avgRangeAtr: number; baselineAtr: number }[];
  trendNow: number;
  notes: string[];
}

export interface PipelineSettings {
  symbol: string;
  timeframe: Timeframe;
  styles: TradeStyle[];
  isSplit: number; // 0.7
  newsMode: NewsMode;
  newsWindowMin: number;
  riskPct: number;
  maxCandidates: number; // скільки найкращих кандидатів модулювати
  swingN: number;
  /** Які концепції шукати (за замовчуванням — усі) */
  concepts?: Concept[];
  /** Вікно бектесту: останні N місяців історії (null = уся історія). За замовчуванням 6. Бари до вікна — лише прогрів індикаторів/структури/HTF. */
  backtestMonths?: number | null;
}

export type PipelineStage = 'idle' | 'research' | 'discovery' | 'modulation' | 'ranking' | 'done' | 'error';

export interface PipelineProgress {
  stage: PipelineStage;
  progress: number; // 0..1
  message: string;
}

export interface PipelineResult {
  research: ResearchReport;
  /** Межі бектесту: перший бар вікна, перший OOS-бар, останній бар */
  window: { startIndex: number; splitIndex: number; endIndex: number; startTime: number; splitTime: number; endTime: number; months: number | null;
    /** Сума днів у розривах даних > 4 дн. усередині вікна (склеєна історія з дірками). Вихідні не рахуються. */
    gapDays?: number;
    /** Самі розриви > 4 дн. (час попереднього і наступного бару) */
    gaps?: { from: number; to: number }[] };
  strategies: StrategyResult[]; // відсортовані за composite
  candidatesTested: number;
  candidatesPassed: number;
  durationMs: number;
}
