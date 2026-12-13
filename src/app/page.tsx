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
  const [mobileNav, setMobileNav] = useState(false);
  const isChart = section === 'chart';

  return (
    <div className="flex h-screen bg-bg">
      <Sidebar collapsed={collapsed && !mobileNav} onToggle={() => setCollapsed((c) => !c)} mobileOpen={mobileNav} onCloseMobile={() => setMobileNav(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onMenu={() => setMobileNav(true)} />
        <main className="flex min-h-0 flex-1 flex-col overflow-y-auto p-2 sm:p-3">
          {notice && (
            <div className="mb-2 flex items-start gap-2 rounded-lg border border-warn/25 bg-warn/[0.06] px-3 py-2 text-[12px] leading-snug text-amber-200 sm:mb-3">
              <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-warn" aria-hidden />
              <span className="min-w-0 flex-1 break-words">{notice}</span>
              <button className="shrink-0 rounded px-1 text-amber-200/70 hover:bg-white/5 hover:text-amber-100" onClick={() => setNotice(null)} aria-label="Закрити сповіщення">✕</button>
            </div>
          )}
          <div className={`flex shrink-0 gap-3 ${isChart ? 'min-h-[420px] flex-1' : 'h-[max(340px,56vh)]'}`}>
            <div className="min-w-0 flex-1"><ChartPanel /></div>
            <aside className={`hidden shrink-0 flex-col gap-3 overflow-y-auto lg:flex ${isChart ? 'w-[260px]' : 'w-[250px]'}`}>
              {isChart && <KpiTiles />}
              <div className={isChart ? 'min-h-[190px] flex-1' : 'h-full'}><EquityCurve /></div>
            </aside>
          </div>
          {!isChart && <div className="mt-3 h-[max(430px,calc(100vh-56vh-190px))] shrink-0"><SectionPanel /></div>}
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
