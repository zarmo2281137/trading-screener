'use client';
import React from 'react';
import ResearchTab from './ResearchTab';
import RankingTab from './RankingTab';
import TradeLogTab from './TradeLogTab';
import CalendarTab from './CalendarTab';
import RiskExportTab from './RiskExportTab';
import ScanTab from './ScanTab';
import DailyTab from './DailyTab';
import { useStore } from './store';

const TITLES: Record<string, string> = {
  daily: 'Щоденний аналіз активів',
  research: 'Research & Discovery',
  ranking: 'Рейтинг стратегій',
  trades: 'Попередні угоди',
  calendar: 'Економічний календар',
  risk: 'Ризик та експорт',
  scan: 'Скан усіх інструментів за період',
};

/** Активний аналітичний розділ (усе, крім «Графік») */
export default function SectionPanel() {
  const { section } = useStore();
  return (
    <div className="flex h-full flex-col border border-edge bg-panel">
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-3">
        <span className="inline-block h-3 w-[3px] bg-lime" />
        <h2 className="text-[12px] font-semibold uppercase tracking-wider">{TITLES[section]}</h2>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {section === 'research' && <ResearchTab />}
        {section === 'ranking' && <RankingTab />}
        {section === 'trades' && <TradeLogTab />}
        {section === 'calendar' && <CalendarTab />}
        {section === 'risk' && <RiskExportTab />}
        {section === 'scan' && <ScanTab />}
        {section === 'daily' && <DailyTab />}
      </div>
    </div>
  );
}
