'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Concept, Timeframe } from '@/lib/types';
import { CONCEPT_INFO, CONCEPT_ORDER, conceptOf } from '@/lib/engine/classic';
import { INSTRUMENTS, STYLES_FOR_TF, getInstrument } from '@/lib/instruments';
import { loadMarketBars } from '@/lib/data/marketData';
import { PipelineClient } from '@/workers/protocol';
import { downloadText } from '@/lib/engine/export';
import { periodEnd, periodStats, PeriodStats, WR_PERIODS } from '@/lib/engine/period';
import { longTermHint, longTermVerdict } from '@/lib/engine/longterm';
import { useStore } from './store';
import { ConceptBadge } from './ui';

/**
 * Скан: усі інструменти × обрані ТФ на РЕАЛЬНИХ даних (Yahoo) за вказаний період і ризик на угоду.
 * Кожна комбінація проходить повний конвеєр (Research → Пошук → Модуляція); результати збираються в одну таблицю.
 * Усе виконується в браузері користувача (воркер), мережа — лише через /api/market.
 * Вінрейт за період: частка прибуткових угод, ЗАКРИТИХ за останні N днів вікна (лише звітність, на пошук не впливає).
 * Останній скан зберігається в localStorage, щоб не губився після перезавантаження сторінки.
 */
interface Row {
  key: string; symbol: string; tf: Timeframe; name: string; style: string; n: number; wr: number; pf: number; e: number;
  net: number; dd: number; score: number; oosN: number; oosE: number; oosNet: number; isE: number;
  /** Кінець вікна бектесту і компактний список угод [exitTime, net R] — для вінрейту за період */
  end: number; tr: [number, number][];
  /** Початок вікна бектесту (немає у сканах, збережених до фільтра «понад рік») */
  start?: number;
  /** дні розривів даних у вікні (див. PipelineResult.window.gapDays) */
  gap?: number;
  gaps?: { from: number; to: number }[];
  /** Концепція стратегії (немає у старих сканах — тоді SMC) */
  concept?: Concept;
}
interface ViewRow extends Row { p: PeriodStats; lt: ReturnType<typeof longTermVerdict> }
const STORE_KEY = 'fx-smc-lab:scan:v1';
interface Saved { at: number; months: number; riskPct: number; rows: Row[]; cover: Cover[] }
interface Cover { symbol: string; tf: Timeframe; bars: number; days: number; found: number; error?: string }

const TF_CHOICES: { tf: Timeframe; note: string }[] = [
  { tf: '1H', note: 'до ~2 років' }, { tf: '4H', note: 'до ~2 років' }, { tf: '1D', note: 'до 10 років' },
  { tf: '15M', note: 'Yahoo ~60 днів + архів / ваша історія' }, { tf: '5M', note: 'Yahoo ~60 днів + архів / ваша історія' },
];
type SortKey = 'pwr' | 'wr' | 'net' | 'score' | 'e' | 'pf' | 'oosNet';
const SORTS: Record<SortKey, string> = {
  pwr: 'Win Rate за період', wr: 'Win Rate (усе вікно)', net: 'Чистий прибуток %', score: 'Composite Score', e: 'Expectancy R', pf: 'Profit Factor', oosNet: 'Прибуток на OOS %',
};
const f2 = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '∞');
const sg = (v: number, d = 1) => `${v >= 0 ? '+' : ''}${v.toFixed(d)}`;

