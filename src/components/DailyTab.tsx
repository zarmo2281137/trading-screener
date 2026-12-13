'use client';
import React, { useEffect, useRef, useState } from 'react';
import type { Bar, Timeframe } from '@/lib/types';
import { INSTRUMENTS } from '@/lib/instruments';
import { fetchReal } from '@/lib/data/realData';
import { PipelineClient } from '@/workers/protocol';
import { AssetDaily, DAILY_SETTINGS, DAILY_STATE_TFS, DAILY_STRATEGY_TFS, DailyReport, TfState, ZoneBrief, utcDay } from '@/lib/engine/daily';
import type { PeriodStats } from '@/lib/engine/period';
import { buildOutlook } from '@/lib/engine/outlook';
import { useStore } from './store';

/**
 * Щоденний аналіз активів.
 * Основне джерело — /daily/latest.json: його щодня (пн–пт, ~22:30 UTC) перераховує GitHub Action і комітить у main,
 * після чого Vercel перевикладає сайт. Якщо файл відсутній або застарів — можна порахувати в браузері
 * (той самий код analyzeAsset у воркері); такий результат кешується в localStorage до кінця дня (UTC).
 */
const LOCAL_KEY = 'fx-smc-lab:daily:v1';
const DAY = 86_400_000;
const TFS = [...new Set<Timeframe>([...DAILY_STATE_TFS, ...DAILY_STRATEGY_TFS])];

function ageLabel(t: number): string {
  const h = (Date.now() - t) / 3_600_000;
  return h < 1 ? 'щойно' : h < 48 ? `${Math.round(h)} год тому` : `${Math.round(h / 24)} дн. тому`;
}
/** Звіт вважається актуальним, якщо він не старший за 30 год (у вихідні — 3.5 доби: ринок FX закритий) */
function isFresh(r: DailyReport): boolean {
  const wd = new Date().getUTCDay();
  const limit = wd === 0 || wd === 6 || wd === 1 ? 3.5 * DAY : 30 * 3_600_000;
  return Date.now() - r.generatedAt < limit;
}

const pct = (v: number) => `${(v * 100).toFixed(0)}%`;
const trendCell = (v: number) => (v > 0 ? <span className="text-bull">▲ бич.</span> : v < 0 ? <span className="text-bear">▼ ведм.</span> : <span className="text-mute">— флет</span>);
const BIAS: Record<AssetDaily['bias'], { l: string; c: string }> = {
  BULL: { l: 'BULL', c: 'border-bull/60 bg-bull/15 text-bull' },
  BEAR: { l: 'BEAR', c: 'border-bear/60 bg-bear/15 text-bear' },
  MIXED: { l: 'MIXED', c: 'border-line text-mute' },
};

function WrCell({ p }: { p: PeriodStats }) {
  if (!p.trades) return <span className="text-mute">—</span>;
  const c = p.winRate >= 0.5 ? 'text-bull' : p.winRate >= 0.35 ? 'text-warn' : 'text-bear';
  return <span className={c} title={`${p.wins}/${p.trades} угод, сума ${p.sumR >= 0 ? '+' : ''}${p.sumR.toFixed(1)}R`}>{pct(p.winRate)} <span className="text-mute">({p.trades})</span></span>;
}

function ZoneLine({ z, d }: { z: ZoneBrief; d: number }) {
  return (
    <div className={z.dir === 1 ? 'text-bull' : 'text-bear'}>
      {z.kind} {z.dir === 1 ? 'bull' : 'bear'} {z.bottom.toFixed(d)}–{z.top.toFixed(d)} <span className="text-mute">· {z.distAtr.toFixed(1)} ATR{z.touched ? ' · торкались' : ''}</span>
    </div>
  );
}

