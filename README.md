# FX SMC Lab

Вебдодаток технічного та алгоритмічного аналізу FX / металів / індексів за методологією **SMC/ICT**
(Smart Money Concepts / Inner Circle Trader): детекція ринкової структури, зон та ліквідності, автоматичний пошук
і «модуляція» торгових стратегій, бектест із витратами, ранжування, календар новин, ризик-менеджмент і експорт.

> ⚠ **Усі дані — стилізовані синтетичні (детермінований генератор), це не реальний ринок.**
> Результати бектесту не гарантують майбутніх результатів. Проєкт не є фінансовою порадою.

Стек: Next.js 14 (app router) · TypeScript · Tailwind 3 · lightweight-charts 4.2 · Web Worker · vitest.

## Швидкий старт

```bash
npm install
npm run dev          # http://localhost:3010
npm test             # vitest (lookahead, метрики, конвеєр)
npm run typecheck
npm run build && npm run start
```

При першому завантаженні автоматично запускається цикл **Research → Пошук → Модуляція** для EURUSD 15M
(у Web Worker; прогрес видно у верхній панелі). Нова комбінація інструмент/ТФ також запускає цикл автоматично.

## Імпорт CSV

Кнопка «Імпорт CSV» у верхній панелі. Формат: `Date/Time, Open, High, Low, Close, Volume`
(роздільники `,` `;` табуляція; допускаються окремі колонки Date і Time; формати `2024-01-02 13:00[:00]`,
`2024.01.02 13:00`, `02/01/2024 13:00` (DD/MM), ISO, Unix s/ms; час — UTC). Ім'я символу береться з імені файлу,
ТФ визначається автоматично, профіль витрат калібрується за даними (`calibrateProfile`), календар — синтетичний.
Мінімум 200 барів. Експорт поточних барів — у вкладці «Ризик та експорт».

## Інтерфейс

- **Верхня панель**: інструмент, ТФ, фільтр стилю (Усі / Intraday / Swing), шари SMC/ICT, режим угод
  (Вимк / Обрана стратегія / Порівняння топ-3), налаштування конвеєра (IS-частка, кандидати, swing N),
  статус конвеєра, таймер до наступної High-Impact новини, CSV.
- **Графік**: свічки + об'єм, один canvas-оверлей (структура, зони, ліквідність, killzones, P/D, OTE, новини, угоди).
  Клік по угоді — картка деталей; клік по рядку журналу — фокус на графіку.
- **Вкладки**: Research & Discovery · Рейтинг стратегій · Попередні угоди · Економічний календар · Ризик та експорт.

## Структура папок

```
src/lib/types.ts          доменні типи
src/lib/instruments.ts    профілі інструментів, ТФ, стилі
src/lib/time.ts           час NY, killzones, rollover
src/lib/data/             генератор, CSV, ресемплінг, getDataset
src/lib/calendar/         синтетичний календар + імпорт JSON
src/lib/engine/           smcDetector, htf, backtest, metrics, research, discovery, risk, export
src/workers/              Web Worker + PipelineClient
src/app/                  layout, page, globals.css
src/components/           UI (store, TopBar, ChartPanel, overlay, вкладки, TradeCard, EquityCurve)
tests/                    vitest
.claude/skills, agents    скіли та агенти проєкту
```

## Скіли та агенти

Скіли (`.claude/skills/`): `smc-ict-market-structure`, `strategy-discovery-and-modulation`,
`backtest-and-risk-engine`, `chart-trades-and-calendar-ui`.
Агенти (`.claude/agents/`): `research-quant`, `chart-smc-visualization`, `backtest-risk-calendar`,
`qa-anti-overfitting-auditor`.

## Як працює конвеєр

1. **Research** — детекція SMC, режими ринку, волатильність за сесіями/днями, sweep-и, статистика зон і новин.
2. **Discovery** — перебір сітки кандидатів (trigger × entry × фільтри) лише на In-Sample (IS), відсів за мін. кількістю угод і PF.
3. **Modulation** — покрокове покращення параметрів найкращих кандидатів, також лише на IS; кожен крок у логу (прийнято ✓/✗).
4. **Ranking** — повна вибірка + OOS-перевірка, Composite Score, сортування «найкращі зверху» (`rankStrategies`).

## Гарантії проти lookahead

- Детектор потоковий: кожна подія має `index` і `confirmedAt` (бар, після закриття якого подія відома).
- Стратегія на барі `t` бачить лише події з `confirmedAt <= t`; HTF Bias — лише із закритих HTF-барів.
- Опубліковані ціни подій не змінюються заднім числом (життєвий цикл — окремі поля `invalidatedAt`, `toIndex`).
- У бектесті з новин використовуються лише `time` та `impact`; `actual` не читається.
- Параметри оптимізуються тільки на IS; OOS використовується виключно для оцінки.
- Тести префікс-інваріантності: `tests/lookahead.test.ts`.

## Метрики

- Win: `r > 0`; Loss: `r ≤ 0`. `Expectancy = WR·AvgWin_R − LR·AvgLoss_R` (≡ mean(r)).
- `PF = ΣR⁺ / |ΣR⁻|` (∞, якщо збитків немає).
- Equity: `E_k = E_{k−1}·(1 + risk%·r_k)`, старт 100; `MaxDD% = max (Peak − E)/Peak·100`; `Net Profit % = E_end − 100`.
- Витрати: `costR = (spread + commission + Σ slippage·pct)/risk + swapR`; `swapR = −swap_side·nights·pct/risk`; `r = grossR − costR`.
- Composite (0..100) = 40·clamp(E·n/(n+20)/0.5) + 25·clamp((min(PF,3)−1)/2) + 20·clamp(1 − DD/30) + 15·OOS_consistency.
- Ризик портфеля: `σ_p = sqrt(Σ_i Σ_j w_i w_j ρ_ij)`, `w = dir·risk%`; кластери |ρ| ≥ 0.7, ліміти на портфель і кластер.

## Застереження

Дані генеруються детермінованим алгоритмом і лише імітують властивості ринку. Не використовуйте результати для
реальної торгівлі. Не є фінансовою порадою.
