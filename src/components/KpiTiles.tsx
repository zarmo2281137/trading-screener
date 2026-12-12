'use client';
import React from 'react';
import { useStore } from './store';
import { fmtPF, fmtPct, fmtRn, signClass } from './ui';

function Tile({ label, value, cls = '', sub, wide }: { label: string; value: React.ReactNode; cls?: string; sub?: React.ReactNode; wide?: boolean }) {
  return (
    <div className={`border border-lime/25 bg-panel px-2.5 py-2 transition-all duration-150 hover:border-lime hover:shadow-neon ${wide ? 'col-span-2' : ''}`}>
      <div className="lbl truncate">{label}</div>
      <div className={`num mt-0.5 text-[17px] font-medium leading-tight ${cls}`}>{value}</div>
      {sub && <div className="num mt-0.5 text-[9px] text-mute">{sub}</div>}
    </div>
  );
}

/** Неонові плитки метрик обраної стратегії */
export default function KpiTiles() {
  const { selected, result, setSettings } = useStore();
  if (!selected && result && result.strategies.length === 0) {
    return (
      <div className="clip-corner border border-warn/40 bg-panel p-3 text-[11px]">
        <div className="lbl mb-1 !text-warn">Стратегій немає</div>
        <p className="leading-snug">За обраний період жодна стратегія не набрала мінімум угод (Intraday ≥ 30, Swing ≥ 15). Для 4H/1D оберіть 12–24 міс або всю історію.</p>
        <div className="mt-2 flex gap-1.5">
          <button className="btn btn-primary" onClick={() => setSettings({ backtestMonths: 12 })}>12 міс</button>
          <button className="btn" onClick={() => setSettings({ backtestMonths: null })}>Уся історія</button>
        </div>
      </div>
    );
  }
  if (!selected) {
    return <div className="card p-3 text-[11px] text-mute">Оберіть стратегію в рейтингу — тут з&apos;являться її метрики.</div>;
  }
  const m = selected.metrics, o = selected.oosMetrics;
  return (
    <div className="grid grid-cols-2 gap-2">
      <div className="clip-corner col-span-2 border border-lime bg-lime/10 px-3 py-2.5 shadow-neon">
        <div className="lbl !text-lime">Composite score</div>
        <div className="num text-[28px] font-bold leading-none text-lime">{selected.compositeScore.toFixed(1)}</div>
        <div className="mt-1 truncate text-[10px] text-mute" title={selected.name}>#{selected.rank} · {selected.name}</div>
      </div>
      <Tile label="Угод" value={m.trades} />
      <Tile label="Win Rate" value={fmtPct(m.winRate * 100, 1)} />
      <Tile label="Profit Factor" value={fmtPF(m.profitFactor)} cls={m.profitFactor >= 1 ? 'text-bull' : 'text-bear'} />
      <Tile label="Expectancy R" value={fmtRn(m.expectancyR, 3)} cls={signClass(m.expectancyR)} />
      <Tile label="Max DD" value={fmtPct(m.maxDrawdownPct, 1)} cls="text-bear" />
      <Tile label="Net %" value={fmtPct(m.netProfitPct, 1, true)} cls={signClass(m.netProfitPct)} />
      <Tile wide label="OOS" value={<>
        <span className="text-magenta">{(selected.oosConsistency * 100).toFixed(0)}%</span>
        <span className="mx-1.5 text-[11px] text-mute">конс.</span>
        <span className={o.trades ? signClass(o.expectancyR) : 'text-mute'}>{o.trades ? fmtRn(o.expectancyR, 3) : '—'}</span>
        <span className="ml-1.5 text-[11px] text-mute">E · {o.trades} угод</span>
      </>} />
    </div>
  );
}
