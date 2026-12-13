import type { AssetDaily, TfState, ZoneBrief } from './daily';

/**
 * Детальний текстовий мультитаймфрейм-аналіз і сценарії «куди може піти ціна».
 * Будується ЛИШЕ з уже порахованого щоденного звіту (AssetDaily): жодних нових даних, тільки інтерпретація
 * за правилами SMC/ICT — напрям старшого ТФ, premium/discount, найближча ліквідність і зони як цілі,
 * протилежна ліквідність як рівень скасування. Це сценарії, а не прогноз і не фінансова порада.
 */
export interface Target { label: string; price: number; distAtr: number }
export interface Scenario {
  kind: 'base' | 'alt' | 'range';
  dir: 1 | -1 | 0;
  title: string;
  /** коротко: що очікується */
  text: string;
  /** чому саме цей сценарій */
  why: string[];
  /** що має статися, щоб підтвердити вхід */
  confirm: string[];
  targets: Target[];
  invalidation: Target | null;
}
export interface TfBlock { tf: string; title: string; lines: string[] }
export interface Outlook { mtf: TfBlock[]; conclusion: string[]; scenarios: Scenario[]; watch: string[]; headline: string }

const DIRW = (d: number) => (d > 0 ? 'вгору' : 'вниз');
const TF_HUMAN: Record<string, string> = { '1D': 'денний', '4H': '4-годинний', '1H': 'годинний' };
const EVENT_MEANING: Record<string, string> = {
  BOS: 'пробій структури за трендом, тобто продовження руху',
  CHoCH: 'зміна характеру, тобто перший злам проти попереднього тренду',
  MSS: 'зміна структури після зняття ліквідності, найсильніший сигнал розвороту',
};
const SRC: Record<string, string> = {
  SWING: 'свінг', EQH: 'рівні хаї', EQL: 'рівні лоу', PDH: 'хай попер. дня', PDL: 'лоу попер. дня', PWH: 'хай попер. тижня', PWL: 'лоу попер. тижня',
  ASIA_H: 'хай Азії', ASIA_L: 'лоу Азії', LONDON_H: 'хай Лондона', LONDON_L: 'лоу Лондона', NY_H: 'хай Нью-Йорка', NY_L: 'лоу Нью-Йорка',
};
const src = (s: string) => SRC[s] ?? s;

function fmtDate(t: number): string {
  const d = new Date(t);
  return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
}
function zoneText(z: ZoneBrief, d: number): string {
  return `${z.kind} ${z.dir === 1 ? 'bull' : 'bear'} ${z.bottom.toFixed(d)}–${z.top.toFixed(d)} (${z.distAtr < 0.05 ? 'ціна в зоні' : `${z.distAtr.toFixed(1)} ATR`}${z.touched ? ', вже тестувалась' : ', ще не тестувалась'})`;
}
function pctFrom(price: number, to: number): string {
  const p = ((to / price) - 1) * 100;
  return `${p >= 0 ? '+' : ''}${p.toFixed(2)}%`;
}

function zoneTarget(tf: string, z: ZoneBrief, side: 1 | -1, d: number): Target {
  const price = side === 1 ? z.bottom : z.top; // ближній край зони з боку ціни
  return { label: `${tf} ${z.kind} ${z.dir === 1 ? 'bull' : 'bear'} ${z.bottom.toFixed(d)}–${z.top.toFixed(d)}`, price, distAtr: z.distAtr };
}

