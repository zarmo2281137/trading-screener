'use client';
import React from 'react';
import { useStore } from './store';

export default function TradeFilterControl() {
  const { tradeFilter, setTradeFilter } = useStore();
  const btn = (k: typeof tradeFilter.kind, l: string) => (
    <button key={k} onClick={() => setTradeFilter({ ...tradeFilter, kind: k })}
      className={`px-2 py-0.5 text-[11px] ${tradeFilter.kind === k ? 'bg-poi/25 text-ink' : 'text-mute hover:text-ink'}`}>{l}</button>
  );
  return (
    <div className="flex items-center gap-1">
      <span className="text-[10px] uppercase text-mute">Фільтр угод</span>
      <div className="flex overflow-hidden rounded border border-line">
        {btn('all', 'Усі')}{btn('wins', 'Wins')}{btn('losses', 'Losses')}{btn('last', 'Останні N')}
      </div>
      {tradeFilter.kind === 'last' && (
        <input type="number" min={1} className="inp w-14" value={tradeFilter.n}
          onChange={(e) => setTradeFilter({ ...tradeFilter, n: Math.max(1, Math.round(+e.target.value || 1)) })} />
      )}
    </div>
  );
}
