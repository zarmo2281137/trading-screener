import type { Bar, DetectorResult, Impact, LiquidityLevel, NewsEvent, Session, StructureEvent, Trade, Zone } from '@/lib/types';
import { fmtDuration } from '@/lib/time';
import type { Layers } from './store';
import { C } from '@/lib/theme';

/** Кольори canvas беруться з поточної теми (src/lib/theme.ts) — об'єкт оновлюється при перемиканні теми */
export const COLORS = C;
/** Порівняння топ-3: сигнальний, друкарський синій, чорнило */
export const TOP3_COLORS = { get 0() { return C.lime; }, get 1() { return C.magenta; }, get 2() { return C.ink; } } as unknown as string[];
const IMPACT_COL = { get High() { return C.bear; }, get Medium() { return C.warn; }, get Low() { return C.low; } } as Record<Impact, string>;
const SESSION_COL = { get ASIA() { return C.magenta; }, get LONDON() { return C.lime; }, get NY_AM() { return C.warn; }, get NY_PM() { return C.bull; } } as Record<Session, string>;
const SESSION_NAME: Record<Session, string> = { ASIA: 'Азія', LONDON: 'Лондон', NY_AM: 'NY AM', NY_PM: 'NY PM' };

export interface TradeSet { trades: Trade[]; color: string | null; label: string; strategyId: string }
export interface NewsPt { ev: NewsEvent; index: number }
export interface OverlayModel {
  bars: Bar[];
  det: DetectorResult | null;
  layers: Layers;
  news: NewsPt[];
  tradeSets: TradeSet[];
  full: boolean;
  selected: { trade: Trade; strategyId: string } | null;
  zoneById: Map<number, Zone>;
  evById: Map<number, StructureEvent>;
  killRuns: { from: number; to: number; session: Session }[];
  digits: number;
  window: BacktestWindow | null;
}
export interface View {
  from: number; to: number; w: number; h: number; plotW: number; plotH: number;
  x: (i: number) => number | null;
  y: (p: number) => number | null;
}

export function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function buildKillRuns(det: DetectorResult | null): OverlayModel['killRuns'] {
  const out: OverlayModel['killRuns'] = [];
  if (!det) return out;
  let cur: Session | null = null, start = 0;
  for (let i = 0; i < det.session.length; i++) {
    const s = det.session[i];
    if (s !== cur) {
      if (cur) out.push({ from: start, to: i - 1, session: cur });
      cur = s; start = i;
    }
  }
  if (cur) out.push({ from: start, to: det.session.length - 1, session: cur });
  return out;
}

export function barIndexAtOrBefore(bars: Bar[], t: number): number {
  let lo = 0, hi = bars.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].time <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}

export function buildNews(bars: Bar[], news: NewsEvent[], currencies: string[]): NewsPt[] {
  if (!bars.length) return [];
  const last = bars[bars.length - 1].time;
  const out: NewsPt[] = [];
  for (const ev of news) {
    if (!currencies.includes(ev.currency) || ev.time < bars[0].time || ev.time > last) continue;
    out.push({ ev, index: barIndexAtOrBefore(bars, ev.time) });
  }
  return out;
}

function font(ctx: CanvasRenderingContext2D, px = 10, weight = '400') {
  ctx.font = `${weight} ${px}px "JetBrains Mono", ui-monospace, monospace`;
}

/** Вікно бектесту: затемнення до startIndex + лінії «Старт бектесту» та «IS | OOS» */
export interface BacktestWindow { startIndex: number; splitIndex: number; endIndex: number }

function drawWindowDim(ctx: CanvasRenderingContext2D, m: OverlayModel, v: View) {
  const w = m.window;
  if (!w || w.startIndex <= 0) return;
  if (w.startIndex < v.from) return;
  const x = v.x(w.startIndex - 0.5);
  if (x === null || x <= 0) return;
  ctx.fillStyle = hexA(C.panel, 0.7);
  ctx.fillRect(0, 0, Math.min(x, v.plotW), v.plotH);
}

