'use client';
import React, { useEffect, useRef } from 'react';
import { useStore } from './store';
import { backtestLabel, fmtPct, signClass } from './ui';

export default function EquityCurve() {
  const { selected, result, settings } = useStore();
  const splitTime = result?.window.splitTime ?? null;
  const ref = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cv = ref.current, w = wrap.current;
    if (!cv || !w) return;
    const draw = () => {
      const W = w.clientWidth, H = w.clientHeight;
      const dpr = window.devicePixelRatio || 1;
      cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
      const ctx = cv.getContext('2d')!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const eq = selected?.metrics.equity;
      if (!eq || eq.length < 2) { ctx.fillStyle = '#8E93B5'; ctx.font = '11px "Space Grotesk", Onest, sans-serif'; ctx.fillText('Немає даних', 8, 18); return; }
      const padL = 34, padR = 6, padT = 6, padB = 14;
      const t0 = eq[0].time, t1 = eq[eq.length - 1].time;
      let mn = Math.min(...eq.map((e) => e.value), 100), mx = Math.max(...eq.map((e) => e.value), 100);
      const pad = (mx - mn) * 0.08 || 1; mn -= pad; mx += pad;
      const X = (t: number) => padL + ((t - t0) / (t1 - t0 || 1)) * (W - padL - padR);
      const Y = (v: number) => padT + (1 - (v - mn) / (mx - mn)) * (H - padT - padB);
      const oos = selected.trades.find((t) => t.sample === 'OOS');
      const tSplit = splitTime ?? oos?.entryTime ?? null;
      const xs = tSplit !== null ? X(Math.max(t0, Math.min(t1, tSplit))) : null;
      if (xs !== null) {
        ctx.fillStyle = 'rgba(34,211,238,0.08)'; ctx.fillRect(xs, padT, W - padR - xs, H - padT - padB);
        ctx.strokeStyle = 'rgba(34,211,238,0.9)'; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(xs, padT); ctx.lineTo(xs, H - padB); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = '#22D3EE'; ctx.font = '9px "JetBrains Mono", monospace';
        ctx.fillText('OOS', xs + 3, padT + 9); ctx.fillStyle = '#8E93B5'; ctx.fillText('IS', xs - 14, padT + 9);
      }
      ctx.strokeStyle = '#3A4166';
      ctx.beginPath(); ctx.moveTo(padL, Y(100)); ctx.lineTo(W - padR, Y(100)); ctx.stroke();
      const up = eq[eq.length - 1].value >= 100;
      const col = up ? '#34D399' : '#FB7185';
      ctx.beginPath();
      eq.forEach((e, i) => (i ? ctx.lineTo(X(e.time), Y(e.value)) : ctx.moveTo(X(e.time), Y(e.value))));
      ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.stroke(); ctx.lineWidth = 1;
      ctx.lineTo(X(t1), Y(mn)); ctx.lineTo(X(t0), Y(mn)); ctx.closePath();
      ctx.fillStyle = up ? 'rgba(52,211,153,0.10)' : 'rgba(251,113,133,0.10)'; ctx.fill();
      ctx.fillStyle = '#8E93B5'; ctx.font = '9px "JetBrains Mono", monospace';
      ctx.fillText(mx.toFixed(0), 2, padT + 8); ctx.fillText(mn.toFixed(0), 2, H - padB);
      ctx.fillText('100', 2, Y(100) - 2);
      const f = (t: number) => new Date(t).toISOString().slice(0, 10);
      ctx.fillText(f(t0), padL, H - 3); ctx.textAlign = 'right'; ctx.fillText(f(t1), W - padR, H - 3); ctx.textAlign = 'left';
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(w);
    return () => ro.disconnect();
  }, [selected, splitTime]);

  const m = selected?.metrics;
  return (
    <div className="card flex h-full min-h-[170px] flex-col p-2.5">
      <div className="mb-1 flex items-center justify-between">
        <span className="lbl">Equity обраної стратегії</span>
        {m && <span className={`num text-[13px] font-semibold ${signClass(m.netProfitPct)}`}>{fmtPct(m.netProfitPct, 1, true)}</span>}
      </div>
      {selected && <div className="mb-1 truncate text-[10px] text-mute" title={selected.name}>#{selected.rank} {selected.name}</div>}
      <div ref={wrap} className="relative min-h-[90px] flex-1"><canvas ref={ref} className="absolute left-0 top-0" /></div>
      {result && <div className="num mt-1.5 border-t border-line pt-1.5 text-[9px] leading-snug text-mute">{backtestLabel(result.window, settings.isSplit)}</div>}
    </div>
  );
}
