'use client';
import React, { useEffect, useMemo, useState } from 'react';
import type { Dir } from '@/lib/types';
import { INSTRUMENTS } from '@/lib/instruments';
import { fetchReal } from '@/lib/data/realData';
import type { Bar } from '@/lib/types';
import { barsToCsv } from '@/lib/data/csv';
import {
  ExposureInput, checkRiskLimits, correlationClusters, correlationMatrix, portfolioRisk, strategiesExposure,
} from '@/lib/engine/risk';
import { downloadText, strategiesToJson, tradesToCsv } from '@/lib/engine/export';
import { useStore } from './store';

type Corr = { symbols: string[]; matrix: number[][] };
let corrCache: Corr | null = null;
let corrPromise: Promise<Corr> | null = null;

/** Обчислюється один раз за сесію, по символу за тік (не блокує UI надовго) */
function loadCorrelation(): Promise<Corr> {
  if (corrCache) return Promise.resolve(corrCache);
  if (corrPromise) return corrPromise;
  corrPromise = (async () => {
    const series: Record<string, Bar[]> = {};
    for (const i of INSTRUMENTS) {
      try { series[i.symbol] = (await fetchReal(i.symbol, '1D')).bars; } catch { /* пропускаємо інструмент без даних */ }
    }
    if (Object.keys(series).length < 2) { corrPromise = null; return { symbols: [], matrix: [] }; }
    corrCache = correlationMatrix(series);
    return corrCache;
  })();
  return corrPromise;
}

function cellStyle(r: number): React.CSSProperties {
  const a = Math.min(1, Math.abs(r)) * 0.75;
  return { background: r >= 0 ? `rgba(61,255,180,${a})` : `rgba(255,77,109,${a})` };
}

