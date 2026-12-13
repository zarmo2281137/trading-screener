'use client';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { fmtDateTime, fmtDuration } from '@/lib/time';
import { filterTrades, useStore } from './store';
import TradeFilterControl from './TradeFilter';
import { Empty, fmtRn, signClass } from './ui';

const ROW_H = 24;
const COLS = '40px 56px 140px 140px 84px 84px 84px 150px 66px 62px 92px 52px';
const REASON_SHORT: Record<string, string> = { TP: 'TP', SL: 'SL', BE: 'BE', PARTIAL: 'PRT', TIME: 'TIME', NEWS: 'NEWS', TRAIL: 'TRL', EOD: 'EOD', SIGNAL: 'SIG' };

export default function TradeLogTab() {
  const { selected, tradeFilter, selectedTradeId, selectTrade, data } = useStore();
  const trades = useMemo(() => (selected ? filterTrades(selected.trades, tradeFilter) : []), [selected, tradeFilter]);
  const boxRef = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const [vh, setVh] = useState(300);
  const dg = data?.profile.digits ?? 5;

  useEffect(() => {
    const el = boxRef.current; if (!el) return;
    const ro = new ResizeObserver(() => setVh(el.clientHeight));
    ro.observe(el); setVh(el.clientHeight);
    return () => ro.disconnect();
  }, []);

  // синхронізація: вибір угоди на графіку → прокрутка рядка
  useEffect(() => {
    const el = boxRef.current;
    if (!el || selectedTradeId === null) return;
    const i = trades.findIndex((t) => t.id === selectedTradeId);
    if (i < 0) return;
    const y = i * ROW_H;
    if (y < el.scrollTop || y > el.scrollTop + el.clientHeight - ROW_H * 2) el.scrollTop = Math.max(0, y - el.clientHeight / 2);
  }, [selectedTradeId, trades]);

  if (!selected) return <Empty>Немає вибраної стратегії — запустіть цикл і виберіть стратегію в рейтингу.</Empty>;
  const start = Math.max(0, Math.floor(top / ROW_H) - 5);
  const end = Math.min(trades.length, Math.ceil((top + vh) / ROW_H) + 5);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-line px-2 py-1">
        <span className="max-w-[420px] truncate font-medium" title={selected.name}>#{selected.rank} {selected.name}</span>
        <TradeFilterControl />
        <span className="text-mute">Показано <span className="num text-ink">{trades.length}</span> з <span className="num text-ink">{selected.trades.length}</span></span>
        <span className="ml-auto text-[10px] text-mute">Клік по рядку — фокус на графіку</span>
      </div>
      <div className="num grid bg-panel2 px-1 text-[11px] text-mute" style={{ gridTemplateColumns: COLS, minWidth: 1100 }}>
        {['#', 'Напр.', 'Вхід (UTC)', 'Вихід (UTC)', 'Entry', 'SL', 'TP', 'Виходи', 'Net R', 'Cost R', 'Тривалість', 'Вибірка'].map((h) => <div key={h} className="px-1 py-1 font-sans">{h}</div>)}
      </div>
      <div ref={boxRef} className="min-h-0 flex-1 overflow-auto" onScroll={(e) => setTop((e.target as HTMLDivElement).scrollTop)}>
        <div style={{ height: trades.length * ROW_H, position: 'relative', minWidth: 1100 }}>
          <div style={{ position: 'absolute', top: start * ROW_H, left: 0, right: 0 }}>
            {trades.slice(start, end).map((t) => (
              <div key={t.id} onClick={() => selectTrade(t.id, true)}
                className={`num grid cursor-pointer items-center border-t border-line px-1 hover:bg-panel2 ${t.id === selectedTradeId ? 'bg-magenta/10 shadow-[inset_3px_0_0_rgb(var(--c-magenta))]' : ''}`}
                style={{ gridTemplateColumns: COLS, height: ROW_H }}>
                <div className="px-1 text-mute">{t.id}</div>
                <div className={`px-1 ${t.dir === 1 ? 'text-bull' : 'text-bear'}`}>{t.dir === 1 ? '▲ L' : '▼ S'}</div>
                <div className="px-1">{fmtDateTime(t.entryTime)}</div>
                <div className="px-1">{fmtDateTime(t.exitTime)}</div>
                <div className="px-1">{t.entry.toFixed(dg)}</div>
                <div className="px-1 text-bear">{t.sl.toFixed(dg)}</div>
                <div className="px-1 text-bull">{t.noTarget ? 'сигнал' : t.tp.toFixed(dg)}</div>
                <div className="truncate px-1" title={t.exits.map((e) => `${e.reason} ${Math.round(e.pct * 100)}% @${e.price.toFixed(dg)}`).join(' | ')}>
                  {t.exits.map((e) => `${REASON_SHORT[e.reason] ?? e.reason}${Math.round(e.pct * 100)}`).join(' · ')}
                </div>
                <div className={`px-1 font-medium ${signClass(Math.abs(t.r) < 0.1 ? 0 : t.r)}`}>{fmtRn(t.r)}</div>
                <div className="px-1 text-warn">{t.costR.toFixed(2)}</div>
                <div className="px-1">{fmtDuration(t.holdMs)}</div>
                <div className={`px-1 ${t.sample === 'OOS' ? 'text-magenta' : 'text-mute'}`}>{t.sample}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
