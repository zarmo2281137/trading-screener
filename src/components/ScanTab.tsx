'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Timeframe } from '@/lib/types';
import { INSTRUMENTS, STYLES_FOR_TF, getInstrument } from '@/lib/instruments';
import { fetchReal } from '@/lib/data/realData';
import { PipelineClient } from '@/workers/protocol';
import { downloadText } from '@/lib/engine/export';
import { useStore } from './store';

/**
 * Скан: усі інструменти × обрані ТФ на РЕАЛЬНИХ даних (Yahoo) за вказаний період і ризик на угоду.
 * Кожна комбінація проходить повний конвеєр (Research → Пошук → Модуляція); результати збираються в одну таблицю.
 * Усе виконується в браузері користувача (воркер), мережа — лише через /api/market.
 */
interface Row {
  key: string; symbol: string; tf: Timeframe; name: string; style: string; n: number; wr: number; pf: number; e: number;
  net: number; dd: number; score: number; oosN: number; oosE: number; oosNet: number; isE: number;
}
interface Cover { symbol: string; tf: Timeframe; bars: number; days: number; found: number; error?: string }

const TF_CHOICES: { tf: Timeframe; note: string }[] = [
  { tf: '1H', note: 'до ~2 років' }, { tf: '4H', note: 'до ~2 років' }, { tf: '1D', note: 'до 10 років' },
  { tf: '15M', note: 'лише ~60 днів' }, { tf: '5M', note: 'лише ~60 днів' },
];
type SortKey = 'net' | 'score' | 'e' | 'pf' | 'oosNet';
const SORTS: Record<SortKey, string> = { net: 'Чистий прибуток %', score: 'Composite Score', e: 'Expectancy R', pf: 'Profit Factor', oosNet: 'Прибуток на OOS %' };
const f2 = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : '∞');
const sg = (v: number, d = 1) => `${v >= 0 ? '+' : ''}${v.toFixed(d)}`;

