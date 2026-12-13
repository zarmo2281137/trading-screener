import type { Bar, DetectorResult, StrategyResult, Timeframe, Trade } from '../types';
import { FIB_LEVELS, fibPrice, type Drawing } from '../drawings';

/**
 * Експорт того, що показує сайт, у Pine Script v6 для звичайного TradingView.
 * TradingView не дає стороннім сайтам малювати на графіку користувача, тому
 * ми генеруємо індикатор: користувач вставляє його в Pine Editor → «Додати на графік».
 * Усі об'єкти прив'язані до часу (xloc.bar_time), тож потрапляють на ті ж свічки за умови
 * того самого інструменту й ТФ. Ліміти TradingView: ≤500 box / line / label на скрипт.
 */
export interface PineExportInput {
  symbol: string;
  tf: Timeframe;
  bars: Bar[];
  det: DetectorResult | null;
  strategy: StrategyResult | null;
  drawings: Drawing[];
  digits: number;
  include?: { fvg?: boolean; ob?: boolean; breaker?: boolean; structure?: boolean; liquidity?: boolean };
}

/** Бюджети об'єктів (сумарно в межах лімітів TradingView у 500 на тип). */
export const PINE_LIMITS = { zones: 180, structure: 150, liquidity: 60, trades: 150 };

const TV_PERIOD: Record<Timeframe, string[]> = {
  '5M': ['5'], '15M': ['15'], '1H': ['60'], '4H': ['240'], '1D': ['D', '1D'], '1W': ['W', '1W'],
};

const str = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ')}"`;
const t0 = (ms: number) => String(Math.round(ms));

