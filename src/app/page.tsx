'use client';
import React, { useState } from 'react';
import { StoreProvider, useStore } from '@/components/store';
import TopBar from '@/components/TopBar';
import Sidebar from '@/components/Sidebar';
import ChartPanel from '@/components/ChartPanel';
import EquityCurve from '@/components/EquityCurve';
import KpiTiles from '@/components/KpiTiles';
import SectionPanel from '@/components/AnalyticsTabs';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, X } from 'lucide-react';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { TooltipProvider } from '@/components/ui/tooltip';

function Shell() {
  const { notice, setNotice, section } = useStore();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const isChart = section === 'chart';

  return (
    <TooltipProvider>
    <div className="flex h-screen">
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      <Dialog open={mobileNav} onOpenChange={setMobileNav}>
        <SheetContent title="Меню">
          <Sidebar sheet collapsed={false} onToggle={() => {}} onNavigate={() => setMobileNav(false)} />
        </SheetContent>
      </Dialog>
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onMenu={() => setMobileNav(true)} />
        <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-2 sm:p-3">
          <AnimatePresence>
            {notice && (
              <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
                className="flex shrink-0 items-start gap-3 rounded-2xl border border-amber-400/20 bg-gradient-to-r from-amber-500/10 to-transparent px-4 py-2.5 text-[12px] leading-snug text-amber-100">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-300" aria-hidden />
                <span className="min-w-0 flex-1 break-words">{notice}</span>
                <button className="shrink-0 rounded-lg p-1 text-amber-200/70 hover:bg-white/5 hover:text-amber-100" onClick={() => setNotice(null)} aria-label="Закрити сповіщення"><X className="size-3.5" /></button>
              </motion.div>
            )}
          </AnimatePresence>
          {isChart && <div className="shrink-0"><KpiTiles /></div>}
          <div className={`flex shrink-0 gap-3 ${isChart ? 'min-h-[420px] flex-1' : 'h-[max(320px,48vh)]'}`}>
            <div className="min-w-0 flex-1"><ChartPanel /></div>
            <aside className="hidden w-[300px] shrink-0 flex-col lg:flex">
              <div className="h-full"><EquityCurve /></div>
            </aside>
          </div>
          <AnimatePresence mode="wait">
            {!isChart && (
              <motion.div key={section} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} transition={{ duration: 0.2 }}
                className="h-[max(460px,calc(100vh-48vh-150px))] shrink-0"><SectionPanel /></motion.div>
            )}
          </AnimatePresence>
        </main>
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
