'use client';
import React from 'react';
import { motion } from 'framer-motion';
import { Activity, Gauge, Percent, Sigma, Target, TrendingDown, TrendingUp, Trophy } from 'lucide-react';
import { useStore } from './store';
import { fmtPF, fmtPct, fmtRn, signClass } from './ui';
import { Skeleton } from './ui/skeleton';

function Tile({ icon, label, value, cls = '', sub, i }: { icon: React.ReactNode; label: string; value: React.ReactNode; cls?: string; sub?: React.ReactNode; i: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.25 }}
      className="card group relative min-w-[132px] flex-1 overflow-hidden px-4 py-3 transition-colors hover:border-white/15">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[12px] font-medium text-mute">{label}</span>
        <span className="flex size-7 items-center justify-center rounded-lg bg-white/[0.05] text-mute transition-colors group-hover:text-violet-200 [&_svg]:size-3.5">{icon}</span>
      </div>
      <div className={`num mt-1.5 text-[22px] font-semibold leading-none tracking-tight ${cls}`}>{value}</div>
      {sub && <div className="mt-1.5 truncate text-[11px] text-mute">{sub}</div>}
    </motion.div>
  );
}

/** Великі KPI-картки обраної стратегії над графіком */
export default function KpiTiles() {
  const { selected, result, running, setSettings } = useStore();
  if (!result && running) {
    return <div className="flex gap-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[86px] min-w-[132px] flex-1" />)}</div>;
  }
  if (!selected && result && result.strategies.length === 0) {
    return (
      <div className="card flex flex-wrap items-center gap-3 border-warn/30 px-4 py-3 text-[13px]">
        <span className="font-semibold text-warn">Стратегій немає.</span>
        <span className="text-mute">За обраний період жодна стратегія не набрала мінімум угод (Intraday ≥ 30, Swing ≥ 15).</span>
        <span className="ml-auto flex gap-2">
          <button className="btn btn-primary" onClick={() => setSettings({ backtestMonths: 12 })}>12 міс</button>
          <button className="btn" onClick={() => setSettings({ backtestMonths: null })}>Уся історія</button>
        </span>
      </div>
    );
  }
  if (!selected) {
    return <div className="card px-4 py-3 text-[13px] text-mute">Оберіть стратегію в рейтингу — тут з&apos;являться її метрики.</div>;
  }
  const m = selected.metrics, o = selected.oosMetrics;
  return (
    <div className="scroll-x flex gap-3 pb-0.5">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}
        className="relative min-w-[230px] flex-[1.6] overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-600 to-fuchsia-600 px-4 py-3 text-white shadow-glow">
        <div className="pointer-events-none absolute -right-6 -top-10 size-32 rounded-full bg-white/15 blur-2xl" />
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-white/80"><Trophy className="size-3.5" />Composite score · #{selected.rank}</div>
        <div className="num mt-1 text-[30px] font-bold leading-none">{selected.compositeScore.toFixed(1)}</div>
        <div className="mt-1.5 truncate text-[12px] text-white/80" title={selected.name}>{selected.name}</div>
      </motion.div>
      <Tile i={1} icon={<Activity />} label="Угод" value={m.trades} sub={`${o.trades} на OOS`} />
      <Tile i={2} icon={<Target />} label="Win Rate" value={fmtPct(m.winRate * 100, 1)} />
      <Tile i={3} icon={<Gauge />} label="Profit Factor" value={fmtPF(m.profitFactor)} cls={m.profitFactor >= 1 ? 'text-bull' : 'text-bear'} />
      <Tile i={4} icon={<Sigma />} label="Expectancy" value={`${fmtRn(m.expectancyR, 2)}R`} cls={signClass(m.expectancyR)} sub={<>OOS <span className={o.trades ? signClass(o.expectancyR) : ''}>{o.trades ? `${fmtRn(o.expectancyR, 2)}R` : '—'}</span> · конс. {(selected.oosConsistency * 100).toFixed(0)}%</>} />
      <Tile i={5} icon={<TrendingDown />} label="Max DD" value={fmtPct(m.maxDrawdownPct, 1)} cls="text-bear" />
      <Tile i={6} icon={m.netProfitPct >= 0 ? <TrendingUp /> : <Percent />} label="Net прибуток" value={fmtPct(m.netProfitPct, 1, true)} cls={signClass(m.netProfitPct)} />
    </div>
  );
}
