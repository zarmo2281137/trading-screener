/**
 * Широкий пошук правил з чесною перевіркою на прихованих періодах.
 *   npx tsx scripts/robust-search.ts <dir з SYMBOL.csv.gz (1H)> [out.md]
 *
 * Протокол (зафіксовано ДО перегляду результатів):
 *  - Три «складки» (folds): 0 — розробка до 2025-06-11, перевірка 2025-06-11…2025-12-11;
 *                            A — розробка до 2025-12-11, перевірка 2025-12-11…2026-06-11;
 *                            B — розробка до 2026-06-11, перевірка 2026-06-11…2026-12-11.
 *    Пошук бачить лише період розробки. Перевірка — ті самі параметри без змін.
 *  - Простір: уся SMC-сітка застосунку + класика/AMT з розширеними варіантами довжин, фільтрів, SL і виходів;
 *    1H (Intraday і Swing) і 4H (Swing), 9 інструментів. Витрати — профілі інструментів (спред, комісія, проковзування, свопи).
 *  - Відбір «універсальних» правил (одне правило для всіх активів, без підбору під актив):
 *    у розробці ≥ 10 угод на щонайменше 7 активах, плюс на ≥ 6 з 9, сумарний PF ≥ 1.15, сума R > 0.
 *  - Відбір «під актив»: на кожному активі/ТФ топ-3 за R у розробці (≥ 25 угод, PF ≥ 1.2) — це те, що робить будь-який оптимізатор.
 *  - Нуль-гіпотеза: середній результат УСІХ правил на тому самому періоді перевірки (що дає випадковий вибір).
 *  - «Пройшло» = відібране в A і B та плюс на перевірці в обох (складка 0 — додатковий, ще ранніший тест), потім витрати ×1.5. Навіть це — не доказ переваги (дивись кількість спроб).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import type { Bar, ClassicKind, ClassicSetup, InstrumentProfile, StrategyParams, Timeframe, TradeStyle } from '../src/lib/types';
import { INSTRUMENTS, TF_MS } from '../src/lib/instruments';
import { parseCsv } from '../src/lib/data/csv';
import { resample } from '../src/lib/data/resample';
import { candidateGrid, defaultParams, strategyName } from '../src/lib/engine/discovery';
import { CLASSIC_INFO, conceptOf } from '../src/lib/engine/classic';
import { detectSMC, indexDetector } from '../src/lib/engine/smcDetector';
import { computeHtfBias } from '../src/lib/engine/htf';
import { BacktestContext, runBacktest } from '../src/lib/engine/backtest';

const dir = process.argv[2];
const out = process.argv[3] ?? 'research/robust-search.md';
const D = (s: string) => Date.parse(`${s}T00:00:00Z`);
const FOLDS = [
  { name: '0', devEnd: D('2025-06-11'), testEnd: D('2025-12-11') },
  { name: 'A', devEnd: D('2025-12-11'), testEnd: D('2026-06-11') },
  { name: 'B', devEnd: D('2026-06-11'), testEnd: D('2026-12-12') },
];

/** Розширені варіанти довжин (класичні загальновживані значення) */
const EXTRA: Partial<Record<ClassicKind, [number, number][]>> = {
  EMA_CROSS: [[9, 21], [20, 50], [50, 200], [10, 30], [21, 55]],
  MACD: [[12, 26], [8, 21]],
  SUPERTREND: [[10, 3], [10, 2], [14, 2.5], [20, 3]],
  ICHIMOKU: [[9, 26], [7, 22]],
  DONCHIAN: [[20, 10], [55, 20], [10, 5], [40, 15]],
  BB_SQUEEZE: [[20, 2], [20, 1.5]],
  RSI2: [[2, 10], [2, 5], [3, 15]],
  RSI_REV: [[14, 30], [14, 25], [7, 20]],
  BB_REVERT: [[20, 2], [20, 2.5], [30, 2]],
};

