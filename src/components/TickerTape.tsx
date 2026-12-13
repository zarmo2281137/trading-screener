'use client';
import React from 'react';
import { INSTRUMENTS } from '@/lib/instruments';
import { useStore } from './store';
import { Quote, useQuotes } from './Sidebar';
import { fmtPct } from './ui';

/** Стрічка котирувань під шапкою: усі інструменти, клік — відкрити на графіку */
export default function TickerTape() {
  const st = useStore();
  const quotes = useQuotes();
  const quoteOf = (sym: string): Quote | null => {
    if (st.data && st.data.symbol === sym && st.data.bars.length > 1) {
      const bars = st.data.bars, a = bars[bars.length - 1];
      const dayAgo = bars[Math.max(0, bars.length - 1 - Math.round(86_400_000 / Math.max(1, bars[1].time - bars[0].time)))];
      return { price: a.close, chg: (a.close / dayAgo.close - 1) * 100, digits: st.data.profile.digits };
    }
    return quotes[sym] ?? null;
  };
  return (
    <div className="scroll-x flex shrink-0 border-b border-ink bg-panel" role="toolbar" aria-label="Інструменти">
      {st.symbols.map((sym) => {
        const on = st.symbol === sym, q = quoteOf(sym);
        const isCsv = !INSTRUMENTS.some((i) => i.symbol === sym);
        return (
          <button key={sym} onClick={() => st.setSymbol(sym)} aria-pressed={on}
            className={`relative flex shrink-0 items-baseline gap-2 border-r border-line px-3.5 py-2 text-left transition-colors ${on ? 'bg-ink text-panel' : 'hover:bg-panel2'}`}>
            <span className="text-[12px] font-semibold tracking-wide">{sym}{isCsv && <span className="ml-1 text-[9px] font-normal opacity-70">CSV</span>}</span>
            {q ? (
              <>
                <span className="num text-[12px]">{q.price.toFixed(q.digits)}</span>
                <span className={`num text-[11px] font-medium ${on ? '' : q.chg >= 0 ? 'text-bull' : 'text-bear'}`}>{q.chg >= 0 ? '▲' : '▼'} {fmtPct(Math.abs(q.chg), 2)}</span>
              </>
            ) : <span className="num text-[11px] opacity-50">—</span>}
            {on && <span className="absolute inset-x-0 bottom-0 h-[3px] bg-lime" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}
