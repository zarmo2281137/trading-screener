import type { Bar, Dir, StrategyResult, Trade } from '../types';

/**
 * Контроль сукупного ризику та корельованої експозиції.
 *  - Кореляції Пірсона лог-доходностей (вирівнювання за часом бару).
 *  - Ризик портфеля: σ_p = sqrt(wᵀ·Ρ·w), де w_i = dir_i · risk%_i (ризик до SL як "волатильність" позиції).
 *    Для повністю корельованих однонаправлених позицій σ_p = Σ risk%, для некорельованих — sqrt(Σ risk%²).
 *  - Кластери: інструменти з |ρ| ≥ threshold; ліміт ризику на кластер.
 */
export function logReturnsByTime(bars: Bar[]): Map<number, number> {
  const m = new Map<number, number>();
  for (let i = 1; i < bars.length; i++) m.set(bars[i].time, Math.log(bars[i].close / bars[i - 1].close));
  return m;
}

export function pearson(a: number[], b: number[]): number {
  const n = a.length;
  if (n < 3) return 0;
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i] - ma, y = b[i] - mb;
    sab += x * y; saa += x * x; sbb += y * y;
  }
  return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : 0;
}

export function correlationMatrix(series: Record<string, Bar[]>): { symbols: string[]; matrix: number[][] } {
  const symbols = Object.keys(series);
  const rets = symbols.map((s) => logReturnsByTime(series[s]));
  const matrix = symbols.map(() => symbols.map(() => 0));
  for (let i = 0; i < symbols.length; i++) {
    matrix[i][i] = 1;
    for (let j = i + 1; j < symbols.length; j++) {
      const a: number[] = [], b: number[] = [];
      for (const [t, r] of rets[i]) {
        const r2 = rets[j].get(t);
        if (r2 !== undefined) { a.push(r); b.push(r2); }
      }
      matrix[i][j] = matrix[j][i] = pearson(a, b);
    }
  }
  return { symbols, matrix };
}

export interface ExposureInput { symbol: string; dir: Dir; riskPct: number }

export function portfolioRisk(positions: ExposureInput[], corr: { symbols: string[]; matrix: number[][] }): { totalSimple: number; effective: number; diversification: number } {
  const ix = (s: string) => corr.symbols.indexOf(s);
  let v = 0, simple = 0;
  for (const p of positions) simple += Math.abs(p.riskPct);
  for (const p of positions) for (const q of positions) {
    const i = ix(p.symbol), j = ix(q.symbol);
    const rho = p.symbol === q.symbol ? 1 : i >= 0 && j >= 0 ? corr.matrix[i][j] : 0;
    v += p.dir * p.riskPct * q.dir * q.riskPct * rho;
  }
  const eff = Math.sqrt(Math.max(0, v));
  return { totalSimple: simple, effective: eff, diversification: simple > 0 ? 1 - eff / simple : 0 };
}

export function correlationClusters(corr: { symbols: string[]; matrix: number[][] }, threshold = 0.7): string[][] {
  const n = corr.symbols.length;
  const parent = corr.symbols.map((_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (Math.abs(corr.matrix[i][j]) >= threshold) parent[find(i)] = find(j);
  const groups = new Map<number, string[]>();
  corr.symbols.forEach((s, i) => { const r = find(i); groups.set(r, [...(groups.get(r) ?? []), s]); });
  return [...groups.values()].filter((g) => g.length > 1);
}

/**
 * Перевірка лімітів: сукупний ефективний ризик і ризик у межах кластера.
 * Повертає список порушень (порожній = ОК).
 */
export function checkRiskLimits(
  positions: ExposureInput[], corr: { symbols: string[]; matrix: number[][] },
  limits: { maxTotalPct: number; maxClusterPct: number; clusterThreshold: number },
): string[] {
  const out: string[] = [];
  const pr = portfolioRisk(positions, corr);
  if (pr.effective > limits.maxTotalPct) out.push(`Ефективний ризик портфеля ${pr.effective.toFixed(2)}% > ліміту ${limits.maxTotalPct}%`);
  for (const cl of correlationClusters(corr, limits.clusterThreshold)) {
    const inCl = positions.filter((p) => cl.includes(p.symbol));
    if (inCl.length < 2) continue;
    const r = portfolioRisk(inCl, corr).effective;
    if (r > limits.maxClusterPct) out.push(`Кластер ${cl.join('/')}: ${r.toFixed(2)}% > ${limits.maxClusterPct}%`);
  }
  return out;
}

/** Одночасна експозиція стратегій (історично): макс. кількість одночасно відкритих угод */
export function maxConcurrent(trades: Trade[]): number {
  const ev: [number, number][] = [];
  for (const t of trades) { ev.push([t.entryTime, 1]); ev.push([t.exitTime, -1]); }
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let c = 0, m = 0;
  for (const [, d] of ev) { c += d; m = Math.max(m, c); }
  return m;
}

export function strategiesExposure(list: StrategyResult[]): number {
  return maxConcurrent(list.flatMap((s) => s.trades));
}