function tag(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, col: string, side: 'l' | 'r') {
  font(ctx, 9, '500');
  const tw = ctx.measureText(text).width + 8;
  const x0 = side === 'r' ? x + 3 : x - 3 - tw;
  ctx.fillStyle = hexA(C.panel, 0.92);
  ctx.fillRect(x0, y - 9, tw, 13);
  ctx.strokeStyle = hexA(col, 0.7);
  ctx.strokeRect(x0 + 0.5, y - 8.5, tw - 1, 12);
  ctx.fillStyle = col;
  ctx.fillText(text, x0 + 4, y + 1);
}

function drawWindowLines(ctx: CanvasRenderingContext2D, m: OverlayModel, v: View) {
  const w = m.window;
  if (!w) return;
  const xs = v.x(w.startIndex - 0.5);
  const inView = (i: number) => i >= v.from && i <= v.to;
  if (xs !== null && inView(w.startIndex)) {
    ctx.strokeStyle = COLORS.lime; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(xs, 0); ctx.lineTo(xs, v.plotH); ctx.stroke();
    ctx.lineWidth = 1;
    tag(ctx, 'Старт бектесту', xs, 30, COLORS.lime, 'r');
  }
  const xp = v.x(w.splitIndex - 0.5);
  if (xp !== null && inView(w.splitIndex)) {
    ctx.strokeStyle = COLORS.magenta; ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(xp, 0); ctx.lineTo(xp, v.plotH); ctx.stroke(); ctx.setLineDash([]);
    tag(ctx, 'IS | OOS', xp, xs !== null && Math.abs(xp - xs) < 120 ? 48 : 30, COLORS.magenta, 'r');
  }
}

function drawKillzones(ctx: CanvasRenderingContext2D, m: OverlayModel, v: View) {
  let n = 0;
  for (const r of m.killRuns) {
    if (r.to < v.from || r.from > v.to) continue;
    if (++n > 500) return;
    const x1 = v.x(r.from - 0.5), x2 = v.x(r.to + 0.5);
    if (x1 === null || x2 === null) continue;
    ctx.fillStyle = hexA(SESSION_COL[r.session], 0.06);
    ctx.fillRect(x1, 0, Math.max(1, x2 - x1), v.plotH);
    if (x2 - x1 > 40) {
      font(ctx, 9);
      ctx.fillStyle = hexA(SESSION_COL[r.session], 0.7);
      ctx.fillText(SESSION_NAME[r.session], x1 + 3, 11);
    }
  }
}

function drawPD(ctx: CanvasRenderingContext2D, m: OverlayModel, v: View) {
  const d = m.det;
  if (!d) return;
  const last = m.bars.length - 1;
  const lo = d.rangeLow[last], hi = d.rangeHigh[last];
  if (!(hi > lo)) return;
  const eq = (hi + lo) / 2;
  const yh = v.y(hi), yl = v.y(lo), ye = v.y(eq);
  const x1 = v.x(Math.max(0, last - 150));
  if (yh === null || yl === null || ye === null || x1 === null) return;
  const x2 = v.plotW;
  ctx.fillStyle = hexA(COLORS.bear, 0.07);
  ctx.fillRect(x1, yh, x2 - x1, ye - yh);
  ctx.fillStyle = hexA(COLORS.bull, 0.07);
  ctx.fillRect(x1, ye, x2 - x1, yl - ye);
  ctx.strokeStyle = hexA(COLORS.mute, 0.7);
  ctx.setLineDash([4, 3]);
  ctx.beginPath(); ctx.moveTo(x1, ye); ctx.lineTo(x2, ye); ctx.stroke();
  ctx.setLineDash([]);
  font(ctx, 9);
  ctx.fillStyle = COLORS.mute;
  ctx.fillText('Premium', x1 + 3, yh + 10);
  ctx.fillText('EQ', x1 + 3, ye - 3);
  ctx.fillText('Discount', x1 + 3, yl - 4);
}