function* grid(style: TradeStyle, tf: Timeframe): Generator<StrategyParams> {
  const base = defaultParams(style, tf, { newsMode: 'IGNORE', newsWindowMin: 30, riskPct: 0.3 });
  yield* candidateGrid(style, base);
  const sessions = TF_MS[tf] <= 3_600_000;
  for (const kind of Object.keys(CLASSIC_INFO) as ClassicKind[]) {
    const info = CLASSIC_INFO[kind];
    if (!info.styles.includes(style) || (info.needsSessions && !sessions)) continue;
    const exits: { exit: ClassicSetup['exit']; rr: number }[] = [{ exit: 'SIGNAL', rr: 2 }, { exit: 'RR', rr: 1.5 }, { exit: 'RR', rr: 2 }, { exit: 'RR', rr: 3 }];
    const sls = info.structuralSl ? [info.slAtr] : [1.5, 2, 3];
    for (const [a, b] of EXTRA[kind] ?? info.variants)
      for (const ema200 of info.builtInFilter ? [false] : [false, true])
        for (const useHtfBias of [false, true])
          for (const killzones of style === 'Intraday' && sessions && !info.needsSessions ? (['ANY', ['LONDON', 'NY_AM']] as const) : (['ANY'] as const))
            for (const ex of exits)
              for (const slAtr of sls) {
                if (ex.exit === 'SIGNAL' && (info.structuralSl && info.concept === 'PRICE_ACTION')) continue; // у PA немає сигналу виходу
                if (info.needsSessions && kind === 'ORB' && ex.exit === 'SIGNAL') continue;
                yield {
                  ...base, concept: info.concept, classic: { kind, a, b, ema200, slAtr, exit: ex.exit },
                  requireSweep: false, usePremiumDiscount: false, useHtfBias, killzones: killzones as StrategyParams['killzones'], tpMode: 'RR', rr: ex.rr, minRR: 1,
                };
              }
  }
}

interface Agg { n: number; r: number; gp: number; gl: number }
const add = (a: Agg, r: number) => { a.n++; a.r += r; if (r > 0) a.gp += r; else a.gl -= r; };
const pf = (a: Agg) => (a.gl > 0 ? a.gp / a.gl : a.gp > 0 ? Infinity : 0);
const fmt = (v: number, d = 1) => `${v >= 0 ? '+' : ''}${v.toFixed(d)}`;

type Cell = { dev: Agg; test: Agg };
/** rule key → fold → symbol → cell */
const table = new Map<string, { name: string; concept: string; tf: Timeframe; style: TradeStyle; p: StrategyParams; folds: Map<string, Cell>[] }>();
const ctxs = new Map<string, BacktestContext>();
const label = (p: StrategyParams) => strategyName(p) + (p.classic && !CLASSIC_INFO[p.classic.kind].structuralSl ? ` · SL ${p.classic.slAtr}×ATR` : '');
let tried = 0;

function load(sym: string): Bar[] | null {
  try { return parseCsv(gunzipSync(readFileSync(join(dir, `${sym}.csv.gz`))).toString()).bars; } catch { return null; }
}

const t0 = Date.now();
for (const inst of INSTRUMENTS) {
  const h1 = load(inst.symbol);
  if (!h1) continue;
  for (const [tf, styles] of [['1H', ['Intraday', 'Swing']], ['4H', ['Swing']]] as [Timeframe, TradeStyle[]][]) {
    const bars = tf === '1H' ? h1 : resample(h1, tf).bars;
    const det = detectSMC(bars, { swingN: 2 });
    const ctx: BacktestContext = { bars, det, idx: indexDetector(det), htfBias: computeHtfBias(bars, tf, 2).bias, profile: inst as InstrumentProfile, news: [], stepMs: TF_MS[tf], splitIndex: 0 };
    ctxs.set(`${inst.symbol}|${tf}`, ctx);
    const warm = 300;
    for (const style of styles) {
      for (const p of grid(style, tf)) {
        tried++;
        const key = `${tf}|${style}|${JSON.stringify({ ...p, newsMode: undefined, newsWindowMin: undefined, riskPct: undefined })}`;
        let row = table.get(key);
        if (!row) { row = { name: label(p), p, concept: conceptOf(p), tf, style, folds: FOLDS.map(() => new Map()) }; table.set(key, row); }
        // один прогін на всю історію; угоди розносяться за часом входу (рішення на барі t бачать лише бари ≤ t)
        const trades = runBacktest(ctx, p, warm);
        FOLDS.forEach((f, fi) => {
          const cell: Cell = { dev: { n: 0, r: 0, gp: 0, gl: 0 }, test: { n: 0, r: 0, gp: 0, gl: 0 } };
          for (const t of trades) {
            if (t.entryTime < f.devEnd) add(cell.dev, t.r);
            else if (t.entryTime < f.testEnd) add(cell.test, t.r);
          }
          row!.folds[fi].set(inst.symbol, cell);
        });
      }
    }
    console.error(`${inst.symbol} ${tf}: правил ${table.size}, ${((Date.now() - t0) / 1000).toFixed(0)} с`);
  }
}

