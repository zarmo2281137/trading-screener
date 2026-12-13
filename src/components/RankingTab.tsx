'use client';
import React, { useMemo, useState } from 'react';
import type { Metrics, RankCriterion, StrategyParams, StrategyResult } from '@/lib/types';
import { CLASSIC_INFO, CONCEPT_INFO, CONCEPT_ORDER, conceptOf } from '@/lib/engine/classic';
import { fmtDuration } from '@/lib/time';
import { LongTermVerdict, longTermHint, monthlyR } from '@/lib/engine/longterm';
import { useStore } from './store';
import { ConceptBadge, Empty, RankBadge, Sparkline, StyleBadge, backtestLabel, fmtPF, fmtPct, fmtRn, signClass } from './ui';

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

const MONTHS = ['Січ', 'Лют', 'Бер', 'Кві', 'Тра', 'Чер', 'Лип', 'Сер', 'Вер', 'Жов', 'Лис', 'Гру'];

/** Перевірка «прибуткова понад рік»: кожна умова з фактичним значенням */
export function VerdictCard({ v }: { v: LongTermVerdict }) {
  return (
    <div className="card p-2">
      <div className="mb-1 flex items-center gap-2 text-[10px] font-medium uppercase text-mute">
        Прибуткова понад рік?
        <span className={`rounded-sm border px-1 font-semibold ${v.pass ? 'border-bull/60 text-bull' : 'border-bear/60 text-bear'}`}>{v.pass ? 'так' : 'ні'}</span>
      </div>
      <div className="grid grid-cols-[auto_1fr_auto] gap-x-2 gap-y-0.5">
        {v.checks.map((c) => (
          <React.Fragment key={c.key}>
            <span className={c.pass ? 'text-bull' : 'text-bear'}>{c.pass ? '✓' : '✗'}</span>
            <span className="text-mute">{c.label}</span>
            <span className="num text-right">{c.value}</span>
          </React.Fragment>
        ))}
      </div>
      <div className="mt-1 text-[10px] text-mute">R — після спреду, комісії, проковзування і свопів.</div>
    </div>
  );
}