const LIQ_GROUP = {
  liquidity: ['SWING', 'EQH', 'EQL'],
  pdpw: ['PDH', 'PDL', 'PWH', 'PWL'],
  sessions: ['ASIA_H', 'ASIA_L', 'LONDON_H', 'LONDON_L', 'NY_H', 'NY_L'],
} as const;

function drawLiquidity(ctx: CanvasRenderingContext2D, m: OverlayModel, v: View, group: keyof typeof LIQ_GROUP) {
  const d = m.det;
  if (!d) return;
  const last = m.bars.length - 1;
  const srcs = LIQ_GROUP[group] as readonly string[];
  const vis: LiquidityLevel[] = [];
  for (const l of d.liquidity) {
    if (!srcs.includes(l.source)) continue;
    const end = l.toIndex ?? last;
    if (l.fromIndex > v.to || end < v.from) continue;
    vis.push(l);
  }
  vis.sort((a, b) => b.fromIndex - a.fromIndex);
  font(ctx, 9);
  for (const l of vis.slice(0, 40)) {
    const end = l.toIndex ?? last;
    const x1 = v.x(Math.max(l.fromIndex, v.from - 1)), x2 = v.x(end), y = v.y(l.price);
    if (x1 === null || x2 === null || y === null) continue;
    const col = l.side === 'BSL' ? COLORS.magenta : COLORS.lime;
    const ended = l.toIndex !== undefined;
    ctx.strokeStyle = hexA(col, ended ? 0.45 : 0.9);
    ctx.setLineDash([5, 3]);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = hexA(col, ended ? 0.55 : 1);
    ctx.fillText(`${l.source.replace('_', ' ')}`, Math.min(x2, v.plotW - 40) - 34 < x1 ? x1 + 2 : Math.min(x2, v.plotW - 6) - 38, y - 3);
    if (l.sweptAt !== undefined && l.sweptAt >= v.from && l.sweptAt <= v.to) {
      const xs = v.x(l.sweptAt);
      if (xs !== null) {
        ctx.strokeStyle = COLORS.warn;
        ctx.beginPath(); ctx.moveTo(xs - 3, y - 3); ctx.lineTo(xs + 3, y + 3); ctx.moveTo(xs + 3, y - 3); ctx.lineTo(xs - 3, y + 3); ctx.stroke();
      }
    }
  }
}

function zoneColor(z: Zone): string {
  if (z.kind === 'FVG') return z.dir === 1 ? COLORS.bull : COLORS.bear;
  if (z.kind === 'OB') return z.dir === 1 ? COLORS.lime : COLORS.magenta;
  return z.dir === 1 ? COLORS.low : COLORS.warn;
}

function drawZone(ctx: CanvasRenderingContext2D, z: Zone, m: OverlayModel, v: View, opts: { alpha: number; highlight?: boolean }) {
  const last = m.bars.length - 1;
  const end = z.invalidatedAt ?? last;
  const x1 = v.x(z.index), x2 = v.x(end), yt = v.y(z.top), yb = v.y(z.bottom);
  if (x1 === null || x2 === null || yt === null || yb === null) return;
  const col = zoneColor(z);
  const w = Math.max(2, x2 - x1);
  ctx.fillStyle = hexA(col, 0.09 * opts.alpha + (opts.highlight ? 0.14 : 0));
  ctx.fillRect(x1, yt, w, yb - yt);
  ctx.strokeStyle = hexA(col, opts.highlight ? 1 : 0.6 * opts.alpha + 0.1);
  ctx.lineWidth = opts.highlight ? 1.8 : 1;
  if (z.kind === 'BREAKER') ctx.setLineDash([3, 2]);
  ctx.strokeRect(x1 + 0.5, Math.min(yt, yb) + 0.5, w, Math.abs(yb - yt));
  ctx.setLineDash([]);
  ctx.lineWidth = 1;
  if (w > 22 || opts.highlight) {
    font(ctx, 9);
    ctx.fillStyle = hexA(col, Math.max(0.5, opts.alpha));
    ctx.fillText(`${z.kind === 'BREAKER' ? 'BRK' : z.kind}${z.dir === 1 ? '▲' : '▼'}`, x1 + 3, Math.min(yt, yb) + 9);
  }
}

