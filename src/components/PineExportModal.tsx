'use client';
import React, { useMemo, useState } from 'react';
import type { Drawing } from '@/lib/drawings';
import { buildPineScript } from '@/lib/engine/pineExport';
import { downloadText } from '@/lib/engine/export';
import { useStore } from './store';

/** Вікно «Експорт у TradingView»: генерує Pine Script v6 з усього, що на графіку. */
export default function PineExportModal({ drawings, onClose }: { drawings: Drawing[]; onClose: () => void }) {
  const { data, det, selected, layers } = useStore();
  const [copied, setCopied] = useState(false);
  const code = useMemo(
    () =>
      data
        ? buildPineScript({
            symbol: data.symbol, tf: data.tf, bars: data.bars, det, strategy: selected, drawings, digits: data.profile.digits,
            include: { fvg: layers.fvg, ob: layers.ob, breaker: layers.breaker, structure: layers.structure, liquidity: layers.liquidity || layers.pdpw || layers.sessions },
          })
        : '',
    [data, det, selected, drawings, layers],
  );
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  if (!data) return null;
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-bg/80 p-4" onClick={onClose}>
      <div className="card flex max-h-full w-[720px] max-w-full flex-col gap-2 p-3 shadow-2xl shadow-black" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-bold">Експорт у TradingView</span>
          <span className="num text-lime">{data.symbol} {data.tf}</span>
          <button className="btn ml-auto" onClick={onClose} aria-label="Закрити">✕</button>
        </div>
        <ol className="list-decimal space-y-0.5 pl-4 text-[11px] text-mute">
          <li>Скопіюйте код нижче.</li>
          <li>У TradingView відкрийте <b className="text-ink">{data.symbol}</b> на ТФ <b className="text-ink">{data.tf}</b> → вкладка «Pine Editor» → вставте → «Додати на графік».</li>
          <li>Зони, структура, ліквідність, угоди {selected ? `стратегії «${selected.name}»` : '(оберіть стратегію в рейтингу)'} та ваші побудови ({drawings.length}) з’являться на тих самих свічках. Кожен шар вмикається в налаштуваннях індикатора.</li>
        </ol>
        <div className="text-[10px] text-mute">
          Знімок на момент експорту: нові свічки в TradingView не перераховуються сайтом. Якщо дані брокера в TradingView відрізняються від Yahoo, рівні можуть зміститися на кілька пунктів.
        </div>
        <textarea readOnly className="inp num h-[320px] w-full resize-none whitespace-pre font-mono text-[10px]" value={code} onFocus={(e) => e.currentTarget.select()} />
        <div className="flex items-center gap-2">
          <button className="btn btn-primary" onClick={copy}>{copied ? 'Скопійовано ✓' : 'Копіювати код'}</button>
          <button className="btn" onClick={() => downloadText(`fxsmc_${data.symbol}_${data.tf}.pine`, code)}>⬇ Файл .pine</button>
          <span className="num ml-auto text-[10px] text-mute">{code.split('\n').length} рядків</span>
        </div>
      </div>
    </div>
  );
}