export default function RiskExportTab() {
  const { settings, setSettings, ranked, selected, data } = useStore();
  const [corr, setCorr] = useState<Corr | null>(corrCache);
  const [maxTotal, setMaxTotal] = useState(3);
  const [maxCluster, setMaxCluster] = useState(2);
  const [positions, setPositions] = useState<ExposureInput[]>([
    { symbol: 'EURUSD', dir: 1, riskPct: 1 }, { symbol: 'GBPUSD', dir: 1, riskPct: 1 }, { symbol: 'XAUUSD', dir: -1, riskPct: 1 },
  ]);

  useEffect(() => {
    let alive = true;
    if (!corr) loadCorrelation().then((c) => { if (alive) setCorr(c); });
    return () => { alive = false; };
  }, [corr]);

  const clusters = useMemo(() => (corr ? correlationClusters(corr, 0.7) : []), [corr]);
  const pr = useMemo(() => (corr ? portfolioRisk(positions, corr) : null), [corr, positions]);
  const violations = useMemo(
    () => (corr ? checkRiskLimits(positions, corr, { maxTotalPct: maxTotal, maxClusterPct: maxCluster, clusterThreshold: 0.7 }) : []),
    [corr, positions, maxTotal, maxCluster],
  );
  const exp3 = useMemo(() => strategiesExposure(ranked.slice(0, 3)), [ranked]);
  const expAll = useMemo(() => strategiesExposure(ranked), [ranked]);

  const upd = (i: number, p: Partial<ExposureInput>) => setPositions((ps) => ps.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const tag = data ? `${data.symbol}_${data.tf}` : 'data';

  return (
    <div className="grid grid-cols-1 gap-2 p-2 lg:grid-cols-3">
      <div className="card p-2">
        <div className="mb-1 text-[10px] font-medium uppercase tracking-wide text-mute">Ризик на угоду та експозиція</div>
        <label className="mb-2 flex items-center justify-between gap-2">Ризик на угоду, % капіталу
          <input type="number" step={0.25} min={0.05} max={10} className="inp w-20" value={settings.riskPct}
            onChange={(e) => setSettings({ riskPct: Math.min(10, Math.max(0.05, +e.target.value || 1)) })} />
        </label>
        <div className="text-[10px] text-mute">Діє при наступному запуску циклу (впливає на equity та Max DD).</div>
        <div className="mt-3 text-[10px] font-medium uppercase text-mute">Макс. одночасних угод (історично)</div>
        <div className="num mt-1 grid grid-cols-2 gap-x-3">
          <span className="text-mute">Топ-3 стратегії</span><span>{exp3}</span>
          <span className="text-mute">Усі стратегії ({ranked.length})</span><span>{expAll}</span>
        </div>
        <div className="mt-3 text-[10px] font-medium uppercase text-mute">Експорт</div>
        <div className="mt-1 flex flex-wrap gap-1">
          <button className="btn" disabled={!ranked.length} onClick={() => downloadText(`strategies_${tag}.json`, strategiesToJson(ranked), 'application/json')}>⬇ Стратегії (JSON)</button>
          <button className="btn" disabled={!selected} onClick={() => selected && downloadText(`trades_${tag}.csv`, tradesToCsv(selected.trades, selected.symbol, selected.name, data?.profile.digits ?? 5), 'text/csv')}>⬇ Угоди обраної (CSV)</button>
          <button className="btn" disabled={!data} onClick={() => data && downloadText(`bars_${tag}.csv`, barsToCsv(data.bars), 'text/csv')}>⬇ Бари (CSV)</button>
        </div>
      </div>

      <div className="card p-2 lg:col-span-2">
        <div className="mb-1 text-[10px] font-medium uppercase tracking-wide text-mute">Кореляції (лог-доходності 1D, реальні дані Yahoo)</div>
        {!corr ? <div className="p-4 text-mute">Завантаження реальних 1D-даних і обчислення кореляцій…</div> : corr.symbols.length === 0 ? <div className="p-4 text-bear">Реальні дані недоступні — кореляції не обчислено.</div> : (
          <div className="flex flex-wrap gap-4">
            <table className="border-collapse text-[10px]">
              <thead><tr><th />{corr.symbols.map((s) => <th key={s} className="px-1 font-normal text-mute">{s}</th>)}</tr></thead>
              <tbody>{corr.symbols.map((s, i) => (
                <tr key={s}><th className="pr-2 text-right font-normal text-mute">{s}</th>
                  {corr.matrix[i].map((v, j) => <td key={j} className="num h-6 w-11 text-center" style={cellStyle(v)} title={`${s}/${corr.symbols[j]}: ${v.toFixed(2)}`}>{v.toFixed(2)}</td>)}
                </tr>))}</tbody>
            </table>
            <div className="min-w-[160px]">
              <div className="mb-1 text-[10px] uppercase text-mute">Кластери |ρ| ≥ 0.7</div>
              {clusters.length ? clusters.map((c, i) => <div key={i} className="num text-warn">{c.join(' · ')}</div>) : <div className="text-mute">Немає</div>}
            </div>
          </div>
        )}
      </div>

      <div className="card p-2 lg:col-span-3">
        <div className="mb-1 flex flex-wrap items-center gap-3">
          <span className="text-[10px] font-medium uppercase tracking-wide text-mute">Гіпотетичні відкриті позиції</span>
          <label className="flex items-center gap-1 text-[11px]">Макс. сукупний ризик %
            <input type="number" step={0.5} className="inp w-16" value={maxTotal} onChange={(e) => setMaxTotal(+e.target.value || 0)} /></label>
          <label className="flex items-center gap-1 text-[11px]">Макс. ризик кластера %
            <input type="number" step={0.5} className="inp w-16" value={maxCluster} onChange={(e) => setMaxCluster(+e.target.value || 0)} /></label>
          <button className="btn" onClick={() => setPositions((p) => [...p, { symbol: 'EURUSD', dir: 1, riskPct: 1 }])}>+ Позиція</button>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-1">
            {positions.map((p, i) => (
              <div key={i} className="flex items-center gap-2">
                <select className="inp num" value={p.symbol} onChange={(e) => upd(i, { symbol: e.target.value })}>{INSTRUMENTS.map((x) => <option key={x.symbol}>{x.symbol}</option>)}</select>
                <select className="inp" value={p.dir} onChange={(e) => upd(i, { dir: +e.target.value as Dir })}><option value={1}>LONG</option><option value={-1}>SHORT</option></select>
                <input type="number" step={0.25} min={0} className="inp w-16" value={p.riskPct} onChange={(e) => upd(i, { riskPct: Math.max(0, +e.target.value || 0) })} /> <span className="text-mute">%</span>
                <button className="text-mute hover:text-bear" onClick={() => setPositions((ps) => ps.filter((_, k) => k !== i))}>✕</button>
              </div>
            ))}
          </div>
          <div>
            {pr && (
              <div className="num grid grid-cols-2 gap-x-3 gap-y-0.5">
                <span className="text-mute">Простий ризик (Σ)</span><span>{pr.totalSimple.toFixed(2)}%</span>
                <span className="text-mute">Ефективний ризик (з кореляціями)</span><span className={pr.effective > maxTotal ? 'text-bear' : 'text-bull'}>{pr.effective.toFixed(2)}%</span>
                <span className="text-mute">Диверсифікація</span><span>{(pr.diversification * 100).toFixed(0)}%</span>
              </div>
            )}
            <div className="mt-2">
              {corr && (violations.length === 0
                ? <div className="text-bull">✓ Ліміти дотримано</div>
                : violations.map((v, i) => <div key={i} className="text-bear">✗ {v}</div>))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
