'use client';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Bar, DetectorResult, InstrumentProfile, NewsEvent, NewsMode, PipelineProgress, PipelineResult, PipelineSettings,
  Concept, RankCriterion, StrategyResult, Timeframe, Trade, TradeStyle,
} from '@/lib/types';
import { conceptOf } from '@/lib/engine/classic';
import { BASE_SYMBOLS, INSTRUMENTS, STYLES_FOR_TF, TF_MS, calibrateProfile, getInstrument } from '@/lib/instruments';
import { invalidateMarketCache, loadMarketBars } from '@/lib/data/marketData';
import { parseCalendarJson } from '@/lib/calendar/calendar';
import { parseCsv } from '@/lib/data/csv';
import { detectSMC } from '@/lib/engine/smcDetector';
import { rankStrategies } from '@/lib/engine/metrics';
import { LongTermVerdict, longTermVerdict } from '@/lib/engine/longterm';
import { PipelineClient } from '@/workers/protocol';

export interface Layers {
  swings: boolean; structure: boolean; fvg: boolean; ob: boolean; breaker: boolean; ote: boolean;
  liquidity: boolean; pdpw: boolean; sessions: boolean; killzones: boolean; pd: boolean; news: boolean;
}
export const DEFAULT_LAYERS: Layers = {
  swings: false, structure: true, fvg: true, ob: true, breaker: false, ote: false,
  liquidity: false, pdpw: false, sessions: false, killzones: false, pd: false, news: true,
};
export type TradeMode = 'off' | 'selected' | 'top3';
export type StyleFilter = 'ALL' | TradeStyle;
export interface TradeFilter { kind: 'all' | 'wins' | 'losses' | 'last'; n: number }

export function filterTrades(trades: Trade[], f: TradeFilter): Trade[] {
  if (f.kind === 'wins') return trades.filter((t) => t.r > 0);
  if (f.kind === 'losses') return trades.filter((t) => t.r <= 0);
  if (f.kind === 'last') return trades.slice(-Math.max(1, f.n));
  return trades;
}

export interface DataBundle {
  key: string; symbol: string; tf: Timeframe; bars: Bar[]; news: NewsEvent[]; profile: InstrumentProfile; imported: boolean;
  /** Джерело цін: реальні (Yahoo Finance) або власний CSV. Синтетичних даних у застосунку немає. */
  source: 'real' | 'csv';
}
interface ImportedSet { bars: Bar[]; tf: Timeframe; profile: InstrumentProfile }

export interface Settings {
  isSplit: number; maxCandidates: number; swingN: number; riskPct: number; newsMode: NewsMode; newsWindowMin: number;
  /** Період бектесту, міс. (null — уся історія) */
  backtestMonths: number | null;
}
const DEFAULT_SETTINGS: Settings = { isSplit: 0.7, maxCandidates: 10, swingN: 2, riskPct: 0.3, newsMode: 'IGNORE', newsWindowMin: 30, backtestMonths: 18 };

const PREFS_KEY = 'fx-smc-lab:prefs:v1';
interface Prefs { settings: Settings; criterion: RankCriterion; longTermOnly: boolean; layers: Layers }
const CRITERIA_KEYS: RankCriterion[] = ['composite', 'netProfitPct', 'profitFactor', 'expectancyR', 'winRate', 'lowestMaxDD'];
/** Захист від зіпсованого / застарілого запису в localStorage */
export function sanitizeSettings(s: Settings): Settings {
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : d);
  const D = DEFAULT_SETTINGS;
  return {
    isSplit: num(s.isSplit, 0.5, 0.9, D.isSplit),
    maxCandidates: Math.round(num(s.maxCandidates, 1, 40, D.maxCandidates)),
    swingN: num(s.swingN, 2, 3, D.swingN) === 3 ? 3 : 2,
    riskPct: num(s.riskPct, 0.05, 5, D.riskPct),
    newsMode: s.newsMode === 'BLOCK' ? 'BLOCK' : 'IGNORE',
    newsWindowMin: num(s.newsWindowMin, 5, 240, D.newsWindowMin),
    backtestMonths: s.backtestMonths === null ? null : num(s.backtestMonths, 1, 240, D.backtestMonths as number),
  };
}

