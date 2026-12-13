---
name: strategy-discovery-and-modulation
description: Методологія конвеєра Research → Discovery → Modulation → Ranking у fx-smc-lab — простір кандидатів (Intraday і Swing), відсікання слабких, покоординатна модуляція параметрів, In-Sample/Out-of-Sample, мінімальна кількість угод і штраф малої вибірки. Використовуй при зміні src/lib/engine/discovery.ts, research.ts або при додаванні нових правил стратегій.
---

# Strategy Discovery & Modulation

Код: `src/lib/engine/discovery.ts` (`runPipeline`, `modulate`), `src/lib/engine/research.ts`.
Виконується у Web Worker (`src/workers/pipeline.worker.ts`).

## 1. Research (описовий)
Волатильність за сесіями/днями тижня (у ATR), частота sweep і реакція ≥1 ATR за 10 барів,
ефективність зон (FVG/OB/Breaker/OTE: дотик → реакція ≥1 ATR до інвалідації), діапазон барів біля новин.
Research НЕ впливає на вибір параметрів — це гарантує відсутність витоку OOS.

## 2. Discovery (тільки In-Sample)
Простір правил (декартовий добуток):
- trigger: `MSS | BOS | CHoCH` (CHoCH приймає також MSS — це його підтверджений підвид)
- entry: `FVG | OB | BREAKER | OTE`
- requireSweep: так/ні · useHtfBias: так/ні (HTF з `HTF_OF`)
- Intraday: killzones `[LO] [NY AM] [LO+NY AM] ANY`; Swing: Premium/Discount так/ні
- TP: `2R | 3R | ліквідність ≥ minRR`
Стилі на ТФ: 5M/15M — Intraday; 1H — обидва; 4H/1D — Swing.
Класичні стратегії (`engine/classic.ts`, `concept` ≠ SMC): kind × книжкові варіанти довжин (`CLASSIC_INFO.variants`) ×
EMA200 так/ні × HTF Bias так/ні × (Intraday) сесії ANY / LO+NY AM × вихід (2R/3R або SIGNAL; для mean reversion 1R/1.5R або SIGNAL;
для price action / ORB 1.5/2/3R зі структурним SL). Вхід ринковий на відкритті t+1. `settings.concepts` обмежує пошук.
AMT (`AMT_*`): профіль попереднього дня (`indicators.priorDayProfile`, TPO), лише ТФ ≤ 1H; виходи SIGNAL / 1.5R / 2R.
Перевірка «наперед» поза застосунком: `scripts/robust-search.ts` (3 сховані 6-міс. періоди, нуль = середнє всіх правил).
Відсікання: IS-угод ≥ 70% від мінімуму (Intraday 30, Swing 15), PF ≥ 0.9, E > −0.05R.
Різноманітність: ≤ 2 кандидати на сімейство (`style+trigger+entry`; для класики `style+kind`); ліміт модуляції окремо на концепцію:
SMC — `maxCandidates`, кожна інша — `max(2, ceil(maxCandidates/2))`.

## 3. Modulation (тільки In-Sample)
Покоординатний пошук (≤ 2 проходи), по одному параметру:
`entryLevel`, `slBufferAtr`, `rr`/`minRR`, `partialAtR`, `breakevenAtR`, `trailAtr` (лише з partial),
`orderExpiryBars`, `usePremiumDiscount`, `newsWindowMin` (у режимі BLOCK).
Класика: лише `classic.slAtr` (для ATR-стопів), `rr` (якщо exit=RR), `partialAtR`, `breakevenAtR`, `trailAtr` (з моменту входу, якщо без partial).
Правило входу (kind/a/b/ema200/exit, HTF Bias, сесії) модуляція НЕ змінює — це перевіряє `tests/classic.test.ts`.
Зміна приймається, лише якщо IS-score росте > 1.0 пункту і угод ≥ мінімуму. Кожна спроба пишеться в `modulationLog`
(параметр, from → to, метрики до/після, accepted).

## 4. Фінальна оцінка та рейтинг
Один прогін на всій історії; угоди маркуються `IS`/`OOS` за `entryIndex >= splitIndex`.
- Повна вибірка має ≥ мінімуму угод, інакше стратегія не потрапляє на сайт.
- Дедуплікація за сигнатурою угод (різні правила з тими самими угодами = одна стратегія).
- OOS Consistency = clamp(E_oos / E_is, 0, 1); 0 якщо E_oos ≤ 0 або OOS-угод < 5.
- Composite Score (див. скіл backtest-and-risk-engine) — критерій за замовчуванням.
- `rankStrategies` ЗАВЖДИ сортує від найкращої до найгіршої; `rank` = 1..n.
- Фільтр «прибуткова понад рік» (`engine/longterm.ts`, увімкнено за замовчуванням у рейтингу, скані й Аналізі дня): вікно ≥ 355 дн., net R за 12 міс > 0 і в кожному півріччі > 0, ≥ 20 угод за 12 міс, прибуток за все вікно, OOS ≥ 8 угод з E > 0. Це лише відбір готових результатів — не використовуй його як ціль оптимізації. Після фільтра ранги перераховуються (#1 — найкраща серед показаних).

## Правила анти-перенавчання (не порушувати)
- Жоден крок оптимізації не читає OOS-угоди.
- Не додавай параметр у модуляцію без розширення тесту `tests/pipeline.test.ts`.
- Кількість кандидатів × параметрів зростає → підвищуй MIN_IMPROVEMENT або мінімум угод.
- Тести йдуть на синтетиці з вбудованими патернами "маніпуляція → displacement": вона перевіряє коректність рушія, а не наявність edge. Висновки про стратегії — лише на реальних даних.
