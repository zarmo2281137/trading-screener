import type { Bar, Timeframe } from '../types';
import { HTF_OF, TF_MS } from '../instruments';
import { resample } from '../data/resample';
import { detectSMC } from './smcDetector';

/**
 * HTF Bias для кожного LTF-бару t: тренд структури старшого ТФ
 * станом на ОСТАННІЙ ЗАКРИТИЙ HTF-бар (closedHtfAt[t]). Незакритий HTF-бар не використовується.
 */
export function computeHtfBias(bars: Bar[], tf: Timeframe, swingN = 2): { bias: Int8Array; htf: Timeframe } {
  const htf = HTF_OF[tf];
  const bias = new Int8Array(bars.length);
  if (htf === tf) return { bias, htf };
  const rs = resample(bars, htf, TF_MS[tf]);
  const det = detectSMC(rs.bars, { swingN });
  for (let t = 0; t < bars.length; t++) {
    const k = rs.closedHtfAt[t];
    bias[t] = k >= 0 ? det.trend[k] : 0;
  }
  return { bias, htf };
}