export type Section = 'chart' | 'daily' | 'research' | 'ranking' | 'library' | 'trades' | 'calendar' | 'risk' | 'scan';
export type ConceptFilter = 'ALL' | Concept;
export const BACKTEST_OPTIONS: { v: number | null; l: string }[] = [
  { v: 3, l: '3 міс' }, { v: 6, l: '6 міс' }, { v: 12, l: '12 міс' }, { v: 18, l: '18 міс' }, { v: 24, l: '24 міс' }, { v: null, l: 'Уся історія' },
];

export function effectiveStyles(tf: Timeframe, f: StyleFilter): TradeStyle[] {
  return STYLES_FOR_TF[tf].filter((s) => f === 'ALL' || s === f);
}

interface Store {
  symbol: string; setSymbol: (s: string) => void;
  tf: Timeframe; setTf: (t: Timeframe) => void;
  symbols: string[];
  importCsv: (name: string, text: string) => string[];
  /** Перечитати дані після зміни локальної історії (IndexedDB) */
  reloadHistory: () => void;
  /** Економічний календар, імпортований користувачем (JSON). Порожній, доки не імпортовано. */
  calendar: NewsEvent[]; importCalendar: (text: string) => string;
  dataError: string | null;
  section: Section; setSection: (s: Section) => void;
  notice: string | null; setNotice: (s: string | null) => void;
  styleFilter: StyleFilter; setStyleFilter: (s: StyleFilter) => void;
  /** Фільтр рейтингу за концепцією (SMC, тренд, пробій…) — лише відображення, на пошук не впливає */
  conceptFilter: ConceptFilter; setConceptFilter: (c: ConceptFilter) => void;
  layers: Layers; setLayers: (l: Layers) => void;
  tradeMode: TradeMode; setTradeMode: (m: TradeMode) => void;
  tradeFilter: TradeFilter; setTradeFilter: (f: TradeFilter) => void;
  settings: Settings; setSettings: (s: Partial<Settings>) => void;
  criterion: RankCriterion; setCriterion: (c: RankCriterion) => void;
  data: DataBundle | null; loading: boolean;
  det: DetectorResult | null;
  result: PipelineResult | null;
  running: boolean;
  ranked: StrategyResult[];
  /** Показувати лише стратегії, стабільно прибуткові понад рік (див. engine/longterm.ts). За замовчуванням увімкнено. */
  longTermOnly: boolean; setLongTermOnly: (v: boolean) => void;
  /** Вердикт «понад рік» для кожної стратегії поточного прогону (id → вердикт) */
  verdicts: Map<string, LongTermVerdict>;
  /** Скільки стратегій приховано фільтром «понад рік» */
  hiddenByLongTerm: number;
  selected: StrategyResult | null;
  selectStrategy: (id: string) => void;
  selectedTradeId: number | null;
  selectTrade: (id: number | null, focus?: boolean) => void;
  focus: { from: number; to: number; nonce: number } | null;
  focusRange: (from: number, to: number) => void;
  run: () => void;
}