export default function ScanTab() {
  const st = useStore();
  const [months, setMonths] = useState<number>(12);
  const [tfs, setTfs] = useState<Timeframe[]>(['1H', '4H', '1D']);
  const [running, setRunning] = useState(false);
  const [prog, setProg] = useState({ done: 0, total: 0, msg: '' });
  const [rows, setRows] = useState<Row[]>([]);
  const [cover, setCover] = useState<Cover[]>([]);
  const [sort, setSort] = useState<SortKey>('net');
  const [onlyOos, setOnlyOos] = useState(true);
  const [top, setTop] = useState(20);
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
        const real = await fetchReal(symbol, tf);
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
            key: `${symbol}|${tf}|${s.id}`, symbol, tf, name: s.name, style: s.params.style, n: s.metrics.trades, wr: s.metrics.winRate,
            pf: s.metrics.profitFactor, e: s.metrics.expectancyR, net: s.metrics.netProfitPct, dd: s.metrics.maxDrawdownPct, score: s.compositeScore,
            oosN: s.oosMetrics.trades, oosE: s.oosMetrics.expectancyR, oosNet: s.oosMetrics.netProfitPct, isE: s.isMetrics.expectancyR,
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
    setProg((p) => ({ ...p, done: cancelRef.current ? p.done : p.total, msg: cancelRef.current ? 'Скасовано' : 'Готово' }));
    setRunning(false);
  };
  const cancel = () => { cancelRef.current = true; clientRef.current?.terminate(); };

  const view = useMemo(() => {
    let r = rows;
    if (onlyOos) r = r.filter((x) => x.isE > 0 && x.oosE > 0 && x.oosN >= 8);
    const val = (x: Row) => (sort === 'pf' && !Number.isFinite(x.pf) ? 1e9 : x[sort]);
    return [...r].sort((a, b) => val(b) - val(a)).slice(0, top);
  }, [rows, sort, onlyOos, top]);

  const failed = cover.filter((c) => c.error);
  const open = (r: Row) => { st.setSymbol(r.symbol); st.setTf(r.tf); st.setSection('ranking'); };
  const csv = () => {
    const head = 'symbol,tf,style,strategy,trades,winrate,pf,expectancyR,net_pct,maxdd_pct,score,oos_trades,oos_expectancyR,oos_net_pct';
    const lines = view.map((r) => [r.symbol, r.tf, r.style, `"${r.name}"`, r.n, r.wr.toFixed(3), f2(r.pf), r.e.toFixed(3), r.net.toFixed(2), r.dd.toFixed(2), r.score, r.oosN, r.oosE.toFixed(3), r.oosNet.toFixed(2)].join(','));
    downloadText(`scan-${months}m-risk${st.settings.riskPct}.csv`, [head, ...lines].join('\n'), 'text/csv');
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-3 py-2">
        <label className="flex items-center gap-1"><span className="text-[10px] uppercase text-mute">Період, міс.</span>
          <select className="inp" value={months} disabled={running} onChange={(e) => setMonths(+e.target.value)}>
            {[3, 6, 12, 24].map((m) => <option key={m} value={m}>{m}</option>)}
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
        <span className="text-[10px] text-mute">{INSTRUMENTS.length} інструментів × {tfs.length} ТФ = {INSTRUMENTS.length * tfs.length} прогонів; 5M/15M — лише ~60 днів історії</span>
      </div>

      {(running || prog.total > 0) && (
        <div className="border-b border-line px-3 py-1.5">
          <div className="flex items-center justify-between text-[11px]"><span className="text-lime">{prog.msg}</span><span className="num text-mute">{prog.done}/{prog.total}</span></div>
          <div className="mt-1 h-1 w-full bg-line"><div className="h-1 bg-lime transition-all" style={{ width: `${prog.total ? (prog.done / prog.total) * 100 : 0}%` }} /></div>
        </div>
      )}

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-3 py-1.5">
          <label className="flex items-center gap-1"><span className="text-[10px] uppercase text-mute">Сортувати за</span>
            <select className="inp" value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              {(Object.keys(SORTS) as SortKey[]).map((k) => <option key={k} value={k}>{SORTS[k]}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1"><input type="checkbox" checked={onlyOos} onChange={(e) => setOnlyOos(e.target.checked)} />
            лише прибуткові і на IS, і на OOS (≥ 8 угод на OOS)</label>
          <label className="flex items-center gap-1"><span className="text-[10px] uppercase text-mute">Топ</span>
            <select className="inp" value={top} onChange={(e) => setTop(+e.target.value)}>{[10, 20, 50].map((n) => <option key={n} value={n}>{n}</option>)}</select>
          </label>
          <span className="text-[10px] text-mute">знайдено {rows.length}, показано {view.length}</span>
          <button className="ml-auto rounded-sm border border-line px-2 py-0.5 text-[11px] hover:border-lime/70" onClick={csv}>Експорт CSV</button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className="th">#</th><th className="th">Інструмент</th><th className="th">ТФ</th><th className="th">Стратегія</th>
            <th className="th text-right">Угод</th><th className="th text-right">Win %</th><th className="th text-right">PF</th><th className="th text-right">Exp. R</th>
            <th className="th text-right">Net %</th><th className="th text-right">Max DD</th><th className="th text-right">OOS угод</th><th className="th text-right">OOS Exp. R</th>
            <th className="th text-right">OOS Net %</th><th className="th text-right">Score</th>
          </tr></thead>
          <tbody>
            {!rows.length && <tr><td colSpan={14} className="p-6 text-center text-mute">
              {running ? 'Триває скан…' : 'Натисніть «Запустити скан»: реальні дані Yahoo, усі інструменти, обрані ТФ, ризик і період зверху. Результати з’являтимуться по мірі проходження.'}
            </td></tr>}
            {rows.length > 0 && !view.length && <tr><td colSpan={14} className="p-6 text-center text-mute">Немає стратегій, що пройшли фільтр. Вимкніть «лише прибуткові на IS і OOS», щоб побачити всі.</td></tr>}
            {view.map((r, i) => (
              <tr key={r.key} onClick={() => open(r)} className="cursor-pointer border-t border-line hover:bg-panel2" title="Відкрити в рейтингу">
                <td className="td num">{i + 1}</td><td className="td font-medium">{r.symbol}</td><td className="td num">{r.tf}</td><td className="td">{r.name}</td>
                <td className="td num text-right">{r.n}</td><td className="td num text-right">{(r.wr * 100).toFixed(0)}%</td><td className="td num text-right">{f2(r.pf)}</td>
                <td className={`td num text-right ${r.e >= 0 ? 'text-bull' : 'text-bear'}`}>{sg(r.e, 2)}</td>
                <td className={`td num text-right ${r.net >= 0 ? 'text-bull' : 'text-bear'}`}>{sg(r.net)}%</td>
                <td className="td num text-right text-bear">{r.dd.toFixed(1)}%</td>
                <td className="td num text-right">{r.oosN}</td>
                <td className={`td num text-right ${r.oosE >= 0 ? 'text-bull' : 'text-bear'}`}>{sg(r.oosE, 2)}</td>
                <td className={`td num text-right ${r.oosNet >= 0 ? 'text-bull' : 'text-bear'}`}>{sg(r.oosNet)}%</td>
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
          Результати минулого не гарантують майбутніх. Не є фінансовою порадою.
        </p>
      </div>
    </div>
  );
}
