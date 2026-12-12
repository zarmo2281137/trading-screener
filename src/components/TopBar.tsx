'use client';
import React, { useEffect, useRef } from 'react';
import type { Timeframe } from '@/lib/types';
import { INSTRUMENTS, TIMEFRAMES, STYLES_FOR_TF } from '@/lib/instruments';
import { nextHighImpact } from '@/lib/calendar/generator';
import { Layers, effectiveStyles, useProgress, useStore, StyleFilter, TradeMode } from './store';
import { Popover } from './ui';

const LAYER_DEFS: { key: keyof Layers; label: string }[] = [
  { key: 'swings', label: 'Swings (свінги)' },
  { key: 'structure', label: 'BOS / CHoCH / MSS' },
  { key: 'fvg', label: 'FVG' },
  { key: 'ob', label: 'Order Blocks' },
  { key: 'breaker', label: 'Breakers' },
  { key: 'ote', label: 'OTE (вибрана угода / остання структура)' },
  { key: 'liquidity', label: 'Ліквідність BSL / SSL (swing, EQH/EQL)' },
  { key: 'pdpw', label: 'PDH / PDL / PWH / PWL' },
  { key: 'sessions', label: 'Сесійні High/Low (Asia/London/NY)' },
  { key: 'killzones', label: 'Killzones (фон)' },
  { key: 'pd', label: 'Premium / Discount останнього діапазону' },
  { key: 'news', label: 'Маркери новин' },
];

const STAGE_LABEL: Record<string, string> = {
  idle: 'Очікування', research: 'Research', discovery: 'Пошук', modulation: 'Модуляція', ranking: 'Ранжування', done: 'Готово', error: 'Помилка',
};

function Countdown() {
  const { data } = useStore();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!data) return;
    const tick = () => {
      const el = ref.current; if (!el) return;
      const now = Date.now();
      const ev = nextHighImpact(data.news, now, data.profile.currencies);
      if (!ev) { el.textContent = 'немає High-Impact у даних'; return; }
      let s = Math.max(0, Math.floor((ev.time - now) / 1000));
      const d = Math.floor(s / 86400); s -= d * 86400;
      const h = Math.floor(s / 3600); s -= h * 3600;
      const m = Math.floor(s / 60); s -= m * 60;
      const p = (n: number) => String(n).padStart(2, '0');
      el.textContent = `${ev.currency} ${ev.title} · ${d ? d + 'д ' : ''}${p(h)}:${p(m)}:${p(s)}`;
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [data]);
  return (
    <div className="flex items-center gap-1.5 rounded border border-line bg-panel2 px-2 py-1" title="До наступної High-Impact новини для валют інструмента">
      <span className="inline-block h-2 w-2 rounded-full bg-bear" />
      <span className="text-[10px] uppercase text-mute">Новина</span>
      <span ref={ref} className="num max-w-[260px] truncate text-[11px]">—</span>
    </div>
  );
}

function StatusPill() {
  const p = useProgress();
  const color = p.stage === 'error' ? 'bg-bear' : p.stage === 'done' ? 'bg-bull' : 'bg-poi';
  return (
    <div className="flex min-w-[220px] max-w-[320px] flex-col gap-0.5 rounded border border-line bg-panel2 px-2 py-0.5" title={p.message}>
      <div className="flex items-center gap-1.5 text-[10px]">
        <span className={`inline-block h-1.5 w-1.5 rounded-full ${color}`} />
        <span className="font-medium uppercase">{STAGE_LABEL[p.stage] ?? p.stage}</span>
        <span className="num text-mute">{Math.round(p.progress * 100)}%</span>
        <span className="truncate text-mute">{p.message}</span>
      </div>
      <div className="h-[3px] w-full overflow-hidden rounded bg-line">
        <div className={`h-full ${color} transition-all`} style={{ width: `${Math.round(p.progress * 100)}%` }} />
      </div>
    </div>
  );
}

