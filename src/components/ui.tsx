'use client';
import React from 'react';
import { ChevronDown, Inbox } from 'lucide-react';
import { PopoverContent, PopoverRoot, PopoverTrigger } from './ui/popover';
import type { Impact, TradeStyle } from '@/lib/types';
import { C } from '@/lib/theme';

export { C };
export const IMPACT_COLOR = { get High() { return C.bear; }, get Medium() { return C.warn; }, get Low() { return C.low; } } as Record<Impact, string>;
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
  const c = style === 'Intraday' ? 'border-ink text-ink' : 'border-magenta text-magenta';
  return <span className={`inline-flex items-center border px-1 text-[9px] font-semibold uppercase tracking-[0.08em] ${c}`}>{style}</span>;
}
export function ImpactChip({ impact }: { impact: Impact }) {
  return (
    <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.06em]" style={{ color: IMPACT_COLOR[impact] }}>
      <span className="inline-block h-2 w-2" style={{ background: IMPACT_COLOR[impact] }} />
      {IMPACT_LABEL[impact]}
    </span>
  );
}

/** Спливаюча панель — Radix Popover (shadcn/ui): фокус, Escape, позиціонування біля краю екрана */
export function Popover({ label, children, align = 'left', width = 260 }: { label: React.ReactNode; children: React.ReactNode; align?: 'left' | 'right'; width?: number }) {
  return (
    <PopoverRoot>
      <PopoverTrigger asChild>
        <button className="btn group data-[state=open]:border-ink data-[state=open]:bg-ink data-[state=open]:text-panel">{label} <ChevronDown className="size-3.5 text-mute transition-transform group-data-[state=open]:rotate-180" /></button>
      </PopoverTrigger>
      <PopoverContent align={align === 'right' ? 'end' : 'start'} style={{ width }}>{children}</PopoverContent>
    </PopoverRoot>
  );
}

/** Порожній стан з іконкою */
export function Empty({ children, icon }: { children: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex h-full min-h-[120px] flex-col items-center justify-center gap-3 p-6 text-center text-mute">
      <div className="text-mute">{icon ?? <Inbox className="size-6" strokeWidth={1.5} />}</div>
      <div className="max-w-[460px] text-[13px] leading-relaxed">{children}</div>
    </div>
  );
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
    <span className={`num inline-flex h-5 min-w-[28px] items-center justify-center px-1 text-[11px] font-semibold ${first ? 'bg-lime text-panel' : 'border border-ink/30 text-ink'}`}>#{rank ?? '–'}</span>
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
  SMC: 'text-lime',
  TREND: 'text-magenta',
  BREAKOUT: 'text-warn',
  MEANREV: 'text-bull',
  PRICE_ACTION: 'text-bear',
  AMT: 'text-ink',
};
/** Бейдж концепції стратегії (SMC / Тренд / Пробій / Mean rev. / Price action) */
export function ConceptBadge({ concept, label }: { concept: string; label: string }) {
  return <span className={`inline-flex items-center whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.06em] ${CONCEPT_COLOR[concept] ?? 'text-mute'}`}>■ {label}</span>;
}