// ---------- аналіз ----------
const lines: string[] = [];
const P = (s = '') => lines.push(s);
const syms = INSTRUMENTS.map((i) => i.symbol);
P('# Широкий пошук правил з перевіркою на прихованих періодах — 2026-12-13');
P();
P(`Дані: Yahoo 1H (FX з 2024-02-26, метали/індекси з 2024-07-22, до 2026-12-11), 4H — ресемплінг. ${syms.length} інструментів. Витрати — профілі інструментів застосунку. Ризик на угоду не впливає на R.`);
P();
P(`Перевірено **${table.size} правил** (${tried} прогонів правило×ТФ×стиль×актив, кожен у двох складках).`);
P();
P('| Складка | Розробка (пошук бачить) | Перевірка (схована) |');
P('|---|---|---|');
for (const f of FOLDS) P(`| ${f.name} | до ${new Date(f.devEnd).toISOString().slice(0, 10)} | ${new Date(f.devEnd).toISOString().slice(0, 10)} … ${new Date(f.testEnd - 86_400_000).toISOString().slice(0, 10)} |`);
P();

// нуль: середнє всіх правил на перевірці
const nullStats = FOLDS.map((_, fi) => {
  let r = 0, n = 0, rules = 0;
  for (const row of table.values()) {
    let rr = 0, nn = 0;
    for (const c of row.folds[fi].values()) { rr += c.test.r; nn += c.test.n; }
    if (nn > 0) { r += rr / nn; n += nn; rules++; }
  }
  return { avgE: r / Math.max(1, rules), trades: n, rules };
});

// 1. універсальні правила
P('## 1. Універсальні правила (одне правило на всі активи)');
P();
P('Відбір у розробці: ≥ 10 угод на ≥ 7 активах, плюс на ≥ 6 з 9, сумарний PF ≥ 1.15. Перевірка — ті самі параметри на всіх активах.');
P();
const survivors: string[] = [];
const finalists: string[] = [];
for (let fi = 0; fi < FOLDS.length; fi++) {
  const sel: { key: string; name: string; tf: string; concept: string; dev: Agg; test: Agg; posDev: number; posTest: number; active: number }[] = [];
  for (const [key, row] of table) {
    const dev: Agg = { n: 0, r: 0, gp: 0, gl: 0 }, test: Agg = { n: 0, r: 0, gp: 0, gl: 0 };
    let active = 0, posDev = 0, posTest = 0;
    for (const s of syms) {
      const c = row.folds[fi].get(s);
      if (!c) continue;
      if (c.dev.n >= 10) active++;
      if (c.dev.r > 0 && c.dev.n >= 10) posDev++;
      if (c.test.r > 0) posTest++;
      dev.n += c.dev.n; dev.r += c.dev.r; dev.gp += c.dev.gp; dev.gl += c.dev.gl;
      test.n += c.test.n; test.r += c.test.r; test.gp += c.test.gp; test.gl += c.test.gl;
    }
    if (active >= 7 && posDev >= 6 && pf(dev) >= 1.15 && dev.r > 0) sel.push({ key, name: row.name, tf: row.tf, concept: row.concept, dev, test, posDev, posTest, active });
  }
  sel.sort((a, b) => b.dev.r - a.dev.r);
  const tot = sel.reduce((a, s) => ({ n: a.n + s.test.n, r: a.r + s.test.r }), { n: 0, r: 0 });
  P(`### Складка ${FOLDS[fi].name}: відібрано ${sel.length} правил`);
  P();
  P(`На перевірці разом: ${fmt(tot.r)}R на ${tot.n} угод (E ${tot.n ? fmt(tot.r / tot.n, 3) : '—'}R), у плюсі ${sel.filter((s) => s.test.r > 0).length} з ${sel.length}. Нуль (усі ${nullStats[fi].rules} правил): середнє E ${fmt(nullStats[fi].avgE, 3)}R на угоду.`);
  P();
  if (sel.length) {
    P('| ТФ | Концепція | Правило | Розробка R / угод / PF | активів у плюсі | Перевірка R / угод / PF | активів у плюсі |');
    P('|---|---|---|---:|---:|---:|---:|');
    for (const s of sel.slice(0, 25)) P(`| ${s.tf} | ${s.concept} | ${s.name} | ${fmt(s.dev.r)} / ${s.dev.n} / ${pf(s.dev).toFixed(2)} | ${s.posDev}/${syms.length} | ${fmt(s.test.r)} / ${s.test.n} / ${pf(s.test).toFixed(2)} | ${s.posTest}/${syms.length} |`);
    if (sel.length > 25) P(`| … | | ще ${sel.length - 25} | | | | |`);
    P();
  }
  if (fi === 1) { for (const s of sel) if (s.test.r > 0) survivors.push(s.key); }
  if (fi === 2) {
    const both = sel.filter((s) => survivors.includes(s.key) && s.test.r > 0);
    finalists.push(...both.map((s) => s.key));
    P(`**Відібрані в A і B та в плюсі на перевірці обох: ${both.length}.** Деталі — у розділі 4.`);
    P();
  }
}