function drawZones(ctx: CanvasRenderingContext2D, m: OverlayModel, v: View) {
  const d = m.det;
  if (!d) return;
  const L = m.layers;
  const last = m.bars.length - 1;
  const live: Zone[] = [], dead: Zone[] = [];
  for (const z of d.zones) {
    if (z.kind === 'FVG' ? !L.fvg : z.kind === 'OB' ? !L.ob : !L.breaker) continue;
    const end = z.invalidatedAt ?? last;
    if (z.index > v.to || end < v.from) continue;
    (z.invalidatedAt === undefined ? live : dead).push(z);
  }
  live.sort((a, b) => b.index - a.index);
  dead.sort((a, b) => (b.invalidatedAt ?? 0) - (a.invalidatedAt ?? 0));
  for (const z of dead.slice(0, 30)) drawZone(ctx, z, m, v, { alpha: 0.25 });
  for (const z of live.slice(0, 14)) drawZone(ctx, z, m, v, { alpha: z.mitigatedAt !== undefined ? 0.7 : 1 });
}

function drawEvent(ctx: CanvasRenderingContext2D, e: StructureEvent, v: View, highlight: boolean) {
  const x1 = v.x(e.swingIndex), x2 = v.x(e.index), y = v.y(e.level);
  if (x1 === null || x2 === null || y === null) return;
  const col = highlight ? COLORS.magenta : e.dir === 1 ? COLORS.bull : COLORS.bear;
  ctx.strokeStyle = hexA(col, highlight ? 1 : 0.85);
  ctx.lineWidth = highlight ? 2 : e.type === 'BOS' ? 1 : 1.4;
  ctx.setLineDash(e.type === 'BOS' ? [4, 3] : []);
  ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineWidth = 1;
  font(ctx, 9, e.type === 'MSS' || highlight ? '500' : '400');
  ctx.fillStyle = col;
  ctx.textAlign = 'center';
  ctx.fillText(e.type, (x1 + x2) / 2, e.dir === 1 ? y - 3 : y + 10);
  ctx.textAlign = 'left';
}

function drawStructure(ctx: CanvasRenderingContext2D, m: OverlayModel, v: View) {
  const d = m.det;
  if (!d) return;
  const vis = d.structure.filter((e) => e.index >= v.from && e.swingIndex <= v.to);
  for (const e of vis.slice(-80)) drawEvent(ctx, e, v, false);
}

function drawSwings(ctx: CanvasRenderingContext2D, m: OverlayModel, v: View) {
  const d = m.det;
  if (!d) return;
  const vis = d.swings.filter((s) => s.index >= v.from && s.index <= v.to);
  if (vis.length > 500) return;
  ctx.fillStyle = COLORS.mute;
  for (const s of vis) {
    const x = v.x(s.index), y = v.y(s.price);
    if (x === null || y === null) continue;
    ctx.beginPath();
    if (s.kind === 'high') { ctx.moveTo(x, y - 3); ctx.lineTo(x - 3, y - 9); ctx.lineTo(x + 3, y - 9); }
    else { ctx.moveTo(x, y + 3); ctx.lineTo(x - 3, y + 9); ctx.lineTo(x + 3, y + 9); }
    ctx.closePath(); ctx.fill();
  }
}

