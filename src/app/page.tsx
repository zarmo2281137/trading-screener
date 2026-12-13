'use client';
import React, { useState } from 'react';
import { StoreProvider, useStore } from '@/components/store';
import TopBar from '@/components/TopBar';
import Sidebar from '@/components/Sidebar';
import Masthead from '@/components/Masthead';
import TickerTape from '@/components/TickerTape';
import ChartPanel from '@/components/ChartPanel';
import EquityCurve from '@/components/EquityCurve';
import KpiTiles from '@/components/KpiTiles';
import SectionPanel from '@/components/AnalyticsTabs';
import { X } from 'lucide-react';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useTheme } from '@/components/useTheme';

function Shell() {
  const { notice, setNotice, section } = useStore();
  const [mobileNav, setMobileNav] = useState(false);
  const [theme] = useTheme();
  const isChart = section === 'chart';

  return (
    <TooltipProvider>
      <div className="flex h-screen flex-col">
        <Masthead onMenu={() => setMobileNav(true)} />
        <TickerTape />
        <Dialog open={mobileNav} onOpenChange={setMobileNav}>
          <SheetContent title="Зміст">
            <Sidebar sheet onNavigate={() => setMobileNav(false)} />
          </SheetContent>
        </Dialog>
        <div className="flex min-h-0 flex-1">
          <Sidebar />
          <div className="flex min-w-0 flex-1 flex-col">
            <TopBar />
            <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-2 sm:p-3">
              {notice && (
                <div className="flex shrink-0 items-start gap-3 border-l-[3px] border-warn bg-panel px-3 py-2 text-[12px] leading-snug">
                  <span className="lbl shrink-0 !text-warn">Примітка</span>
                  <span className="min-w-0 flex-1 break-words">{notice}</span>
                  <button className="shrink-0 p-0.5 text-mute hover:text-ink" onClick={() => setNotice(null)} aria-label="Закрити сповіщення"><X className="size-3.5" /></button>
                </div>
              )}
              {isChart && <div className="shrink-0"><KpiTiles /></div>}
              <div className={`flex shrink-0 gap-3 ${isChart ? 'min-h-[420px] flex-1' : 'h-[max(320px,46vh)]'}`}>
                <div className="min-w-0 flex-1"><ChartPanel key={theme} /></div>
                <aside className="hidden w-[300px] shrink-0 flex-col lg:flex">
                  <div className="h-full"><EquityCurve key={theme} /></div>
                </aside>
              </div>
              {!isChart && <div className="h-[max(460px,calc(100vh-46vh-170px))] shrink-0"><SectionPanel /></div>}
            </main>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}

export default function Page() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
