'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { IChartApi, ISeriesApi, Logical, UTCTimestamp } from 'lightweight-charts';
import type { NewsEvent, Trade } from '@/lib/types';
import { filterTrades, useStore } from './store';
import {
  OverlayModel, TOP3_COLORS, TradeSet, View, buildKillRuns, buildNews, drawOverlay, hitTestNews, hitTestTrades,
} from './overlay';
import TradeCard from './TradeCard';
import TradeFilterControl from './TradeFilter';
import { IMPACT_COLOR } from './ui';
import { fmtDateTime } from '@/lib/time';
import { TF_MS } from '@/lib/instruments';
import {
  DRAW_COLORS, DrawHit, DrawPoint, DrawTool, Drawing, TOOL_NAMES, drawDrawings, hitTestDrawings, loadDrawings, logicalToTime,
  newDrawingId, saveDrawings, snapPrice, timeToLogical,
} from '@/lib/drawings';
import PineExportModal from './PineExportModal';
import { CandlestickChart, Loader2 } from 'lucide-react';
import { Skeleton } from './ui/skeleton';
import { indicatorLines } from '@/lib/engine/classic';

const TOOL_ICON: Record<DrawTool, string> = { cursor: '↖', trend: '╱', hline: '—', rect: '▭', fib: 'Fib' };