const Ctx = createContext<Store | null>(null);
const ProgressCtx = createContext<PipelineProgress>({ stage: 'idle', progress: 0, message: 'Очікування запуску' });
export const useStore = (): Store => {
  const v = useContext(Ctx);
  if (!v) throw new Error('StoreProvider відсутній');
  return v;
};
export const useProgress = () => useContext(ProgressCtx);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [symbol, setSymbolRaw] = useState('EURUSD');
  const [tf, setTfRaw] = useState<Timeframe>('1H');
  const [imports, setImports] = useState<Record<string, ImportedSet>>({});
  /** Збільшується після імпорту / видалення локальної історії — перезавантажує дані поточного символу */
  const [historyVersion, setHistoryVersion] = useState(0);
  const reloadHistory = useCallback(() => { invalidateMarketCache(); setHistoryVersion((v) => v + 1); }, []);
  const [calendar, setCalendar] = useState<NewsEvent[]>([]);
  const [dataError, setDataError] = useState<string | null>(null);
  const [section, setSection] = useState<Section>('chart');
  const [notice, setNotice] = useState<string | null>(null);
  const [styleFilter, setStyleFilter] = useState<StyleFilter>('ALL');
  const [conceptFilter, setConceptFilter] = useState<ConceptFilter>('ALL');
  const [layers, setLayers] = useState<Layers>(DEFAULT_LAYERS);
  const [tradeMode, setTradeMode] = useState<TradeMode>('selected');
  const [tradeFilter, setTradeFilter] = useState<TradeFilter>({ kind: 'all', n: 20 });
  const [settings, setSettingsRaw] = useState<Settings>(DEFAULT_SETTINGS);
  const [criterion, setCriterion] = useState<RankCriterion>('composite');
  const [longTermOnly, setLongTermOnly] = useState(true);
  // налаштування переживають перезавантаження сторінки
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (raw) {
        const v = JSON.parse(raw) as Partial<Prefs>;
        if (v.settings && typeof v.settings === 'object') setSettingsRaw((s) => sanitizeSettings({ ...s, ...v.settings }));
        if (v.criterion && CRITERIA_KEYS.includes(v.criterion)) setCriterion(v.criterion);
        if (typeof v.longTermOnly === 'boolean') setLongTermOnly(v.longTermOnly);
        if (v.layers && typeof v.layers === 'object') setLayers((l) => ({ ...l, ...v.layers }));
      }
    } catch { /* пошкоджений запис — ігноруємо */ }
    setRestored(true);
  }, []);
  useEffect(() => {
    if (!restored) return;
    try { localStorage.setItem(PREFS_KEY, JSON.stringify({ settings, criterion, longTermOnly, layers } satisfies Prefs)); } catch { /* ignore */ }
  }, [restored, settings, criterion, longTermOnly, layers]);
  const [loading, setLoading] = useState(true);
  const [runState, setRunState] = useState<{ key: string; result: PipelineResult } | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<PipelineProgress>({ stage: 'idle', progress: 0, message: 'Очікування запуску' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedTradeId, setSelectedTradeId] = useState<number | null>(null);
  const [focus, setFocus] = useState<Store['focus']>(null);

  const clientRef = useRef<PipelineClient | null>(null);
  const runIdRef = useRef(0);

  const setSymbol = useCallback((s: string) => {
    setSymbolRaw(s);
    const imp = imports[s];
    if (imp) setTfRaw(imp.tf);
  }, [imports]);
  const setTf = useCallback((t: Timeframe) => { if (!imports[symbol]) setTfRaw(t); }, [imports, symbol]);

  const importCsv = useCallback((name: string, text: string): string[] => {
    const res = parseCsv(text);
    const warnings = [...res.warnings];
    if (res.bars.length < 200) {
      warnings.push(`Замало барів (${res.bars.length}); потрібно щонайменше 200`);
      return warnings;
    }
    let sym = name.replace(/\.[^.]+$/, '').toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 12) || 'CSV';
    if (INSTRUMENTS.some((i) => i.symbol === sym)) sym += '_CSV';
    const tfd = res.detectedTf ?? '1H';
    if (!res.detectedTf) warnings.push('ТФ не визначено, використано 1H');
    const ranges = res.bars.map((b) => b.high - b.low).sort((a, b) => a - b);
    const prof = calibrateProfile(sym, res.bars[res.bars.length - 1].close, ranges[Math.floor(ranges.length / 2)] || 1e-4);
    setImports((p) => ({ ...p, [sym]: { bars: res.bars, tf: tfd, profile: prof } }));
    setSymbolRaw(sym);
    setTfRaw(tfd);
    return warnings;
  }, []);

  // ---- дані (лише клієнт, щоб SSR не залежав від Date.now) ----
  const dataReqRef = useRef(0);
  const [rawData, setRawData] = useState<Omit<DataBundle, 'news'> | null>(null);
  useEffect(() => {
    setLoading(true);
    const reqId = ++dataReqRef.current;
    const stale = () => dataReqRef.current !== reqId;
    const imp = imports[symbol];
    if (imp) {
      setDataError(null);
      setRawData({ key: `${symbol}|${imp.tf}|csv`, symbol, tf: imp.tf, bars: imp.bars, profile: imp.profile, imported: true, source: 'csv' });
      setLoading(false);
      return;
    }
    loadMarketBars(symbol, tf)
      .then((r) => {
        if (stale()) return;
        setDataError(null);
        const days = Math.round((r.bars[r.bars.length - 1].time - r.bars[0].time) / 86_400_000);
        const first = r.bars[0].time, last = r.bars[r.bars.length - 1].time;
        setRawData({ key: `${symbol}|${tf}|real|${r.bars.length}|${first}|${last}`, symbol, tf, bars: r.bars, profile: getInstrument(symbol), imported: false, source: 'real' });
        setNotice(`Реальні дані (${r.ticker}): ${r.bars.length} барів, ${days} днів. ${r.note}`.trim());
        setLoading(false);
      })
      .catch((e: Error) => {
        if (stale()) return;
        setRawData(null);
        setDataError(`Реальні дані недоступні: ${e.message}`);
        setNotice(`Реальні дані недоступні (${symbol} ${tf}): ${e.message}. Спробуйте пізніше або імпортуйте CSV.`);
        setLoading(false);
      });
  }, [symbol, tf, imports, historyVersion]);
  const data = useMemo<DataBundle | null>(() => (rawData ? { ...rawData, news: calendar } : null), [rawData, calendar]);
  const latest = useRef({ data, settings, styleFilter });
  latest.current = { data, settings, styleFilter };

  const importCalendar = useCallback((text: string): string => {
    try {
      const ev = parseCalendarJson(text);
      if (!ev.length) return 'У файлі немає подій';
      setCalendar(ev);
      return `Імпортовано подій: ${ev.length}`;
    } catch (e) {
      return `Некоректний JSON: ${e instanceof Error ? e.message : String(e)}`;
    }
  }, []);

  const det = useMemo(() => (data ? detectSMC(data.bars, { swingN: settings.swingN }) : null), [data, settings.swingN]);

  // ---- конвеєр ----
  const run = useCallback(() => {
    const { data: d, settings: s, styleFilter: sf } = latest.current;
    if (!d) return;
    const styles = effectiveStyles(d.tf, sf);
    if (!styles.length) {
      setProgress({ stage: 'error', progress: 0, message: `Стиль ${sf} недоступний на ${d.tf}` });
      return;
    }
    clientRef.current?.terminate();
    const client = new PipelineClient();
    clientRef.current = client;
    const id = ++runIdRef.current;
    setRunning(true);
    setProgress({ stage: 'research', progress: 0, message: 'Запуск…' });
    const ps: PipelineSettings = {
      symbol: d.symbol, timeframe: d.tf, styles, isSplit: s.isSplit, newsMode: s.newsMode, newsWindowMin: s.newsWindowMin,
      riskPct: s.riskPct, maxCandidates: s.maxCandidates, swingN: s.swingN, backtestMonths: s.backtestMonths,
    };
    const runKey = `${d.key}|${s.backtestMonths ?? 'all'}`;
    client
      .run({ bars: d.bars, profile: d.profile, news: d.news, settings: ps }, (p) => { if (runIdRef.current === id) setProgress(p); })
      .then((res) => {
        if (runIdRef.current !== id) return;
        setRunState({ key: runKey, result: res });
        setSelectedId(null);
        setSelectedTradeId(null);
        setRunning(false);
        setProgress({ stage: 'done', progress: 1, message: `Готово: ${res.strategies.length} стратегій, ${(res.durationMs / 1000).toFixed(1)} с` });
      })
      .catch((e: Error) => {
        if (runIdRef.current !== id) return;
        setRunning(false);
        setProgress({ stage: 'error', progress: 0, message: e.message });
      });
  }, []);

  // автозапуск при зміні набору даних (змінні результати іншого символу ігноруються за key)
  useEffect(() => {
    if (data) run();
  }, [data, run, settings.backtestMonths]);
  useEffect(() => () => { runIdRef.current++; clientRef.current?.terminate(); clientRef.current = null; }, []);

  const resultKey = data ? `${data.key}|${settings.backtestMonths ?? 'all'}` : '';
  const result = runState && runState.key === resultKey ? runState.result : null;

  const verdicts = useMemo(() => {
    const m = new Map<string, LongTermVerdict>();
    if (result) for (const s of result.strategies) m.set(s.id, longTermVerdict(s.trades, result.window, s.oosMetrics));
    return m;
  }, [result]);
  const { ranked, hiddenByLongTerm } = useMemo(() => {
    if (!result) return { ranked: [] as StrategyResult[], hiddenByLongTerm: 0 };
    const byStyle = result.strategies.filter((s) => (styleFilter === 'ALL' || s.params.style === styleFilter) && (conceptFilter === 'ALL' || conceptOf(s.params) === conceptFilter));
    const list = longTermOnly ? byStyle.filter((s) => verdicts.get(s.id)?.pass) : byStyle;
    // ранги перераховуються після фільтра: #1 — найкраща серед показаних
    return { ranked: rankStrategies(list, criterion), hiddenByLongTerm: byStyle.length - list.length };
  }, [result, criterion, styleFilter, conceptFilter, longTermOnly, verdicts]);
  const selected = useMemo(() => ranked.find((s) => s.id === selectedId) ?? ranked[0] ?? null, [ranked, selectedId]);
  // якщо фільтр сховав обрану стратегію — скидаємо обрану угоду, щоб вона не «висіла» від іншої стратегії
  const prevSelRef = useRef<string | null>(null);
  useEffect(() => {
    const id = selected?.id ?? null;
    if (prevSelRef.current !== null && prevSelRef.current !== id) setSelectedTradeId(null);
    prevSelRef.current = id;
  }, [selected]);

  const selectStrategy = useCallback((id: string) => { setSelectedId(id); setSelectedTradeId(null); }, []);
  const focusRange = useCallback((from: number, to: number) => setFocus((f) => ({ from, to, nonce: (f?.nonce ?? 0) + 1 })), []);
  const selectTrade = useCallback((id: number | null, doFocus = false) => {
    setSelectedTradeId(id);
    if (doFocus && id !== null) {
      const t = selected?.trades.find((x) => x.id === id);
      if (t) focusRange(t.entryIndex - 40, t.exitIndex + 40);
    }
  }, [selected, focusRange]);

  const symbols = useMemo(() => {
    const rest = INSTRUMENTS.map((i) => i.symbol).filter((s) => !BASE_SYMBOLS.includes(s));
    return [...BASE_SYMBOLS, ...rest, ...Object.keys(imports)];
  }, [imports]);

  const setSettings = useCallback((p: Partial<Settings>) => setSettingsRaw((s) => ({ ...s, ...p })), []);

  const value: Store = {
    symbol, setSymbol, tf, setTf, symbols, importCsv, reloadHistory, calendar, importCalendar, dataError, section, setSection, notice, setNotice, styleFilter, setStyleFilter, conceptFilter, setConceptFilter, layers, setLayers,
    tradeMode, setTradeMode, tradeFilter, setTradeFilter, settings, setSettings, criterion, setCriterion,
    data, loading, det, result, running, ranked, longTermOnly, setLongTermOnly, verdicts, hiddenByLongTerm, selected, selectStrategy, selectedTradeId, selectTrade, focus, focusRange, run,
  };
  return (
    <Ctx.Provider value={value}>
      <ProgressCtx.Provider value={progress}>{children}</ProgressCtx.Provider>
    </Ctx.Provider>
  );
}

export { TF_MS };
