'use client';
import React, { useEffect, useRef, useState } from 'react';
import HistoryModal from './HistoryModal';
import { History, SlidersHorizontal } from 'lucide-react';
import { Select } from './ui/select';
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
    <div className="hidden h-8 items-center gap-2 border border-ink/25 bg-panel px-2.5 xl:flex" title="До наступної High-Impact новини для валют інструмента">
      <span className="pulse-dot inline-block h-2 w-2 bg-bear" />
      <span className="lbl">Новина</span>
      <span ref={ref} className="num max-w-[240px] truncate text-[11px]">—</span>
    </div>
  );
}

export default function TopBar() {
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
  const last = (() => {
    const b = st.data?.bars;
    if (!b || b.length < 2) return null;
    const a = b[b.length - 1];
    const dayAgo = b[Math.max(0, b.length - 1 - Math.round(86_400_000 / Math.max(1, b[1].time - b[0].time)))];
    return { price: a.close.toFixed(st.data!.profile.digits), chg: (a.close / dayAgo.close - 1) * 100 };
  })();

  return (
    <header className="shrink-0 border-b border-ink bg-bg px-2 pb-2 pt-3 sm:px-3">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div className="min-w-0">
          <div className="lbl">{st.data?.profile.name ?? 'Інструмент'}{st.data ? ` · ${st.tf} · ${st.data.bars.length.toLocaleString('uk-UA')} барів` : ''}</div>
          <div className="mt-0.5 flex items-baseline gap-3">
            <h1 className="serif text-[30px] font-bold leading-none tracking-tight">{st.symbol}</h1>
            {last && <span className="num text-[20px] font-medium leading-none">{last.price}</span>}
            {last && <span className={`num text-[13px] font-semibold leading-none ${last.chg >= 0 ? 'text-bull' : 'text-bear'}`}>{last.chg >= 0 ? '▲ +' : '▼ '}{last.chg.toFixed(2)}%</span>}
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Countdown />
          <input ref={fileRef} type="file" accept=".csv,text/csv,.txt" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
          <button className="btn" onClick={() => setHistoryOpen(true)} title="Роки 5M/15M з Dukascopy / TradingView / MT5 для фільтра «понад рік»"><History className="size-3.5" />Історія 5M/15M</button>
          <button className="btn" onClick={() => fileRef.current?.click()} title="Окремий набір даних як новий символ"><IconUpload className="size-3.5" />CSV</button>
        </div>
      </div>
      <div className="scroll-x mt-3 flex items-center gap-x-5 gap-y-2 md:flex-wrap [&>*]:shrink-0">
        <div className="flex items-center gap-2">{L('ТФ')}
          <Seg<Timeframe> label="Таймфрейм" value={st.tf} onChange={(t) => st.setTf(t)}
            options={(isCsv ? [st.tf] : TIMEFRAMES).map((t) => ({ v: t, l: t }))} />
        </div>
        <div className="flex items-center gap-2">{L('Стиль')}
          <Seg<StyleFilter> label="Стиль" value={st.styleFilter} onChange={st.setStyleFilter}
            options={[{ v: 'ALL', l: 'Усі' }, { v: 'Intraday', l: 'Intraday' }, { v: 'Swing', l: 'Swing' }]} />
        </div>
        <div className="flex items-center gap-2">{L('Період')}
          <Seg<number | null> label="Період бектесту" value={st.settings.backtestMonths} onChange={(v) => st.setSettings({ backtestMonths: v })} options={BACKTEST_OPTIONS} />
        </div>
        <span className="hidden h-6 w-px bg-line md:block" aria-hidden />
        <Popover label={<><IconLayers className="size-3.5" />Шари</>} width={310}>
          <div className="space-y-1.5">
            {LAYER_DEFS.map((l) => (
              <label key={l.key} className="flex cursor-pointer items-center gap-2 text-[12px] hover:text-lime">
                <input type="checkbox" checked={st.layers[l.key]} onChange={(e) => st.setLayers({ ...st.layers, [l.key]: e.target.checked })} />
                {l.label}
              </label>
            ))}
          </div>
        </Popover>
        <div className="flex items-center gap-2">{L('Угоди')}
          <Select<TradeMode> label="Режим угод" value={st.tradeMode} onChange={st.setTradeMode}
            options={[{ v: 'off', l: 'Вимк' }, { v: 'selected', l: 'Обрана стратегія' }, { v: 'top3', l: 'Порівняння топ-3' }]} />
        </div>
        <Popover label={<><SlidersHorizontal className="size-3.5" />Конвеєр</>} width={290} align="right">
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
      </div>
      <HistoryModal open={historyOpen} onClose={() => setHistoryOpen(false)} />
    </header>
  );
}
