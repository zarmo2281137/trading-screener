'use client';
import React, { useState } from 'react';
import { StoreProvider, useStore } from '@/components/store';
import TopBar from '@/components/TopBar';
import Sidebar from '@/components/Sidebar';
import ChartPanel from '@/components/ChartPanel';
import EquityCurve from '@/components/EquityCurve';
import KpiTiles from '@/components/KpiTiles';
import SectionPanel from '@/components/AnalyticsTabs';

function Shell() {
  const { notice, setNotice, section } = useStore();
  const [collapsed, setCollapsed] = useState(false);
  const isChart = section === 'chart';

  return (
    <div className="flex h-screen bg-bg">
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        {notice && (
          <div className="flex items-center justify-between border-b border-warn/40 bg-warn/10 px-3 py-1 text-warn">
            <span>{notice}</span><button onClick={() => setNotice(null)} aria-label="Закрити сповіщення">✕</button>
          </div>
        )}
        <main className="min-h-0 flex-1 overflow-y-auto p-3">
          <div className={`flex gap-3 ${isChart ? 'h-full min-h-[460px]' : 'h-[max(380px,56vh)]'}`}>
            <div className="min-w-0 flex-1"><ChartPanel /></div>
            <aside className={`hidden shrink-0 flex-col gap-3 overflow-y-auto lg:flex ${isChart ? 'w-[260px]' : 'w-[250px]'}`}>
              {isChart && <KpiTiles />}
              <div className={isChart ? 'min-h-[190px] flex-1' : 'h-full'}><EquityCurve /></div>
            </aside>
          </div>
          {!isChart && <div className="mt-3 h-[max(430px,calc(100vh-56vh-190px))]"><SectionPanel /></div>}
        </main>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
