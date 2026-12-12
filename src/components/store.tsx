'use client';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Bar, DetectorResult, InstrumentProfile, NewsEvent, NewsMode, PipelineProgress, PipelineResult, PipelineSettings,
  RankCriterion, StrategyResult, Timeframe, Trade, TradeStyle,
} from '@/lib/types';
import { BASE_SYMBOLS, INSTRUMENTS, STYLES_FOR_TF, TF_MS, calibrateProfile, getInstrument } from '@/lib/instruments';
import { getCalendar, getDataset } from '@/lib/data/dataset';
import { parseCsv } from '@/lib/data/csv';
import { dropIncompleteLastBar } from '@/lib/data/yahoo';
import { detectSMC } from '@/lib/engine/smcDetector';
import { rankStrategies } from '@/lib/engine/metrics';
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
  /** Джерело цін: згенеровані / реальні (Yahoo Finance) / власний CSV */
  source: 'synthetic' | 'real' | 'csv';
}
export type DataSource = 'synthetic' | 'real';
interface ImportedSet { bars: Bar[]; tf: Timeframe; profile: InstrumentProfile; news: NewsEvent[] }

export interface Settings {
  isSplit: number; maxCandidates: number; swingN: number; riskPct: number; newsMode: NewsMode; newsWindowMin: number;
  /** Період бектесту, міс. (null — уся історія) */
  backtestMonths: number | null;
}
const DEFAULT_SETTINGS: Settings = { isSplit: 0.7, maxCandidates: 10, swingN: 2, riskPct: 1, newsMode: 'IGNORE', newsWindowMin: 30, backtestMonths: 6 };

export type Section = 'chart' | 'research' | 'ranking' | 'trades' | 'calendar' | 'risk';
export const BACKTEST_OPTIONS: { v: number | null; l: string }[] = [
  { v: 3, l: '3 міс' }, { v: 6, l: '6 міс' }, { v: 12, l: '12 міс' }, { v: 24, l: '24 міс' }, { v: null, l: 'Уся історія' },
];

export function effectiveStyles(tf: Timeframe, f: StyleFilter): TradeStyle[] {
  return STYLES_FOR_TF[tf].filter((s) => f === 'ALL' || s === f);
}

