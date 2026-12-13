'use client';
import React from 'react';
import type { InstrumentProfile, StrategyResult, Trade } from '@/lib/types';
import { fmtDateTime, fmtDuration } from '@/lib/time';
import { fmtRn, signClass } from './ui';

const REASON: Record<string, string> = {
  TP: 'Тейк-профіт', SL: 'Стоп-лосс', BE: 'Беззбиток', PARTIAL: 'Часткова фіксація', TIME: 'За часом', NEWS: 'Новини', TRAIL: 'Трейлінг', EOD: 'Кінець дня', SIGNAL: 'Сигнал виходу',
};

function Row({ k, v, cls = '' }: { k: string; v: React.ReactNode; cls?: string }) {
  return (
    <div className="flex justify-between gap-3 py-[1px]">
      <span className="text-mute">{k}</span>
      <span className={`num ${cls}`}>{v}</span>
    </div>
  );
}

export default function TradeCard({ trade: t, strategy, profile, onClose }: { trade: Trade; strategy: StrategyResult | null; profile: InstrumentProfile; onClose: () => void }) {
  const d = profile.digits;
  return (
    <div className="card pointer-events-auto absolute right-[74px] top-2 z-30 max-h-[92%] w-[290px] overflow-auto border-magenta/40 p-2.5 text-[11px] shadow-2xl shadow-black" onClick={(e) => e.stopPropagation()}>
      <div className="mb-1 flex items-center justify-between">
        <div className="font-medium">
          <span className={t.dir === 1 ? 'text-bull' : 'text-bear'}>{t.dir === 1 ? '▲ LONG' : '▼ SHORT'}</span>
          <span className="num ml-2 text-mute">#{t.id}</span>
          <span className={`ml-2 rounded-sm border px-1 text-[9px] ${t.sample === 'OOS' ? 'border-magenta/70 text-magenta' : 'border-line text-mute'}`}>{t.sample}</span>
        </div>
        <button className="text-mute hover:text-ink" onClick={onClose} aria-label="Закрити">✕</button>
      </div>
      {strategy && <div className="mb-1 truncate text-[10px] text-mute">{strategy.name}</div>}
      <Row k="Вхід (час)" v={fmtDateTime(t.entryTime)} />
      <Row k="Вихід (час)" v={fmtDateTime(t.exitTime)} />
      <Row k="Entry" v={t.entry.toFixed(d)} />
      <Row k="SL" v={t.sl.toFixed(d)} cls="text-bear" />
      <Row k="TP" v={t.noTarget ? 'без цілі (вихід за сигналом)' : t.tp.toFixed(d)} cls="text-bull" />
      <Row k="Partial" v={t.partialPrice !== null ? t.partialPrice.toFixed(d) : '—'} cls="text-warn" />
      <div className="my-1 border-t border-line pt-1 lbl">Виходи</div>
      {t.exits.map((e, i) => (
        <div key={i} className="flex justify-between gap-2 py-[1px]">
          <span>{REASON[e.reason] ?? e.reason} <span className="num text-mute">{Math.round(e.pct * 100)}%</span></span>
          <span className="num">{e.price.toFixed(d)} <span className={signClass(e.r)}>{fmtRn(e.r)}R</span></span>
        </div>
      ))}
      <div className="my-1 border-t border-line" />
      <Row k="Gross R" v={fmtRn(t.grossR)} cls={signClass(t.grossR)} />
      <Row k="Витрати (cost R)" v={t.costR.toFixed(3)} cls="text-warn" />
      <Row k="з них своп R" v={t.swapR.toFixed(3)} />
      <Row k="Net R" v={fmtRn(t.r)} cls={`font-medium ${signClass(t.r)}`} />
      <Row k="Ночей (своп)" v={t.nights} />
      <Row k="Тривалість" v={`${fmtDuration(t.holdMs)} · ${t.holdBars} барів`} />
      <div className="my-1 border-t border-line" />
      <Row k={t.trigger.zoneKind === 'MARKET' ? 'Сигнал' : 'Тригер'} v={t.trigger.type} />
      <Row k="Вхід" v={t.trigger.zoneKind === 'MARKET' ? 'ринковий, відкриття наступного бару' : t.trigger.zoneKind} />
      {t.trigger.zoneKind !== 'MARKET' && <Row k="Sweep перед тригером" v={t.trigger.sweepId !== null ? 'так' : 'ні'} />}
      <Row k="Вибірка" v={t.sample === 'IS' ? 'IS (навчання)' : 'OOS (перевірка)'} />
    </div>
  );
}
