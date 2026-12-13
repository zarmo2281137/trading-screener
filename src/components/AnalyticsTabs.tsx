'use client';
import { IconBook, IconCal, IconFlask, IconList, IconPlay, IconRank, IconShield, IconSun } from './Icons';
import React from 'react';
import ResearchTab from './ResearchTab';
import RankingTab from './RankingTab';
import TradeLogTab from './TradeLogTab';
import CalendarTab from './CalendarTab';
import RiskExportTab from './RiskExportTab';
import ScanTab from './ScanTab';
import DailyTab from './DailyTab';
import LibraryTab from './LibraryTab';
import { useStore } from './store';

const ICON: Record<string, React.ReactNode> = {
  daily: <IconSun />, research: <IconFlask />, ranking: <IconRank />, trades: <IconList />, calendar: <IconCal />, risk: <IconShield />, scan: <IconPlay />, library: <IconBook />,
};
const TITLES: Record<string, [string, string]> = {
  daily: ['Щоденний аналіз активів', 'Стан ринку на кожному ТФ і сценарії на день — оновлюється щодня автоматично'],
  research: ['Research ринку', 'Волатильність за сесіями й днями, реакція на ліквідність і зони, новини — описово, на вибір параметрів не впливає'],
  ranking: ['Рейтинг стратегій', 'Усі концепції в одному рейтингу з однаковими витратами; #1 — найкраща за обраним критерієм'],
  library: ['Довідник стратегій', 'Що означає кожна концепція і стратегія, за якими правилами входить і виходить'],
  trades: ['Угоди обраної стратегії', 'Кожна угода з входом, SL/TP, виходами й R після витрат — клік показує її на графіку'],
  calendar: ['Економічний календар', 'Імпортовані новини; у бектесті використовується лише час і важливість, не фактичні значення'],
  risk: ['Ризик та експорт', 'Розмір позиції, ліміти, кореляція, експорт угод у JSON/CSV'],
  scan: ['Скан усіх активів за період', 'Той самий пошук по всіх інструментах і ТФ — де яка стратегія тримається'],
};

/** Активний аналітичний розділ (усе, крім «Графік») */
export default function SectionPanel() {
  const { section } = useStore();
  return (
    <div className="card flex h-full flex-col overflow-hidden">
      <div className="flex shrink-0 items-center gap-3 border-b border-white/[0.06] px-4 py-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/30 to-indigo-500/10 text-violet-200 ring-1 ring-inset ring-violet-400/25">{ICON[section]}</span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold leading-tight tracking-tight">{TITLES[section]?.[0]}</h2>
          <p className="hidden truncate text-[12px] text-mute md:block" title={TITLES[section]?.[1]}>{TITLES[section]?.[1]}</p>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {section === 'research' && <ResearchTab />}
        {section === 'ranking' && <RankingTab />}
        {section === 'trades' && <TradeLogTab />}
        {section === 'calendar' && <CalendarTab />}
        {section === 'risk' && <RiskExportTab />}
        {section === 'scan' && <ScanTab />}
        {section === 'daily' && <DailyTab />}
        {section === 'library' && <LibraryTab />}
      </div>
    </div>
  );
}
