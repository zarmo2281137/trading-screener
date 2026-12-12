'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Impact } from '@/lib/types';
import { fmtDateTime } from '@/lib/time';
import { useStore } from './store';
import { ImpactChip, IMPACT_COLOR } from './ui';
import { barIndexAtOrBefore } from './overlay';

const CURS = ['USD', 'EUR', 'GBP', 'JPY'];
const IMPACTS: Impact[] = ['High', 'Medium', 'Low'];
type Period = 'today' | 'week' | '2w' | 'all';
const PERIOD_LABEL: Record<Period, string> = { today: 'Сьогодні', week: 'Тиждень', '2w': 'Наступні 2 тижні', all: 'Усі у даних' };
const DAY = 86_400_000;

function fmtCountdown(ms: number): string {
  let m = Math.floor(ms / 60_000);
  const d = Math.floor(m / 1440); m -= d * 1440;
  const h = Math.floor(m / 60); m -= h * 60;
  return `${d ? d + 'д ' : ''}${h}год ${m}хв`;
}

export default function CalendarTab() {
  const { data, settings, setSettings, focusRange, calendar, importCalendar } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const onFile = (f: File | undefined) => { if (f) f.text().then((t) => setMsg(importCalendar(t))); };
  const [curs, setCurs] = useState<string[]>(CURS);
  const [imps, setImps] = useState<Impact[]>(['High', 'Medium', 'Low']);
  const [period, setPeriod] = useState<Period>('week');
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 15_000); return () => clearInterval(id); }, []);

  const rows = useMemo(() => {
    if (!data) return [];
    const day0 = Math.floor(now / DAY) * DAY;
    const [a, b] = period === 'today' ? [day0, day0 + DAY] : period === 'week' ? [day0, day0 + 7 * DAY] : period === '2w' ? [day0, day0 + 14 * DAY] : [-Infinity, Infinity];
    const out = data.news.filter((e) => curs.includes(e.currency) && imps.includes(e.impact) && e.time >= a && e.time < b);
    return out.length > 500 ? out.slice(-500) : out;
  }, [data, curs, imps, period, now]);

  const toggle = <T,>(arr: T[], v: T, set: (a: T[]) => void) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  const goTo = (time: number) => {
    if (!data) return;
    const i = barIndexAtOrBefore(data.bars, time);
    const n = data.bars.length;
    if (i < 0) focusRange(0, 120);
    else if (time > data.bars[n - 1].time) focusRange(n - 120, n + 30);
    else focusRange(i - 60, i + 60);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-2 py-1">
        <div className="flex items-center gap-1">
          <span className="text-[10px] uppercase text-mute">Валюта</span>
          {CURS.map((c) => (
            <button key={c} onClick={() => toggle(curs, c, setCurs)} className={`rounded-sm border px-1.5 py-0.5 text-[11px] ${curs.includes(c) ? 'border-lime/70 bg-lime/20' : 'border-line text-mute'}`}>{c}</button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <span className="text-[10px] uppercase text-mute">Impact</span>
          {IMPACTS.map((i) => (
            <button key={i} onClick={() => toggle(imps, i, setImps)} className="rounded-sm border px-1.5 py-0.5 text-[11px]"
              style={imps.includes(i) ? { borderColor: IMPACT_COLOR[i], color: IMPACT_COLOR[i], background: IMPACT_COLOR[i] + '22' } : { borderColor: '#24242E', color: '#8A8A99' }}>
              {i === 'High' ? 'High / червоні' : i === 'Medium' ? 'Medium / помаранчеві' : 'Low / жовті'}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1"><span className="text-[10px] uppercase text-mute">Період</span>
          <select className="inp" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
            {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => <option key={p} value={p}>{PERIOD_LABEL[p]}</option>)}
          </select>
        </label>
        <div className="flex items-center gap-2">
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
          <button className="rounded-sm border border-lime/70 px-2 py-0.5 text-[11px] hover:bg-lime/20" onClick={() => fileRef.current?.click()}>Імпорт календаря (JSON)</button>
          {msg && <span className="text-[10px] text-mute">{msg}</span>}
        </div>
        <div className="flex items-center gap-2 rounded-sm border border-line bg-panel2 px-2 py-0.5">
          <span className="text-[10px] uppercase text-mute">Новини у бектесті</span>
          <label className="flex items-center gap-1"><input type="radio" name="newsMode" checked={settings.newsMode === 'IGNORE'} onChange={() => setSettings({ newsMode: 'IGNORE' })} />Ігнорувати</label>
          <label className="flex items-center gap-1"><input type="radio" name="newsMode" checked={settings.newsMode === 'BLOCK'} onChange={() => setSettings({ newsMode: 'BLOCK' })} />
            Не відкривати/не тримати за
            <input type="number" min={1} max={240} className="inp w-14" value={settings.newsWindowMin} onChange={(e) => setSettings({ newsWindowMin: Math.max(1, Math.round(+e.target.value || 30)) })} />
            хв до/після High-Impact</label>
          <span className="text-[10px] text-mute">діє при наступному запуску</span>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse">
          <thead><tr>
            <th className="th">Час (UTC)</th><th className="th">Валюта</th><th className="th">Impact</th><th className="th">Подія</th>
            <th className="th text-right">Actual</th><th className="th text-right">Forecast</th><th className="th text-right">Previous</th><th className="th text-right">До події</th>
          </tr></thead>
          <tbody>
            {calendar.length === 0 && (
              <tr><td colSpan={8} className="p-6 text-center text-mute">
                Календар порожній: безкоштовного джерела історичного календаря тут немає, а вигаданих подій застосунок не показує.<br />
                Імпортуйте власний JSON — масив об'єктів <code className="num">{'{ "time": "2026-12-05T13:30:00Z", "currency": "USD", "title": "Non-Farm Payrolls", "impact": "High", "actual": 227, "forecast": 200, "previous": 150, "unit": "K" }'}</code>.<br />
                У бектесті використовуються лише час і важливість події.
              </td></tr>
            )}
            {calendar.length > 0 && rows.length === 0 && <tr><td colSpan={8} className="p-4 text-center text-mute">Немає подій за обраними фільтрами.</td></tr>}
            {rows.map((e) => {
              const future = e.time > now;
              const cmp = e.actual !== null && e.forecast !== null ? Math.sign(e.actual - e.forecast) : 0;
              return (
                <tr key={e.id} onClick={() => goTo(e.time)} className={`cursor-pointer border-t border-line hover:bg-panel2 ${future ? '' : 'text-ink/90'}`}>
                  <td className="td num">{fmtDateTime(e.time)}</td>
                  <td className="td num">{e.currency}</td>
                  <td className="td"><ImpactChip impact={e.impact} /></td>
                  <td className="td">{e.title}</td>
                  <td className={`td num text-right ${cmp > 0 ? 'text-bull' : cmp < 0 ? 'text-bear' : ''}`}>{e.actual ?? '—'}</td>
                  <td className="td num text-right">{e.forecast ?? '—'}</td>
                  <td className="td num text-right text-mute">{e.previous ?? '—'} <span className="text-[10px]">{e.unit}</span></td>
                  <td className="td num text-right text-warn">{future ? fmtCountdown(e.time - now) : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
