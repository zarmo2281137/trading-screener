'use client';
import React, { useEffect, useRef, useState } from 'react';
import type { Impact, TradeStyle } from '@/lib/types';

export const C = {
  bull: '#10B981', bear: '#EF4444', warn: '#F59E0B', low: '#EAB308', poi: '#3B82F6', liq: '#8B5CF6',
  ink: '#E5E7EB', mute: '#8B95A7', line: '#1E2634', panel: '#111620', bg: '#0A0D12',
};
export const IMPACT_COLOR: Record<Impact, string> = { High: C.bear, Medium: C.warn, Low: C.low };
export const IMPACT_LABEL: Record<Impact, string> = { High: 'High', Medium: 'Medium', Low: 'Low' };

export function fmtR(r: number, d = 2): string {
  if (Math.abs(r) < 0.1) return 'BE';
  return `${r > 0 ? '+' : '−'}${Math.abs(r).toFixed(d === 2 ? 1 : d)}R`;
}
export function fmtRn(r: number, d = 2): string {
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(d)}`;
}
export function fmtPct(v: number, d = 1, sign = false): string {
  if (!Number.isFinite(v)) return '∞';
  return `${sign && v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`;
}
export function fmtPF(v: number): string { return Number.isFinite(v) ? v.toFixed(2) : '∞'; }
export const signClass = (v: number) => (v > 0 ? 'text-bull' : v < 0 ? 'text-bear' : 'text-mute');

export function StyleBadge({ style }: { style: TradeStyle }) {
  const c = style === 'Intraday' ? 'border-poi/60 text-poi' : 'border-liq/60 text-liq';
  return <span className={`rounded border px-1 text-[9px] uppercase ${c}`}>{style}</span>;
}
export function ImpactChip({ impact }: { impact: Impact }) {
  return (
    <span className="inline-flex items-center gap-1 rounded border border-line px-1 text-[10px]" style={{ color: IMPACT_COLOR[impact] }}>
      <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: IMPACT_COLOR[impact] }} />
      {IMPACT_LABEL[impact]}
    </span>
  );
}

export function Popover({ label, children, align = 'left', width = 260 }: { label: React.ReactNode; children: React.ReactNode; align?: 'left' | 'right'; width?: number }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button className="btn" onClick={() => setOpen((o) => !o)}>{label} <span className="text-mute">▾</span></button>
      {open && (
        <div className={`absolute top-full z-50 mt-1 rounded border border-line bg-panel p-2 shadow-xl ${align === 'right' ? 'right-0' : 'left-0'}`} style={{ width }}>
          {children}
        </div>
      )}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full min-h-[80px] items-center justify-center p-4 text-center text-mute">{children}</div>;
}

export function Sparkline({ values, w = 70, h = 20 }: { values: number[]; w?: number; h?: number }) {
  if (values.length < 2) return <span className="text-mute">—</span>;
  const step = Math.max(1, Math.floor(values.length / 40));
  const v = values.filter((_, i) => i % step === 0 || i === values.length - 1);
  const mn = Math.min(...v), mx = Math.max(...v), rg = mx - mn || 1;
  const pts = v.map((x, i) => `${((i / (v.length - 1)) * w).toFixed(1)},${(h - 1 - ((x - mn) / rg) * (h - 2)).toFixed(1)}`).join(' ');
  const up = v[v.length - 1] >= v[0];
  return (
    <svg width={w} height={h} className="block">
      <polyline points={pts} fill="none" stroke={up ? C.bull : C.bear} strokeWidth={1.2} />
    </svg>
  );
}

export function fmtPrice(v: number, digits: number): string { return v.toFixed(digits); }
export const WEEKDAYS = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