export default function TopBar() {
  const st = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const isCsv = !INSTRUMENTS.some((i) => i.symbol === st.symbol);
  const allowed = effectiveStyles(st.tf, st.styleFilter);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const text = await f.text();
    const w = st.importCsv(f.name, text);
    st.setNotice(w.length ? `CSV: ${w.join('; ')}` : `CSV «${f.name}» імпортовано`);
    if (fileRef.current) fileRef.current.value = '';
  };

  const styleBtn = (v: StyleFilter, label: string) => (
    <button key={v} onClick={() => st.setStyleFilter(v)}
      className={`px-2 py-1 text-[11px] ${st.styleFilter === v ? 'bg-poi/25 text-ink' : 'text-mute hover:text-ink'}`}>{label}</button>
  );

  return (
    <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-panel px-2 py-1.5">
      <div className="mr-1 flex items-center gap-2">
        <span className="rounded bg-poi/20 px-1.5 py-0.5 text-[11px] font-semibold tracking-wide text-poi">FX SMC LAB</span>
      </div>
      <label className="flex items-center gap-1 text-[10px] uppercase text-mute">Інструмент
        <select className="inp num" value={st.symbol} onChange={(e) => st.setSymbol(e.target.value)} aria-label="Інструмент">
          {st.symbols.map((s) => <option key={s} value={s}>{s}{!INSTRUMENTS.some((i) => i.symbol === s) ? ' (CSV)' : ''}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-1 text-[10px] uppercase text-mute">ТФ
        <select className="inp num" value={st.tf} disabled={isCsv} onChange={(e) => st.setTf(e.target.value as Timeframe)} aria-label="Таймфрейм">
          {(isCsv ? [st.tf] : TIMEFRAMES).map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      <div className="flex items-center gap-1">
        <span className="text-[10px] uppercase text-mute">Стиль</span>
        <div className="flex overflow-hidden rounded border border-line">
          {styleBtn('ALL', 'Усі')}{styleBtn('Intraday', 'Intraday')}{styleBtn('Swing', 'Swing')}
        </div>
      </div>
      <Popover label="Шари SMC/ICT" width={300}>
        <div className="space-y-1">
          {LAYER_DEFS.map((l) => (
            <label key={l.key} className="flex cursor-pointer items-center gap-2 text-[11px]">
              <input type="checkbox" checked={st.layers[l.key]} onChange={(e) => st.setLayers({ ...st.layers, [l.key]: e.target.checked })} />
              {l.label}
            </label>
          ))}
        </div>
      </Popover>
      <label className="flex items-center gap-1 text-[10px] uppercase text-mute">Угоди
        <select className="inp" value={st.tradeMode} onChange={(e) => st.setTradeMode(e.target.value as TradeMode)} aria-label="Режим угод">
          <option value="off">Вимк</option>
          <option value="selected">Обрана стратегія</option>
          <option value="top3">Порівняння топ-3</option>
        </select>
      </label>
      <Popover label="Налаштування конвеєра" width={280}>
        <div className="space-y-2 text-[11px]">
          <label className="flex items-center justify-between gap-2">Частка IS (навчання)
            <input type="number" step={0.05} min={0.5} max={0.9} className="inp w-20" value={st.settings.isSplit} onChange={(e) => st.setSettings({ isSplit: Math.min(0.9, Math.max(0.5, +e.target.value || 0.7)) })} />
          </label>
          <label className="flex items-center justify-between gap-2">Макс. кандидатів
            <input type="number" min={2} max={40} className="inp w-20" value={st.settings.maxCandidates} onChange={(e) => st.setSettings({ maxCandidates: Math.min(40, Math.max(2, Math.round(+e.target.value || 10))) })} />
          </label>
          <label className="flex items-center justify-between gap-2">Swing N
            <select className="inp w-20" value={st.settings.swingN} onChange={(e) => st.setSettings({ swingN: +e.target.value })}>
              <option value={2}>2</option><option value={3}>3</option>
            </select>
          </label>
          <div className="text-mute">Стилі для запуску: <span className="text-ink">{allowed.length ? allowed.join(', ') : 'немає (змініть ТФ або фільтр)'}</span></div>
          <div className="text-[10px] text-mute">Допустимі на {st.tf}: {STYLES_FOR_TF[st.tf].join(', ')}. Фільтр новин і ризик — у вкладках «Календар» та «Ризик».</div>
        </div>
      </Popover>
      <button className="btn btn-primary" onClick={st.run} disabled={st.running || !st.data || !allowed.length}>
        {st.running ? '⏳ Виконується…' : '▶ Запустити цикл Research → Пошук → Модуляція'}
      </button>
      <StatusPill />
      <Countdown />
      <input ref={fileRef} type="file" accept=".csv,text/csv,.txt" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      <button className="btn" onClick={() => fileRef.current?.click()}>⬆ Імпорт CSV</button>
      <span className="rounded border border-warn/40 px-1.5 py-0.5 text-[10px] text-warn" title="Усі дані — стилізовані синтетичні, не реальний ринок">Синтетичні дані</span>
    </header>
  );
}