export function buildPineScript(inp: PineExportInput): string {
  const { bars, det, strategy, drawings, symbol, tf } = inp;
  const dg = Math.max(0, Math.min(10, inp.digits));
  const p = (x: number) => x.toFixed(dg);
  const inc = { fvg: true, ob: true, breaker: true, structure: true, liquidity: true, ...inp.include };
  const n = bars.length;
  const T = (i: number) => bars[Math.max(0, Math.min(n - 1, i))].time;
  const lastT = n ? bars[n - 1].time : 0;

  // ---- зони ----
  const zoneLines: string[] = [];
  if (det && n) {
    const kinds = { FVG: 0, OB: 1, BREAKER: 2 } as const;
    const zs = det.zones
      .filter((z) => (z.kind === 'FVG' ? inc.fvg : z.kind === 'OB' ? inc.ob : inc.breaker))
      .sort((a, b) => b.index - a.index)
      .slice(0, PINE_LIMITS.zones)
      .reverse();
    for (const z of zs) {
      const live = z.invalidatedAt === undefined;
      zoneLines.push(`    fZone(${t0(T(z.index))}, ${p(z.top)}, ${t0(live ? lastT : T(z.invalidatedAt!))}, ${p(z.bottom)}, ${kinds[z.kind]}, ${z.dir}, ${live})`);
    }
  }

  // ---- структура BOS / CHoCH / MSS ----
  const structLines: string[] = [];
  if (det && n && inc.structure) {
    for (const e of det.structure.slice(-PINE_LIMITS.structure)) {
      structLines.push(`    fStruct(${t0(T(e.swingIndex))}, ${t0(T(e.index))}, ${p(e.level)}, ${str(e.type)}, ${e.dir})`);
    }
  }

  // ---- ліквідність (лише ще активні рівні + нещодавно зняті) ----
  const liqLines: string[] = [];
  if (det && n && inc.liquidity) {
    const lv = det.liquidity
      .slice()
      .sort((a, b) => (b.toIndex ?? n) - (a.toIndex ?? n) || b.fromIndex - a.fromIndex)
      .slice(0, PINE_LIMITS.liquidity)
      .reverse();
    for (const l of lv) {
      const live = l.toIndex === undefined;
      liqLines.push(`    fLiq(${t0(T(l.fromIndex))}, ${t0(live ? lastT : T(l.toIndex!))}, ${p(l.price)}, ${str(l.source.replace('_', ' '))}, ${l.side === 'BSL' ? 1 : -1}, ${live})`);
    }
  }

  // ---- угоди обраної стратегії ----
  const tradeLines: string[] = [];
  const trades: Trade[] = strategy ? strategy.trades.slice(-PINE_LIMITS.trades) : [];
  for (const t of trades) {
    const r = Math.abs(t.r) < 0.1 ? 'BE' : `${t.r > 0 ? '+' : ''}${t.r.toFixed(1)}R`;
    const tip = `#${t.id} ${t.dir === 1 ? 'LONG' : 'SHORT'} ${t.sample} · ${t.trigger.type}/${t.trigger.zoneKind} · entry ${p(t.entry)} SL ${p(t.sl)} TP ${t.noTarget ? 'за сигналом' : p(t.tp)} · ${t.exits.map((e) => e.reason).join('+')} ${r}`;
    tradeLines.push(`    fTrade(${t0(t.entryTime)}, ${t0(Math.max(t.exitTime, t.entryTime))}, ${p(t.entry)}, ${p(t.sl)}, ${p(t.tp)}, ${t.dir}, ${str(r)}, ${str(tip)})`);
  }

  // ---- ручні побудови ----
  const drawLines: string[] = [];
  for (const d of drawings) {
    const col = d.color.replace(/[^#0-9A-Fa-f]/g, '').slice(0, 7);
    const a = d.p1, b = d.p2;
    if (d.kind === 'trend') drawLines.push(`    line.new(${t0(a.time)}, ${p(a.price)}, ${t0(b.time)}, ${p(b.price)}, xloc=xloc.bar_time, color=${col}, width=2)`);
    else if (d.kind === 'hline') drawLines.push(`    line.new(${t0(a.time)}, ${p(a.price)}, ${t0(a.time + 1)}, ${p(a.price)}, xloc=xloc.bar_time, extend=extend.both, color=${col}, width=1)`);
    else if (d.kind === 'rect') drawLines.push(`    box.new(${t0(Math.min(a.time, b.time))}, ${p(Math.max(a.price, b.price))}, ${t0(Math.max(a.time, b.time))}, ${p(Math.min(a.price, b.price))}, xloc=xloc.bar_time, border_color=${col}, bgcolor=color.new(${col}, 88))`);
    else {
      const l = Math.min(a.time, b.time), rr = Math.max(a.time, b.time);
      for (const lvl of FIB_LEVELS) {
        const fp = fibPrice(d, lvl);
        drawLines.push(`    line.new(${t0(l)}, ${p(fp)}, ${t0(rr)}, ${p(fp)}, xloc=xloc.bar_time, color=${col}, width=1)`);
        drawLines.push(`    label.new(${t0(l)}, ${p(fp)}, ${str(`${lvl} (${p(fp)})`)}, xloc=xloc.bar_time, style=label.style_none, textcolor=${col}, size=size.tiny, textalign=text.align_left)`);
      }
    }
  }

  const periods = TV_PERIOD[tf] ?? [];
  const periodCheck = periods.length ? periods.map((x) => `timeframe.period == ${str(x)}`).join(' or ') : 'true';
  const stratName = strategy ? `#${strategy.rank} ${strategy.name}` : '—';
  const block = (title: string, flag: string, lines: string[]) =>
    lines.length ? [`    // ${title} (${lines.length})`, `    if ${flag}`, ...lines.map((l) => '    ' + l)] : [`    // ${title}: немає`];

  return [
    '// FX SMC Lab → TradingView. Згенеровано автоматично, не редагуйте вручну.',
    `// Інструмент: ${symbol} · ТФ: ${tf} · Стратегія: ${stratName.replace(/\n/g, ' ')}`,
    `// Згенеровано: ${new Date().toISOString()}`,
    '// Як користуватися: Pine Editor → вставити → «Додати на графік». Відкрийте той самий інструмент і ТФ.',
    '//@version=6',
    `indicator(${str(`FX SMC Lab · ${symbol} ${tf}`)}, overlay = true, max_boxes_count = 500, max_lines_count = 500, max_labels_count = 500)`,
    '',
    'showZones   = input.bool(true, "Зони FVG / OB / Breaker")',
    'showStruct  = input.bool(true, "Структура BOS / CHoCH / MSS")',
    'showLiq     = input.bool(true, "Ліквідність BSL / SSL")',
    'showTrades  = input.bool(true, "Угоди стратегії")',
    'showDraw    = input.bool(true, "Мої побудови")',
    '',
    'BULL = #3DFFB4',
    'BEAR = #FF4D6D',
    'LIME = #C6FF3D',
    'MAG  = #FF3DCB',
    'WARN = #FFB547',
    'LOW  = #E8E36A',
    '',
    'fZone(int l, float t, int r, float b, int k, int d, bool live) =>',
    '    c = k == 0 ? (d == 1 ? BULL : BEAR) : k == 1 ? (d == 1 ? LIME : MAG) : (d == 1 ? LOW : WARN)',
    '    txt = (k == 0 ? "FVG" : k == 1 ? "OB" : "BRK") + (d == 1 ? "▲" : "▼")',
    '    box.new(l, t, r, b, xloc = xloc.bar_time, extend = live ? extend.right : extend.none, border_color = color.new(c, live ? 30 : 75), border_style = k == 2 ? line.style_dashed : line.style_solid, bgcolor = color.new(c, live ? 86 : 95), text = txt, text_size = size.tiny, text_color = color.new(c, live ? 10 : 60), text_halign = text.align_left, text_valign = text.align_top)',
    '',
    'fStruct(int l, int r, float lvl, string typ, int d) =>',
    '    c = d == 1 ? BULL : BEAR',
    '    line.new(l, lvl, r, lvl, xloc = xloc.bar_time, color = c, style = typ == "BOS" ? line.style_dashed : line.style_solid, width = typ == "BOS" ? 1 : 2)',
    '    label.new(r, lvl, typ, xloc = xloc.bar_time, style = d == 1 ? label.style_label_down : label.style_label_up, color = color.new(c, 100), textcolor = c, size = size.tiny)',
    '',
    'fLiq(int l, int r, float lvl, string src, int side, bool live) =>',
    '    c = side == 1 ? MAG : LIME',
    '    line.new(l, lvl, r, lvl, xloc = xloc.bar_time, extend = live ? extend.right : extend.none, color = color.new(c, live ? 10 : 60), style = line.style_dotted, width = 1)',
    '    label.new(r, lvl, src, xloc = xloc.bar_time, style = label.style_none, textcolor = color.new(c, live ? 10 : 60), size = size.tiny)',
    '',
    'fTrade(int en, int ex, float entry, float sl, float tp, int d, string res, string tip) =>',
    '    box.new(en, math.max(entry, sl), ex, math.min(entry, sl), xloc = xloc.bar_time, border_color = color.new(BEAR, 60), bgcolor = color.new(BEAR, 85))',
    '    box.new(en, math.max(entry, tp), ex, math.min(entry, tp), xloc = xloc.bar_time, border_color = color.new(BULL, 60), bgcolor = color.new(BULL, 85))',
    '    c = str.startswith(res, "+") ? BULL : str.startswith(res, "-") ? BEAR : WARN',
    '    label.new(en, entry, (d == 1 ? "▲ " : "▼ ") + res, xloc = xloc.bar_time, style = d == 1 ? label.style_label_up : label.style_label_down, color = color.new(c, 20), textcolor = #0B0B0F, size = size.tiny, tooltip = tip)',
    '',
    'var bool drawn = false',
    'if barstate.islast and not drawn',
    '    drawn := true',
    ...block('Зони', 'showZones', zoneLines),
    ...block('Структура', 'showStruct', structLines),
    ...block('Ліквідність', 'showLiq', liqLines),
    ...block('Угоди', 'showTrades', tradeLines),
    ...block('Мої побудови', 'showDraw', drawLines),
    '',
    'var table info = table.new(position.top_right, 1, 2, bgcolor = color.new(#15151C, 10), border_color = #24242E, border_width = 1)',
    'if barstate.islast',
    `    table.cell(info, 0, 0, ${str(`FX SMC Lab · ${symbol} ${tf} · ${stratName}`)}, text_color = #ECECF1, text_size = size.small)`,
    `    okTf = ${periodCheck}`,
    `    table.cell(info, 0, 1, okTf ? "ТФ збігається" : ${str(`Увага: перемкніть ТФ на ${tf}`)}, text_color = okTf ? BULL : BEAR, text_size = size.small)`,
    '',
  ].join('\n');
}