/** Теплова карта net R по місяцях (за часом закриття угод) */
export function MonthlyGrid({ trades }: { trades: { exitTime: number; r: number }[] }) {
  const rows = monthlyR(trades);
  if (!rows.length) return null;
  const cell = (v: number | null) => {
    if (v === null) return 'text-mute';
    const a = Math.min(1, Math.abs(v) / 4);
    return v > 0 ? (a > 0.5 ? 'bg-bull/40' : 'bg-bull/20') : v < 0 ? (a > 0.5 ? 'bg-bear/40' : 'bg-bear/20') : '';
  };
  return (
    <div className="card overflow-auto p-2 lg:col-span-3">
      <div className="mb-1 text-[10px] font-medium uppercase text-mute">Net R по місяцях</div>
      <table className="w-full border-collapse">
        <thead><tr><th className="th">Рік</th>{MONTHS.map((m) => <th key={m} className="th text-right">{m}</th>)}<th className="th text-right">Рік, R</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.year} className="border-t border-line">
            <td className="td num">{r.year}</td>
            {r.months.map((v, i) => <td key={i} className={`td num text-right ${cell(v)}`}>{v === null ? '·' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}`}</td>)}
            <td className={`td num text-right font-semibold ${signClass(r.total)}`}>{r.total >= 0 ? '+' : ''}{r.total.toFixed(1)}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/** Параметри, що мають сенс для концепції стратегії (класичним не показуємо SMC-поля) */
const SMC_ONLY = new Set(['trigger', 'entry', 'requireSweep', 'sweepLookback', 'usePremiumDiscount', 'entryLevel', 'slBufferAtr', 'tpMode', 'minRR', 'orderExpiryBars']);
function paramRows(p: StrategyParams): [string, unknown][] {
  const rows: [string, unknown][] = [];
  for (const [k, v] of Object.entries(p)) {
    if (p.classic && SMC_ONLY.has(k)) continue;
    if (k === 'classic' && p.classic) {
      const c = p.classic;
      rows.push(['classic.kind', c.kind], ['classic.a / b', `${c.a} / ${c.b}`], ['classic.ema200', c.ema200], ['classic.slAtr', CLASSIC_INFO[c.kind].structuralSl ? 'за патерном' : c.slAtr], ['classic.exit', c.exit]);
      continue;
    }
    if (k === 'rr' && p.classic?.exit === 'SIGNAL') continue;
    rows.push([k, v]);
  }
  return rows;
}
const fmtVal = (v: unknown) => (Array.isArray(v) ? v.join(',') : v && typeof v === 'object' ? ('slAtr' in v ? `SL ${(v as { slAtr: number }).slAtr}×ATR` : JSON.stringify(v)) : String(v));

function Detail({ s, v }: { s: StrategyResult; v?: LongTermVerdict }) {
  const c = conceptOf(s.params), ci = CONCEPT_INFO[c];
  const base = paramRows(s.baseParams);
  return (
    <div className="grid grid-cols-1 gap-2 bg-bg/60 p-2 lg:grid-cols-3">
      <div className="card p-2 lg:col-span-3">
        <div className="flex items-center gap-2"><ConceptBadge concept={c} label={ci.short} /><span className="text-[11px] font-semibold">{s.params.classic ? CLASSIC_INFO[s.params.classic.kind].title : ci.title}</span></div>
        <p className="mt-1 text-[11px] leading-snug text-mute">{s.params.classic ? CLASSIC_INFO[s.params.classic.kind].rules : ci.idea} Вхід: {s.params.classic ? 'ринковий, на відкритті наступної свічки після сигналу.' : 'лімітний ордер від зони.'}</p>
      </div>
      {v && <VerdictCard v={v} />}
      <div className="card p-2">
        <div className="mb-1 text-[10px] font-medium uppercase text-mute">Параметри</div>
        <div className="num grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
          {paramRows(s.params).map(([k, val]) => {
            const b = base.find((r) => r[0] === k);
            const changed = !b || JSON.stringify(b[1]) !== JSON.stringify(val);
            return (
              <React.Fragment key={k}>
                <span className="text-mute">{k}</span>
                <span className={changed ? 'text-warn' : ''}>{fmtVal(val)}</span>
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
                  <td className="td num">{fmtVal(l.from)} → {fmtVal(l.to)}</td>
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
      <MonthlyGrid trades={s.trades} />
    </div>
  );
}

export default function RankingTab() {
  const { ranked, selected, selectStrategy, criterion, setCriterion, result, run, running, settings, setSettings, styleFilter, conceptFilter, setConceptFilter, longTermOnly, setLongTermOnly, verdicts, hiddenByLongTerm, setSection } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const counts = useMemo(() => {
    const m = new Map<string, { all: number; pass: number }>([['ALL', { all: 0, pass: 0 }]]);
    for (const s of result?.strategies ?? []) {
      if (styleFilter !== 'ALL' && s.params.style !== styleFilter) continue;
      const pass = !!verdicts.get(s.id)?.pass;
      for (const k of ['ALL', conceptOf(s.params)]) {
        const a = m.get(k) ?? { all: 0, pass: 0 };
        a.all++; if (pass) a.pass++;
        m.set(k, a);
      }
    }
    return m;
  }, [result, verdicts, styleFilter]);
  if (!result) return <Empty><div>{running ? 'Виконується пошук стратегій…' : <><div className="mb-2">Рейтинг порожній — запустіть цикл.</div><button className="btn btn-primary" onClick={run}>Запустити цикл</button></>}</div></Empty>;
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-1.5">
        <span className="num text-[11px] text-lime">{backtestLabel(result.window, settings.isSplit)}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-1.5" role="tablist" aria-label="Концепція">
        <span className="lbl mr-1">Концепція</span>
        {(['ALL', ...CONCEPT_ORDER] as const).map((c) => {
          const on = conceptFilter === c, n = counts.get(c) ?? { all: 0, pass: 0 };
          return (
            <button key={c} role="tab" aria-selected={on} onClick={() => setConceptFilter(c)}
              title={c === 'ALL' ? 'Усі концепції' : CONCEPT_INFO[c].idea}
              className={`border px-2 py-0.5 text-[11px] transition-colors ${on ? 'border-lime bg-lime/10 text-lime' : 'border-line text-mute hover:text-ink'}`}>
              {c === 'ALL' ? 'Усі' : CONCEPT_INFO[c].short} <span className="num text-[10px]">{longTermOnly ? n.pass : n.all}</span>
            </button>
          );
        })}
        <button className="ml-auto text-[10px] text-mute underline-offset-2 hover:text-ink hover:underline" onClick={() => setSection('library')}>Що означає кожна концепція →</button>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-1.5">
        <span className="lbl">Критерій сортування</span>
        <select className="inp" value={criterion} onChange={(e) => setCriterion(e.target.value as RankCriterion)}>
          {CRITERIA.map((c) => <option key={c.v} value={c.v}>{c.l}</option>)}
        </select>
        <span className="text-mute">Найкращі зверху · стратегій: <span className="num text-ink">{ranked.length}</span>{hiddenByLongTerm > 0 && <> · приховано: <span className="num text-ink">{hiddenByLongTerm}</span></>}</span>
        <label className="flex items-center gap-1" title="Історія ≥ 12 міс, прибуток за останні 12 міс і в кожному з двох півріч, ≥ 20 угод за рік, прибуток за все вікно, OOS ≥ 8 угод з E > 0. Усе після витрат.">
          <input type="checkbox" checked={longTermOnly} onChange={(e) => setLongTermOnly(e.target.checked)} />
          <span className={longTermOnly ? 'text-lime' : ''}>лише прибуткові понад рік</span>
        </label>
        <span className="ml-auto text-[10px] text-mute">Клік по рядку — вибір стратегії для графіка та журналу угод; ▸ — деталі</span>
      </div>
      {ranked.length === 0 && longTermOnly && hiddenByLongTerm > 0 ? (
        <div className="flex flex-1 items-start justify-center p-5">
          <div className="clip-corner max-w-[620px] border border-lime/30 bg-panel2 p-5">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-warn">Немає стратегій, прибуткових понад рік{conceptFilter !== 'ALL' ? ` · ${CONCEPT_INFO[conceptFilter].title}` : ''}</div>
            <p className="text-[13px] leading-relaxed">{longTermHint((result.window.endTime - result.window.startTime) / 86_400_000 - (result.window.gapDays ?? 0))}</p>
            <p className="mt-2 text-[11px] leading-relaxed text-mute">
              Знайдено {hiddenByLongTerm} стратегій, але жодна не пройшла всі умови: історія ≥ 12 міс, прибуток за останні 12 міс і в кожному з двох півріч,
              ≥ 20 угод за рік, прибуток за все вікно та на Out-of-Sample (≥ 8 угод). Розгорніть ▸ рядок після вимкнення фільтра, щоб побачити, яка умова не виконана.
            </p>
            <p className="num mt-2 text-[10px] text-mute">{backtestLabel(result.window, settings.isSplit)}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {settings.backtestMonths !== null && settings.backtestMonths < 18 && <button className="btn btn-primary" onClick={() => setSettings({ backtestMonths: 18 })}>Перейти на 18 міс</button>}
              {conceptFilter !== 'ALL' && (counts.get('ALL')?.pass ?? 0) > 0 && <button className="btn btn-primary" onClick={() => setConceptFilter('ALL')}>Усі концепції ({counts.get('ALL')?.pass})</button>}
              <button className="btn" onClick={() => setLongTermOnly(false)}>Показати всі знайдені (без фільтра)</button>
            </div>
          </div>
        </div>
      ) : ranked.length === 0 ? (
        result.strategies.length > 0 ? (
          <Empty>Для {conceptFilter !== 'ALL' ? `концепції «${CONCEPT_INFO[conceptFilter].title}» і ` : ''}стилю «{styleFilter}» стратегій немає. Оберіть «Усі».</Empty>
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
                <th className="th w-5" /><th className="th">#</th><th className="th">Стратегія</th><th className="th">Концепція</th><th className="th">Стиль</th>
                <th className="th text-right">Угод</th><th className="th text-right">Win Rate</th><th className="th text-right">PF</th>
                <th className="th text-right">Expect. R</th><th className="th text-right">Net %</th><th className="th text-right">Max DD</th>
                <th className="th text-right">Сер. утрим.</th><th className="th text-right">Composite</th><th className="th text-right">OOS конс.</th>
                <th className="th text-right">OOS E</th><th className="th text-right" title="Net R за останні 12 міс (угоди, закриті за 365 днів до кінця вікна)">R · 12 міс</th><th className="th" title="Прибуткова понад рік">≥1р</th><th className="th">Equity</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((s) => {
                const m = s.metrics, isSel = selected?.id === s.id, isOpen = open === s.id, v = verdicts.get(s.id);
                return (
                  <React.Fragment key={s.id}>
                    <tr onClick={() => selectStrategy(s.id)} className={`cursor-pointer border-t border-line transition-colors duration-150 hover:bg-panel2 ${isSel ? 'bg-lime/[0.07] shadow-[inset_3px_0_0_#C6FF3D]' : ''}`}>
                      <td className="td"><button className="text-mute hover:text-ink" onClick={(e) => { e.stopPropagation(); setOpen(isOpen ? null : s.id); }}>{isOpen ? '▾' : '▸'}</button></td>
                      <td className="td"><RankBadge rank={s.rank} /></td>
                      <td className="td max-w-[300px] truncate" title={s.name}>{s.name}</td>
                      <td className="td"><ConceptBadge concept={conceptOf(s.params)} label={CONCEPT_INFO[conceptOf(s.params)].short} /></td>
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
                      <td className={`td num text-right ${signClass(v?.last12.sumR ?? 0)}`}>{v ? `${v.last12.sumR >= 0 ? '+' : ''}${v.last12.sumR.toFixed(1)}` : '—'}</td>
                      <td className={`td ${v?.pass ? 'text-bull' : 'text-bear'}`} title={v?.checks.filter((c) => !c.pass).map((c) => `✗ ${c.label}: ${c.value}`).join('\n') || 'Усі умови виконані'}>{v?.pass ? '✓' : '✗'}</td>
                      <td className="td"><Sparkline values={m.equity.map((e) => e.value)} /></td>
                    </tr>
                    {isOpen && <tr><td colSpan={18} className="p-0"><Detail s={s} v={v} /></td></tr>}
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
