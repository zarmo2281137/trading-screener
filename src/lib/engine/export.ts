import type { StrategyResult, Trade } from '../types';
import { fmtDateTime } from '../time';

/** Експорт конфігурацій знайдених стратегій (без масиву угод) у JSON */
export function strategiesToJson(list: StrategyResult[]): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      generator: 'fx-smc-lab',
      strategies: list.map((s) => ({
        rank: s.rank, id: s.id, name: s.name, symbol: s.symbol, timeframe: s.timeframe, style: s.params.style,
        params: s.params, baseParams: s.baseParams,
        metrics: stripEquity(s.metrics), isMetrics: stripEquity(s.isMetrics), oosMetrics: stripEquity(s.oosMetrics),
        compositeScore: s.compositeScore, oosConsistency: s.oosConsistency, smallSamplePenalty: s.smallSamplePenalty,
        modulationLog: s.modulationLog,
      })),
    },
    (_k, v) => (v === Infinity ? 'Infinity' : v),
    2,
  );
}

function stripEquity<T extends { equity: unknown }>(m: T): Omit<T, 'equity'> {
  const { equity: _e, ...rest } = m;
  return rest;
}

const csvCell = (v: unknown) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Журнал угод у CSV */
export function tradesToCsv(trades: Trade[], symbol: string, strategyName: string, digits = 5): string {
  const head = ['id', 'symbol', 'strategy', 'sample', 'direction', 'signal_time', 'entry_time', 'exit_time', 'entry', 'sl', 'tp', 'partial', 'exits', 'gross_R', 'cost_R', 'swap_R', 'net_R', 'nights', 'hold_bars', 'hold_hours', 'trigger', 'zone'];
  const rows = trades.map((t) => [
    t.id, symbol, strategyName, t.sample, t.dir === 1 ? 'LONG' : 'SHORT', fmtDateTime(t.signalTime), fmtDateTime(t.entryTime), fmtDateTime(t.exitTime),
    t.entry.toFixed(digits), t.sl.toFixed(digits), t.noTarget ? 'SIGNAL' : t.tp.toFixed(digits), t.partialPrice?.toFixed(digits) ?? '',
    t.exits.map((e) => `${e.reason}@${e.price.toFixed(digits)}x${Math.round(e.pct * 100)}%`).join('|'),
    t.grossR.toFixed(3), t.costR.toFixed(3), t.swapR.toFixed(3), t.r.toFixed(3), t.nights, t.holdBars, (t.holdMs / 3_600_000).toFixed(2),
    t.trigger.type, t.trigger.zoneKind,
  ].map(csvCell).join(','));
  return [head.join(','), ...rows].join('\n');
}

export function downloadText(filename: string, text: string, mime = 'text/plain'): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
