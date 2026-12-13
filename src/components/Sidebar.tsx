'use client';
import React, { useEffect, useState } from 'react';
import { INSTRUMENTS, getInstrument } from '@/lib/instruments';
import { fetchReal } from '@/lib/data/realData';
import { effectiveStyles, Section, useProgress, useStore } from './store';
import { IconBook, IconCal, IconChart, IconChevron, IconFlask, IconList, IconPlay, IconRank, IconShield, IconSun } from './Icons';
import { fmtPct } from './ui';
import { Activity } from 'lucide-react';
import { Tip } from './ui/tooltip';

type NavItem = { id: Section; label: string; icon: React.ComponentType<{ className?: string }> };
/** Навігація згрупована за задачами: що з ринком → які стратегії працюють → інструменти дослідження */
const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'Ринок', items: [
    { id: 'chart', label: 'Графік', icon: IconChart },
    { id: 'daily', label: 'Аналіз дня', icon: IconSun },
    { id: 'calendar', label: 'Економічний календар', icon: IconCal },
  ] },
  { group: 'Стратегії', items: [
    { id: 'ranking', label: 'Рейтинг стратегій', icon: IconRank },
    { id: 'library', label: 'Довідник стратегій', icon: IconBook },
    { id: 'scan', label: 'Скан усіх активів', icon: IconPlay },
    { id: 'trades', label: 'Угоди стратегії', icon: IconList },
  ] },
  { group: 'Дослідження', items: [
    { id: 'research', label: 'Research ринку', icon: IconFlask },
    { id: 'risk', label: 'Ризик та експорт', icon: IconShield },
  ] },
];

const STAGE_LABEL: Record<string, string> = {
  idle: 'Очікування', research: 'Research', discovery: 'Пошук', modulation: 'Модуляція', ranking: 'Ранжування', done: 'Готово', error: 'Помилка',
};

type Quote = { price: number; chg: number; digits: number };
let quoteCache: Record<string, Quote> | null = null;

/** Остання ціна та зміна за останній 1D-бар для кожного інструмента (реальні дані Yahoo, по одному запиту). */
function useQuotes(): Record<string, Quote> {
  const [q, setQ] = useState<Record<string, Quote>>(quoteCache ?? {});
  useEffect(() => {
    if (quoteCache) return;
    let alive = true;
    const acc: Record<string, Quote> = {};
    const syms = INSTRUMENTS.map((i) => i.symbol);
    const step = async (k: number) => {
      if (!alive) return;
      if (k >= syms.length) { quoteCache = acc; return; }
      try {
        const { bars } = await fetchReal(syms[k], '1D');
        const a = bars[bars.length - 1], b = bars[bars.length - 2];
        if (a && b) acc[syms[k]] = { price: a.close, chg: ((a.close / b.close) - 1) * 100, digits: getInstrument(syms[k]).digits };
        if (alive) setQ({ ...acc });
      } catch { /* інструмент без котирування — рядок без ціни */ }
      void step(k + 1);
    };
    const t = setTimeout(() => step(0), 50);
    return () => { alive = false; clearTimeout(t); };
  }, []);
  return q;
}

