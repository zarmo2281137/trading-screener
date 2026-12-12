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
        layout: { background: { type: lc.ColorType.Solid, color: '#0B0B0F' }, textColor: '#8A8A99', fontFamily: 'JetBrains Mono, ui-monospace, monospace', fontSize: 10 },
        grid: { vertLines: { color: '#1A1A22' }, horzLines: { color: '#1A1A22' } },
        crosshair: {
          mode: lc.CrosshairMode.Normal,
          vertLine: { color: '#C6FF3D', width: 1, style: lc.LineStyle.Dashed, labelBackgroundColor: '#2A2A36' },
          horzLine: { color: '#C6FF3D', width: 1, style: lc.LineStyle.Dashed, labelBackgroundColor: '#2A2A36' },
        },
        rightPriceScale: { borderColor: '#24242E', scaleMargins: { top: 0.08, bottom: 0.2 } },
        timeScale: { borderColor: '#24242E', timeVisible: true, secondsVisible: false, rightOffset: 8, barSpacing: 7, minBarSpacing: 0.01 },
      });
      const series = chart.addCandlestickSeries({
        upColor: '#3DFFB4', downColor: '#FF4D6D', borderVisible: false, wickUpColor: '#3DFFB4', wickDownColor: '#FF4D6D',
      });
      const vol = chart.addHistogramSeries({ priceScaleId: '', priceFormat: { type: 'volume' }, color: '#8A8A9930' });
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

  // ---- дані ----
  useEffect(() => {
    const series = seriesRef.current, vol = volRef.current, chart = chartRef.current;
    if (!ready || !series || !vol || !chart || !data) return;
    const dg = data.profile.digits;
    series.applyOptions({ priceFormat: { type: 'price', precision: dg, minMove: Math.pow(10, -dg) } });
    series.setData(data.bars.map((b) => ({ time: Math.floor(b.time / 1000) as UTCTimestamp, open: b.open, high: b.high, low: b.low, close: b.close })));
    vol.setData(data.bars.map((b) => ({ time: Math.floor(b.time / 1000) as UTCTimestamp, value: b.volume, color: b.close >= b.open ? '#3DFFB43A' : '#FF4D6D3A' })));
    const n = data.bars.length;
    chart.timeScale().setVisibleLogicalRange({ from: n - 160, to: n + 8 });
    dirtyRef.current++;
  }, [ready, data]);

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

  const onClick = (e: React.MouseEvent) => {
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
    const ev = hitTestNews(m, v, p.x, p.y);
    const id = ev?.id ?? null;
    if (id !== hoverId.current) {
      hoverId.current = id;
      setHoverNews(ev ? { ev, x: p.x, y: p.y } : null);
    }
  };

  const selCard = selTrade && data ? selTrade : null;

  return (
    <div className="card flex h-full w-full flex-col overflow-hidden bg-bg">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-panel px-2.5 py-1.5">
        <span className="text-[13px] font-bold tracking-wide">{data?.symbol ?? '…'}</span>
        <span className="num text-lime">{data?.tf}</span>
        <span ref={ohlcRef} className="num hidden text-[10px] text-mute xl:inline" />
        <div className="ml-auto flex items-center gap-2">
          <TradeFilterControl />
          <button className="btn" disabled={!win} onClick={() => showWindow(true)} title="Показати весь період бектесту">Показати все вікно</button>
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        <div
          ref={wrapRef}
          className="absolute inset-0"
          onMouseDown={(e) => { downRef.current = pos(e); }}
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
        {st.loading && <div className="absolute inset-0 z-20 flex items-center justify-center bg-bg/70 text-mute">Генерація даних…</div>}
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
