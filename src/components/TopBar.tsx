'use client';
import React, { useEffect, useRef, useState } from 'react';
import HistoryModal from './HistoryModal';
import type { Timeframe } from '@/lib/types';
import { INSTRUMENTS, TIMEFRAMES, STYLES_FOR_TF } from '@/lib/instruments';
import { nextHighImpact } from '@/lib/calendar/calendar';
import { BACKTEST_OPTIONS, Layers, effectiveStyles, useStore, StyleFilter, TradeMode } from './store';
import { Popover, Seg } from './ui';
import { IconLayers, IconUpload } from './Icons';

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
    <div className="flex items-center gap-2 border border-magenta/40 bg-magenta/5 px-2.5 py-1" title="До наступної High-Impact новини для валют інструмента">
      <span className="pulse-dot inline-block h-2 w-2 rounded-full bg-magenta" />
      <span className="lbl !text-magenta/80">Новина</span>
      <span ref={ref} className="num max-w-[240px] truncate text-[11px]">—</span>
    </div>
  );
}

export default function TopBar({ onMenu }: { onMenu?: () => void }) {
  const st = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const isCsv = !INSTRUMENTS.some((i) => i.symbol === st.symbol);
  const allowed = effectiveStyles(st.tf, st.styleFilter);

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const text = await f.text();
    const w = st.importCsv(f.name, text);
    st.setNotice(w.length ? `CSV: ${w.join('; ')}` : `CSV «${f.name}» імпортовано`);
    if (fileRef.current) fileRef.current.value = '';
  };

  const L = (t: string) => <span className="lbl">{t}</span>;

  return (
    <header className="shrink-0 border-b border-edge bg-panel/80 px-2 py-2 backdrop-blur sm:px-3">
      <div className="flex items-center gap-x-4 gap-y-2 max-md:flex-col max-md:items-stretch md:flex-wrap">
        <div className="flex items-center gap-2">
          <button className="btn !px-2 md:hidden" onClick={onMenu} aria-label="Меню">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
          <span className="text-[18px] font-semibold leading-none tracking-tight">{st.symbol}</span>
          <span className="max-w-[160px] truncate text-[12px] text-mute">{st.data?.profile.name ?? ''}</span>
        </div>
        <div className="scroll-x flex items-center gap-x-4 max-md:-mx-2 max-md:px-2">
        <div className="flex shrink-0 items-center gap-1.5">{L('ТФ')}
          <Seg<Timeframe> label="Таймфрейм" value={st.tf} onChange={(t) => st.setTf(t)}
            options={(isCsv ? [st.tf] : TIMEFRAMES).map((t) => ({ v: t, l: t }))} />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">{L('Стиль')}
          <Seg<StyleFilter> label="Стиль" value={st.styleFilter} onChange={st.setStyleFilter}
            options={[{ v: 'ALL', l: 'Усі' }, { v: 'Intraday', l: 'Intraday' }, { v: 'Swing', l: 'Swing' }]} />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">{L('Період бектесту')}
          <Seg<number | null> label="Період бектесту" value={st.settings.backtestMonths} onChange={(v) => st.setSettings({ backtestMonths: v })} options={BACKTEST_OPTIONS} />
        </div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Popover label={<><IconLayers className="h-3.5 w-3.5" />Шари SMC/ICT</>} width={310}>
          <div className="space-y-1.5">
            {LAYER_DEFS.map((l) => (
              <label key={l.key} className="flex cursor-pointer items-center gap-2 text-[11px] hover:text-lime">
                <input type="checkbox" checked={st.layers[l.key]} onChange={(e) => st.setLayers({ ...st.layers, [l.key]: e.target.checked })} />
                {l.label}
              </label>
            ))}
          </div>
        </Popover>
        <label className="flex items-center gap-1.5">{L('Угоди')}
          <select className="inp" value={st.tradeMode} onChange={(e) => st.setTradeMode(e.target.value as TradeMode)} aria-label="Режим угод">
            <option value="off">Вимк</option>
            <option value="selected">Обрана стратегія</option>
            <option value="top3">Порівняння топ-3</option>
          </select>
        </label>
        <Popover label="Налаштування конвеєра" width={290}>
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
            <div className="text-[10px] text-mute">Допустимі на {st.tf}: {STYLES_FOR_TF[st.tf].join(', ')}. Фільтр новин і ризик — у розділах «Економічний календар» та «Ризик та експорт».</div>
          </div>
        </Popover>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <Countdown />
          <input ref={fileRef} type="file" accept=".csv,text/csv,.txt" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          <button className="btn" onClick={() => setHistoryOpen(true)} title="Роки 5M/15M з Dukascopy / TradingView / MT5 для фільтра «понад рік»"><IconUpload className="h-3.5 w-3.5" />Історія 5M/15M</button>
          <button className="btn" onClick={() => fileRef.current?.click()} title="Окремий набір даних як новий символ"><IconUpload className="h-3.5 w-3.5" />Імпорт CSV</button>
        </div>
      </div>
      {historyOpen && <HistoryModal onClose={() => setHistoryOpen(false)} />}
    </header>
  );
}
