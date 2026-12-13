'use client';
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
    <div className="flex h-full flex-col border border-edge bg-panel">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-3">
        <span className="inline-block h-3 w-[3px] bg-lime" />
        <h2 className="shrink-0 text-[12px] font-semibold uppercase tracking-wider">{TITLES[section]?.[0]}</h2>
        <span className="hidden truncate text-[11px] text-mute md:inline" title={TITLES[section]?.[1]}>· {TITLES[section]?.[1]}</span>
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
