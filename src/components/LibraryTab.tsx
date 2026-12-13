'use client';
import React, { useMemo } from 'react';
import type { ClassicKind, Concept } from '@/lib/types';
import { CLASSIC_INFO, CONCEPT_INFO, CONCEPT_ORDER, conceptOf } from '@/lib/engine/classic';
import { useStore } from './store';
import { ConceptBadge } from './ui';

const SMC_RULES: { t: string; r: string }[] = [
  { t: 'Тригер', r: 'BOS (продовження структури), CHoCH (перша зміна характеру), MSS (CHoCH після зняття ліквідності з displacement).' },
  { t: 'Вхід', r: 'Лімітний ордер від FVG, Order Block, Breaker або рівня OTE (0.618–0.705 імпульсу). Ордер живе обмежений час.' },
  { t: 'Фільтри', r: 'Sweep ліквідності перед тригером, HTF Bias (структура старшого ТФ), killzones (Лондон / NY AM), Premium/Discount.' },
  { t: 'Вихід', r: 'Ціль 2R / 3R або найближча протилежна ліквідність; опційно часткова фіксація, беззбиток, трейлінг.' },
];

/** Довідник: концепції, правила кожної стратегії та скільки їх знайдено / пройшло фільтр на поточних даних */
export default function LibraryTab() {
  const { result, verdicts, setConceptFilter, setSection, symbol, tf } = useStore();
  const stats = useMemo(() => {
    const m = new Map<Concept, { found: number; pass: number }>();
    for (const c of CONCEPT_ORDER) m.set(c, { found: 0, pass: 0 });
    for (const s of result?.strategies ?? []) {
      const a = m.get(conceptOf(s.params))!;
      a.found++;
      if (verdicts.get(s.id)?.pass) a.pass++;
    }
    return m;
  }, [result, verdicts]);
  const open = (c: Concept) => { setConceptFilter(c); setSection('ranking'); };

  return (
    <div className="space-y-3 p-3">
      <div className="card p-3 text-[12px] leading-relaxed">
        <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-lime">Як це працює</div>
        <p>
          Для обраного інструмента й таймфрейму рушій перебирає правила всіх концепцій нижче, тестує їх на першій частині історії (In-Sample),
          трохи налаштовує розмір стопу й керування позицією, а потім перевіряє на непобаченій частині (Out-of-Sample). Усі стратегії платять однакові витрати:
          спред, комісію, проковзування й свопи. Класичні стратегії входять ринковим ордером на відкритті наступної свічки після сигналу; SMC — лімітом від зони.
        </p>
        <p className="mt-1.5 text-mute">
          За замовчуванням рейтинг показує лише стратегії, прибуткові понад рік (≥ 12 міс історії, плюс за 12 міс і в кожному півріччі, ≥ 20 угод, плюс на OOS).
          Це відбір із багатьох кандидатів, а не доказ переваги: у нашій перевірці на 9 активах (1H/4H, дані до грудня 2026) з таких стратегій
          на наступних 6 місяцях, схованих від пошуку, у плюсі лишилась лише приблизно половина. Порожній список — чесний результат, а не помилка.
        </p>
      </div>

      {CONCEPT_ORDER.map((c) => {
        const info = CONCEPT_INFO[c], st = stats.get(c)!;
        const kinds = (Object.keys(CLASSIC_INFO) as ClassicKind[]).filter((k) => CLASSIC_INFO[k].concept === c);
        return (
          <section key={c} className="card p-3">
            <div className="flex flex-wrap items-center gap-2">
              <ConceptBadge concept={c} label={info.short} />
              <h3 className="text-[13px] font-semibold">{info.title}</h3>
              <span className="ml-auto text-[11px] text-mute">
                {result ? <>{symbol} {tf}: знайдено <span className="num text-ink">{st.found}</span>, прибуткових понад рік <span className={`num ${st.pass ? 'text-bull' : 'text-ink'}`}>{st.pass}</span></> : 'запустіть цикл, щоб побачити результати'}
              </span>
              <button className="btn !py-0.5 text-[10px]" onClick={() => open(c)} disabled={!result}>У рейтингу →</button>
            </div>
            <p className="mt-1.5 text-[12px] leading-relaxed">{info.idea}</p>
            <p className="text-[11px] text-mute">Коли працює: {info.when}</p>
            <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
              {c === 'SMC'
                ? SMC_RULES.map((r) => (
                  <div key={r.t} className="border border-line bg-bg/40 p-2">
                    <div className="text-[11px] font-semibold">{r.t}</div>
                    <div className="mt-0.5 text-[11px] leading-snug text-mute">{r.r}</div>
                  </div>
                ))
                : kinds.map((k) => {
                  const ki = CLASSIC_INFO[k];
                  return (
                    <div key={k} className="border border-line bg-bg/40 p-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[11px] font-semibold">{ki.title}</span>
                        <span className="num text-[9px] text-mute">{ki.styles.join(' / ')}{ki.needsSessions ? ' · 5M–1H' : ''}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] leading-snug text-mute">{ki.rules}</div>
                      <div className="num mt-1 text-[10px] text-mute">
                        Варіанти: {ki.variants.map(([a, b]) => ki.label(a, b)).join(' · ')} · SL {ki.structuralSl ? 'за патерном' : `${ki.slAtr}×ATR`}
                      </div>
                    </div>
                  );
                })}
            </div>
          </section>
        );
      })}

      <div className="card p-3 text-[11px] leading-relaxed text-mute">
        <div className="mb-1 font-semibold uppercase tracking-wider text-ink">Спільні фільтри й виходи</div>
        <ul className="list-disc space-y-0.5 pl-4">
          <li><span className="text-ink">EMA200</span> — торгувати лише в бік довгого тренду (ціна вище / нижче EMA200).</li>
          <li><span className="text-ink">HTF Bias</span> — лише в бік структури старшого таймфрейму (тільки закриті бари старшого ТФ).</li>
          <li><span className="text-ink">LO / NY AM</span> — для внутрішньоденних: сигнали лише в сесії Лондона та ранку Нью-Йорка; позиції закриваються до 16:00 NY.</li>
          <li><span className="text-ink">Вихід за сигналом</span> — без фіксованої цілі: закриття, коли спрацьовує власне правило виходу стратегії (зворотний перетин, середня лінія тощо).</li>
          <li><span className="text-ink">Модуляція</span> змінює лише стоп, ціль, часткову фіксацію, беззбиток і трейлінг — і лише на In-Sample.</li>
        </ul>
        <div className="mb-1 mt-2 font-semibold uppercase tracking-wider text-ink">Чого тут немає і чому</div>
        <p>
          VWAP, Volume Profile, Wyckoff і VSA потребують справжнього обсягу торгів, а для форекс-пар він недоступний (Yahoo віддає 0, у спот-FX немає
          централізованого обсягу). Тому AMT тут побудовано на профілі за часом (TPO, Market Profile), а не за обсягом. Wyckoff і хвильовий аналіз
          до того ж значною мірою дискреційні — їх неможливо чесно автоматизувати без підгонки.
        </p>
      </div>
    </div>
  );
}