export default function ChartPanel() {
  const st = useStore();
  const { data, det, layers, tradeMode, tradeFilter, selected, ranked, selectedTradeId } = st;
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ohlcRef = useRef<HTMLSpanElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const modelRef = useRef<OverlayModel | null>(null);
  const dirtyRef = useRef(1);
  const downRef = useRef<{ x: number; y: number } | null>(null);
  const stRef = useRef(st);
  stRef.current = st;
  const [ready, setReady] = useState(false);
  const [hoverNews, setHoverNews] = useState<{ ev: NewsEvent; x: number; y: number } | null>(null);
  const hoverId = useRef<string | null>(null);

  // ---- ручні побудови ----
  const [tool, setTool] = useState<DrawTool>('cursor');
  const [magnet, setMagnet] = useState(true);
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [selDraw, setSelDraw] = useState<string | null>(null);
  const [pineOpen, setPineOpen] = useState(false);
  const drawRef = useRef<{ list: Drawing[]; sel: string | null; preview: Drawing | null }>({ list: [], sel: null, preview: null });
  drawRef.current.list = drawings; drawRef.current.sel = selDraw;
  const pendingRef = useRef<{ d: Drawing; sx: number; sy: number } | null>(null);
  const dragRef = useRef<{ hit: DrawHit; start: DrawPoint; startL: number; orig: Drawing; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const scrollOn = useRef(true);
  const drawKey = data ? `${data.symbol}|${data.tf}` : '';
  const loadedKey = useRef('');

  // ---- створення графіка (лише клієнт) ----
  useEffect(() => {
    let disposed = false;
    let raf = 0;
    let chart: IChartApi | null = null;
    (async () => {
      const lc = await import('lightweight-charts');
      if (disposed || !wrapRef.current) return;
      chart = lc.createChart(wrapRef.current, {
        autoSize: true,
        layout: { background: { type: lc.ColorType.Solid, color: 'rgba(0,0,0,0)' }, textColor: '#8E93B5', fontFamily: 'JetBrains Mono, ui-monospace, monospace', fontSize: 10 },
        grid: { vertLines: { color: 'rgba(255,255,255,0.035)' }, horzLines: { color: 'rgba(255,255,255,0.035)' } },
        crosshair: {
          mode: lc.CrosshairMode.Normal,
          vertLine: { color: '#A78BFA', width: 1, style: lc.LineStyle.Dashed, labelBackgroundColor: '#2A3050' },
          horzLine: { color: '#A78BFA', width: 1, style: lc.LineStyle.Dashed, labelBackgroundColor: '#2A3050' },
        },
        rightPriceScale: { borderColor: '#232842', scaleMargins: { top: 0.08, bottom: 0.2 } },
        timeScale: { borderColor: '#232842', timeVisible: true, secondsVisible: false, rightOffset: 8, barSpacing: 7, minBarSpacing: 0.01 },
      });
      const series = chart.addCandlestickSeries({
        upColor: '#34D399', downColor: '#FB7185', borderVisible: false, wickUpColor: '#34D399', wickDownColor: '#FB7185',
      });
      const vol = chart.addHistogramSeries({ priceScaleId: '', priceFormat: { type: 'volume' }, color: '#8E93B530' });
      vol.priceScale().applyOptions({ scaleMargins: { top: 0.88, bottom: 0 } });
      chartRef.current = chart; seriesRef.current = series; volRef.current = vol;
      chart.subscribeCrosshairMove((p) => {
        const el = ohlcRef.current; if (!el) return;
        const d = p.seriesData.get(series) as { open: number; high: number; low: number; close: number } | undefined;
        const dg = stRef.current.data?.profile.digits ?? 5;
        el.textContent = d ? `O ${d.open.toFixed(dg)}  H ${d.high.toFixed(dg)}  L ${d.low.toFixed(dg)}  C ${d.close.toFixed(dg)}` : '';
      });
      setReady(true);

      // цикл перемальовування: лише при зміні діапазону / масштабу ціни / розміру / шарів
      let sig = '';
      const loop = () => {
        raf = requestAnimationFrame(loop);
        const m = modelRef.current, cv = canvasRef.current, w = wrapRef.current;
        if (!chart || !m || !cv || !w) return;
        const v = makeView(chart, series, w, m);
        if (!v) return;
        const ref = m.bars[m.bars.length - 1]?.close ?? 0;
        const s = `${v.from.toFixed(2)}|${v.to.toFixed(2)}|${series.priceToCoordinate(ref)}|${series.priceToCoordinate(ref * 1.002)}|${v.w}|${v.h}|${v.plotW}|${v.plotH}|${dirtyRef.current}`;
        if (s === sig) return;
        sig = s;
        const dpr = window.devicePixelRatio || 1;
        if (cv.width !== Math.round(v.w * dpr) || cv.height !== Math.round(v.h * dpr)) {
          cv.width = Math.round(v.w * dpr); cv.height = Math.round(v.h * dpr);
          cv.style.width = v.w + 'px'; cv.style.height = v.h + 'px';
        }
        const ctx = cv.getContext('2d')!;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawOverlay(ctx, m, v);
        const dr = drawRef.current;
        const list = dr.preview ? [...dr.list, dr.preview] : dr.list;
        if (list.length) {
          const step = TF_MS[stRef.current.data?.tf ?? '15M'];
          drawDrawings(ctx, list, v, (t) => timeToLogical(m.bars, t, step), { selectedId: dr.sel, digits: m.digits });
        }
      };
      raf = requestAnimationFrame(loop);
    })();
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      chart?.remove();
      chartRef.current = null; seriesRef.current = null; volRef.current = null;
    };
  }, []);

  // ---- побудови: завантаження / збереження по інструменту й ТФ ----
  useEffect(() => {
    if (!drawKey || !data) return;
    loadedKey.current = drawKey;
    setDrawings(loadDrawings(data.symbol, data.tf));
    setSelDraw(null);
    pendingRef.current = null; drawRef.current.preview = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawKey]);
  useEffect(() => {
    if (!data || loadedKey.current !== drawKey) return;
    saveDrawings(data.symbol, data.tf, drawings);
    dirtyRef.current++;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawings]);
  useEffect(() => { dirtyRef.current++; }, [selDraw]);

  const setChartScroll = (on: boolean) => {
    const chart = chartRef.current;
    if (!chart || scrollOn.current === on) return;
    scrollOn.current = on;
    chart.applyOptions({ handleScroll: { mouseWheel: true, pressedMouseMove: on, horzTouchDrag: on, vertTouchDrag: on } });
  };
  useEffect(() => {
    setChartScroll(tool === 'cursor');
    if (tool === 'cursor') { pendingRef.current = null; drawRef.current.preview = null; dirtyRef.current++; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, ready]);

  const removeSelected = () => {
    if (!selDraw) return;
    setDrawings((l) => l.filter((d) => d.id !== selDraw));
    setSelDraw(null);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tg = e.target as HTMLElement | null;
      if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.tagName === 'SELECT' || tg.isContentEditable)) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && drawRef.current.sel) {
        e.preventDefault();
        const id = drawRef.current.sel;
        setDrawings((l) => l.filter((d) => d.id !== id));
        setSelDraw(null);
      } else if (e.key === 'Escape') {
        pendingRef.current = null; drawRef.current.preview = null;
        setTool('cursor'); setSelDraw(null); dirtyRef.current++;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- дані ----
  useEffect(() => {
    const series = seriesRef.current, vol = volRef.current, chart = chartRef.current;
    if (!ready || !series || !vol || !chart || !data) return;
    const dg = data.profile.digits;
    series.applyOptions({ priceFormat: { type: 'price', precision: dg, minMove: Math.pow(10, -dg) } });
    series.setData(data.bars.map((b) => ({ time: Math.floor(b.time / 1000) as UTCTimestamp, open: b.open, high: b.high, low: b.low, close: b.close })));
    vol.setData(data.bars.map((b) => ({ time: Math.floor(b.time / 1000) as UTCTimestamp, value: b.volume, color: b.close >= b.open ? '#34D3993A' : '#FB71853A' })));
    const n = data.bars.length;
    chart.timeScale().setVisibleLogicalRange({ from: n - 160, to: n + 8 });
    dirtyRef.current++;
  }, [ready, data]);

  // ---- лінії індикаторів обраної класичної стратегії (EMA, Bollinger, Donchian, Supertrend, Ichimoku…) ----
  const indRef = useRef<ISeriesApi<'Line'>[]>([]);
  const [indLegend, setIndLegend] = useState<{ name: string; color: string }[]>([]);
  const classic = selected?.params.classic ?? null;
  const classicKey = classic ? JSON.stringify(classic) : '';
  useEffect(() => {
    const chart = chartRef.current;
    if (!ready || !chart) return;
    for (const sr of indRef.current) chart.removeSeries(sr);
    indRef.current = [];
    setIndLegend([]);
    if (!classic || !data) return;
    const lines = indicatorLines(data.bars, classic, det?.dayIndex);
    for (const l of lines) {
      const sr = chart.addLineSeries({ color: l.color, lineWidth: 1, lineStyle: l.dashed ? 2 : 0, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      const pts: { time: UTCTimestamp; value: number }[] = [];
      for (let i = 0; i < data.bars.length; i++) if (Number.isFinite(l.values[i])) pts.push({ time: Math.floor(data.bars[i].time / 1000) as UTCTimestamp, value: l.values[i] });
      sr.setData(pts);
      indRef.current.push(sr);
    }
    setIndLegend(lines.map((l) => ({ name: l.name, color: l.color })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, data, det, classicKey]);

  // ---- видимий діапазон = вікно бектесту (для 5M — лише останні ~600 барів вікна) ----
  const win = st.result?.window ?? null;
  const showWindow = (all: boolean) => {
    const chart = chartRef.current, d = stRef.current.data, w = stRef.current.result?.window;
    if (!chart || !d || !w) return;
    let from = w.startIndex;
    // читабельність: якщо у вікні понад 1500 барів — за замовчуванням лише останні ~600 (5M, 15M, 1H)
    if (!all && w.endIndex - w.startIndex > 1500) from = Math.max(w.startIndex, w.endIndex - 600);
    chart.timeScale().setVisibleLogicalRange({ from: from - 2, to: w.endIndex + 8 });
  };
  useEffect(() => {
    if (ready && win) showWindow(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, win]);

  // ---- модель оверлею ----
  const tradeSets = useMemo<TradeSet[]>(() => {
    if (tradeMode === 'off' || !selected) return [];
    if (tradeMode === 'selected') return [{ trades: filterTrades(selected.trades, tradeFilter), color: null, label: selected.name, strategyId: selected.id }];
    return ranked.slice(0, 3).map((s, i) => ({ trades: filterTrades(s.trades, tradeFilter), color: TOP3_COLORS[i], label: `#${s.rank} ${s.name}`, strategyId: s.id }));
  }, [tradeMode, selected, ranked, tradeFilter]);

  const selTrade: Trade | null = useMemo(
    () => (selected && selectedTradeId !== null ? selected.trades.find((t) => t.id === selectedTradeId) ?? null : null),
    [selected, selectedTradeId],
  );

  useEffect(() => {
    if (!data) { modelRef.current = null; return; }
    modelRef.current = {
      bars: data.bars, det, layers,
      news: buildNews(data.bars, data.news, data.profile.currencies),
      tradeSets, full: tradeMode === 'selected',
      selected: selTrade && selected ? { trade: selTrade, strategyId: selected.id } : null,
      zoneById: new Map(det?.zones.map((z) => [z.id, z]) ?? []),
      evById: new Map(det?.structure.map((e) => [e.id, e]) ?? []),
      killRuns: layers.killzones ? buildKillRuns(det) : [],
      digits: data.profile.digits,
      window: win ? { startIndex: win.startIndex, splitIndex: win.splitIndex, endIndex: win.endIndex } : null,
    };
    dirtyRef.current++;
  }, [data, det, layers, tradeSets, tradeMode, selTrade, selected, win]);

  // ---- фокус ----
  useEffect(() => {
    const f = st.focus, chart = chartRef.current;
    if (!f || !chart) return;
    chart.timeScale().setVisibleLogicalRange({ from: f.from, to: f.to });
  }, [st.focus]);

  const pos = (e: React.MouseEvent) => {
    const r = wrapRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const curView = (): View | null => {
    const m = modelRef.current, chart = chartRef.current, series = seriesRef.current, w = wrapRef.current;
    return m && chart && series && w ? makeView(chart, series, w, m) : null;
  };

  const step = () => TF_MS[stRef.current.data?.tf ?? '15M'];
  const toL = (t: number) => timeToLogical(modelRef.current?.bars ?? [], t, step());
  /** Точка під курсором (час + ціна), з магнітом до OHLC. */
  const pointAt = (x: number, y: number): { pt: DrawPoint; l: number } | null => {
    const chart = chartRef.current, series = seriesRef.current, m = modelRef.current;
    if (!chart || !series || !m) return null;
    const l = chart.timeScale().coordinateToLogical(x) as number | null;
    const pr = series.coordinateToPrice(y) as number | null;
    if (l === null || pr === null) return null;
    const price = magnet ? snapPrice(m.bars[Math.round(l)], pr, (q) => series.priceToCoordinate(q) as number | null, y) : pr;
    return { pt: { time: logicalToTime(m.bars, magnet ? Math.round(l) : l, step()), price }, l };
  };
  const finishPending = () => {
    const pd = pendingRef.current;
    if (!pd) return;
    pendingRef.current = null; drawRef.current.preview = null;
    setDrawings((l) => [...l, pd.d]);
    setSelDraw(pd.d.id);
    setTool('cursor');
    suppressClick.current = true;
  };
  const drawView = () => curView();

  const onMouseDown = (e: React.MouseEvent) => {
    const p = pos(e);
    downRef.current = p;
    if (e.button !== 0) return;
    if (tool !== 'cursor') {
      const a = pointAt(p.x, p.y);
      if (!a) return;
      suppressClick.current = true;
      if (pendingRef.current) { pendingRef.current.d.p2 = a.pt; finishPending(); return; }
      const kind = tool;
      const d: Drawing = { id: newDrawingId(), kind, p1: a.pt, p2: { ...a.pt }, color: DRAW_COLORS[kind] };
      pendingRef.current = { d, sx: p.x, sy: p.y };
      if (kind === 'hline') { finishPending(); return; }
      drawRef.current.preview = d; dirtyRef.current++;
      return;
    }
    const v = drawView();
    if (!v) return;
    const hit = hitTestDrawings(drawRef.current.list, v, toL, p.x, p.y, drawRef.current.sel);
    if (hit) {
      const a = pointAt(p.x, p.y);
      const orig = drawRef.current.list.find((d) => d.id === hit.id)!;
      setSelDraw(hit.id);
      suppressClick.current = true;
      if (a) dragRef.current = { hit, start: a.pt, startL: a.l, orig: { ...orig, p1: { ...orig.p1 }, p2: { ...orig.p2 } }, moved: false };
    }
  };
  const onMouseUp = (e: React.MouseEvent) => {
    const p = pos(e), pd = pendingRef.current;
    if (pd && Math.hypot(p.x - pd.sx, p.y - pd.sy) > 6) finishPending();
    dragRef.current = null;
  };

  const onClick = (e: React.MouseEvent) => {
    if (suppressClick.current) { suppressClick.current = false; return; }
    if (selDraw) setSelDraw(null);
    const d = downRef.current; const p = pos(e);
    if (d && Math.hypot(d.x - p.x, d.y - p.y) > 4) return;
    const m = modelRef.current, v = curView();
    if (!m || !v) return;
    const hit = hitTestTrades(m, v, p.x, p.y);
    if (hit) {
      if (hit.strategyId !== selected?.id) st.selectStrategy(hit.strategyId);
      st.selectTrade(hit.trade.id);
    } else if (selectedTradeId !== null) st.selectTrade(null);
  };
  const onMove = (e: React.MouseEvent) => {
    const m = modelRef.current, v = curView();
    if (!m || !v) return;
    const p = pos(e);
    const pd = pendingRef.current;
    if (pd) {
      const a = pointAt(p.x, p.y);
      if (a) { pd.d.p2 = a.pt; drawRef.current.preview = { ...pd.d }; dirtyRef.current++; }
      return;
    }
    const dg = dragRef.current;
    if (dg && (e.buttons & 1)) {
      const a = pointAt(p.x, p.y);
      if (!a) return;
      const o = dg.orig;
      let nd: Drawing;
      if (dg.hit.part === 'p1') nd = { ...o, p1: a.pt, p2: o.kind === 'hline' ? a.pt : o.p2 };
      else if (dg.hit.part === 'p2') nd = { ...o, p2: a.pt };
      else {
        const dl = a.l - dg.startL, dp = a.pt.price - dg.start.price, s = step();
        const sh = (q: DrawPoint): DrawPoint => ({ time: logicalToTime(m.bars, timeToLogical(m.bars, q.time, s) + dl, s), price: q.price + dp });
        nd = { ...o, p1: sh(o.p1), p2: sh(o.p2) };
      }
      dg.moved = true;
      setDrawings((l) => l.map((d) => (d.id === nd.id ? nd : d)));
      return;
    }
    if (tool === 'cursor') {
      const over = hitTestDrawings(drawRef.current.list, v, toL, p.x, p.y, drawRef.current.sel);
      setChartScroll(!over);
      if (wrapRef.current) wrapRef.current.style.cursor = over ? (over.part === 'body' ? 'move' : 'grab') : '';
    } else if (wrapRef.current) wrapRef.current.style.cursor = 'crosshair';
    const ev = hitTestNews(m, v, p.x, p.y);
    const id = ev?.id ?? null;
    if (id !== hoverId.current) {
      hoverId.current = id;
      setHoverNews(ev ? { ev, x: p.x, y: p.y } : null);
    }
  };

  const selCard = selTrade && data ? selTrade : null;

  return (
    <div className="card flex h-full w-full flex-col overflow-hidden">
      <div className="scroll-x flex items-center gap-x-3 gap-y-1 border-b border-white/[0.06] px-3 py-2 md:flex-wrap [&>*]:shrink-0">
        <span className="flex items-center gap-2 text-[14px] font-semibold tracking-tight"><CandlestickChart className="size-4 text-violet-300" />{data?.symbol ?? '…'}</span>
        <span className="num rounded-md bg-violet-400/15 px-1.5 py-0.5 text-[11px] font-semibold text-violet-200">{data?.tf}</span>
        <span ref={ohlcRef} className="num hidden text-[10px] text-mute xl:inline" />
        <div className="seg" role="toolbar" aria-label="Інструменти малювання">
          {(Object.keys(TOOL_ICON) as DrawTool[]).map((t) => (
            <button key={t} aria-pressed={tool === t} title={`${TOOL_NAMES[t]}${t === 'cursor' ? '' : ' (Esc — скасувати)'}`} onClick={() => setTool(t)}>{TOOL_ICON[t]}</button>
          ))}
        </div>
        <div className="seg">
          <button aria-pressed={magnet} title="Магніт: прилипання до O/H/L/C свічки" onClick={() => setMagnet((x) => !x)}>Магніт</button>
        </div>
        <button className="btn" disabled={!selDraw} onClick={removeSelected} title="Видалити вибрану побудову (Delete)">✕</button>
        <button
          className="btn" disabled={!drawings.length}
          onClick={() => { if (window.confirm(`Видалити всі побудови (${drawings.length}) для ${data?.symbol} ${data?.tf}?`)) { setDrawings([]); setSelDraw(null); } }}
          title="Видалити всі побудови на цьому інструменті й ТФ"
        >Очистити</button>
        <button className="btn" disabled={!data} onClick={() => setPineOpen(true)} title="Експорт сигналів, зон, рівнів, угод і побудов у Pine Script для TradingView">→ TradingView</button>
        <div className="ml-auto flex items-center gap-2">
          <TradeFilterControl />
          <button className="btn" disabled={!win} onClick={() => showWindow(true)} title="Показати весь період бектесту">Показати все вікно</button>
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        <div
          ref={wrapRef}
          className="absolute inset-0"
          onMouseDown={onMouseDown}
          onMouseUp={onMouseUp}
          onClick={onClick}
          onMouseMove={onMove}
          onMouseLeave={() => { hoverId.current = null; setHoverNews(null); }}
        />
        <canvas ref={canvasRef} className="pointer-events-none absolute left-0 top-0 z-10" />
        {tradeMode === 'top3' && (
          <div className="pointer-events-none absolute left-2 top-1 z-20 rounded-sm border border-edge bg-panel/90 p-1.5">
            {tradeSets.map((s, i) => (
              <div key={s.strategyId} className="flex items-center gap-1.5 text-[10px]">
                <span className="inline-block h-2 w-2" style={{ background: TOP3_COLORS[i] }} />
                <span className="max-w-[260px] truncate">{s.label}</span>
              </div>
            ))}
          </div>
        )}
        {tradeMode !== 'top3' && indLegend.length > 0 && (
          <div className="pointer-events-none absolute left-2 top-1 z-20 flex flex-wrap gap-x-2 rounded-sm border border-edge bg-panel/90 px-1.5 py-1" title="Індикатори обраної стратегії">
            {indLegend.map((l) => (
              <span key={l.name} className="flex items-center gap-1 text-[10px]"><span className="inline-block h-[2px] w-3" style={{ background: l.color }} />{l.name}</span>
            ))}
          </div>
        )}
        {pineOpen && <PineExportModal drawings={drawings} onClose={() => setPineOpen(false)} />}
        {st.loading && (
          <div className="absolute inset-0 z-20 flex flex-col gap-3 bg-[#0B0E1A]/90 p-4 backdrop-blur-sm">
            <div className="flex items-end gap-1.5 opacity-80">{Array.from({ length: 28 }, (_, i) => <Skeleton key={i} className="w-full rounded-md" style={{ height: 40 + ((i * 37) % 120) }} />)}</div>
            <Skeleton className="h-3 w-1/3" /><Skeleton className="h-3 w-1/4" />
            <div className="mt-auto flex items-center gap-2 text-[13px] text-mute"><Loader2 className="size-4 animate-spin text-violet-300" />Завантаження котирувань…</div>
          </div>
        )}
        {selCard && data && <TradeCard trade={selCard} strategy={selected} profile={data.profile} onClose={() => st.selectTrade(null)} />}
        {hoverNews && (
          <div
            className="card pointer-events-none absolute z-30 w-[230px] border-lime/30 p-2 text-[11px] shadow-2xl shadow-black"
            style={{ left: Math.min(hoverNews.x + 10, (wrapRef.current?.clientWidth ?? 600) - 240), top: Math.max(4, hoverNews.y - 90) }}
          >
            <div className="mb-0.5 flex items-center gap-1.5">
              <span className="inline-block h-2 w-2" style={{ background: IMPACT_COLOR[hoverNews.ev.impact] }} />
              <span className="font-semibold">{hoverNews.ev.currency}</span>
              <span className="text-mute">{hoverNews.ev.impact}</span>
            </div>
            <div className="mb-1">{hoverNews.ev.title}</div>
            <div className="num text-mute">{fmtDateTime(hoverNews.ev.time)} UTC</div>
            <div className="num mt-0.5">
              Actual {hoverNews.ev.actual ?? '—'} · Forecast {hoverNews.ev.forecast ?? '—'} · Previous {hoverNews.ev.previous ?? '—'} {hoverNews.ev.unit}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function makeView(chart: IChartApi, series: ISeriesApi<'Candlestick'>, w: HTMLElement, m: OverlayModel): View | null {
  const ts = chart.timeScale();
  const r = ts.getVisibleLogicalRange();
  if (!r) return null;
  const W = w.clientWidth, H = w.clientHeight;
  if (!W || !H) return null;
  return {
    from: Math.floor(r.from) - 1, to: Math.ceil(r.to) + 1, w: W, h: H,
    plotW: W - chart.priceScale('right').width(),
    plotH: H - ts.height(),
    x: (i) => ts.logicalToCoordinate(i as Logical) as number | null,
    y: (p) => series.priceToCoordinate(p) as number | null,
  };
}