/** Цілі в напрямку side (1 — вгору, −1 — вниз), від найближчої */
function targetsFor(states: TfState[], side: 1 | -1, d: number, pdh: number | null, pdl: number | null, price: number): Target[] {
  const out: Target[] = [];
  for (const s of states) {
    const liq = side === 1 ? s.liqAbove : s.liqBelow;
    if (liq && (side === 1 ? liq.price > price : liq.price < price)) out.push({ label: `${s.tf} ${side === 1 ? 'BSL' : 'SSL'} ${liq.price.toFixed(d)} (${src(liq.source)})`, price: liq.price, distAtr: liq.distAtr });
    const zones = side === 1 ? s.zonesAbove.filter((z) => z.bottom > price) : s.zonesBelow.filter((z) => z.top < price);
    for (const z of zones.slice(0, 1)) out.push(zoneTarget(s.tf, z, side, d));
  }
  if (side === 1 && pdh != null && pdh > price) out.push({ label: `PDH ${pdh.toFixed(d)}`, price: pdh, distAtr: NaN });
  if (side === -1 && pdl != null && pdl < price) out.push({ label: `PDL ${pdl.toFixed(d)}`, price: pdl, distAtr: NaN });
  const uniq = new Map<string, Target>();
  for (const t of out) { const k = t.price.toFixed(d); if (!uniq.has(k)) uniq.set(k, t); }
  return [...uniq.values()].sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price)).slice(0, 6);
}

function tfBlock(s: TfState, d: number): TfBlock {
  const lines: string[] = [];
  const tr = s.trend > 0 ? 'бичача (вищі хаї та вищі лоу)' : s.trend < 0 ? 'ведмежа (нижчі хаї та нижчі лоу)' : 'не визначена — підтвердженого зламу ще не було';
  lines.push(`Структура: ${tr}. Режим: ${s.regime === 'TREND' ? 'трендовий рух' : s.regime === 'RANGE' ? 'боковик / консолідація' : 'підвищена волатильність'}; середній діапазон свічки (ATR) ${s.atr.toFixed(d)}.`);
  if (s.lastEvent) {
    lines.push(`Останній злам: ${s.lastEvent.type} ${DIRW(s.lastEvent.dir)} на ${s.lastEvent.level.toFixed(d)} (${fmtDate(s.lastEvent.time)}, ${s.lastEvent.barsAgo} бар. тому). Що це означає: ${EVENT_MEANING[s.lastEvent.type]}.`
      + (s.lastEvent.dir !== s.trend && s.trend !== 0 ? ' Злам іде проти поточного тренду — його ще треба підтвердити.' : ''));
  } else lines.push('Останній злам: немає підтверджених BOS/CHoCH/MSS у доступній історії.');
  if (s.pdPct != null) {
    const rng = s.rangeLow != null && s.rangeHigh != null ? ` Діапазон ${s.rangeLow.toFixed(d)}–${s.rangeHigh.toFixed(d)}, рівновага (50%) ${((s.rangeLow + s.rangeHigh) / 2).toFixed(d)}.` : '';
    const zone = s.pdPct >= 50 ? 'premium (дорога зона — вигідніше шукати продажі)' : 'discount (дешева зона — вигідніше шукати покупки)';
    lines.push(`Ціна на ${s.pdPct.toFixed(0)}% діапазону — у ${zone}.${rng}`);
  }
  const zu = s.zonesAbove.map((z) => zoneText(z, d)), zd = s.zonesBelow.map((z) => zoneText(z, d));
  lines.push(`Зони над ціною: ${zu.length ? zu.join('; ') : 'активних немає'}.`);
  lines.push(`Зони під ціною: ${zd.length ? zd.join('; ') : 'активних немає'}.`);
  lines.push(`Ліквідність: зверху ${s.liqAbove ? `BSL ${s.liqAbove.price.toFixed(d)} — ${src(s.liqAbove.source)}, ${s.liqAbove.distAtr.toFixed(1)} ATR` : 'немає'}; знизу ${s.liqBelow ? `SSL ${s.liqBelow.price.toFixed(d)} — ${src(s.liqBelow.source)}, ${s.liqBelow.distAtr.toFixed(1)} ATR` : 'немає'}.`);
  const near = [s.liqAbove ? { side: 'BSL', dist: s.liqAbove.distAtr } : null, s.liqBelow ? { side: 'SSL', dist: s.liqBelow.distAtr } : null].filter(Boolean) as { side: string; dist: number }[];
  if (near.length) {
    const n = near.reduce((x, y) => (y.dist < x.dist ? y : x));
    if (n.dist < 1) lines.push(`Найближча ліквідність — ${n.side} (менше 1 ATR): її зняття ймовірне вже найближчими свічками, після нього важлива реакція.`);
  }
  return { tf: s.tf, title: `${s.tf} — ${TF_HUMAN[s.tf] ?? s.tf}`, lines };
}

