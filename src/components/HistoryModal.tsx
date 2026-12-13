'use client';
import React, { useEffect, useRef, useState } from 'react';
import type { Bar, Timeframe } from '@/lib/types';
import { INSTRUMENTS, TIMEFRAMES } from '@/lib/instruments';
import { parseCsv } from '@/lib/data/csv';
import { dropIncompleteLastBar } from '@/lib/data/yahoo';
import { HistoryIndex, TimeMode, alignToTf, coverage, guessTimeMode, symbolFromFileName, tfFromFileName, toUtc, unionBars } from '@/lib/data/history';
import { LocalSeriesMeta, deleteLocalSeries, listLocalSeries, loadLocalSeries, saveLocalSeries } from '@/lib/data/localHistory';
import { useStore } from './store';

interface Pending { name: string; bars: Bar[]; symbol: string; tf: Timeframe; mode: TimeMode; warnings: string[] }

const fmtD = (t: number) => new Date(t).toISOString().slice(0, 10);
const yrs = (days: number) => (days >= 365 ? `${(days / 365).toFixed(1)} р.` : `${Math.round(days)} дн.`);
const MODES: { v: string; l: string }[] = [
  { v: 'utc', l: 'UTC (Dukascopy, TradingView)' },
  { v: 'mt5', l: 'Сервер MT4/MT5 (UTC+2/+3)' },
  ...[-5, -4, 1, 2, 3].map((h) => ({ v: String(h), l: `UTC${h > 0 ? '+' : ''}${h}` })),
];
const modeOf = (v: string): TimeMode => (v === 'utc' || v === 'mt5' ? v : Number(v));