interface Store {
  symbol: string; setSymbol: (s: string) => void;
  tf: Timeframe; setTf: (t: Timeframe) => void;
  symbols: string[];
  importCsv: (name: string, text: string) => string[];
  dataSource: DataSource; setDataSource: (d: DataSource) => void;
  section: Section; setSection: (s: Section) => void;
  notice: string | null; setNotice: (s: string | null) => void;
  styleFilter: StyleFilter; setStyleFilter: (s: StyleFilter) => void;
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
  const [tf, setTfRaw] = useState<Timeframe>('15M');
  const [imports, setImports] = useState<Record<string, ImportedSet>>({});
  const [dataSource, setDataSource] = useState<DataSource>('synthetic');
  const [section, setSection] = useState<Section>('chart');
  const [notice, setNotice] = useState<string | null>(null);
  const [styleFilter, setStyleFilter] = useState<StyleFilter>('ALL');
  const [layers, setLayers] = useState<Layers>(DEFAULT_LAYERS);
  const [tradeMode, setTradeMode] = useState<TradeMode>('selected');
  const [tradeFilter, setTradeFilter] = useState<TradeFilter>({ kind: 'all', n: 20 });
  const [settings, setSettingsRaw] = useState<Settings>(DEFAULT_SETTINGS);
  const [criterion, setCriterion] = useState<RankCriterion>('composite');
  const [data, setData] = useState<DataBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [runState, setRunState] = useState<{ key: string; result: PipelineResult } | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<PipelineProgress>({ stage: 'idle', progress: 0, message: 'Очікування запуску' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedTradeId, setSelectedTradeId] = useState<number | null>(null);
  const [focus, setFocus] = useState<Store['focus']>(null);

  const clientRef = useRef<PipelineClient | null>(null);
  const runIdRef = useRef(0);
  const latest = useRef({ data, settings, styleFilter });
  latest.current = { data, settings, styleFilter };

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
    const news = getCalendar(res.bars[0].time, res.bars[res.bars.length - 1].time + 21 * 86_400_000);
    setImports((p) => ({ ...p, [sym]: { bars: res.bars, tf: tfd, profile: prof, news } }));
    setSymbolRaw(sym);
    setTfRaw(tfd);
    return warnings;
  }, []);

  // ---- дані (лише клієнт, щоб SSR не залежав від Date.now) ----
  const dataReqRef = useRef(0);
  useEffect(() => {
    setLoading(true);
    const reqId = ++dataReqRef.current;
    const stale = () => dataReqRef.current !== reqId;
    const synthetic = () => {
      const ds = getDataset(symbol, tf);
      setData({ key: `${symbol}|${tf}`, symbol, tf, bars: ds.bars, news: ds.news, profile: getInstrument(symbol), imported: false, source: 'synthetic' });
      setLoading(false);
    };
    const imp = imports[symbol];
    if (imp) {
      const h = setTimeout(() => {
        setData({ key: `${symbol}|${imp.tf}|csv`, symbol, tf: imp.tf, bars: imp.bars, news: imp.news, profile: imp.profile, imported: true, source: 'csv' });
        setLoading(false);
      }, 10);
      return () => clearTimeout(h);
    }
    if (dataSource === 'real') {
      fetch(`/api/market?symbol=${encodeURIComponent(symbol)}&tf=${tf}`)
        .then(async (res) => {
          const body = await res.json();
          if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
          return body as { ticker: string; note: string; bars: number[][] };
        })
        .then((body) => {
          if (stale()) return;
          const bars = dropIncompleteLastBar(body.bars.map((r) => ({ time: r[0], open: r[1], high: r[2], low: r[3], close: r[4], volume: r[5] })), tf);
          const news = getCalendar(bars[0].time, bars[bars.length - 1].time + 21 * 86_400_000);
          const days = Math.round((bars[bars.length - 1].time - bars[0].time) / 86_400_000);
          setData({ key: `${symbol}|${tf}|real`, symbol, tf, bars, news, profile: getInstrument(symbol), imported: false, source: 'real' });
          setNotice(`Реальні дані Yahoo Finance (${body.ticker}): ${bars.length} барів, ${days} днів. ${body.note} Календар новин лишається синтетичним (лише розклад).`.trim());
          setLoading(false);
        })
        .catch((e: Error) => {
          if (stale()) return;
          setNotice(`Реальні дані недоступні: ${e.message}. Повернено синтетичні дані.`);
          setDataSource('synthetic');
          synthetic();
        });
      return;
    }
    const h = setTimeout(synthetic, 10);
    return () => clearTimeout(h);
  }, [symbol, tf, imports, dataSource]);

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

  const ranked = useMemo(() => {
    if (!result) return [] as StrategyResult[];
    const list = result.strategies.filter((s) => styleFilter === 'ALL' || s.params.style === styleFilter);
    return rankStrategies(list, criterion);
  }, [result, criterion, styleFilter]);
  const selected = useMemo(() => ranked.find((s) => s.id === selectedId) ?? ranked[0] ?? null, [ranked, selectedId]);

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
    symbol, setSymbol, tf, setTf, symbols, importCsv, dataSource, setDataSource, section, setSection, notice, setNotice, styleFilter, setStyleFilter, layers, setLayers,
    tradeMode, setTradeMode, tradeFilter, setTradeFilter, settings, setSettings, criterion, setCriterion,
    data, loading, det, result, running, ranked, selected, selectStrategy, selectedTradeId, selectTrade, focus, focusRange, run,
  };
  return (
    <Ctx.Provider value={value}>
      <ProgressCtx.Provider value={progress}>{children}</ProgressCtx.Provider>
    </Ctx.Provider>
  );
}

export { TF_MS };