function drawOTE(ctx: CanvasRenderingContext2D, m: OverlayModel, v: View) {
  const d = m.det;
  if (!d || !d.structure.length) return;
  const sel = m.selected ? m.evById.get(m.selected.trade.trigger.eventId) : undefined;
  const e = sel ?? d.structure[d.structure.length - 1];
  const p1 = e.legExtreme + (e.legOrigin - e.legExtreme) * 0.618;
  const p2 = e.legExtreme + (e.legOrigin - e.legExtreme) * 0.786;
  const pm = e.legExtreme + (e.legOrigin - e.legExtreme) * 0.705;
  const x1 = v.x(e.index), x2 = v.x(Math.min(m.bars.length - 1, e.index + 100));
  const y1 = v.y(p1), y2 = v.y(p2), ym = v.y(pm);
  if (x1 === null || x2 === null || y1 === null || y2 === null || ym === null) return;
  ctx.fillStyle = hexA(COLORS.lime, 0.13);
  ctx.fillRect(x1, Math.min(y1, y2), Math.max(4, x2 - x1), Math.abs(y2 - y1));
  ctx.strokeStyle = hexA(COLORS.lime, 0.8);
  ctx.setLineDash([2, 2]);
  ctx.beginPath(); ctx.moveTo(x1, ym); ctx.lineTo(Math.max(x1 + 4, x2), ym); ctx.stroke();
  ctx.setLineDash([]);
  font(ctx, 9);
  ctx.fillStyle = COLORS.lime;
  ctx.fillText('OTE 0.618–0.786', x1 + 3, Math.min(y1, y2) - 3);
}

function drawNews(ctx: CanvasRenderingContext2D, m: OverlayModel, v: View) {
  const span = v.to - v.from;
  for (const p of m.news) {
    if (p.index < v.from || p.index > v.to) continue;
    if (p.ev.impact === 'Low' && span > 800) continue;
    if (p.ev.impact === 'Medium' && span > 3000) continue;
    const x = v.x(p.index);
    if (x === null) continue;
    const len = p.ev.impact === 'High' ? 14 : p.ev.impact === 'Medium' ? 10 : 6;
    ctx.strokeStyle = IMPACT_COL[p.ev.impact];
    ctx.lineWidth = p.ev.impact === 'High' ? 2 : 1.4;
    ctx.beginPath(); ctx.moveTo(x, v.plotH - 2); ctx.lineTo(x, v.plotH - 2 - len); ctx.stroke();
  }
  ctx.lineWidth = 1;
}

function triangle(ctx: CanvasRenderingContext2D, x: number, y: number, dir: 1 | -1, size: number) {
  ctx.beginPath();
  if (dir === 1) { ctx.moveTo(x, y); ctx.lineTo(x - size, y + size * 1.5); ctx.lineTo(x + size, y + size * 1.5); }
  else { ctx.moveTo(x, y); ctx.lineTo(x - size, y - size * 1.5); ctx.lineTo(x + size, y - size * 1.5); }
  ctx.closePath(); ctx.fill();
}

