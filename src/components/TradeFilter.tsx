'use client';
import React from 'react';
import { useStore } from './store';

export default function TradeFilterControl() {
  const { tradeFilter, setTradeFilter } = useStore();
  const chip = (k: typeof tradeFilter.kind, l: string) => {
    const on = tradeFilter.kind === k;
    return (
      <button key={k} onClick={() => setTradeFilter({ ...tradeFilter, kind: k })} aria-pressed={on}
        className={`rounded-sm border px-2 py-0.5 text-[11px] font-medium transition-all duration-150 ${on ? 'border-lime bg-lime/15 text-lime shadow-[0_0_10px_rgba(129,140,248,.2)]' : 'border-line text-mute hover:border-lime/50 hover:text-ink'}`}>{l}</button>
    );
  };
  return (
    <div className="flex items-center gap-1">
      <span className="lbl mr-1">Угоди</span>
      {chip('all', 'Усі')}{chip('wins', 'Wins')}{chip('losses', 'Losses')}{chip('last', 'Останні N')}
      {tradeFilter.kind === 'last' && (
        <input type="number" min={1} className="inp w-14" value={tradeFilter.n}
          onChange={(e) => setTradeFilter({ ...tradeFilter, n: Math.max(1, Math.round(+e.target.value || 1)) })} />
      )}
    </div>
  );
}
