import type { Bar } from './types';

/** Ручні побудови користувача на графіку. Прив'язані до ЧАСУ (мс UTC), а не до індексу бару,
 *  щоб переживати перезавантаження даних і експортуватися в TradingView. */
export type DrawTool = 'cursor' | 'trend' | 'hline' | 'rect' | 'fib';
export type DrawingKind = Exclude<DrawTool, 'cursor'>;
export interface DrawPoint { time: number; price: number }
export interface Drawing { id: string; kind: DrawingKind; p1: DrawPoint; p2: DrawPoint; color: string }

export const DRAW_COLORS: Record<DrawingKind, string> = { trend: '#4DD6FF', hline: '#E8E36A', rect: '#C6FF3D', fib: '#FFB547' };
/** Рівні Фібоначчі: 0 — у точці p2 (кінець протяжки), 1 — у p1 (початок), як у TradingView. 0.705 — OTE. */
export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.705, 0.786, 1];
export const fibPrice = (d: Drawing, lvl: number) => d.p2.price + (d.p1.price - d.p2.price) * lvl;

export const TOOL_NAMES: Record<DrawTool, string> = {
  cursor: 'Курсор', trend: 'Трендова лінія', hline: 'Горизонтальний рівень', rect: 'Прямокутник', fib: 'Фібоначчі',
};

// ---------- збереження ----------
const KEY = (symbol: string, tf: string) => `fxsmc.drawings.v1.${symbol}.${tf}`;

function isDrawing(x: unknown): x is Drawing {
  const d = x as Drawing;
  const okP = (p: DrawPoint) => p && Number.isFinite(p.time) && Number.isFinite(p.price);
  return !!d && typeof d.id === 'string' && ['trend', 'hline', 'rect', 'fib'].includes(d.kind) && okP(d.p1) && okP(d.p2) && typeof d.color === 'string';
}

export function loadDrawings(symbol: string, tf: string, storage: Pick<Storage, 'getItem'> | null = safeStorage()): Drawing[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(KEY(symbol, tf));
    const arr = raw ? (JSON.parse(raw) as unknown[]) : [];
    return Array.isArray(arr) ? arr.filter(isDrawing) : [];
  } catch {
    return [];
  }
}