// 2. під актив
P('## 2. Найкращі правила під кожен актив (як робить оптимізатор)');
P();
P('Відбір у розробці: на кожному активі й ТФ топ-3 правила за сумою R (≥ 25 угод, PF ≥ 1.2). Перевірка — ті самі параметри на тому самому активі.');
P();
const perAssetKeep = new Map<string, number>();
for (let fi = 0; fi < FOLDS.length; fi++) {
  let n = 0, r = 0, pos = 0, cnt = 0;
  const rows: string[] = [];
  for (const s of syms) for (const tf of ['1H', '4H']) {
    const cands: { key: string; name: string; concept: string; c: Cell }[] = [];
    for (const [key, row] of table) {
      if (row.tf !== tf) continue;
      const c = row.folds[fi].get(s);
      if (c && c.dev.n >= 25 && pf(c.dev) >= 1.2) cands.push({ key, name: row.name, concept: row.concept, c });
    }
    cands.sort((a, b) => b.c.dev.r - a.c.dev.r);
    for (const x of cands.slice(0, 3)) {
      n += x.c.test.n; r += x.c.test.r; cnt++; if (x.c.test.r > 0) pos++;
      rows.push(`| ${s} | ${tf} | ${x.concept} | ${x.name} | ${fmt(x.c.dev.r)} / ${x.c.dev.n} | ${fmt(x.c.test.r)} / ${x.c.test.n} |`);
      if (x.c.test.r > 0) perAssetKeep.set(`${s}|${x.key}`, (perAssetKeep.get(`${s}|${x.key}`) ?? 0) + 1);
    }
  }
  P(`### Складка ${FOLDS[fi].name}: ${cnt} відібраних, на перевірці ${fmt(r)}R на ${n} угод (E ${n ? fmt(r / n, 3) : '—'}R), у плюсі ${pos} з ${cnt}`);
  P();
  P('<details><summary>Таблиця</summary>');
  P();
  P('| Актив | ТФ | Концепція | Правило | Розробка R / угод | Перевірка R / угод |');
  P('|---|---|---|---|---:|---:|');
  rows.forEach((x) => P(x));
  P();
  P('</details>');
  P();
}
const twice = [...perAssetKeep.entries()].filter(([, v]) => v >= 2);
P(`Правил «під актив», що були в топ-3 і в плюсі на перевірці щонайменше у двох складках: **${twice.length}**.`);
P();
for (const [k] of twice) {
  const [s, ...rest] = k.split('|');
  const row = table.get(rest.join('|'))!;
  const cB = row.folds[1].get(s)!;
  P(`- ${s} ${row.tf} ${row.concept}: ${row.name} — перевірка B ${fmt(cB.test.r)}R / ${cB.test.n} угод`);
}
P();