function drawTrade(ctx: CanvasRenderingContext2D, m: OverlayModel, v: View, t: Trade, set: TradeSet, isSel: boolean, boxes: boolean) {
  const xe = v.x(t.entryIndex), xx = v.x(t.exitIndex), ye = v.y(t.entry), ysl = v.y(t.sl), ytp = v.y(t.tp);
  if (xe === null || xx === null || ye === null || ysl === null || ytp === null) return;
  const w = Math.max(3, xx - xe);
  const dirCol = t.dir === 1 ? COLORS.bull : COLORS.bear;
  const mcol = set.color ?? dirCol;
  if (boxes) {
    ctx.fillStyle = hexA(C.bear, 0.16);
    ctx.fillRect(xe, Math.min(ye, ysl), w, Math.abs(ysl - ye));
    if (!t.noTarget) { // без фіксованої цілі (вихід за сигналом) — зеленої зони цілі немає
      ctx.fillStyle = hexA(C.bull, 0.14);
      ctx.fillRect(xe, Math.min(ye, ytp), w, Math.abs(ytp - ye));
    }
    if (isSel) {
      ctx.strokeStyle = COLORS.magenta; ctx.lineWidth = 1.4;
      const top = Math.min(ysl, ytp), bot = Math.max(ysl, ytp);
      ctx.strokeRect(xe + 0.5, top, w, bot - top);
      ctx.lineWidth = 1;
    }
    ctx.strokeStyle = hexA(COLORS.mute, 0.6);
    ctx.beginPath(); ctx.moveTo(xe, ye); ctx.lineTo(xe + w, ye); ctx.stroke();
    // partial
    let partX = xx;
    for (const ex of t.exits) if (ex.reason === 'PARTIAL') { const px = v.x(ex.index); if (px !== null) partX = px; }
    if (t.partialPrice !== null) {
      const yp = v.y(t.partialPrice);
      if (yp !== null) {
        ctx.strokeStyle = COLORS.warn; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(xe, yp); ctx.lineTo(Math.max(xe + 3, partX), yp); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    // holding lines entry → exits
    ctx.strokeStyle = hexA(COLORS.ink, 0.5);
    ctx.setLineDash([1, 3]);
    for (const ex of t.exits) {
      const x = v.x(ex.index), y = v.y(ex.price);
      if (x === null || y === null) continue;
      ctx.beginPath(); ctx.moveTo(xe, ye); ctx.lineTo(x, y); ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const ex of t.exits) {
      const x = v.x(ex.index), y = v.y(ex.price);
      if (x === null || y === null) continue;
      ctx.fillStyle = ex.reason === 'TP' ? COLORS.bull : ex.reason === 'SL' ? COLORS.bear : ex.reason === 'PARTIAL' ? COLORS.warn : COLORS.mute;
      ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
    }
  }
  // маркер входу
  ctx.fillStyle = mcol;
  triangle(ctx, xe, t.dir === 1 ? ye + 3 : ye - 3, t.dir, 5);
  if (isSel) {
    ctx.strokeStyle = COLORS.magenta; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(xe, t.dir === 1 ? ye + 10 : ye - 10, 9, 0, Math.PI * 2); ctx.stroke(); ctx.lineWidth = 1;
  }
  // мітка R (+ тривалість)
  const rTxt = Math.abs(t.r) < 0.1 ? 'BE' : `${t.r > 0 ? '+' : '−'}${Math.abs(t.r).toFixed(1)}R`;
  const txt = boxes ? `${rTxt} · ${fmtDuration(t.holdMs)}` : rTxt;
  font(ctx, 10, '500');
  ctx.fillStyle = set.color ?? (t.r > 0.1 ? COLORS.bull : t.r < -0.1 ? COLORS.bear : COLORS.mute);
  if (boxes) {
    const yEnd = v.y(t.exits[t.exits.length - 1]?.price ?? t.entry) ?? ye;
    ctx.fillText(txt, xx + 4, yEnd + (t.dir === 1 ? (t.r > 0 ? -4 : 12) : (t.r > 0 ? 12 : -4)));
  } else {
    ctx.fillText(txt, xe + 7, t.dir === 1 ? ye + 20 : ye - 14);
  }
}

function drawTrades(ctx: CanvasRenderingContext2D, m: OverlayModel, v: View) {
  const selId = m.selected?.trade.id ?? -1;
  const selStrat = m.selected?.strategyId;
  for (const set of m.tradeSets) {
    const vis = set.trades.filter((t) => t.entryIndex <= v.to && t.exitIndex >= v.from);
    const boxes = m.full && vis.length <= 250;
    for (const t of vis) {
      const isSel = t.id === selId && set.strategyId === selStrat;
      if (!isSel) drawTrade(ctx, m, v, t, set, false, boxes);
    }
    for (const t of vis) {
      if (t.id === selId && set.strategyId === selStrat) drawTrade(ctx, m, v, t, set, true, m.full || true);
    }
  }
}

export function drawOverlay(ctx: CanvasRenderingContext2D, m: OverlayModel, v: View) {
  ctx.clearRect(0, 0, v.w, v.h);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, v.plotW, v.plotH); ctx.clip();
  ctx.lineWidth = 1;
  ctx.textAlign = 'left';
  const L = m.layers;
  drawWindowDim(ctx, m, v);
  if (L.killzones) drawKillzones(ctx, m, v);
  if (L.pd) drawPD(ctx, m, v);
  if (L.liquidity) drawLiquidity(ctx, m, v, 'liquidity');
  if (L.pdpw) drawLiquidity(ctx, m, v, 'pdpw');
  if (L.sessions) drawLiquidity(ctx, m, v, 'sessions');
  drawZones(ctx, m, v);
  if (L.structure) drawStructure(ctx, m, v);
  if (L.swings) drawSwings(ctx, m, v);
  if (L.ote) drawOTE(ctx, m, v);
  // підсвічування тригера вибраної угоди
  if (m.selected) {
    const t = m.selected.trade;
    const z = t.trigger.zoneId !== null ? m.zoneById.get(t.trigger.zoneId) : undefined;
    if (z) drawZone(ctx, z, m, v, { alpha: 1, highlight: true });
    const ev = m.evById.get(t.trigger.eventId);
    if (ev) drawEvent(ctx, ev, v, true);
    const sw = t.trigger.sweepId !== null ? m.det?.sweeps.find((s) => s.id === t.trigger.sweepId) : undefined;
    if (sw) {
      const x = v.x(sw.index), y = v.y(sw.level);
      if (x !== null && y !== null) {
        ctx.strokeStyle = COLORS.warn; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x - 4, y - 4); ctx.lineTo(x + 4, y + 4); ctx.moveTo(x + 4, y - 4); ctx.lineTo(x - 4, y + 4); ctx.stroke(); ctx.lineWidth = 1;
        font(ctx, 9); ctx.fillStyle = COLORS.warn; ctx.fillText('sweep', x + 6, y - 4);
      }
    }
  }
  if (L.news) drawNews(ctx, m, v);
  drawTrades(ctx, m, v);
  drawWindowLines(ctx, m, v);
  ctx.restore();
}