export function buildOutlook(a: AssetDaily): Outlook {
  const d = a.digits;
  const by = (tf: string) => a.states.find((s) => s.tf === tf);
  const D1 = by('1D'), H4 = by('4H'), H1 = by('1H');
  if (!a.states.length) return { mtf: [], conclusion: ['Немає даних для аналізу.'], scenarios: [], watch: [], headline: 'Немає даних' };

  const mtf = a.states.map((s) => tfBlock(s, d));

  // ---------- висновок по узгодженню ТФ ----------
  const conclusion: string[] = [];
  const htf = D1 && D1.trend !== 0 ? D1.trend : H4?.trend ?? 0;
  const mid = H4?.trend ?? 0, ltf = H1?.trend ?? 0;
  const price = a.price;
  if (a.states.every((s) => s.trend === htf) && htf !== 0) {
    conclusion.push(`Усі ТФ (1D, 4H, 1H) узгоджені ${DIRW(htf)} — це найсильніший контекст. Пріоритет — угоди за трендом: ${htf > 0 ? 'покупки після відкату в discount' : 'продажі після відкату в premium'}; угоди проти тренду — лише короткі й з підтвердженням.`);
  } else if (htf !== 0 && mid === htf && ltf === -htf) {
    conclusion.push(`Старші ТФ (1D і 4H) ${htf > 0 ? 'бичачі' : 'ведмежі'}, а 1H зараз іде ${DIRW(-htf)} — це схоже на відкат усередині старшого тренду. Поки 4H-структура не зламана, відкат розглядається як можливість увійти за трендом. Сигнал продовження — злам 1H назад ${DIRW(htf)} (BOS/MSS).`);
  } else if (htf !== 0 && mid === -htf && ltf === -htf) {
    conclusion.push(`1D ${htf > 0 ? 'бичачий' : 'ведмежий'}, але і 4H, і 1H уже розвернулися ${DIRW(-htf)}. Найближчим часом ймовірніша корекція ${DIRW(-htf)} проти денного тренду — до зон і ліквідності, де денний тренд може відновитися.`);
  } else if (htf !== 0 && mid === -htf) {
    conclusion.push(`1D ${htf > 0 ? 'бичачий' : 'ведмежий'}, 4H розвернувся ${DIRW(-htf)}, а 1H ${ltf === htf ? 'знову за 1D' : 'без чіткого напрямку'} — ринок у фазі невизначеності між корекцією і продовженням. Краще дочекатися, поки 4H підтвердить один із напрямків.`);
  } else {
    conclusion.push('Чіткого узгодження між ТФ немає — ринок у балансі. Типова поведінка в такій фазі — зняття ліквідності з одного боку діапазону і злам структури в протилежний бік; до цього угоди мають низьку якість.');
  }
  const ref = H4 ?? D1 ?? H1!;
  if (ref.pdPct != null && htf !== 0) {
    const deep = htf > 0 ? ref.pdPct >= 75 : ref.pdPct <= 25;
    const good = htf > 0 ? ref.pdPct < 50 : ref.pdPct >= 50;
    if (deep) conclusion.push(`На ${ref.tf} ціна вже глибоко в ${htf > 0 ? 'premium' : 'discount'} (${ref.pdPct.toFixed(0)}%) щодо ${htf > 0 ? 'бичачого' : 'ведмежого'} тренду — нові входи за трендом тут з поганим співвідношенням ризику до прибутку; ймовірніше, ринок спершу відкотиться до рівноваги.`);
    else if (good) conclusion.push(`На ${ref.tf} ціна в ${htf > 0 ? 'discount' : 'premium'} (${ref.pdPct.toFixed(0)}%) — це вигідна частина діапазону для пошуку входів за трендом.`);
    else if (Math.abs(ref.pdPct - 50) <= 10) conclusion.push(`На ${ref.tf} ціна біля рівноваги (${ref.pdPct.toFixed(0)}%) — вхід посередині діапазону має гірше співвідношення ризику, краще чекати відкату в ${htf > 0 ? 'discount' : 'premium'}.`);
    else conclusion.push(`На ${ref.tf} ціна в ${htf > 0 ? 'premium' : 'discount'} (${ref.pdPct.toFixed(0)}%) — для ${htf > 0 ? 'покупок' : 'продажів'} за трендом це не найкраща зона; вигідніше дочекатися відкату за рівновагу (50%) у ${htf > 0 ? 'discount' : 'premium'}.`);
  }
  if (a.pdh != null && a.pdl != null) {
    const where = price > a.pdh ? `вище хаю попереднього дня ${a.pdh.toFixed(d)} — денний хай уже знятий` : price < a.pdl ? `нижче лоу попереднього дня ${a.pdl.toFixed(d)} — денний лоу уже знятий` : `між лоу ${a.pdl.toFixed(d)} і хаєм ${a.pdh.toFixed(d)} попереднього дня — обидві сторони ще не зняті`;
    conclusion.push(`Ціна ${price.toFixed(d)} ${where}.`);
  }

  // ---------- сценарії ----------
  const up = targetsFor(a.states, 1, d, a.pdh, a.pdl, price);
  const dn = targetsFor(a.states, -1, d, a.pdh, a.pdl, price);
  const invFor = (dir: 1 | -1): Target | null => {
    const s = H4 ?? H1 ?? D1!;
    const l = dir === 1 ? s.liqBelow : s.liqAbove;
    return l && (dir === 1 ? l.price < price : l.price > price) ? { label: `${s.tf} ${dir === 1 ? 'SSL' : 'BSL'} ${l.price.toFixed(d)} (${src(l.source)})`, price: l.price, distAtr: l.distAtr } : null;
  };
  const poi = (dir: 1 | -1): { tf: string; z: ZoneBrief } | null => {
    for (const s of [H1, H4].filter(Boolean) as TfState[]) {
      const z = dir === 1 ? s.zonesBelow.find((x) => x.dir === 1) : s.zonesAbove.find((x) => x.dir === -1);
      if (z) return { tf: s.tf, z };
    }
    return null;
  };
  const tList = (t: Target[]) => t.map((x, i) => `TP${i + 1} ${x.label} (${pctFrom(price, x.price)})`).join('; ');
  const scenarios: Scenario[] = [];
  const correction = htf !== 0 && mid !== 0 && mid === ltf && mid === -htf;
  const baseDir = correction ? mid : htf;

  if (baseDir !== 0) {
    const dir = baseDir as 1 | -1;
    const tBase = (dir === 1 ? up : dn).slice(0, 3);
    const inv = invFor(dir);
    const tAltAll = dir === 1 ? dn : up;
    const beyond = inv ? tAltAll.filter((t) => (dir === 1 ? t.price < inv.price : t.price > inv.price)) : [];
    const tAlt = tAltAll.slice(0, 2);
    const p = poi(dir);
    const sweepSide = dir === 1 ? 'SSL' : 'BSL';
    const sweepLvl = dir === 1 ? H1?.liqBelow : H1?.liqAbove;

    const why: string[] = [];
    if (correction) why.push(`4H і 1H уже ${dir === 1 ? 'бичачі' : 'ведмежі'} — локальний імпульс спрямований ${DIRW(dir)}, хоча 1D ще ${dir === 1 ? 'ведмежий' : 'бичачий'}.`);
    else why.push(`Старший ТФ (${D1 && D1.trend !== 0 ? '1D' : '4H'}) ${dir === 1 ? 'бичачий' : 'ведмежий'} — рух за старшим трендом статистично ймовірніший.`);
    if (H4?.lastEvent) why.push(`На 4H останній ${H4.lastEvent.type} ${DIRW(H4.lastEvent.dir)} на ${H4.lastEvent.level.toFixed(d)}${H4.lastEvent.dir === dir ? ' підтримує цей напрям' : ' поки протилежний — сценарію потрібне підтвердження'}.`);
    if (tBase[0]) why.push(`Найближча ціль — ${tBase[0].label}: ліквідність і незаповнені зони діють як «магніт» для ціни.`);
    if (ref.pdPct != null) why.push(`Ціна на ${ref.pdPct.toFixed(0)}% діапазону ${ref.tf}: ${(dir === 1 ? ref.pdPct < 50 : ref.pdPct >= 50) ? 'запас ходу в бік сценарію великий' : 'запас ходу обмежений — можливий відкат перед рухом'}.`);

    const confirm: string[] = [];
    if (p) confirm.push(`Відкат у зону ${p.tf} ${p.z.kind} ${p.z.dir === 1 ? 'bull' : 'bear'} ${p.z.bottom.toFixed(d)}–${p.z.top.toFixed(d)} і реакція від неї (свічка закривається ${dir === 1 ? 'вище' : 'нижче'} зони).`);
    if (sweepLvl && (dir === 1 ? sweepLvl.price < price : sweepLvl.price > price)) confirm.push(`Або зняття ${sweepSide} ${sweepLvl.price.toFixed(d)} (${src(sweepLvl.source)}) тінню з поверненням назад — класичний «збір стопів» перед рухом ${DIRW(dir)}.`);
    confirm.push(`Після цього — злам структури на 1H або 15M ${DIRW(dir)} (MSS/BOS) з імпульсною свічкою; вхід від FVG/OB, що утворився в цьому імпульсі, стоп за екстремумом.`);

    scenarios.push({
      kind: 'base', dir,
      title: correction ? `Основний: корекція ${DIRW(dir)} проти 1D` : `Основний: рух ${DIRW(dir)} за старшим трендом`,
      text: `${!correction && ltf === -dir ? `Спершу ймовірний відкат ${DIRW(-dir)}, далі` : 'Очікується'} ${correction ? 'рух' : 'продовження'} ${DIRW(dir)}. Цілі: ${tBase.length ? tList(tBase) : 'найближча ліквідність'}.`
        + (inv ? ` Сценарій скасовується закриттям 4H-свічки за ${inv.label} (${pctFrom(price, inv.price)}).` : ''),
      why, confirm, targets: tBase, invalidation: inv,
    });

    const whyAlt: string[] = [];
    if (correction) whyAlt.push(`Денний тренд ${DIRW(-dir)} досі не зламаний — корекція може завершитися будь-якої миті.`);
    else if (mid === -dir || ltf === -dir) whyAlt.push(`${mid === -dir ? '4H' : '1H'} вже йде ${DIRW(-dir)} — є ознаки слабкості основного тренду.`);
    else whyAlt.push('Ринок може зняти ліквідність з протилежного боку, перш ніж продовжити тренд, або розвернутися.');
    if (tAlt[0]) whyAlt.push(`Найближча протилежна ціль — ${tAlt[0].label} (${pctFrom(price, tAlt[0].price)}).`);
    scenarios.push({
      kind: 'alt', dir: (-dir) as 1 | -1,
      title: correction ? `Альтернативний: відновлення 1D-тренду ${DIRW(-dir)}` : `Альтернативний: ${dir === 1 ? 'зниження' : 'зростання'}`,
      text: `Якщо замість цього з'явиться злам структури 1H/4H ${DIRW(-dir)}, ймовірний рух до ${tAlt.length ? tAlt.map((t) => t.label).join(' → ') : 'протилежної ліквідності'}.`
        + (inv ? ` Закриття 4H за ${inv.label} зламає основний сценарій і відкриє ${beyond.length ? beyond.slice(0, 2).map((t) => t.label).join(' → ') : 'шлях далі'}.` : ''),
      why: whyAlt,
      confirm: [`4H CHoCH/MSS ${DIRW(-dir)} або закриття 4H за рівнем скасування основного сценарію.`, `Ретест зламаного рівня з протилежного боку і нова імпульсна свічка ${DIRW(-dir)}.`],
      targets: tAlt, invalidation: null,
    });
  } else {
    const u = up.slice(0, 3), dd = dn.slice(0, 3);
    scenarios.push({
      kind: 'range', dir: 0, title: 'Боковик: чекати виходу з діапазону',
      text: `Напрям не підтверджено. Вгорі ліквідність: ${u.length ? u.map((t) => `${t.label} (${pctFrom(price, t.price)})`).join('; ') : '—'}. Внизу: ${dd.length ? dd.map((t) => `${t.label} (${pctFrom(price, t.price)})`).join('; ') : '—'}.`,
      why: ['Тренди на ТФ не узгоджені — ринок накопичує позиції з обох боків.', 'Стопи учасників зосереджені за хаями й лоу діапазону — саме туди ціна, найімовірніше, піде першою.'],
      confirm: ['Зняття однієї зі сторін (sweep) з поверненням у діапазон.', 'Злам структури 1H/4H у протилежний бік від зняття — він і задасть напрям; ціль — протилежна межа діапазону.'],
      targets: [...u.slice(0, 1), ...dd.slice(0, 1)], invalidation: null,
    });
  }

  // ---------- що відстежувати ----------
  const watch: string[] = [];
  if (a.pdh != null && a.pdl != null) watch.push(`Реакцію на хай ${a.pdh.toFixed(d)} і лоу ${a.pdl.toFixed(d)} попереднього дня: зняття з поверненням — сигнал розвороту, закріплення за рівнем — продовження.`);
  if (H4?.liqAbove || H4?.liqBelow) watch.push(`Ключові рівні 4H: ${H4.liqAbove ? `BSL ${H4.liqAbove.price.toFixed(d)}` : ''}${H4.liqAbove && H4.liqBelow ? ' і ' : ''}${H4.liqBelow ? `SSL ${H4.liqBelow.price.toFixed(d)}` : ''} — закриття 4H за ними змінює картину.`);
  watch.push('Вікна сесій Лондона (07:00–10:00 UTC) і Нью-Йорка (12:00–15:00 UTC) — саме тоді найчастіше знімається ліквідність і формуються зломи структури.');
  watch.push('Новини високої важливості по валютах інструмента — перед ними краще не відкривати нові угоди (див. «Економічний календар»).');
  const best = a.strategies[0];
  if (best) watch.push(`Найкраща знайдена стратегія (${best.tf}): ${best.name} — вінрейт ${(best.winRate * 100).toFixed(0)}% на всьому вікні${best.r12 !== undefined ? `, ${best.r12 >= 0 ? "+" : ""}${best.r12.toFixed(1)}R за останні 12 міс` : ""}, за останній місяць ${best.wr.m1.trades ? `${(best.wr.m1.winRate * 100).toFixed(0)}% на ${best.wr.m1.trades} угодах` : 'угод не було'}. Сетапи за її правилами — найкращий спосіб відпрацювати сценарій.`);

  const b = scenarios[0];
  const headline = b.kind === 'range' ? 'Боковик, чекати sweep + злам' : `${b.dir === 1 ? '↑' : '↓'} ${b.targets[0] ? b.targets[0].label : DIRW(b.dir)}${b.invalidation ? ` · скасування ${b.invalidation.price.toFixed(d)}` : ''}`;
  return { mtf, conclusion, scenarios, watch, headline };
}
