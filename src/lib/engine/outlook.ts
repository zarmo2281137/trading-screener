import type { AssetDaily, TfState, ZoneBrief } from './daily';

/**
 * Текстовий мультитаймфрейм-аналіз і сценарії «куди може піти ціна».
 * Будується ЛИШЕ з уже порахованого щоденного звіту (AssetDaily): жодних нових даних, тільки інтерпретація
 * за правилами SMC/ICT — напрям старшого ТФ, premium/discount, найближча ліквідність і зони як цілі,
 * протилежна ліквідність / зона як рівень скасування. Це сценарії, а не прогноз і не фінансова порада.
 */
export interface Target { label: string; price: number; distAtr: number }
export interface Scenario {
  kind: 'base' | 'alt' | 'range';
  dir: 1 | -1 | 0;
  title: string;
  text: string;
  targets: Target[];
  invalidation: Target | null;
}
export interface Outlook { mtf: string[]; scenarios: Scenario[]; headline: string }

const TREND = (v: number) => (v > 0 ? 'бичача' : v < 0 ? 'ведмежа' : 'нейтральна (без підтвердженого напрямку)');
const DIRW = (d: number) => (d > 0 ? 'вгору' : 'вниз');

function zoneTarget(tf: string, z: ZoneBrief, side: 1 | -1, d: number): Target {
  // ціль — ближній край зони з боку ціни
  const price = side === 1 ? z.bottom : z.top;
  return { label: `${tf} ${z.kind} ${z.dir === 1 ? 'bull' : 'bear'} ${z.bottom.toFixed(d)}–${z.top.toFixed(d)}`, price, distAtr: z.distAtr };
}

/** Цілі в напрямку side (1 — вгору, −1 — вниз), від найближчої; distAtr — у ATR відповідного ТФ */
function targetsFor(states: TfState[], side: 1 | -1, d: number, pdh: number | null, pdl: number | null, price: number): Target[] {
  const out: Target[] = [];
  for (const s of states) {
    const liq = side === 1 ? s.liqAbove : s.liqBelow;
    if (liq && (side === 1 ? liq.price > price : liq.price < price)) out.push({ label: `${s.tf} ${side === 1 ? 'BSL' : 'SSL'} ${liq.price.toFixed(d)} (${liq.source})`, price: liq.price, distAtr: liq.distAtr });
    // протилежні зони на шляху (bear-зона над ціною — опір; bull-зона під ціною — підтримка): ціна часто «доходить» до них
    const zones = side === 1 ? s.zonesAbove.filter((z) => z.bottom > price) : s.zonesBelow.filter((z) => z.top < price);
    for (const z of zones.slice(0, 1)) out.push(zoneTarget(s.tf, z, side, d));
  }
  if (side === 1 && pdh != null && pdh > price) out.push({ label: `PDH ${pdh.toFixed(d)}`, price: pdh, distAtr: NaN });
  if (side === -1 && pdl != null && pdl < price) out.push({ label: `PDL ${pdl.toFixed(d)}`, price: pdl, distAtr: NaN });
  // унікальні за ціною, від найближчої
  const uniq = new Map<string, Target>();
  for (const t of out) { const k = t.price.toFixed(d); if (!uniq.has(k)) uniq.set(k, t); }
  return [...uniq.values()].sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price)).slice(0, 6);
}

