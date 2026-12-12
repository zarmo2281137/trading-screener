'use client';
import React, { useCallback, useState } from 'react';
import { StoreProvider, useStore } from '@/components/store';
import TopBar from '@/components/TopBar';
import ChartPanel from '@/components/ChartPanel';
import EquityCurve from '@/components/EquityCurve';
import AnalyticsTabs from '@/components/AnalyticsTabs';
import TradeFilterControl from '@/components/TradeFilter';
import { fmtPct, fmtPF, signClass } from '@/components/ui';

function SelectedSummary() {
  const { selected } = useStore();
  if (!selected) return <div className="card p-2 text-mute">Оберіть стратегію в рейтингу</div>;
  const m = selected.metrics;
  const rows: [string, React.ReactNode][] = [
    ['Угод', m.trades], ['Win Rate', fmtPct(m.winRate * 100, 1)], ['Profit Factor', fmtPF(m.profitFactor)],
    ['Expectancy R', <span key="e" className={signClass(m.expectancyR)}>{m.expectancyR.toFixed(3)}</span>],
    ['Max DD', <span key="d" className="text-bear">{fmtPct(m.maxDrawdownPct, 1)}</span>],
    ['Composite', selected.compositeScore.toFixed(1)], ['OOS-консистентність', `${(selected.oosConsistency * 100).toFixed(0)}%`],
    ['OOS Expectancy', <span key="o" className={signClass(selected.oosMetrics.expectancyR)}>{selected.oosMetrics.expectancyR.toFixed(3)}</span>],
  ];
  return (
    <div className="card p-2">
      <div className="mb-1 text-[10px] font-medium uppercase tracking-wide text-mute">Обрана стратегія</div>
      <div className="num grid grid-cols-2 gap-x-2 gap-y-0.5">
        {rows.map(([k, v]) => (<React.Fragment key={k}><span className="font-sans text-mute">{k}</span><span className="text-right">{v}</span></React.Fragment>))}
      </div>
    </div>
  );
}

function Shell() {
  const { notice, setNotice } = useStore();
  const [bottomH, setBottomH] = useState(330);

  const startDrag = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const y0 = e.clientY, h0 = bottomH;
    const mv = (ev: MouseEvent) => setBottomH(Math.max(150, Math.min(window.innerHeight - 260, h0 + (y0 - ev.clientY))));
    const up = () => { window.removeEventListener('mousemove', mv); window.removeEventListener('mouseup', up); };
    window.addEventListener('mousemove', mv); window.addEventListener('mouseup', up);
  }, [bottomH]);

  return (
    <div className="flex h-screen flex-col bg-bg">
      <TopBar />
      {notice && (
        <div className="flex items-center justify-between border-b border-warn/40 bg-warn/10 px-3 py-1 text-warn">
          <span>{notice}</span><button onClick={() => setNotice(null)}>✕</button>
        </div>
      )}
      <main className="flex min-h-0 flex-1 flex-col gap-1 p-2">
        <div className="flex min-h-[200px] flex-1 gap-2">
          <section className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex items-center gap-3"><TradeFilterControl /></div>
            <div className="min-h-0 flex-1"><ChartPanel /></div>
          </section>
          <aside className="hidden w-[270px] shrink-0 flex-col gap-2 lg:flex">
            <div className="h-[200px]"><EquityCurve /></div>
            <SelectedSummary />
          </aside>
        </div>
        <div className="h-1.5 cursor-row-resize rounded bg-line hover:bg-poi/50" onMouseDown={startDrag} title="Потягніть, щоб змінити висоту панелі" />
        <div style={{ height: bottomH }} className="shrink-0"><AnalyticsTabs /></div>
      </main>
      <footer className="border-t border-line bg-panel px-3 py-1 text-[10px] text-mute">
        ⚠ Дані стилізовані синтетичні — це не реальний ринок. Результати бектесту не гарантують майбутніх. Не є фінансовою порадою.
      </footer>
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
