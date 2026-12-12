'use client';
import React, { useState } from 'react';
import ResearchTab from './ResearchTab';
import RankingTab from './RankingTab';
import TradeLogTab from './TradeLogTab';
import CalendarTab from './CalendarTab';
import RiskExportTab from './RiskExportTab';

const TABS = [
  { id: 'research', label: 'Research & Discovery' },
  { id: 'ranking', label: 'Рейтинг стратегій' },
  { id: 'trades', label: 'Попередні угоди' },
  { id: 'calendar', label: 'Економічний календар' },
  { id: 'risk', label: 'Ризик та експорт' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export default function AnalyticsTabs() {
  const [tab, setTab] = useState<TabId>('ranking');
  return (
    <div className="flex h-full flex-col rounded border border-line bg-panel">
      <div className="flex items-center gap-0.5 border-b border-line px-1">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`border-b-2 px-3 py-1.5 text-[11px] ${tab === t.id ? 'border-poi text-ink' : 'border-transparent text-mute hover:text-ink'}`}>{t.label}</button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {tab === 'research' && <ResearchTab />}
        {tab === 'ranking' && <RankingTab />}
        {tab === 'trades' && <TradeLogTab />}
        {tab === 'calendar' && <CalendarTab />}
        {tab === 'risk' && <RiskExportTab />}
      </div>
    </div>
  );
}