function StateCard({ s, d }: { s: TfState; d: number }) {
  return (
    <div className="border border-line p-2">
      <div className="mb-1 flex items-center justify-between">
        <span className="font-semibold">{s.tf}</span>
        <span className="text-[10px] text-mute">{s.regime} · ATR {s.atr.toFixed(d)}</span>
      </div>
      <div>Тренд: {trendCell(s.trend)}</div>
      <div>Останній злам: {s.lastEvent ? <span className={s.lastEvent.dir === 1 ? 'text-bull' : 'text-bear'}>{s.lastEvent.type} {s.lastEvent.dir === 1 ? '↑' : '↓'} {s.lastEvent.level.toFixed(d)}</span> : '—'}
        {s.lastEvent && <span className="text-mute"> · {s.lastEvent.barsAgo} бар. тому</span>}</div>
      <div>Premium/Discount: {s.pdPct == null ? '—' : <span className={s.pdPct >= 50 ? 'text-bear' : 'text-bull'}>{s.pdPct >= 50 ? 'premium' : 'discount'} {s.pdPct.toFixed(0)}%</span>}</div>
      <div className="mt-1 text-[10px] uppercase text-mute">Зони вище</div>
      {s.zonesAbove.length ? s.zonesAbove.map((z, i) => <ZoneLine key={i} z={z} d={d} />) : <div className="text-mute">—</div>}
      <div className="mt-1 text-[10px] uppercase text-mute">Зони нижче</div>
      {s.zonesBelow.length ? s.zonesBelow.map((z, i) => <ZoneLine key={i} z={z} d={d} />) : <div className="text-mute">—</div>}
      <div className="mt-1">Ліквідність: {s.liqAbove ? <span className="text-bear">BSL {s.liqAbove.price.toFixed(d)} ({s.liqAbove.source})</span> : '—'} / {s.liqBelow ? <span className="text-bull">SSL {s.liqBelow.price.toFixed(d)} ({s.liqBelow.source})</span> : '—'}</div>
    </div>
  );
}