export function saveDrawings(symbol: string, tf: string, list: Drawing[], storage: Pick<Storage, 'setItem' | 'removeItem'> | null = safeStorage()): void {
  if (!storage) return;
  try {
    if (list.length) storage.setItem(KEY(symbol, tf), JSON.stringify(list));
    else storage.removeItem(KEY(symbol, tf));
  } catch {
    /* переповнене сховище — ігноруємо */
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export const newDrawingId = () => `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ---------- час ↔ логічний індекс ----------
/** Дробовий логічний індекс для часу t: інтерполяція між барами, екстраполяція з кроком ТФ за краями. */
export function timeToLogical(bars: Bar[], t: number, stepMs: number): number {
  const n = bars.length;
  if (!n) return 0;
  if (t <= bars[0].time) return (t - bars[0].time) / stepMs;
  if (t >= bars[n - 1].time) return n - 1 + (t - bars[n - 1].time) / stepMs;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].time <= t) lo = mid; else hi = mid;
  }
  const span = bars[hi].time - bars[lo].time;
  return lo + (span > 0 ? (t - bars[lo].time) / span : 0);
}

export function logicalToTime(bars: Bar[], l: number, stepMs: number): number {
  const n = bars.length;
  if (!n) return 0;
  if (l <= 0) return bars[0].time + l * stepMs;
  if (l >= n - 1) return bars[n - 1].time + (l - (n - 1)) * stepMs;
  const i = Math.floor(l), f = l - i;
  return bars[i].time + (bars[i + 1].time - bars[i].time) * f;
}

// ---------- рендер і hit-test ----------
export interface DrawView {
  w: number; plotW: number; plotH: number;
  x: (logical: number) => number | null;
  y: (price: number) => number | null;
}
type Px = { x: number; y: number };

function toPx(d: Drawing, v: DrawView, toL: (t: number) => number): { a: Px; b: Px } | null {
  const x1 = v.x(toL(d.p1.time)), x2 = v.x(toL(d.p2.time)), y1 = v.y(d.p1.price), y2 = v.y(d.p2.price);
  if (x1 === null || x2 === null || y1 === null || y2 === null) return null;
  return { a: { x: x1, y: y1 }, b: { x: x2, y: y2 } };
}

function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

export function drawDrawings(
  ctx: CanvasRenderingContext2D, list: Drawing[], v: DrawView, toL: (t: number) => number,
  opts: { selectedId: string | null; digits: number },
) {
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, v.plotW, v.plotH); ctx.clip();
  ctx.font = '400 9px "JetBrains Mono", ui-monospace, monospace';
  for (const d of list) {
    const px = toPx(d, v, toL);
    if (!px) continue;
    const sel = d.id === opts.selectedId;
    const { a, b } = px;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = sel ? 2 : 1.4;
    ctx.setLineDash([]);
    if (d.kind === 'trend') {
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    } else if (d.kind === 'hline') {
      ctx.beginPath(); ctx.moveTo(0, a.y); ctx.lineTo(v.plotW, a.y); ctx.stroke();
      ctx.fillStyle = d.color;
      ctx.fillText(d.p1.price.toFixed(opts.digits), v.plotW - 70, a.y - 3);
    } else if (d.kind === 'rect') {
      const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
      ctx.fillStyle = rgba(d.color, sel ? 0.16 : 0.1);
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    } else {
      const xl = Math.min(a.x, b.x), xr = Math.max(a.x, b.x);
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = rgba(d.color, 0.5);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.setLineDash([]);
      for (const lvl of FIB_LEVELS) {
        const p = fibPrice(d, lvl), y = v.y(p);
        if (y === null) continue;
        const key = lvl === 0.5 || lvl === 0.705;
        ctx.strokeStyle = rgba(d.color, key ? 1 : 0.7);
        ctx.beginPath(); ctx.moveTo(xl, y); ctx.lineTo(xr, y); ctx.stroke();
        ctx.fillStyle = rgba(d.color, 0.95);
        ctx.fillText(`${lvl} (${p.toFixed(opts.digits)})`, xl + 3, y - 2);
      }
    }
    if (sel) {
      ctx.fillStyle = '#0B0B0F'; ctx.strokeStyle = d.color; ctx.lineWidth = 1.5;
      const handles = d.kind === 'hline' ? [a] : [a, b];
      for (const h of handles) { ctx.beginPath(); ctx.arc(h.x, h.y, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
    }
  }
  ctx.restore();
}

function distSeg(p: Px, a: Px, b: Px) {
  const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export type DrawHit = { id: string; part: 'p1' | 'p2' | 'body' };

/** Пошук побудови під курсором: спершу маркери вибраної, потім лінії/межі (зверху — останні створені). */
export function hitTestDrawings(list: Drawing[], v: DrawView, toL: (t: number) => number, px: number, py: number, selectedId: string | null): DrawHit | null {
  const p = { x: px, y: py }, tol = 6;
  const sel = selectedId ? list.find((d) => d.id === selectedId) : undefined;
  if (sel) {
    const s = toPx(sel, v, toL);
    if (s && Math.hypot(px - s.a.x, py - s.a.y) <= 7) return { id: sel.id, part: 'p1' };
    if (s && sel.kind !== 'hline' && Math.hypot(px - s.b.x, py - s.b.y) <= 7) return { id: sel.id, part: 'p2' };
  }
  for (let i = list.length - 1; i >= 0; i--) {
    const d = list[i], s = toPx(d, v, toL);
    if (!s) continue;
    const { a, b } = s;
    let hit = false;
    if (d.kind === 'trend') hit = distSeg(p, a, b) <= tol;
    else if (d.kind === 'hline') hit = Math.abs(py - a.y) <= tol && px <= v.plotW;
    else if (d.kind === 'rect') {
      const xl = Math.min(a.x, b.x), xr = Math.max(a.x, b.x), yt = Math.min(a.y, b.y), yb = Math.max(a.y, b.y);
      hit = px >= xl - tol && px <= xr + tol && py >= yt - tol && py <= yb + tol;
    } else {
      const xl = Math.min(a.x, b.x), xr = Math.max(a.x, b.x);
      if (px >= xl - tol && px <= xr + tol) {
        hit = FIB_LEVELS.some((lvl) => { const y = v.y(fibPrice(d, lvl)); return y !== null && Math.abs(py - y) <= tol; });
      }
    }
    if (hit) return { id: d.id, part: 'body' };
  }
  return null;
}

/** Магніт: притягнути ціну до найближчого O/H/L/C бару, якщо він ближче за tolPx пікселів. */
export function snapPrice(bar: Bar | undefined, price: number, y: (p: number) => number | null, py: number, tolPx = 12): number {
  if (!bar) return price;
  let best = price, bd = tolPx;
  for (const p of [bar.open, bar.high, bar.low, bar.close]) {
    const yy = y(p);
    if (yy === null) continue;
    const d = Math.abs(yy - py);
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}