// 3. концепції загалом
P('## 3. Концепції загалом (усі правила, без відбору)');
P();
P('Середнє E на угоду всіх правил концепції на періодах перевірки — тобто «типовий» результат без підгонки.');
P();
P(`| Концепція | Правил | ${FOLDS.map((f) => `E перевірки ${f.name}`).join(' | ')} |`);
P(`|---|---:|${FOLDS.map(() => '---:').join('|')}|`);
const byC = new Map<string, { rules: number; e: number[] }>();
for (const row of table.values()) {
  const v = byC.get(row.concept) ?? { rules: 0, e: FOLDS.map(() => 0) };
  v.rules++;
  FOLDS.forEach((_, fi) => {
    let r = 0, n = 0;
    for (const c of row.folds[fi].values()) { r += c.test.r; n += c.test.n; }
    v.e[fi] += n ? r / n : 0;
  });
  byC.set(row.concept, v);
}
for (const [c, v] of byC) P(`| ${c} | ${v.rules} | ${v.e.map((e) => `${fmt(e / v.rules, 3)}R`).join(' | ')} |`);
P();
// 3б. сімейства: усі варіанти (без відбору) — чи тримається ціла родина, а не лише вибрані параметри
P('## 3б. Сімейства правил без відбору');
P();
P('Середнє E на угоду ВСІХ варіантів сімейства (усі довжини, SL, виходи, фільтри HTF) на кожному прихованому періоді, 9 активів. Якщо тримається вся родина, а не кілька вибраних параметрів, — це сильніший знак.');
P();
P(`| ТФ | Сімейство | Варіантів | ${FOLDS.map((f) => `E ${f.name} (угод)`).join(' | ')} |`);
P(`|---|---|---:|${FOLDS.map(() => '---:').join('|')}|`);
const fam = new Map<string, { n: number; r: number[]; t: number[] }>();
for (const row of table.values()) {
  const c = row.p.classic;
  const k = `${row.tf}|${c ? `${c.kind}${c.ema200 ? ' + EMA200' : ''}` : `SMC ${row.p.trigger}→${row.p.entry}`}`;
  const v = fam.get(k) ?? { n: 0, r: FOLDS.map(() => 0), t: FOLDS.map(() => 0) };
  v.n++;
  FOLDS.forEach((_, fi) => { for (const cc of row.folds[fi].values()) { v.r[fi] += cc.test.r; v.t[fi] += cc.test.n; } });
  fam.set(k, v);
}
const famRows = [...fam.entries()].map(([k, v]) => ({ k, v, all: v.r.every((r, i) => v.t[i] > 0 && r > 0) }));
famRows.sort((a, b) => Number(b.all) - Number(a.all) || b.v.r[2] / Math.max(1, b.v.t[2]) - a.v.r[2] / Math.max(1, a.v.t[2]));
for (const { k, v, all } of famRows.slice(0, 20)) {
  const [tf, name] = k.split('|');
  P(`| ${tf} | ${all ? '**' + name + '**' : name} | ${v.n} | ${v.r.map((r, i) => `${fmt(v.t[i] ? r / v.t[i] : 0, 3)} (${v.t[i]})`).join(' | ')} |`);
}
P();
P(`Сімейств, у яких середнє всіх варіантів у плюсі на всіх трьох прихованих періодах: **${famRows.filter((x) => x.all).length} з ${famRows.length}** (виділено жирним).`);
P();

// 4. фіналісти: усі три перевірки + витрати ×1.5 + розбивка по активах
P('## 4. Фіналісти: детальна перевірка');
P();
P('Для кожного: R на кожному з трьох прихованих періодів (усі 9 активів разом) з витратами ×1 і ×1.5 (спред, комісія, проковзування), і R по активах на останньому періоді (B).');
P();
const costly = (pr: InstrumentProfile, k: number): InstrumentProfile => ({ ...pr, spread: pr.spread * k, commission: pr.commission * k, slippage: pr.slippage * k });
if (!finalists.length) P('Фіналістів немає.');
else {
  P(`| ТФ | Правило | Перевірка 0 | Перевірка A | Перевірка B | B, витрати ×1.5 | Активи в плюсі (B) |`);
  P('|---|---|---:|---:|---:|---:|---:|');
  const detail: string[] = [];
  for (const key of finalists) {
    const row = table.get(key)!;
    const sums = FOLDS.map(() => ({ n: 0, r: 0 }));
    let hiB = { n: 0, r: 0 }, pos = 0;
    const per: string[] = [];
    for (const s of syms) {
      FOLDS.forEach((_, fi) => { const c = row.folds[fi].get(s); if (c) { sums[fi].n += c.test.n; sums[fi].r += c.test.r; } });
      const c = row.folds[2].get(s);
      if (c && c.test.r > 0) pos++;
      const ctx = ctxs.get(`${s}|${row.tf}`);
      if (ctx) {
        const tr = runBacktest({ ...ctx, profile: costly(ctx.profile, 1.5) }, row.p, 300).filter((t) => t.entryTime >= FOLDS[2].devEnd);
        const r = tr.reduce((a, t) => a + t.r, 0);
        hiB = { n: hiB.n + tr.length, r: hiB.r + r };
      }
      per.push(`${s} ${c ? `${fmt(c.test.r)}/${c.test.n}` : '—'}`);
    }
    P(`| ${row.tf} | ${row.name} | ${fmt(sums[0].r)} / ${sums[0].n} | ${fmt(sums[1].r)} / ${sums[1].n} | ${fmt(sums[2].r)} / ${sums[2].n} | ${fmt(hiB.r)} / ${hiB.n} | ${pos}/${syms.length} |`);
    detail.push(`- ${row.tf} ${row.name}: ${per.join(' · ')}`);
  }
  P();
  P('R по активах на перевірці B (R / угод):');
  P();
  detail.forEach((d) => P(d));
}
P();
writeFileSync(out, lines.join('\n'));
console.error(`готово за ${((Date.now() - t0) / 1000).toFixed(0)} с → ${out}`);