/** Вікно «Історія 5M/15M»: імпорт років котирувань із CSV у браузер (IndexedDB) + огляд того, що вже є. */
export default function HistoryModal({ onClose }: { onClose: () => void }) {
  const st = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  const [saved, setSaved] = useState<LocalSeriesMeta[]>([]);
  const [repo, setRepo] = useState<HistoryIndex | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const refresh = () => listLocalSeries().then(setSaved);
  useEffect(() => {
    refresh();
    fetch('/history/index.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then(setRepo).catch(() => setRepo(null));
  }, []);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true); setMsg('Читаю файли…');
    const out: Pending[] = [];
    for (const f of Array.from(files)) {
      const text = await f.text();
      const res = parseCsv(text);
      const tf = res.detectedTf ?? tfFromFileName(f.name) ?? st.tf;
      const warnings = [...res.warnings];
      if (!res.detectedTf) warnings.push('ТФ визначено з назви файлу або взято поточний');
      if (res.detectedTf && tfFromFileName(f.name) && tfFromFileName(f.name) !== res.detectedTf) warnings.push(`у назві ${tfFromFileName(f.name)}, а за даними ${res.detectedTf}`);
      out.push({ name: f.name, bars: res.bars, symbol: symbolFromFileName(f.name) ?? st.symbol, tf, mode: guessTimeMode(text), warnings });
    }
    setPending((p) => [...p, ...out]);
    setBusy(false); setMsg(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const save = async () => {
    setBusy(true);
    try {
      const groups = new Map<string, Pending[]>();
      for (const p of pending) {
        if (!p.bars.length) continue;
        const k = `${p.symbol}|${p.tf}`;
        groups.set(k, [...(groups.get(k) ?? []), p]);
      }
      const lines: string[] = [];
      for (const [, ps] of groups) {
        const { symbol, tf } = ps[0];
        // незакрита остання свічка (експорт посеред бару) не має потрапити в збережену історію назавжди
        const fresh = ps.map((p) => dropIncompleteLastBar(alignToTf(toUtc(p.bars, p.mode), tf), tf));
        const old = await loadLocalSeries(symbol, tf);
        const merged = unionBars(...fresh, old); // нові файли мають пріоритет над збереженими раніше
        const prevFiles = saved.find((s) => s.symbol === symbol && s.tf === tf)?.files ?? [];
        await saveLocalSeries(symbol, tf, merged, [...new Set([...prevFiles, ...ps.map((p) => p.name)])]);
        const cov = coverage(merged)!;
        lines.push(`${symbol} ${tf}: ${cov.bars.toLocaleString('uk-UA')} барів, ${fmtD(cov.from)} … ${fmtD(cov.to)} (${yrs(cov.days)})${cov.gaps.length ? `, розривів > 4 дн.: ${cov.gaps.length}` : ''}`);
      }
      setPending([]);
      await refresh();
      st.reloadHistory();
      setMsg(`Збережено в браузері. ${lines.join('; ')}`);
    } catch (e) {
      setMsg(`Помилка збереження: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (m: LocalSeriesMeta) => {
    await deleteLocalSeries(m.symbol, m.tf);
    await refresh();
    st.reloadHistory();
  };

  const upd = (i: number, p: Partial<Pending>) => setPending((arr) => arr.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const symbols = INSTRUMENTS.map((i) => i.symbol);
  const repoRows = repo ? Object.entries(repo.series).sort(([a], [b]) => a.localeCompare(b)) : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-bg/80 p-4" onClick={onClose}>
      <div className="card flex max-h-full w-[860px] max-w-full flex-col gap-3 overflow-y-auto p-3 text-[11px] shadow-2xl shadow-black" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-bold">Довга історія 5M / 15M</span>
          <button className="btn ml-auto" onClick={onClose} aria-label="Закрити">✕</button>
        </div>
        <p className="text-mute">
          Yahoo віддає 5M/15M лише за ~60 днів, тому фільтр «прибуткові понад рік» на цих ТФ порожній. Застосунок склеює три джерела:
          <b className="text-ink"> ваші файли</b> (Dukascopy / TradingView / MT5, зберігаються в цьому браузері) →
          <b className="text-ink"> архів репозиторію</b> (щоденний GitHub Action дописує нові бари Yahoo, історія росте) →
          <b className="text-ink"> свіжі бари Yahoo</b>. Пріоритет — у такому порядку; джерела не перемішуються всередині періоду.
        </p>

        <section className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="lbl">Імпорт файлів</span>
            <input ref={fileRef} type="file" multiple accept=".csv,text/csv,.txt" className="hidden" onChange={(e) => onFiles(e.target.files)} />
            <button className="btn" disabled={busy} onClick={() => fileRef.current?.click()}>Обрати CSV (можна кілька)</button>
            {pending.length > 0 && <button className="btn !border-lime !text-lime" disabled={busy} onClick={save}>Зберегти {pending.length} файл(и)</button>}
            {pending.length > 0 && <button className="btn" disabled={busy} onClick={() => setPending([])}>Скасувати</button>}
          </div>
          {pending.length > 0 && (
            <table className="w-full">
              <thead className="text-mute"><tr><th className="text-left">Файл</th><th>Барів</th><th>Період</th><th>Символ</th><th>ТФ</th><th>Час у файлі</th></tr></thead>
              <tbody>
                {pending.map((p, i) => {
                  const c = coverage(p.bars);
                  return (
                    <tr key={i} className="border-t border-edge/50 align-top">
                      <td className="max-w-[200px] truncate py-1" title={p.name}>{p.name}{p.warnings.length > 0 && <div className="text-warn">{p.warnings.join('; ')}</div>}</td>
                      <td className="num text-center">{p.bars.length.toLocaleString('uk-UA')}</td>
                      <td className="num text-center">{c ? `${fmtD(c.from)} … ${fmtD(c.to)}` : '—'}</td>
                      <td><select className="inp" value={p.symbol} onChange={(e) => upd(i, { symbol: e.target.value })}>{symbols.map((s) => <option key={s}>{s}</option>)}</select></td>
                      <td><select className="inp" value={p.tf} onChange={(e) => upd(i, { tf: e.target.value as Timeframe })}>{TIMEFRAMES.map((t) => <option key={t}>{t}</option>)}</select></td>
                      <td><select className="inp" value={String(p.mode)} onChange={(e) => upd(i, { mode: modeOf(e.target.value) })}>{MODES.map((m) => <option key={m.v} value={m.v}>{m.l}</option>)}</select></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {msg && <div className="text-lime">{msg}</div>}
          <details className="text-mute">
            <summary className="cursor-pointer text-ink">Як скачати роки 5M/15M безкоштовно (Dukascopy, Windows cmd)</summary>
            <div className="mt-1 space-y-1">
              <div>Потрібен Node.js. Відкрийте cmd у будь-якій папці й виконайте (XAUUSD, 5M і 15M з 2023 року):</div>
              <pre className="overflow-x-auto bg-bg p-2 text-[10px] text-ink">{`npx dukascopy-node@1.52.0 -i xauusd -from 2023-01-01 -t m5 -f csv -v -r 3 -bs 5 -bp 2000 -ch -dir history
npx dukascopy-node@1.52.0 -i xauusd -from 2023-01-01 -t m15 -f csv -v -r 3 -bs 5 -bp 2000 -ch -dir history`}</pre>
              <div>Інші активи — замініть <code>xauusd</code> на eurusd, gbpusd, usdjpy, xagusd, usa30idxusd (US30), usatechidxusd (NQ100), usa500idxusd (ES500), deuidxeur (DAX40).
                Файли з'являться в папці <code>history</code>; оберіть їх усі тут — символ і ТФ розпізнаються з назви, час Dukascopy — UTC.
                Експорт MT5 (<code>&lt;DATE&gt; &lt;TIME&gt;</code>) розпізнається як «Сервер MT4/MT5». Повна інструкція — docs/HISTORY.md у репозиторії.</div>
            </div>
          </details>
        </section>

        <section className="space-y-1">
          <span className="lbl">Збережено в цьому браузері</span>
          {saved.length === 0 ? <div className="text-mute">Поки нічого.</div> : (
            <table className="w-full">
              <tbody>
                {saved.map((m) => (
                  <tr key={m.key} className="border-t border-edge/50">
                    <td className="py-1 font-bold">{m.symbol} {m.tf}</td>
                    <td className="num">{m.bars.toLocaleString('uk-UA')} барів</td>
                    <td className="num">{fmtD(m.from)} … {fmtD(m.to)} ({yrs((m.to - m.from) / 86_400_000)})</td>
                    <td className="max-w-[260px] truncate text-mute" title={m.files.join('\n')}>{m.files.join(', ')}</td>
                    <td className="text-right"><button className="btn" onClick={() => remove(m)}>Видалити</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="space-y-1">
          <span className="lbl">Архів репозиторію (Yahoo, дописується щодня)</span>
          {repoRows.length === 0 ? <div className="text-mute">Ще не створено — з'явиться після першого запуску щоденного GitHub Action.</div> : (
            <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
              {repoRows.map(([k, v]) => (
                <div key={k} className="num whitespace-nowrap"><span className="inline-block w-[90px] text-ink">{k.replace('|', ' ')}</span><span className="text-mute">{fmtD(v.from)} … {fmtD(v.to)} · {yrs((v.to - v.from) / 86_400_000)}</span></div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