export default function Sidebar({ collapsed, onToggle, sheet = false, onNavigate: onCloseMobile }: { collapsed: boolean; onToggle: () => void; sheet?: boolean; onNavigate?: () => void }) {
  const st = useStore();
  const p = useProgress();
  const quotes = useQuotes();
  const allowed = effectiveStyles(st.tf, st.styleFilter);
  const pct = Math.round(p.progress * 100);
  const col = p.stage === 'error' ? 'bg-bear' : 'bg-lime';
  const stageCol = p.stage === 'error' ? 'text-bear' : p.stage === 'done' ? 'text-bull' : 'text-lime';

  const quoteOf = (sym: string): Quote | null => {
    if (st.data && st.data.symbol === sym && st.data.bars.length > 1) {
      // для вибраного інструмента — ціна з даних графіка, зміна за добу
      const bars = st.data.bars, a = bars[bars.length - 1];
      const dayAgo = bars[Math.max(0, bars.length - 1 - Math.round(86_400_000 / (bars[1].time - bars[0].time)))];
      return { price: a.close, chg: ((a.close / dayAgo.close) - 1) * 100, digits: st.data.profile.digits };
    }
    return quotes[sym] ?? null;
  };

  return (
    <>
    <aside className={sheet ? 'flex h-full w-full flex-col' : `glass relative z-10 m-3 mr-0 hidden shrink-0 flex-col rounded-2xl shadow-card transition-[width] duration-200 md:flex ${collapsed ? 'w-[68px]' : 'w-[248px]'}`}>
      {/* логотип */}
      <div className={`flex h-16 shrink-0 items-center border-b border-white/[0.06] ${collapsed ? 'justify-center' : 'gap-3 px-4'}`}>
        <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 shadow-glow">
          <Activity className="size-5 text-white" strokeWidth={2.4} />
        </div>
        {!collapsed && (
          <div className="leading-none">
            <div className="text-[16px] font-bold tracking-tight">FX SMC <span className="bg-gradient-to-r from-violet-300 to-cyan-300 bg-clip-text text-transparent">Lab</span></div>
            <div className="mt-1 text-[11px] text-mute">SMC · тренд · пробій · PA</div>
          </div>
        )}
      </div>

      {/* навігація */}
      <nav className="shrink-0 py-1" aria-label="Розділи">
        {NAV.map((g) => (
          <div key={g.group} className={collapsed ? 'border-t border-white/[0.06]/60 first:border-t-0' : ''}>
            {!collapsed && <div className="px-4 pb-1 pt-3 text-[11px] font-medium text-zinc-500">{g.group}</div>}
            {g.items.map((n) => {
          const on = st.section === n.id;
          return (
            <Tip key={n.id} content={collapsed ? n.label : undefined}><button onClick={() => { st.setSection(n.id); onCloseMobile?.(); }} title={n.label} aria-current={on ? 'page' : undefined}
              className={`group relative flex items-center rounded-xl text-left text-[13px] font-medium transition-all duration-150 ${collapsed ? 'mx-auto my-0.5 h-10 w-10 justify-center' : 'mx-2 my-0.5 h-9 w-[calc(100%-16px)] gap-3 px-3'} ${on ? 'bg-gradient-to-r from-violet-500/25 to-indigo-500/5 text-white ring-1 ring-inset ring-violet-400/30' : 'text-mute hover:bg-white/[0.05] hover:text-ink'}`}>
              <n.icon className={on ? 'text-violet-300' : 'text-mute group-hover:text-ink'} />
              {!collapsed && <span className="truncate">{n.label}</span>}
            </button></Tip>
          );
            })}
          </div>
        ))}
      </nav>

      {/* інструменти */}
      <div className="flex min-h-0 flex-1 flex-col border-t border-white/[0.06]">
        {!collapsed && (
          <div className="flex items-center justify-between px-3.5 pb-1 pt-2.5">
            <span className="text-[11px] font-medium text-zinc-500">Інструменти</span><span className="text-[11px] font-medium text-zinc-500">Ціна · 1D</span>
          </div>
        )}
        <div className={`min-h-0 flex-1 overflow-y-auto ${collapsed ? 'pt-1.5' : ''}`}>
          {st.symbols.map((sym) => {
            const on = st.symbol === sym, q = quoteOf(sym);
            const isCsv = !INSTRUMENTS.some((i) => i.symbol === sym);
            return (
              <button key={sym} onClick={() => { st.setSymbol(sym); onCloseMobile?.(); }} aria-pressed={on} title={`${sym}${isCsv ? ' (CSV)' : ''}${q ? ` · ${q.price.toFixed(q.digits)} · ${fmtPct(q.chg, 2, true)}` : ''}`}
                className={`relative flex items-center rounded-xl transition-colors duration-150 ${collapsed ? 'mx-auto h-8 w-12 justify-center' : 'mx-2 my-0.5 h-10 w-[calc(100%-16px)] justify-between px-3'} ${on ? 'bg-white/[0.07] ring-1 ring-inset ring-violet-400/30' : 'hover:bg-white/[0.04]'}`}>
                {collapsed ? (
                  <span className={`num text-[9px] font-medium ${on ? 'text-lime' : 'text-mute'}`}>{sym.slice(0, 3)}</span>
                ) : (
                  <>
                    <span className={`num text-[12px] font-semibold ${on ? 'text-violet-200' : 'text-ink'}`}>{sym}{isCsv && <span className="ml-1 text-[9px] text-magenta">CSV</span>}</span>
                    {q ? (
                      <span className="flex flex-col items-end leading-tight">
                        <span className="num text-[10px] text-ink">{q.price.toFixed(q.digits)}</span>
                        <span className={`num text-[9px] ${q.chg >= 0 ? 'text-bull' : 'text-bear'}`}>{fmtPct(q.chg, 2, true)}</span>
                      </span>
                    ) : <span className="num text-[10px] text-mute">…</span>}
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* конвеєр */}
      <div className="shrink-0 border-t border-white/[0.06] p-3">
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <div className="h-1 w-8 overflow-hidden rounded-full bg-line"><div className={`h-full ${col}`} style={{ width: `${pct}%` }} /></div>
            <button className="btn btn-primary h-9 w-9 !p-0" onClick={st.run} disabled={st.running || !st.data || !allowed.length} title="Запустити цикл Research → Пошук → Модуляція" aria-label="Запустити цикл">
              <IconPlay />
            </button>
          </div>
        ) : (
          <>
            <div className="mb-1.5 flex items-center justify-between">
              <span className={`text-[11px] font-semibold ${stageCol}`}>{STAGE_LABEL[p.stage] ?? p.stage}</span>
              <span className="num text-[10px] text-mute">{pct}%</span>
            </div>
            <div className="relative h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className={`h-full rounded-full ${col} transition-all duration-150`} style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-1.5 min-h-[28px] text-[10px] leading-snug text-mute" title={p.message}>{p.message}</div>
            <button className="btn btn-primary mt-1.5 w-full !whitespace-normal !py-2 text-[12px] leading-tight" onClick={st.run} disabled={st.running || !st.data || !allowed.length}>
              <IconPlay className="shrink-0" />
              <span>{st.running ? 'Виконується…' : 'Запустити цикл Research → Пошук → Модуляція'}</span>
            </button>
            <p className="mt-2 text-[10px] leading-snug text-zinc-500">{st.data?.source === 'csv' ? 'Ціни — з вашого CSV.' : 'Ціни — реальні (Yahoo Finance).'} Календар новин — лише імпортований вами. Результати бектесту не гарантують майбутніх. Не є фінансовою порадою.</p>
          </>
        )}
      </div>

      {!sheet && <button onClick={onToggle} aria-label={collapsed ? 'Розгорнути панель' : 'Згорнути панель'} title={collapsed ? 'Розгорнути' : 'Згорнути'}
        className="absolute -right-3 top-[20px] z-20 hidden h-6 w-6 items-center justify-center rounded-full border border-line bg-panel2 text-mute shadow-sm transition-colors duration-150 hover:border-lime/60 hover:text-ink md:flex">
        <IconChevron className="h-3 w-3" left={!collapsed} />
      </button>}
    </aside>
    </>
  );
}
