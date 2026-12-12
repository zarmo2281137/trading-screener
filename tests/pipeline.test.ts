import { describe, expect, it } from 'vitest';
import { getDataset } from '@/lib/data/dataset';
import { runPipeline } from '@/lib/engine/discovery';
import { getInstrument, MIN_TRADES } from '@/lib/instruments';
import type { Timeframe } from '@/lib/types';

describe('pipeline: Research → Discovery → Modulation → Ranking', () => {
  for (const [s, tf] of [['EURUSD', '15M'], ['XAUUSD', '1H'], ['NQ100', '4H'], ['GBPUSD', '5M'], ['ES500', '1D']] as [string, Timeframe][]) {
    it(`${s} ${tf}`, () => {
      const { bars, news } = getDataset(s, tf, Date.UTC(2026, 10, 20, 12));
      const r = runPipeline({ bars, profile: getInstrument(s), news, settings: { symbol: s, timeframe: tf, styles: ['Intraday', 'Swing'], isSplit: 0.7, newsMode: 'BLOCK', newsWindowMin: 30, riskPct: 1, maxCandidates: 10, swingN: 2 } });
      console.log(`${s} ${tf} bars=${bars.length}: tested ${r.candidatesTested} passed ${r.candidatesPassed} final ${r.strategies.length} in ${r.durationMs}ms`);
      for (const st of r.strategies.slice(0, 3)) console.log(`   #${st.rank} ${st.params.style} ${st.name} | n=${st.metrics.trades} E=${st.metrics.expectancyR.toFixed(3)} PF=${st.metrics.profitFactor.toFixed(2)} DD=${st.metrics.maxDrawdownPct.toFixed(1)} OOS E=${st.oosMetrics.expectancyR.toFixed(3)} n=${st.oosMetrics.trades} score=${st.compositeScore}`);
      expect(r.research.bars).toBe(bars.length);
      r.strategies.forEach((st, i) => {
        expect(st.rank).toBe(i + 1);
        if (i > 0) expect(st.compositeScore).toBeLessThanOrEqual(r.strategies[i - 1].compositeScore);
        expect(st.metrics.trades).toBeGreaterThanOrEqual(MIN_TRADES[st.params.style]);
        expect(st.isMetrics.trades + st.oosMetrics.trades).toBe(st.metrics.trades);
        expect(st.metrics.expectancyR).toBeCloseTo(st.trades.reduce((a, t) => a + t.r, 0) / st.trades.length, 9);
      });
      const ids = new Set(r.strategies.map((x) => x.id));
      expect(ids.size).toBe(r.strategies.length);
    });
  }
});
