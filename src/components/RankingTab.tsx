'use client';
import React, { useState } from 'react';
import type { Metrics, RankCriterion, StrategyResult } from '@/lib/types';
import { fmtDuration } from '@/lib/time';
import { useStore } from './store';
import { Empty, RankBadge, Sparkline, StyleBadge, backtestLabel, fmtPF, fmtPct, fmtRn, signClass } from './ui';

const CRITERIA: { v: RankCriterion; l: string }[] = [
  { v: 'composite', l: 'Composite Score' },
  { v: 'netProfitPct', l: 'Net Profit %' },
  { v: 'profitFactor', l: 'Profit Factor' },
  { v: 'expectancyR', l: 'Expectancy R' },
  { v: 'winRate', l: 'Win Rate' },
  { v: 'lowestMaxDD', l: 'Найменша макс. просадка' },
];

function MetricsCol({ title, m }: { title: string; m: Metrics }) {
  return (
    <div className="card p-2">
      <div className="mb-1 text-[10px] font-medium uppercase text-mute">{title}</div>
      <div className="num grid grid-cols-2 gap-x-3 gap-y-0.5">
        <span className="text-mute">Угод</span><span>{m.trades}</span>
        <span className="text-mute">Win Rate</span><span>{fmtPct(m.winRate * 100, 1)}</span>
        <span className="text-mute">Profit Factor</span><span>{fmtPF(m.profitFactor)}</span>
        <span className="text-mute">Expectancy R</span><span className={signClass(m.expectancyR)}>{fmtRn(m.expectancyR, 3)}</span>
        <span className="text-mute">Сер. виграш / збиток R</span><span>{m.avgWinR.toFixed(2)} / {m.avgLossR.toFixed(2)}</span>
        <span className="text-mute">Net %</span><span className={signClass(m.netProfitPct)}>{fmtPct(m.netProfitPct, 1, true)}</span>
        <span className="text-mute">Max DD</span><span className="text-bear">{fmtPct(m.maxDrawdownPct, 1)}</span>
      </div>
    </div>
  );
}

