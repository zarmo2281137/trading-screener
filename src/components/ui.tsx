'use client';
import React, { useEffect, useRef, useState } from 'react';
import type { Impact, TradeStyle } from '@/lib/types';

export const C = {
  bull: '#34D399', bear: '#F87171', warn: '#FBBF24', low: '#FDE68A', lime: '#818CF8', magenta: '#38BDF8',
  ink: '#F4F4F5', mute: '#A1A1AA', line: '#27272A', panel: '#111113', bg: '#09090B',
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
  const c = style === 'Intraday' ? 'bg-indigo-400/10 text-indigo-300 ring-indigo-400/25' : 'bg-sky-400/10 text-sky-300 ring-sky-400/25';
  return <span className={`inline-flex items-center rounded-full px-1.5 py-px text-[10px] font-medium ring-1 ring-inset ${c}`}>{style}</span>;
}
export function ImpactChip({ impact }: { impact: Impact }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.04] px-1.5 py-px text-[10px] ring-1 ring-inset ring-white/10" style={{ color: IMPACT_COLOR[impact] }}>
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
      <button className={`btn ${open ? '!border-zinc-600 !bg-zinc-800' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open}>{label} <span className={`text-mute transition-transform ${open ? 'rotate-180' : ''}`}>▾</span></button>
      {open && (
        <div className={`absolute top-full z-50 mt-1.5 max-w-[calc(100vw-16px)] rounded-lg border border-line bg-panel2/95 p-3 shadow-2xl shadow-black/60 backdrop-blur ${align === 'right' ? 'right-0' : 'left-0'}`} style={{ width }}>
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

export function Seg<T extends string | number | null>({ value, options, onChange, label }: { value: T; options: { v: T; l: string; title?: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.v)} aria-pressed={o.v === value} title={o.title} onClick={() => onChange(o.v)}>{o.l}</button>
      ))}
    </div>
  );
}

export function RankBadge({ rank }: { rank: number | undefined }) {
  const first = rank === 1;
  return (
    <span className={`num inline-flex h-5 min-w-[28px] items-center justify-center rounded-full px-1.5 text-[10px] font-semibold ${first ? 'bg-lime text-zinc-950' : 'bg-white/[0.06] text-zinc-300 ring-1 ring-inset ring-white/10'}`}>#{rank ?? '–'}</span>
  );
}

const pad2 = (n: number) => String(n).padStart(2, '0');
export function fmtDateDMY(t: number): string {
  const d = new Date(t);
  return `${pad2(d.getUTCDate())}.${pad2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}
/** «Бектест: 21.05.2026 → 20.11.2026 · 6 міс · IS 70% / OOS 30%» */
export function backtestLabel(w: { startTime: number; endTime: number; months: number | null }, isSplit: number): string {
  const per = w.months === null ? 'уся історія' : `${w.months} міс`;
  const is = Math.round(isSplit * 100);
  return `Бектест: ${fmtDateDMY(w.startTime)} → ${fmtDateDMY(w.endTime)} · ${per} · IS ${is}% / OOS ${100 - is}%`;
}

export function fmtPrice(v: number, digits: number): string { return v.toFixed(digits); }
export const WEEKDAYS = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

const CONCEPT_COLOR: Record<string, string> = {
  SMC: 'bg-indigo-400/10 text-indigo-300 ring-indigo-400/25',
  TREND: 'bg-sky-400/10 text-sky-300 ring-sky-400/25',
  BREAKOUT: 'bg-amber-400/10 text-amber-300 ring-amber-400/25',
  MEANREV: 'bg-violet-400/10 text-violet-300 ring-violet-400/25',
  PRICE_ACTION: 'bg-rose-400/10 text-rose-300 ring-rose-400/25',
  AMT: 'bg-teal-400/10 text-teal-300 ring-teal-400/25',
};
/** Бейдж концепції стратегії (SMC / Тренд / Пробій / Mean rev. / Price action) */
export function ConceptBadge({ concept, label }: { concept: string; label: string }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full px-1.5 py-px text-[10px] font-medium ring-1 ring-inset ${CONCEPT_COLOR[concept] ?? 'bg-white/5 text-mute ring-white/10'}`}>{label}</span>;
}
