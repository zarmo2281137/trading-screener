'use client';
import React, { useEffect, useState } from 'react';
import { INSTRUMENTS, getInstrument } from '@/lib/instruments';
import { fetchReal } from '@/lib/data/realData';
import { effectiveStyles, Section, useProgress, useStore } from './store';
import { IconBook, IconCal, IconChart, IconFlask, IconList, IconPlay, IconRank, IconShield, IconSun } from './Icons';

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

export type Quote = { price: number; chg: number; digits: number };
let quoteCache: Record<string, Quote> | null = null;

/** Остання ціна та зміна за останній 1D-бар для кожного інструмента (реальні дані Yahoo, по одному запиту). */
export function useQuotes(): Record<string, Quote> {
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

/** Ліва колонка: зміст бюлетеня (нумеровані розділи) і запуск конвеєра */
export default function Sidebar({ sheet = false, onNavigate }: { sheet?: boolean; onNavigate?: () => void }) {
  const st = useStore();
  const p = useProgress();
  const allowed = effectiveStyles(st.tf, st.styleFilter);
  const pct = Math.round(p.progress * 100);
  const stageCol = p.stage === 'error' ? 'text-bear' : p.stage === 'done' ? 'text-bull' : 'text-ink';
  let n = 0;
  return (
    <aside className={sheet ? 'flex h-full w-full flex-col bg-panel' : 'hidden w-[212px] shrink-0 flex-col border-r border-ink bg-panel md:flex'}>
      <nav className="min-h-0 flex-1 overflow-y-auto px-3 pb-3" aria-label="Розділи">
        {NAV.map((g) => (
          <div key={g.group} className="mt-4 first:mt-3">
            <div className="lbl mb-1 border-b border-line pb-1">{g.group}</div>
            {g.items.map((it) => {
              n++;
              const on = st.section === it.id;
              return (
                <button key={it.id} onClick={() => { st.setSection(it.id); onNavigate?.(); }} aria-current={on ? 'page' : undefined}
                  className={`group flex w-full items-baseline gap-2.5 py-[5px] text-left text-[13px] transition-colors ${on ? 'font-semibold text-ink' : 'text-mute hover:text-ink'}`}>
                  <span className={`num w-5 shrink-0 text-[11px] ${on ? 'text-lime' : 'text-mute/70'}`}>{String(n).padStart(2, '0')}</span>
                  <span className={`truncate ${on ? 'underline decoration-lime decoration-2 underline-offset-[5px]' : ''}`}>{it.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-ink p-3">
        <div className="flex items-baseline justify-between">
          <span className={`lbl !text-[11px] ${stageCol}`}>{STAGE_LABEL[p.stage] ?? p.stage}</span>
          <span className="num text-[11px] text-mute">{pct}%</span>
        </div>
        <div className="mt-1.5 h-[3px] bg-line" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className={`h-full ${p.stage === 'error' ? 'bg-bear' : 'bg-ink'} transition-[width] duration-150`} style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-1.5 min-h-[30px] text-[11px] leading-snug text-mute" title={p.message}>{p.message}</div>
        <button className="btn btn-primary mt-1 h-auto w-full !justify-start !whitespace-normal py-2 text-left leading-tight" onClick={st.run} disabled={st.running || !st.data || !allowed.length}>
          <IconPlay className="shrink-0" />
          <span>{st.running ? 'Виконується…' : 'Запустити повний цикл'}</span>
        </button>
        <p className="mt-2.5 text-[10px] leading-snug text-mute">{st.data?.source === 'csv' ? 'Ціни — з вашого CSV.' : 'Ціни — реальні (Yahoo Finance).'} Календар новин — лише імпортований вами. Бектест не гарантує майбутнього. Не є фінансовою порадою.</p>
      </div>
    </aside>
  );
}