// ---------- hit-test ----------
export function hitTestTrades(m: OverlayModel, v: View, px: number, py: number): { trade: Trade; strategyId: string } | null {
  let best: { trade: Trade; strategyId: string; score: number } | null = null;
  for (const set of m.tradeSets) {
    for (const t of set.trades) {
      if (t.entryIndex > v.to + 1 || t.exitIndex < v.from - 1) continue;
      const xe = v.x(t.entryIndex), xx = v.x(t.exitIndex), ye = v.y(t.entry), ysl = v.y(t.sl), ytp = v.y(t.tp);
      if (xe === null || xx === null || ye === null || ysl === null || ytp === null) continue;
      const my = t.dir === 1 ? ye + 10 : ye - 10;
      const d = Math.hypot(px - xe, py - my);
      let score = d <= 12 ? d : Infinity;
      if (m.full && score === Infinity) {
        const top = Math.min(ysl, ytp), bot = Math.max(ysl, ytp);
        if (px >= xe - 2 && px <= Math.max(xx, xe + 3) && py >= top && py <= bot) score = 100 + (xx - xe) * 0.01;
      }
      if (score < Infinity && (!best || score < best.score)) best = { trade: t, strategyId: set.strategyId, score };
    }
  }
  return best;
}

export function hitTestNews(m: OverlayModel, v: View, px: number, py: number): NewsEvent | null {
  if (!m.layers.news || py < v.plotH - 24 || py > v.plotH) return null;
  let best: NewsEvent | null = null, bd = 6;
  for (const p of m.news) {
    if (p.index < v.from || p.index > v.to) continue;
    const x = v.x(p.index);
    if (x === null) continue;
    const d = Math.abs(x - px);
    if (d <= bd) { bd = d; best = p.ev; }
  }
  return best;
}
