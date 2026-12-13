'use client';
import React from 'react';
import { useStore } from './store';
import { fmtPF, fmtPct, fmtRn, signClass } from './ui';

/** Комірка «таблиці котирувань»: підпис капітелями, число моноширинним */
function Cell({ label, value, cls = '', sub }: { label: string; value: React.ReactNode; cls?: string; sub?: React.ReactNode }) {
  return (
    <div className="min-w-[112px] flex-1 border-l border-line px-3 py-2 first:border-l-0">
      <div className="lbl truncate">{label}</div>
      <div className={`num mt-1 text-[22px] font-medium leading-none tracking-tight ${cls}`}>{value}</div>
      {sub && <div className="num mt-1 truncate text-[11px] text-mute">{sub}</div>}
    </div>
  );
}

/** Підсумок обраної стратегії — рядок метрик під лінійкою, як таблиця в біржовому бюлетені */
export default function KpiTiles() {
  const { selected, result, running, setSettings } = useStore();
  if (!result && running) {
    return <div className="card animate-shimmer px-3 py-4 text-[12px] text-mute">Рахуємо стратегії…</div>;
  }
  if (!selected && result && result.strategies.length === 0) {
    return (
      <div className="flex flex-wrap items-center gap-3 border-l-[3px] border-warn bg-panel px-3 py-2.5 text-[13px]">
        <span className="font-semibold">Стратегій немає.</span>
        <span className="text-mute">За обраний період жодна стратегія не набрала мінімум угод (Intraday ≥ 30, Swing ≥ 15).</span>
        <span className="ml-auto flex gap-2">
          <button className="btn btn-primary" onClick={() => setSettings({ backtestMonths: 12 })}>12 міс</button>
          <button className="btn" onClick={() => setSettings({ backtestMonths: null })}>Уся історія</button>
        </span>
      </div>
    );
  }
  if (!selected) return <div className="card px-3 py-2.5 text-[13px] text-mute">Оберіть стратегію в рейтингу — тут з&apos;явиться її підсумок.</div>;
  const m = selected.metrics, o = selected.oosMetrics;
  return (
    <div className="card">
      <div className="flex items-baseline gap-3 border-b border-line px-3 py-1.5">
        <span className="num bg-lime px-1.5 text-[11px] font-semibold text-panel">#{selected.rank}</span>
        <span className="serif truncate text-[15px] font-semibold" title={selected.name}>{selected.name}</span>
        <span className="lbl ml-auto hidden sm:inline">Обрана стратегія</span>
      </div>
      <div className="scroll-x flex">
        <Cell label="Composite" value={selected.compositeScore.toFixed(1)} />
        <Cell label="Угод" value={m.trades} sub={`${o.trades} на OOS`} />
        <Cell label="Win rate" value={fmtPct(m.winRate * 100, 1)} />
        <Cell label="Profit factor" value={fmtPF(m.profitFactor)} cls={m.profitFactor >= 1 ? 'text-bull' : 'text-bear'} />
        <Cell label="Expectancy" value={`${fmtRn(m.expectancyR, 2)}R`} cls={signClass(m.expectancyR)}
          sub={<>OOS <span className={o.trades ? signClass(o.expectancyR) : ''}>{o.trades ? `${fmtRn(o.expectancyR, 2)}R` : '—'}</span> · {(selected.oosConsistency * 100).toFixed(0)}%</>} />
        <Cell label="Max DD" value={fmtPct(m.maxDrawdownPct, 1)} cls="text-bear" />
        <Cell label="Net" value={fmtPct(m.netProfitPct, 1, true)} cls={signClass(m.netProfitPct)} />
      </div>
    </div>
  );
}