export function buildOutlook(a: AssetDaily): Outlook {
  const d = a.digits;
  const by = (tf: string) => a.states.find((s) => s.tf === tf);
  const D1 = by('1D'), H4 = by('4H'), H1 = by('1H');
  const mtf: string[] = [];
  if (!a.states.length) return { mtf: ['Немає даних для аналізу.'], scenarios: [], headline: 'Немає даних' };

  // ---------- мультитаймфрейм ----------
  for (const s of a.states) {
    const ev = s.lastEvent ? `останній ${s.lastEvent.type} ${DIRW(s.lastEvent.dir)} на ${s.lastEvent.level.toFixed(d)} ${s.lastEvent.barsAgo} бар. тому` : 'підтверджених зламів немає';
    const pd = s.pdPct == null ? '' : `, ціна в ${s.pdPct >= 50 ? 'premium' : 'discount'} (${s.pdPct.toFixed(0)}% діапазону)`;
    const reg = s.regime === 'TREND' ? 'трендовий режим' : s.regime === 'RANGE' ? 'боковик' : 'підвищена волатильність';
    mtf.push(`${s.tf}: структура ${TREND(s.trend)} — ${ev}${pd}; ${reg}.`);
  }
  const htf = D1 && D1.trend !== 0 ? D1.trend : H4?.trend ?? 0; // напрямок старшого ТФ
  const mid = H4?.trend ?? 0, ltf = H1?.trend ?? 0;
  if (a.states.every((s) => s.trend === htf) && htf !== 0) {
    mtf.push(`Усі ТФ узгоджені ${htf > 0 ? 'вгору' : 'вниз'} — контекст сильний, пріоритет угодам за трендом (${htf > 0 ? 'покупки з discount' : 'продажі з premium'}).`);
  } else if (htf !== 0 && mid === htf && ltf === -htf) {
    mtf.push(`Старші ТФ (1D/4H) ${htf > 0 ? 'бичачі' : 'ведмежі'}, а 1H іде проти них — схоже на відкат усередині старшого тренду. Сигналом продовження буде злам 1H назад ${DIRW(htf)}.`);
  } else if (htf !== 0 && mid === -htf) {
    mtf.push(`1D ${htf > 0 ? 'бичачий' : 'ведмежий'}, але 4H уже розвернувся ${DIRW(-htf)} — можлива глибша корекція або зміна тренду; старший ТФ ще не підтвердив.`);
  } else {
    mtf.push('Чіткого узгодження між ТФ немає — ринок у балансі; краще чекати зняття ліквідності з одного боку і зламу структури.');
  }
  const ref = H4 ?? D1 ?? H1!;
  if (ref.pdPct != null && htf !== 0) {
    const deep = htf > 0 ? ref.pdPct >= 75 : ref.pdPct <= 25;
    const good = htf > 0 ? ref.pdPct < 50 : ref.pdPct >= 50;
    if (deep) mtf.push(`${ref.tf}: ціна вже глибоко в ${htf > 0 ? 'premium' : 'discount'} відносно тренду — входи за трендом тут дорогі, ймовірніший відкат.`);
    else if (good) mtf.push(`${ref.tf}: ціна в ${htf > 0 ? 'discount' : 'premium'} — вигідна зона для пошуку входів за трендом.`);
  }

  // ---------- сценарії ----------
  const price = a.price;
  const up = targetsFor(a.states, 1, d, a.pdh, a.pdl, price);
  const dn = targetsFor(a.states, -1, d, a.pdh, a.pdl, price);
  // рівень скасування: найближча протилежна ліквідність на 4H (або 1H)
  const invFor = (dir: 1 | -1): Target | null => {
    const s = H4 ?? H1 ?? D1!;
    const l = dir === 1 ? s.liqBelow : s.liqAbove;
    return l && (dir === 1 ? l.price < a.price : l.price > a.price) ? { label: `${s.tf} ${dir === 1 ? 'SSL' : 'BSL'} ${l.price.toFixed(d)} (${l.source})`, price: l.price, distAtr: l.distAtr } : null;
  };
  const poi = (dir: 1 | -1): string => {
    // зона для входу: найближча зона в напрямку сценарію з протилежного боку ціни (bull під ціною / bear над ціною)
    for (const s of [H1, H4].filter(Boolean) as TfState[]) {
      const z = dir === 1 ? s.zonesBelow.find((x) => x.dir === 1) : s.zonesAbove.find((x) => x.dir === -1);
      if (z) return ` Зона для пошуку входу: ${s.tf} ${z.kind} ${dir === 1 ? 'bull' : 'bear'} ${z.bottom.toFixed(d)}–${z.top.toFixed(d)}.`;
    }
    return '';
  };
  const list = (t: Target[]) => t.map((x) => x.label).join(' → ');
  const scenarios: Scenario[] = [];
  // Базовий напрям: старший ТФ; але якщо 4H і 1H разом ідуть проти 1D — найближчий сценарій це корекція в їхній бік
  const correction = htf !== 0 && mid !== 0 && mid === ltf && mid === -htf;
  const baseDir = correction ? mid : htf;
  if (baseDir !== 0) {
    const dir = baseDir as 1 | -1;
    const tBase = (dir === 1 ? up : dn).slice(0, 3);
    const inv = invFor(dir);
    // альтернатива: цілі з протилежного боку; за рівнем скасування — лише ті, що далі за нього (або найближча, якщо таких немає)
    const tAltAll = dir === 1 ? dn : up;
    const beyond = inv ? tAltAll.filter((t) => (dir === 1 ? t.price < inv.price : t.price > inv.price)) : [];
    const tAlt = tAltAll.slice(0, 2);
    scenarios.push({
      kind: 'base', dir,
      title: correction ? `Основний: корекція ${DIRW(dir)} проти 1D (4H і 1H уже ${dir === 1 ? 'бичачі' : 'ведмежі'})` : `Основний: рух ${DIRW(dir)} за старшим трендом`,
      text: `${!correction && ltf === -dir ? `Спершу можливий відкат ${DIRW(-dir)}, далі` : 'Очікується'} ${correction ? 'рух' : 'продовження'} ${DIRW(dir)}${tBase.length ? ` до ліквідності/зон: ${list(tBase)}` : ''}.${poi(dir)}${inv ? ` Сценарій скасовується закриттям ${H4 ? '4H-свічки' : 'свічки'} за рівнем ${inv.label}.` : ''}`,
      targets: tBase, invalidation: inv,
    });
    scenarios.push({
      kind: 'alt', dir: (-dir) as 1 | -1,
      title: correction ? `Альтернативний: відновлення 1D-тренду ${DIRW(-dir)}` : `Альтернативний: ${dir === 1 ? 'зниження' : 'зростання'}`,
      text: `Якщо замість цього з'явиться злам структури 1H/4H ${DIRW(-dir)}, ймовірний рух до ${tAlt.length ? list(tAlt) : 'протилежної ліквідності'}.`
        + (inv ? ` Закріплення за ${inv.label} відкриває ${beyond.length ? list(beyond.slice(0, 2)) : 'шлях далі'} і змінює пріоритет.` : ''),
      targets: tAlt, invalidation: null,
    });
  } else {
    scenarios.push({
      kind: 'range', dir: 0, title: 'Боковик: чекати виходу з діапазону',
      text: `Напрям не підтверджено. Вгорі ліквідність: ${up.length ? list(up.slice(0, 3)) : '—'}; внизу: ${dn.length ? list(dn.slice(0, 3)) : '—'}. Типовий сценарій — зняття однієї сторони (sweep) і злам структури в протилежний бік.`,
      targets: [...up.slice(0, 1), ...dn.slice(0, 1)], invalidation: null,
    });
  }
  const b = scenarios[0];
  const headline = b.kind === 'range' ? 'Боковик, чекати sweep + злам' : `${b.dir === 1 ? '↑' : '↓'} ${b.targets[0] ? b.targets[0].label : DIRW(b.dir)}${b.invalidation ? ` · скасування ${b.invalidation.price.toFixed(d)}` : ''}`;
  return { mtf, scenarios, headline };
}