export default function DailyTab() {
  const st = useStore();
  const [report, setReport] = useState<DailyReport | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const clientRef = useRef<PipelineClient | null>(null);
  const aliveRef = useRef(true);
  useEffect(() => () => { aliveRef.current = false; clientRef.current?.terminate(); }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      let server: DailyReport | null = null, local: DailyReport | null = null;
      try {
        const res = await fetch(`/daily/latest.json?d=${utcDay(Date.now())}`, { cache: 'no-store' });
        if (res.ok) server = (await res.json()) as DailyReport;
      } catch { /* немає файлу */ }
      try { const raw = localStorage.getItem(LOCAL_KEY); if (raw) local = JSON.parse(raw) as DailyReport; } catch { /* ignore */ }
      const best = [server, local].filter((r): r is DailyReport => !!r && r.version === 1 && Array.isArray(r.assets) && r.assets.some((a) => a.states.length > 0)).sort((a, b) => b.generatedAt - a.generatedAt)[0] ?? null;
      if (!alive) return;
      // звіти до фільтра «понад рік» не мають r12 — їхні стратегії не перевірені, тож не показуємо їх
      setReport(best && { ...best, assets: best.assets.map((x) => (x.hiddenStrategies !== undefined ? x : {
        ...x, strategies: x.strategies.filter((st) => st.r12 !== undefined),
        hiddenStrategies: x.strategies.filter((st) => st.r12 === undefined).length,
        summary: x.summary.filter((l) => !l.startsWith('Найкраща стратегія')),
      })) });
      if (!best) setLoadErr('Щоденний звіт ще не згенеровано (GitHub Action ще не запускався). Можна порахувати зараз у браузері.');
    })();
    return () => { alive = false; };
  }, []);

  const recompute = async () => {
    const client = new PipelineClient();
    clientRef.current = client;
    const assets: AssetDaily[] = [];
    try {
      for (const inst of INSTRUMENTS) {
        if (!aliveRef.current) return;
        const data: Partial<Record<Timeframe, Bar[]>> = {};
        const errors: string[] = [];
        for (const tf of TFS) {
          setBusy(`${inst.symbol} ${tf}: завантаження…`);
          try { data[tf] = (await fetchReal(inst.symbol, tf)).bars; } catch (e) { errors.push(`${tf}: ${e instanceof Error ? e.message : String(e)}`); }
        }
        setBusy(`${inst.symbol}: аналіз структури і стратегій…`);
        assets.push(await client.daily(inst.symbol, data, errors));
      }
      // жоден інструмент не отримав даних — не зберігаємо порожній звіт (інакше він «перекриє» нормальний серверний)
      if (!assets.some((a) => a.states.length > 0)) throw new Error('Не вдалося отримати дані жодного інструмента (Yahoo недоступний?). Звіт не змінено.');
      const r: DailyReport = { version: 1, generatedAt: Date.now(), day: utcDay(Date.now()), source: 'browser', settings: DAILY_SETTINGS, assets };
      try { localStorage.setItem(LOCAL_KEY, JSON.stringify(r)); } catch { /* ignore */ }
      setReport(r); setLoadErr(null);
    } catch (e) {
      if (aliveRef.current) setLoadErr(e instanceof Error ? e.message : String(e));
    } finally {
      client.terminate(); clientRef.current = null; if (aliveRef.current) setBusy(null);
    }
  };

  const goChart = (symbol: string, tf: Timeframe) => { st.setSymbol(symbol); st.setTf(tf); st.setSection('chart'); };
  const stale = report && !isFresh(report);

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-3 py-2 text-[11px]">
        {report ? (
          <span>
            Звіт за <span className="num text-lime">{report.day}</span> · оновлено {ageLabel(report.generatedAt)} ({new Date(report.generatedAt).toLocaleString('uk-UA', { dateStyle: 'short', timeStyle: 'short' })})
            · {report.source === 'github-action' ? 'автооновлення щодня' : 'пораховано в цьому браузері'}
            {stale && <span className="text-warn"> · застарів</span>}
          </span>
        ) : <span className="text-mute">{loadErr ?? 'Завантаження звіту…'}</span>}
        {report && loadErr && <span className="text-bear">{loadErr}</span>}
        <button disabled={!!busy} onClick={recompute}
          className="ml-auto rounded-sm border border-line px-2 py-0.5 hover:border-lime/70 disabled:opacity-40"
          title="Порахувати аналіз зараз у браузері (≈ 1–2 хв, реальні дані Yahoo)">{busy ? 'Рахую…' : 'Перерахувати зараз'}</button>
      </div>
      {busy && <div className="border-b border-line px-3 py-1 text-[11px] text-lime">{busy}</div>}

      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className="th">Інструмент</th><th className="th text-right">Ціна</th><th className="th text-right" title="Від закриття попереднього дня">Зміна</th><th className="th">Bias</th><th className="th" title="Основний сценарій: найближча ціль і рівень скасування">Сценарій</th>
            <th className="th">1D</th><th className="th">4H</th><th className="th">1H</th><th className="th text-right" title="High / Low попереднього дня">PDH / PDL</th>
            <th className="th">Найкраща стратегія</th><th className="th text-right" title="Win rate за все вікно бектесту">WR</th><th className="th text-right">WR 1м</th><th className="th text-right">WR 3м</th>
          </tr></thead>
          <tbody>
            {report?.assets.map((a) => {
              const d = a.digits;
              const tr = (tf: Timeframe) => { const s = a.states.find((x) => x.tf === tf); return s ? trendCell(s.trend) : <span className="text-mute">н/д</span>; };
              const best = a.strategies[0];
              const isOpen = open === a.symbol;
              const ol = buildOutlook(a);
              return (
                <React.Fragment key={a.symbol}>
                  <tr onClick={() => setOpen(isOpen ? null : a.symbol)} className="cursor-pointer border-t border-line hover:bg-panel2">
                    <td className="td font-medium">{isOpen ? '▾' : '▸'} {a.symbol}</td>
                    <td className="td num text-right">{a.price ? a.price.toFixed(d) : '—'}</td>
                    <td className={`td num text-right ${a.chg1dPct == null ? 'text-mute' : a.chg1dPct >= 0 ? 'text-bull' : 'text-bear'}`}>{a.chg1dPct == null ? '—' : `${a.chg1dPct >= 0 ? '+' : ''}${a.chg1dPct.toFixed(2)}%`}</td>
                    <td className="td"><span className={`rounded-sm border px-1.5 py-0.5 text-[10px] font-semibold ${BIAS[a.bias].c}`}>{BIAS[a.bias].l}</span></td>
                    <td className={`td max-w-[240px] truncate num ${ol.scenarios[0]?.dir === 1 ? 'text-bull' : ol.scenarios[0]?.dir === -1 ? 'text-bear' : 'text-mute'}`} title={ol.headline}>{ol.headline}</td>
                    <td className="td">{tr('1D')}</td><td className="td">{tr('4H')}</td><td className="td">{tr('1H')}</td>
                    <td className="td num text-right">{a.pdh != null && a.pdl != null ? `${a.pdh.toFixed(d)} / ${a.pdl.toFixed(d)}` : '—'}</td>
                    <td className="td max-w-[280px] truncate" title={best?.name}>{best ? <><span className="text-mute">{best.tf}</span> {best.name}</> : <span className="text-mute" title="Жодна стратегія не була стабільно прибутковою понад рік після витрат">{a.hiddenStrategies ? 'немає прибуткових ≥ 1 року' : 'не знайдено'}</span>}</td>
                    <td className="td num text-right">{best ? pct(best.winRate) : '—'}</td>
                    <td className="td num text-right">{best ? <WrCell p={best.wr.m1} /> : '—'}</td>
                    <td className="td num text-right">{best ? <WrCell p={best.wr.m3} /> : '—'}</td>
                  </tr>
                  {isOpen && (
                    <tr className="border-t border-line bg-panel2/40"><td colSpan={13} className="px-3 py-2 text-[11px]">
                      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-lime">Мультитаймфрейм-аналіз</div>
                      <div className="grid grid-cols-1 gap-2 lg:grid-cols-3">
                        {ol.mtf.map((b) => (
                          <div key={b.tf} className="border border-line p-2">
                            <div className="mb-1 font-semibold">{b.title}</div>
                            <ul className="list-disc space-y-0.5 pl-4 leading-snug">{b.lines.map((x, i) => <li key={i}>{x}</li>)}</ul>
                          </div>
                        ))}
                      </div>
                      <div className="mt-2 border-l-2 border-lime pl-2">
                        <div className="font-semibold">Висновок по таймфреймах</div>
                        {ol.conclusion.map((x, i) => <p key={i} className="leading-snug">{x}</p>)}
                      </div>
                      <div className="mb-1 mt-3 text-[10px] font-semibold uppercase tracking-wider text-lime">Куди може піти ціна</div>
                      <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
                        {ol.scenarios.map((sc, i) => (
                          <div key={i} className={`border-l-2 pl-2 ${sc.dir === 1 ? 'border-bull' : sc.dir === -1 ? 'border-bear' : 'border-line'}`}>
                            <div className={`font-semibold ${sc.dir === 1 ? 'text-bull' : sc.dir === -1 ? 'text-bear' : ''}`}>{sc.title}</div>
                            <p className="leading-snug">{sc.text}</p>
                            <div className="mt-1 text-[10px] uppercase text-mute">Чому</div>
                            <ul className="list-disc space-y-0.5 pl-4 leading-snug">{sc.why.map((x, k) => <li key={k}>{x}</li>)}</ul>
                            <div className="mt-1 text-[10px] uppercase text-mute">Що має підтвердити</div>
                            <ul className="list-disc space-y-0.5 pl-4 leading-snug">{sc.confirm.map((x, k) => <li key={k}>{x}</li>)}</ul>
                          </div>
                        ))}
                      </div>
                      {ol.watch.length > 0 && (
                        <div className="mt-2">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-lime">Що відстежувати далі</div>
                          <ul className="list-disc space-y-0.5 pl-4 leading-snug">{ol.watch.map((x, k) => <li key={k}>{x}</li>)}</ul>
                        </div>
                      )}
                      <div className="mt-1 text-[10px] text-mute">Текст побудовано автоматично з поточної структури, зон і ліквідності (закриті бари). Це сценарії, а не прогноз і не фінансова порада.</div>
                      <details className="my-2"><summary className="cursor-pointer text-mute">Коротке зведення</summary>
                        <ul className="mt-1 list-disc space-y-0.5 pl-4">{a.summary.map((x, i) => <li key={i}>{x}</li>)}</ul>
                      </details>
                      <div className="grid grid-cols-1 gap-2 md:grid-cols-3">{a.states.map((s) => <StateCard key={s.tf} s={s} d={d} />)}</div>
                      {a.strategies.length > 0 && (
                        <table className="mt-2 w-full border-collapse">
                          <thead><tr>
                            <th className="th">ТФ</th><th className="th">Стратегія</th><th className="th text-right">Угод</th><th className="th text-right">WR</th><th className="th text-right">R 12м</th>
                            <th className="th text-right">WR 1м</th><th className="th text-right">WR 3м</th><th className="th text-right">WR 6м</th>
                            <th className="th text-right">PF</th><th className="th text-right">Exp. R</th><th className="th text-right">Net %</th><th className="th text-right">OOS Exp. R</th><th className="th">Остання угода</th>
                          </tr></thead>
                          <tbody>{a.strategies.map((s, i) => (
                            <tr key={i} className="border-t border-line">
                              <td className="td num">{s.tf}</td><td className="td">{s.name}</td><td className="td num text-right">{s.trades}</td><td className="td num text-right">{pct(s.winRate)}</td>
                              <td className={`td num text-right ${(s.r12 ?? 0) >= 0 ? 'text-bull' : 'text-bear'}`}>{s.r12 === undefined ? '—' : `${s.r12 >= 0 ? '+' : ''}${s.r12.toFixed(1)}`}</td>
                              <td className="td num text-right"><WrCell p={s.wr.m1} /></td><td className="td num text-right"><WrCell p={s.wr.m3} /></td><td className="td num text-right"><WrCell p={s.wr.m6} /></td>
                              <td className="td num text-right">{s.profitFactor.toFixed(2)}</td>
                              <td className={`td num text-right ${s.expectancyR >= 0 ? 'text-bull' : 'text-bear'}`}>{s.expectancyR.toFixed(2)}</td>
                              <td className={`td num text-right ${s.netPct >= 0 ? 'text-bull' : 'text-bear'}`}>{s.netPct.toFixed(1)}%</td>
                              <td className={`td num text-right ${s.oosExpectancyR >= 0 ? 'text-bull' : 'text-bear'}`}>{s.oosExpectancyR.toFixed(2)} <span className="text-mute">({s.oosTrades})</span></td>
                              <td className="td num">{s.lastTrade ? <>{s.lastTrade.dir === 1 ? 'Long' : 'Short'} {new Date(s.lastTrade.exitTime).toLocaleDateString('uk-UA')} <span className={s.lastTrade.r >= 0 ? 'text-bull' : 'text-bear'}>{s.lastTrade.r >= 0 ? '+' : ''}{s.lastTrade.r.toFixed(2)}R</span></> : '—'}</td>
                            </tr>
                          ))}</tbody>
                        </table>
                      )}
                      {a.errors.length > 0 && <div className="mt-1 text-bear">Помилки даних: {a.errors.join('; ')}</div>}
                      <div className="mt-2 flex gap-2">
                        {(['1D', '4H', '1H'] as Timeframe[]).map((tf) => (
                          <button key={tf} onClick={() => goChart(a.symbol, tf)} className="rounded-sm border border-line px-2 py-0.5 hover:border-lime/70">Графік {tf}</button>
                        ))}
                      </div>
                    </td></tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
        <p className="px-3 py-2 text-[10px] leading-snug text-mute">
          Bias — збіг тренду структури на 1D/4H/1H (лише закриті бари). Стратегії: пошук і модуляція на 1H і 4H за останні {DAILY_SETTINGS.months} міс; показуються лише прибуткові понад рік
          (net R &gt; 0 за останні 12 міс і в кожному півріччі, ≥ 20 угод за рік, прибуток на OOS) — «немає» означає, що таких не знайшлося,
          ризик {DAILY_SETTINGS.riskPct}% на угоду, новини не враховуються. WR 1м/3м/6м — частка прибуткових угод, закритих за останні 30/91/182 дні (у дужках — кількість угод).
          Клік по рядку — деталі. Не є фінансовою порадою.
        </p>
      </div>
    </div>
  );
}
