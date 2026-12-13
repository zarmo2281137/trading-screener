'use client';
import React, { useEffect, useState } from 'react';
import { INSTRUMENTS, getInstrument } from '@/lib/instruments';
import { fetchReal } from '@/lib/data/realData';
import { effectiveStyles, Section, useProgress, useStore } from './store';
import { IconBook, IconCal, IconChart, IconChevron, IconFlask, IconList, IconPlay, IconRank, IconShield, IconSun } from './Icons';
import { fmtPct } from './ui';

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

export default function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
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
    <aside className={`relative z-10 flex shrink-0 flex-col border-r border-edge bg-panel transition-[width] duration-150 ${collapsed ? 'w-16' : 'w-[232px]'}`}>
      {/* логотип */}
      <div className={`flex h-14 shrink-0 items-center border-b border-line ${collapsed ? 'justify-center' : 'gap-2.5 px-3.5'}`}>
        <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden>
          <path d="M2 2h16l6 6v16H2z" fill="#C6FF3D" />
          <path d="M7 17l4-5 3 3 5-7" stroke="#0B0B0F" strokeWidth="2.2" fill="none" strokeLinecap="square" />
        </svg>
        {!collapsed && (
          <div className="leading-none">
            <div className="text-[15px] font-bold tracking-[0.14em]">FX SMC <span className="text-lime">LAB</span></div>
            <div className="mt-1 text-[9px] uppercase tracking-[0.2em] text-mute">SMC · тренд · пробій · PA</div>
          </div>
        )}
      </div>

      {/* навігація */}
      <nav className="shrink-0 py-1" aria-label="Розділи">
        {NAV.map((g) => (
          <div key={g.group} className={collapsed ? 'border-t border-line/60 first:border-t-0' : ''}>
            {!collapsed && <div className="lbl px-4 pb-0.5 pt-2">{g.group}</div>}
            {g.items.map((n) => {
          const on = st.section === n.id;
          return (
            <button key={n.id} onClick={() => st.setSection(n.id)} title={n.label} aria-current={on ? 'page' : undefined}
              className={`group relative flex w-full items-center text-left text-[12px] font-medium transition-all duration-150 ${collapsed ? 'h-10 justify-center' : 'h-8 gap-3 px-4'} ${on ? 'bg-lime/10 text-lime' : 'text-mute hover:bg-panel2 hover:text-ink'}`}>
              {on && <span className="absolute inset-y-0 left-0 w-[3px] bg-lime shadow-[0_0_12px_#C6FF3D]" />}
              <n.icon className={on ? 'text-lime' : 'text-mute group-hover:text-ink'} />
              {!collapsed && <span className="truncate">{n.label}</span>}
            </button>
          );
            })}
          </div>
        ))}
      </nav>

      {/* інструменти */}
      <div className="flex min-h-0 flex-1 flex-col border-t border-line">
        {!collapsed && (
          <div className="flex items-center justify-between px-3.5 pb-1 pt-2.5">
            <span className="lbl">Інструменти</span><span className="lbl">Ціна · 1D</span>
          </div>
        )}
        <div className={`min-h-0 flex-1 overflow-y-auto ${collapsed ? 'pt-1.5' : ''}`}>
          {st.symbols.map((sym) => {
            const on = st.symbol === sym, q = quoteOf(sym);
            const isCsv = !INSTRUMENTS.some((i) => i.symbol === sym);
            return (
              <button key={sym} onClick={() => st.setSymbol(sym)} aria-pressed={on} title={`${sym}${isCsv ? ' (CSV)' : ''}${q ? ` · ${q.price.toFixed(q.digits)} · ${fmtPct(q.chg, 2, true)}` : ''}`}
                className={`relative flex w-full items-center transition-all duration-150 ${collapsed ? 'h-7 justify-center' : 'h-8 justify-between px-3.5'} ${on ? 'bg-lime/10' : 'hover:bg-panel2'}`}>
                {on && <span className="absolute inset-y-0 left-0 w-[3px] bg-lime" />}
                {collapsed ? (
                  <span className={`num text-[9px] font-medium ${on ? 'text-lime' : 'text-mute'}`}>{sym.slice(0, 3)}</span>
                ) : (
                  <>
                    <span className={`num text-[11px] font-medium ${on ? 'text-lime' : 'text-ink'}`}>{sym}{isCsv && <span className="ml-1 text-[9px] text-magenta">CSV</span>}</span>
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
      <div className="shrink-0 border-t border-line p-3">
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <div className="h-1 w-8 overflow-hidden bg-line"><div className={`h-full ${col}`} style={{ width: `${pct}%` }} /></div>
            <button className="btn btn-primary h-9 w-9 !p-0" onClick={st.run} disabled={st.running || !st.data || !allowed.length} title="Запустити цикл Research → Пошук → Модуляція" aria-label="Запустити цикл">
              <IconPlay />
            </button>
          </div>
        ) : (
          <>
            <div className="mb-1.5 flex items-center justify-between">
              <span className={`text-[10px] font-semibold uppercase tracking-wider ${stageCol}`}>{STAGE_LABEL[p.stage] ?? p.stage}</span>
              <span className="num text-[10px] text-mute">{pct}%</span>
            </div>
            <div className="relative h-1.5 overflow-hidden bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
              <div className={`h-full ${col} shadow-[0_0_10px_rgba(198,255,61,.6)] transition-all duration-150`} style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-1.5 min-h-[28px] text-[10px] leading-snug text-mute" title={p.message}>{p.message}</div>
            <button className="btn btn-primary clip-tag mt-1.5 w-full !py-2 text-[10px] leading-tight" onClick={st.run} disabled={st.running || !st.data || !allowed.length}>
              <IconPlay className="shrink-0" />
              <span>{st.running ? 'Виконується…' : 'Запустити цикл Research → Пошук → Модуляція'}</span>
            </button>
            <p className="mt-2 text-[9px] leading-snug text-mute/80">{st.data?.source === 'csv' ? 'Ціни — з вашого CSV.' : 'Ціни — реальні (Yahoo Finance).'} Календар новин — лише імпортований вами. Результати бектесту не гарантують майбутніх. Не є фінансовою порадою.</p>
          </>
        )}
      </div>

      <button onClick={onToggle} aria-label={collapsed ? 'Розгорнути панель' : 'Згорнути панель'} title={collapsed ? 'Розгорнути' : 'Згорнути'}
        className="absolute -right-3 top-[18px] z-20 flex h-6 w-6 items-center justify-center border border-edge bg-panel2 text-mute transition-all duration-150 hover:border-lime hover:text-lime">
        <IconChevron className="h-3 w-3" left={!collapsed} />
      </button>
    </aside>
  );
}