export default function ScanTab() {
  const st = useStore();
  const [months, setMonths] = useState<number>(18);
  const [tfs, setTfs] = useState<Timeframe[]>(['1H', '4H', '1D']);
  const [running, setRunning] = useState(false);
  const [prog, setProg] = useState({ done: 0, total: 0, msg: '' });
  const [rows, setRows] = useState<Row[]>([]);
  const [cover, setCover] = useState<Cover[]>([]);
  const [sort, setSort] = useState<SortKey>('pwr');
  const [onlyOos, setOnlyOos] = useState(false);
  const [onlyLongTerm, setOnlyLongTerm] = useState(true);
  const [top, setTop] = useState(20);
  const [wrDays, setWrDays] = useState<number | null>(91);
  const [minWr, setMinWr] = useState(0);
  const [minPn, setMinPn] = useState(5);
  const [bestPerSymbol, setBestPerSymbol] = useState(false);
  const [concept, setConcept] = useState<'ALL' | Concept>('ALL');
  const [savedAt, setSavedAt] = useState<number | null>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      const v = JSON.parse(raw) as Saved;
      if (!Array.isArray(v.rows) || !v.rows.every((r) => Array.isArray(r.tr))) return;
      setRows(v.rows); setCover(v.cover ?? []); setMonths(v.months); setSavedAt(v.at);
      if (v.riskPct > 0) st.setSettings({ riskPct: v.riskPct });
    } catch { /* пошкоджений запис — ігноруємо */ }
  }, []);
  const clientRef = useRef<PipelineClient | null>(null);
  const cancelRef = useRef(false);
  useEffect(() => () => { cancelRef.current = true; clientRef.current?.terminate(); }, []);

  const run = async () => {
    cancelRef.current = false;
    const client = new PipelineClient();
    clientRef.current = client;
    const combos = INSTRUMENTS.flatMap((i) => tfs.map((tf) => ({ symbol: i.symbol, tf })));
    setRunning(true); setRows([]); setCover([]);
    setProg({ done: 0, total: combos.length, msg: 'Старт…' });
    const acc: Row[] = [], cov: Cover[] = [];
    for (let k = 0; k < combos.length; k++) {
      if (cancelRef.current) break;
      const { symbol, tf } = combos[k];
      setProg({ done: k, total: combos.length, msg: `${symbol} ${tf}: завантаження реальних даних…` });
      try {
        const real = await loadMarketBars(symbol, tf);
        if (cancelRef.current) break;
        setProg({ done: k, total: combos.length, msg: `${symbol} ${tf}: пошук і модуляція стратегій…` });
        const res = await client.run({
          bars: real.bars, profile: getInstrument(symbol), news: st.calendar,
          settings: {
            symbol, timeframe: tf, styles: STYLES_FOR_TF[tf], isSplit: st.settings.isSplit, newsMode: st.settings.newsMode,
            newsWindowMin: st.settings.newsWindowMin, riskPct: st.settings.riskPct, maxCandidates: st.settings.maxCandidates,
            swingN: st.settings.swingN, backtestMonths: months,
          },
        });
        for (const s of res.strategies) {
          acc.push({
            key: `${symbol}|${tf}|${s.id}`, symbol, tf, name: s.name, style: s.params.style, concept: conceptOf(s.params), n: s.metrics.trades, wr: s.metrics.winRate,
            pf: s.metrics.profitFactor, e: s.metrics.expectancyR, net: s.metrics.netProfitPct, dd: s.metrics.maxDrawdownPct, score: s.compositeScore,
            oosN: s.oosMetrics.trades, oosE: s.oosMetrics.expectancyR, oosNet: s.oosMetrics.netProfitPct, isE: s.isMetrics.expectancyR,
            start: res.window.startTime, gap: res.window.gapDays, gaps: res.window.gaps, end: periodEnd(res.window.endTime, s.trades), tr: s.trades.map((t) => [t.exitTime, +t.r.toFixed(4)] as [number, number]),
          });
        }
        cov.push({ symbol, tf, bars: real.bars.length, days: Math.round((res.window.endTime - res.window.startTime) / 86_400_000), found: res.strategies.length });
      } catch (e) {
        if (cancelRef.current) break;
        cov.push({ symbol, tf, bars: 0, days: 0, found: 0, error: e instanceof Error ? e.message : String(e) });
      }
      setRows([...acc]); setCover([...cov]);
    }
    client.terminate();
    clientRef.current = null;
    if (!cancelRef.current && acc.length) {
      const at = Date.now();
      try { localStorage.setItem(STORE_KEY, JSON.stringify({ at, months, riskPct: st.settings.riskPct, rows: acc, cover: cov } satisfies Saved)); setSavedAt(at); }
      catch { try { localStorage.removeItem(STORE_KEY); } catch { /* ignore */ } /* переповнене сховище — не зберігаємо і прибираємо старий скан, щоб він не повернувся */ }
    }
    setProg((p) => ({ ...p, done: cancelRef.current ? p.done : p.total, msg: cancelRef.current ? 'Скасовано' : 'Готово' }));
    setRunning(false);
  };
  const cancel = () => { cancelRef.current = true; clientRef.current?.terminate(); };

  const filtered = useMemo(() => {
    let r: ViewRow[] = rows.map((x) => {
      const tr = x.tr.map(([exitTime, rr]) => ({ exitTime, r: rr }));
      return { ...x, p: periodStats(tr, x.end, wrDays), lt: longTermVerdict(tr, { startTime: x.start ?? x.end - months * 30.4375 * 86_400_000, endTime: x.end, gapDays: x.gap, gaps: x.gaps }, { trades: x.oosN, expectancyR: x.oosE }) };
    });
    if (concept !== 'ALL') r = r.filter((x) => (x.concept ?? 'SMC') === concept);
    if (onlyLongTerm) r = r.filter((x) => x.lt.pass);
    if (onlyOos) r = r.filter((x) => x.isE > 0 && x.oosE > 0 && x.oosN >= 8);
    r = r.filter((x) => x.p.trades >= minPn && x.p.winRate * 100 >= minWr);
    const val = (x: ViewRow) => (sort === 'pwr' ? x.p.winRate : sort === 'pf' && !Number.isFinite(x.pf) ? 1e9 : x[sort]);
    // при рівному значенні — більше угод за період, потім вищий Net %
    r.sort((a, b) => val(b) - val(a) || b.p.trades - a.p.trades || b.net - a.net);
    if (bestPerSymbol) {
      const seen = new Set<string>();
      r = r.filter((x) => (seen.has(x.symbol) ? false : (seen.add(x.symbol), true)));
    }
    return r;
  }, [rows, months, sort, concept, onlyOos, onlyLongTerm, wrDays, minWr, minPn, bestPerSymbol]);
  const maxSpan = useMemo(() => cover.reduce((m, c) => Math.max(m, c.days), 0), [cover]);
  const view = filtered.slice(0, top);
  const wrLabel = WR_PERIODS.find((p) => p.days === wrDays)?.label ?? '';

  const failed = cover.filter((c) => c.error);
  const open = (r: Row) => { st.setSymbol(r.symbol); st.setTf(r.tf); st.setConceptFilter(r.concept ?? 'SMC'); st.setSection('ranking'); };
  const csv = () => {
    const head = `symbol,tf,concept,style,strategy,trades,winrate,period_${wrDays ?? 'all'}d_trades,period_winrate,period_sumR,pf,expectancyR,net_pct,maxdd_pct,score,oos_trades,oos_expectancyR,oos_net_pct,r_12m,profitable_1y`;
    const lines = view.map((r) => [r.symbol, r.tf, r.concept ?? 'SMC', r.style, `"${r.name}"`, r.n, r.wr.toFixed(3), r.p.trades, r.p.winRate.toFixed(3), r.p.sumR.toFixed(2), f2(r.pf), r.e.toFixed(3), r.net.toFixed(2), r.dd.toFixed(2), r.score, r.oosN, r.oosE.toFixed(3), r.oosNet.toFixed(2), r.lt.last12.sumR.toFixed(2), r.lt.pass ? 1 : 0].join(','));
    downloadText(`scan-${months}m-risk${st.settings.riskPct}.csv`, [head, ...lines].join('\n'), 'text/csv');
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-3 py-2">
        <label className="flex items-center gap-1"><span className="text-[10px] uppercase text-mute">Період, міс.</span>
          <select className="inp" value={months} disabled={running} onChange={(e) => setMonths(+e.target.value)}>
            {[3, 6, 12, 18, 24].map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1"><span className="text-[10px] uppercase text-mute">Ризик на угоду, %</span>
          <input type="number" step={0.05} min={0.05} max={5} className="inp w-16" value={st.settings.riskPct} disabled={running}
            onChange={(e) => st.setSettings({ riskPct: Math.max(0.05, +e.target.value || 0.3) })} />
        </label>
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] uppercase text-mute">ТФ</span>
          {TF_CHOICES.map(({ tf, note }) => (
            <button key={tf} disabled={running} title={note}
              onClick={() => setTfs((a) => (a.includes(tf) ? a.filter((x) => x !== tf) : [...a, tf]))}
              className={`rounded-sm border px-1.5 py-0.5 text-[11px] ${tfs.includes(tf) ? 'border-lime/70 bg-lime/20' : 'border-line text-mute'}`}>{tf}</button>
          ))}
        </div>
        {!running
          ? <button disabled={!tfs.length} onClick={run} className="rounded-sm bg-lime px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-black disabled:opacity-40">Запустити скан</button>
          : <button onClick={cancel} className="rounded-sm border border-bear px-3 py-1 text-[11px] uppercase text-bear">Скасувати</button>}
        <span className="text-[10px] text-mute">{INSTRUMENTS.length} інструментів × {tfs.length} ТФ = {INSTRUMENTS.length * tfs.length} прогонів; 5M/15M — Yahoo ~60 днів, довше лише з архівом або імпортованою історією («Історія 5M/15M» вгорі)</span>
      </div>

      {(running || prog.total > 0) && (
        <div className="border-b border-line px-3 py-1.5">
          <div className="flex items-center justify-between text-[11px]"><span className="text-lime">{prog.msg}</span><span className="num text-mute">{prog.done}/{prog.total}</span></div>
          <div className="mt-1 h-1 w-full bg-line"><div className="h-1 bg-lime transition-all" style={{ width: `${prog.total ? (prog.done / prog.total) * 100 : 0}%` }} /></div>
        </div>
      )}

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-3 py-1.5">
          <label className="flex items-center gap-1" title="Вінрейт рахується по угодах, закритих за останні N днів вікна бектесту"><span className="text-[10px] uppercase text-lime">Вінрейт за</span>
            <select className="inp" value={wrDays ?? 'all'} onChange={(e) => setWrDays(e.target.value === 'all' ? null : +e.target.value)}>
              {WR_PERIODS.map((p) => <option key={p.label} value={p.days ?? 'all'}>{p.label}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1"><span className="text-[10px] uppercase text-mute">Мін. WR, %</span>
            <input type="number" min={0} max={100} step={5} className="inp w-14" value={minWr} onChange={(e) => setMinWr(Math.max(0, Math.min(100, +e.target.value || 0)))} />
          </label>
          <label className="flex items-center gap-1" title="Вінрейт на 1–2 угодах нічого не означає"><span className="text-[10px] uppercase text-mute">Мін. угод за період</span>
            <input type="number" min={0} max={200} className="inp w-14" value={minPn} onChange={(e) => setMinPn(Math.max(0, +e.target.value || 0))} />
          </label>
          <label className="flex items-center gap-1"><span className="text-[10px] uppercase text-mute">Концепція</span>
            <select className="inp" value={concept} onChange={(e) => setConcept(e.target.value as 'ALL' | Concept)}>
              <option value="ALL">Усі</option>
              {CONCEPT_ORDER.map((c) => <option key={c} value={c}>{CONCEPT_INFO[c].title}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={bestPerSymbol} onChange={(e) => setBestPerSymbol(e.target.checked)} />
            лише найкраща на інструмент</label>
          <label className="flex items-center gap-1"><span className="text-[10px] uppercase text-mute">Сортувати за</span>
            <select className="inp" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              {(Object.keys(SORTS) as SortKey[]).map((k) => <option key={k} value={k}>{SORTS[k]}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1" title="Історія ≥ 12 міс, прибуток за останні 12 міс і в кожному з двох півріч, ≥ 20 угод за рік, прибуток за все вікно, OOS ≥ 8 угод з E > 0. Усе після витрат.">
            <input type="checkbox" checked={onlyLongTerm} onChange={(e) => setOnlyLongTerm(e.target.checked)} />
            <span className={onlyLongTerm ? 'text-lime' : ''}>лише прибуткові понад рік</span></label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={onlyOos} onChange={(e) => setOnlyOos(e.target.checked)} />
            лише прибуткові і на IS, і на OOS (≥ 8 угод на OOS)</label>
          <label className="flex items-center gap-1"><span className="text-[10px] uppercase text-mute">Топ</span>
            <select className="inp" value={top} onChange={(e) => setTop(+e.target.value)}>{[10, 20, 50].map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </label>
          <span className="text-[10px] text-mute">знайдено {rows.length}, пройшли фільтр {filtered.length}, показано {view.length}{savedAt && !running ? ` · скан від ${new Date(savedAt).toLocaleString('uk-UA', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</span>
          <button className="ml-auto rounded-sm border border-line px-2 py-0.5 text-[11px] hover:border-lime/70" onClick={csv}>Експорт CSV</button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className="th">#</th><th className="th">Інструмент</th><th className="th">ТФ</th><th className="th">Концепція</th><th className="th">Стратегія</th>
            <th className="th text-right">Угод</th><th className="th text-right">Win %</th>
            <th className="th text-right text-lime" title="Угод, закритих за обраний період">Угод · {wrLabel}</th><th className="th text-right text-lime">WR · {wrLabel}</th><th className="th text-right" title="Сума R за період">R · {wrLabel}</th><th className="th text-right">PF</th><th className="th text-right">Exp. R</th>
            <th className="th text-right">Net %</th><th className="th text-right">Max DD</th><th className="th text-right">OOS угод</th><th className="th text-right">OOS Exp. R</th>
            <th className="th text-right">OOS Net %</th><th className="th text-right" title="Net R за останні 12 міс">R · 12 міс</th><th className="th text-right">Score</th>
          </tr></thead>
          <tbody>
            {!rows.length && <tr><td colSpan={19} className="p-6 text-center text-mute">
              {running ? 'Триває скан…' : 'Натисніть «Запустити скан»: реальні дані Yahoo, усі інструменти, обрані ТФ, ризик і період зверху. Результати з’являтимуться по мірі проходження.'}
            </td></tr>}
            {rows.length > 0 && !view.length && <tr><td colSpan={19} className="p-6 text-center text-mute">
              {onlyLongTerm && !rows.some((x) => longTermVerdict(x.tr.map(([exitTime, rr]) => ({ exitTime, r: rr })), { startTime: x.start ?? x.end - months * 30.4375 * 86_400_000, endTime: x.end, gapDays: x.gap, gaps: x.gaps }, { trades: x.oosN, expectancyR: x.oosE }).pass)
                ? <><div className="mb-1 font-semibold text-warn">Немає стратегій, прибуткових понад рік</div><div className="mx-auto max-w-[640px]">{longTermHint(maxSpan || null)} Знайдено {rows.length} стратегій без цього фільтра — вимкніть «лише прибуткові понад рік», щоб їх переглянути.</div></>
                : 'Немає стратегій, що пройшли фільтр. Зменште мін. WR / мін. угод за період або вимкніть додаткові фільтри.'}
            </td></tr>}
            {view.map((r, i) => (
              <tr key={r.key} onClick={() => open(r)} className="cursor-pointer border-t border-line hover:bg-panel2" title="Відкрити в рейтингу">
                <td className="td num">{i + 1}</td><td className="td font-medium">{r.symbol}</td><td className="td num">{r.tf}</td><td className="td"><ConceptBadge concept={r.concept ?? 'SMC'} label={CONCEPT_INFO[r.concept ?? 'SMC'].short} /></td><td className="td">{r.name}</td>
                <td className="td num text-right">{r.n}</td><td className="td num text-right">{(r.wr * 100).toFixed(0)}%</td>
                <td className="td num text-right">{r.p.trades}</td>
                <td className={`td num text-right font-semibold ${!r.p.trades ? 'text-mute' : r.p.winRate >= 0.5 ? 'text-bull' : r.p.winRate >= 0.35 ? 'text-warn' : 'text-bear'}`}>{r.p.trades ? `${(r.p.winRate * 100).toFixed(0)}%` : '—'}</td>
                <td className={`td num text-right ${r.p.sumR >= 0 ? 'text-bull' : 'text-bear'}`}>{r.p.trades ? sg(r.p.sumR, 1) : '—'}</td><td className="td num text-right">{f2(r.pf)}</td>
                <td className={`td num text-right ${r.e >= 0 ? 'text-bull' : 'text-bear'}`}>{sg(r.e, 2)}</td>
                <td className={`td num text-right ${r.net >= 0 ? 'text-bull' : 'text-bear'}`}>{sg(r.net)}%</td>
                <td className="td num text-right text-bear">{r.dd.toFixed(1)}%</td>
                <td className="td num text-right">{r.oosN}</td>
                <td className={`td num text-right ${r.oosE >= 0 ? 'text-bull' : 'text-bear'}`}>{sg(r.oosE, 2)}</td>
                <td className={`td num text-right ${r.oosNet >= 0 ? 'text-bull' : 'text-bear'}`}>{sg(r.oosNet)}%</td>
                <td className={`td num text-right ${r.lt.last12.sumR >= 0 ? 'text-bull' : 'text-bear'}`} title={r.lt.checks.map((c) => `${c.pass ? '✓' : '✗'} ${c.label}: ${c.value}`).join('\n')}>{sg(r.lt.last12.sumR, 1)}{r.lt.pass ? ' ✓' : ''}</td>
                <td className="td num text-right">{r.score.toFixed(0)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {cover.length > 0 && (
          <details className="border-t border-line px-3 py-2 text-[11px]">
            <summary className="cursor-pointer text-mute">Покриття даних: {cover.length - failed.length} комбінацій оброблено, {failed.length} з помилкою</summary>
            <div className="mt-2 grid grid-cols-2 gap-x-6 gap-y-0.5 md:grid-cols-3">
              {cover.map((c) => (
                <div key={`${c.symbol}${c.tf}`} className={c.error ? 'text-bear' : 'text-mute'}>
                  <span className="num">{c.symbol} {c.tf}</span>: {c.error ? c.error : `${c.bars} барів, вікно ${c.days} дн., стратегій ${c.found}`}
                </div>
              ))}
            </div>
          </details>
        )}
        <p className="px-3 py-2 text-[10px] leading-snug text-mute">
          Пошук і модуляція бачать лише перші {Math.round(st.settings.isSplit * 100)}% вікна; решта — OOS. Net % — на всьому вікні при ризику {st.settings.riskPct}% на угоду з урахуванням орієнтовних спредів, комісій, проковзування й свопів (профілі інструментів — оцінки, не дані вашого брокера).
          Вінрейт за період — частка угод з net R &gt; 0 серед закритих за останні N днів вікна; останні ~{Math.round((1 - st.settings.isSplit) * 100)}% вікна — OOS, тож короткі періоди здебільшого показують поведінку поза вибіркою оптимізації.
          Для 5M/15M Yahoo дає лише ~60 днів; довша історія — з архіву репозиторію або імпортованих файлів («Історія 5M/15M» вгорі). Без неї період 3–6 міс фактично = усі доступні дні. Високий WR при низькому R:R не означає прибутковість — дивіться також R і Net %.
          «Лише прибуткові понад рік» (за замовчуванням увімкнено): вікно ≥ 12 міс, net R &gt; 0 за останні 12 міс і в кожному з двох півріч, ≥ 20 угод за рік, прибуток за все вікно, OOS ≥ 8 угод з Expectancy &gt; 0.
          Фільтр лише відбирає, параметри під нього не підбираються; та навіть пройдений фільтр — це відбір найкращого з багатьох кандидатів, тож чекайте гірших результатів наживо.
          Результати минулого не гарантують майбутніх. Не є фінансовою порадою.
        </p>
      </div>
    </div>
  );
}