function Detail({ s }: { s: StrategyResult }) {
  return (
    <div className="grid grid-cols-1 gap-2 bg-bg/60 p-2 lg:grid-cols-3">
      <div className="card p-2">
        <div className="mb-1 text-[10px] font-medium uppercase text-mute">Параметри</div>
        <div className="num grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          {Object.entries(s.params).map(([k, v]) => {
            const changed = JSON.stringify((s.baseParams as unknown as Record<string, unknown>)[k]) !== JSON.stringify(v);
            return (
              <React.Fragment key={k}>
                <span className="text-mute">{k}</span>
                <span className={changed ? 'text-warn' : ''}>{Array.isArray(v) ? v.join(',') : String(v)}</span>
              </React.Fragment>
            );
          })}
        </div>
        <div className="mt-1 text-[10px] text-mute">Жовтим позначено параметри, змінені модуляцією.</div>
      </div>
      <div className="grid grid-cols-2 gap-2 lg:col-span-1">
        <MetricsCol title="In-Sample (IS)" m={s.isMetrics} />
        <MetricsCol title="Out-of-Sample (OOS)" m={s.oosMetrics} />
      </div>
      <div className="card overflow-auto p-2">
        <div className="mb-1 text-[10px] font-medium uppercase text-mute">Лог модуляції (лише IS)</div>
        {s.modulationLog.length === 0 ? <div className="text-mute">Модуляція не змінила параметрів.</div> : (
          <table className="w-full">
            <thead><tr><th className="th">Параметр</th><th className="th">Від → До</th><th className="th">E</th><th className="th">PF</th><th className="th">Угод</th><th className="th">Score</th><th className="th">✓/✗</th></tr></thead>
            <tbody>
              {s.modulationLog.map((l, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="td">{String(l.param)}</td>
                  <td className="td num">{String(l.from)} → {String(l.to)}</td>
                  <td className="td num">{l.before.expectancyR.toFixed(2)}→{l.after.expectancyR.toFixed(2)}</td>
                  <td className="td num">{fmtPF(l.before.profitFactor)}→{fmtPF(l.after.profitFactor)}</td>
                  <td className="td num">{l.before.trades}→{l.after.trades}</td>
                  <td className="td num">{l.before.score.toFixed(1)}→{l.after.score.toFixed(1)}</td>
                  <td className={`td font-medium ${l.accepted ? 'text-bull' : 'text-bear'}`}>{l.accepted ? '✓' : '✗'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export default function RankingTab() {
  const { ranked, selected, selectStrategy, criterion, setCriterion, result, run, running, settings, setSettings, styleFilter } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  if (!result) return <Empty><div>{running ? 'Виконується пошук стратегій…' : <><div className="mb-2">Рейтинг порожній — запустіть цикл.</div><button className="btn btn-primary" onClick={run}>Запустити цикл</button></>}</div></Empty>;
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-1.5">
        <span className="num text-[11px] text-lime">{backtestLabel(result.window, settings.isSplit)}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-1.5">
        <span className="lbl">Критерій сортування</span>
        <select className="inp" value={criterion} onChange={(e) => setCriterion(e.target.value as RankCriterion)}>
          {CRITERIA.map((c) => <option key={c.v} value={c.v}>{c.l}</option>)}
        </select>
        <span className="text-mute">Найкращі зверху · стратегій: <span className="num text-ink">{ranked.length}</span></span>
        <span className="ml-auto text-[10px] text-mute">Клік по рядку — вибір стратегії для графіка та журналу угод; ▸ — деталі</span>
      </div>
      {ranked.length === 0 ? (
        result.strategies.length > 0 ? (
          <Empty>Для стилю «{styleFilter}» стратегій немає. Оберіть «Усі» або інший стиль.</Empty>
        ) : (
          <div className="flex flex-1 items-start justify-center p-5">
            <div className="clip-corner max-w-[560px] border border-lime/30 bg-panel2 p-5">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-warn">Стратегій немає</div>
              <p className="text-[13px] leading-relaxed">
                За обраний період жодна стратегія не набрала мінімальну кількість угод (Intraday ≥ 30, Swing ≥ 15). Для 4H/1D оберіть 12–24 міс або всю історію.
              </p>
              <p className="num mt-2 text-[10px] text-mute">{backtestLabel(result.window, settings.isSplit)}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="btn btn-primary" onClick={() => setSettings({ backtestMonths: 12 })}>Перейти на 12 міс</button>
                <button className="btn" onClick={() => setSettings({ backtestMonths: null })}>Уся історія</button>
              </div>
            </div>
          </div>
        )
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="th w-5" /><th className="th">#</th><th className="th">Стратегія</th><th className="th">Стиль</th>
                <th className="th text-right">Угод</th><th className="th text-right">Win Rate</th><th className="th text-right">PF</th>
                <th className="th text-right">Expect. R</th><th className="th text-right">Net %</th><th className="th text-right">Max DD</th>
                <th className="th text-right">Сер. утрим.</th><th className="th text-right">Composite</th><th className="th text-right">OOS конс.</th>
                <th className="th text-right">OOS E</th><th className="th">Equity</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((s) => {
                const m = s.metrics, isSel = selected?.id === s.id, isOpen = open === s.id;
                return (
                  <React.Fragment key={s.id}>
                    <tr onClick={() => selectStrategy(s.id)} className={`cursor-pointer border-t border-line transition-colors duration-150 hover:bg-panel2 ${isSel ? 'bg-lime/[0.07] shadow-[inset_3px_0_0_#C6FF3D]' : ''}`}>
                      <td className="td"><button className="text-mute hover:text-ink" onClick={(e) => { e.stopPropagation(); setOpen(isOpen ? null : s.id); }}>{isOpen ? '▾' : '▸'}</button></td>
                      <td className="td"><RankBadge rank={s.rank} /></td>
                      <td className="td max-w-[300px] truncate" title={s.name}>{s.name}</td>
                      <td className="td"><StyleBadge style={s.params.style} /></td>
                      <td className="td num text-right">{m.trades}</td>
                      <td className="td num text-right">{fmtPct(m.winRate * 100, 1)}</td>
                      <td className={`td num text-right ${m.profitFactor >= 1 ? 'text-bull' : 'text-bear'}`}>{fmtPF(m.profitFactor)}</td>
                      <td className={`td num text-right ${signClass(m.expectancyR)}`}>{fmtRn(m.expectancyR, 3)}</td>
                      <td className={`td num text-right ${signClass(m.netProfitPct)}`}>{fmtPct(m.netProfitPct, 1, true)}</td>
                      <td className="td num text-right text-bear">{fmtPct(m.maxDrawdownPct, 1)}</td>
                      <td className="td num text-right">{fmtDuration(m.avgHoldMs)}</td>
                      <td className="td num text-right font-medium">{s.compositeScore.toFixed(1)}</td>
                      <td className="td num text-right">{(s.oosConsistency * 100).toFixed(0)}%</td>
                      <td className={`td num text-right ${signClass(s.oosMetrics.expectancyR)}`}>{s.oosMetrics.trades ? fmtRn(s.oosMetrics.expectancyR, 3) : '—'}</td>
                      <td className="td"><Sparkline values={m.equity.map((e) => e.value)} /></td>
                    </tr>
                    {isOpen && <tr><td colSpan={15} className="p-0"><Detail s={s} /></td></tr>}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
