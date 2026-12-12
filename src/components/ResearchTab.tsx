'use client';
import React from 'react';
import type { Regime } from '@/lib/types';
import { SESSION_LABEL } from '@/lib/time';
import { useStore } from './store';
import { C, Empty, WEEKDAYS } from './ui';

const REGIME_LABEL: Record<Regime, string> = { TREND: 'Тренд', RANGE: 'Рейндж', HIGH_VOL: 'Висока волатильність' };
const REGIME_COL: Record<Regime, string> = { TREND: C.bull, RANGE: C.poi, HIGH_VOL: C.warn };

function Bar({ v, max, color = C.poi }: { v: number; max: number; color?: string }) {
  return (
    <div className="h-2 w-full rounded bg-line">
      <div className="h-full rounded" style={{ width: `${Math.min(100, (v / (max || 1)) * 100)}%`, background: color }} />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="card p-2">
      <div className="mb-1 text-[10px] font-medium uppercase tracking-wide text-mute">{title}</div>
      {children}
    </div>
  );
}

export default function ResearchTab() {
  const { result, run, running } = useStore();
  if (!result) {
    return (
      <Empty>
        <div>
          <div className="mb-2">{running ? 'Виконується дослідження…' : 'Дослідження ще не виконано для цього інструмента / ТФ.'}</div>
          <button className="btn btn-primary" onClick={run} disabled={running}>▶ Запустити цикл</button>
        </div>
      </Empty>
    );
  }
  const r = result.research;
  const maxSess = Math.max(...r.volBySession.map((s) => s.avgRangeAtr), 0.01);
  const maxWd = Math.max(...r.volByWeekday.map((s) => s.avgRangeAtr), 0.01);
  return (
    <div className="grid grid-cols-1 gap-2 p-2 md:grid-cols-2 xl:grid-cols-3">
      <Section title="Підсумок конвеєра">
        <div className="num grid grid-cols-2 gap-x-4 gap-y-0.5">
          <span className="text-mute">Барів</span><span>{r.bars}</span>
          <span className="text-mute">Кандидатів протестовано</span><span>{result.candidatesTested}</span>
          <span className="text-mute">Пройшли фільтр (IS)</span><span>{result.candidatesPassed}</span>
          <span className="text-mute">Фінальних стратегій</span><span>{result.strategies.length}</span>
          <span className="text-mute">Тривалість</span><span>{(result.durationMs / 1000).toFixed(2)} с</span>
        </div>
      </Section>
      <Section title="Режим ринку">
        <div className="mb-1 flex items-center gap-2">
          <span className="text-mute">Зараз:</span>
          <span className="font-medium" style={{ color: REGIME_COL[r.regimeNow] }}>{REGIME_LABEL[r.regimeNow]}</span>
          <span className="text-mute">· Тренд:</span>
          <span className={r.trendNow > 0 ? 'text-bull' : r.trendNow < 0 ? 'text-bear' : 'text-mute'}>{r.trendNow > 0 ? '▲ бичачий' : r.trendNow < 0 ? '▼ ведмежий' : 'нейтральний'}</span>
        </div>
        {(Object.keys(REGIME_LABEL) as Regime[]).map((k) => (
          <div key={k} className="mb-0.5 grid grid-cols-[130px_1fr_46px] items-center gap-2">
            <span>{REGIME_LABEL[k]}</span><Bar v={r.regimeShare[k]} max={1} color={REGIME_COL[k]} />
            <span className="num text-right">{(r.regimeShare[k] * 100).toFixed(0)}%</span>
          </div>
        ))}
      </Section>
      <Section title="Волатильність по сесіях (діапазон / ATR)">
        {r.volBySession.map((s) => (
          <div key={s.session} className="mb-0.5 grid grid-cols-[130px_1fr_46px] items-center gap-2">
            <span>{s.session === 'OFF' ? 'Поза killzones' : SESSION_LABEL[s.session]}</span><Bar v={s.avgRangeAtr} max={maxSess} />
            <span className="num text-right">{s.avgRangeAtr.toFixed(2)}</span>
          </div>
        ))}
      </Section>
      <Section title="Волатильність по днях тижня">
        {r.volByWeekday.map((s) => (
          <div key={s.weekday} className="mb-0.5 grid grid-cols-[130px_1fr_46px] items-center gap-2">
            <span>{WEEKDAYS[s.weekday]}</span><Bar v={s.avgRangeAtr} max={maxWd} color={C.liq} />
            <span className="num text-right">{s.avgRangeAtr.toFixed(2)}</span>
          </div>
        ))}
      </Section>
      <Section title="Sweep-и ліквідності">
        <table className="w-full"><thead><tr><th className="th">Джерело</th><th className="th text-right">К-сть</th><th className="th text-right">Реакція</th></tr></thead>
          <tbody>{r.sweepStats.map((s) => (
            <tr key={s.source} className="border-t border-line"><td className="td">{s.source}</td><td className="td num text-right">{s.count}</td>
              <td className={`td num text-right ${s.reactionRate >= 0.5 ? 'text-bull' : 'text-mute'}`}>{(s.reactionRate * 100).toFixed(0)}%</td></tr>
          ))}</tbody></table>
      </Section>
      <Section title="Зони (FVG / OB / Breaker)">
        <table className="w-full"><thead><tr><th className="th">Тип</th><th className="th text-right">К-сть</th><th className="th text-right">Торкнулись</th><th className="th text-right">Реакція</th><th className="th text-right">Сер. реакція, ATR</th></tr></thead>
          <tbody>{r.zoneStats.map((s) => (
            <tr key={s.kind} className="border-t border-line"><td className="td">{s.kind}</td><td className="td num text-right">{s.count}</td><td className="td num text-right">{s.touched}</td>
              <td className={`td num text-right ${s.reactionRate >= 0.5 ? 'text-bull' : 'text-mute'}`}>{(s.reactionRate * 100).toFixed(0)}%</td>
              <td className="td num text-right">{s.avgReactionAtr.toFixed(2)}</td></tr>
          ))}</tbody></table>
      </Section>
      <Section title="Новини: діапазон бару навколо події vs база (ATR)">
        <table className="w-full"><thead><tr><th className="th">Impact</th><th className="th text-right">Подій</th><th className="th text-right">Сер. діапазон</th><th className="th text-right">База</th><th className="th text-right">×</th></tr></thead>
          <tbody>{r.newsStats.map((s) => (
            <tr key={s.impact} className="border-t border-line"><td className="td">{s.impact}</td><td className="td num text-right">{s.events}</td>
              <td className="td num text-right">{s.avgRangeAtr.toFixed(2)}</td><td className="td num text-right">{s.baselineAtr.toFixed(2)}</td>
              <td className={`td num text-right ${s.avgRangeAtr > s.baselineAtr * 1.2 ? 'text-warn' : 'text-mute'}`}>{(s.avgRangeAtr / (s.baselineAtr || 1)).toFixed(2)}</td></tr>
          ))}</tbody></table>
      </Section>
      <div className="md:col-span-2 xl:col-span-2">
        <Section title="Нотатки дослідження">
          {r.notes.length ? <ul className="list-disc space-y-0.5 pl-4">{r.notes.map((n, i) => <li key={i}>{n}</li>)}</ul> : <span className="text-mute">Немає</span>}
        </Section>
      </div>
    </div>
  );
}
