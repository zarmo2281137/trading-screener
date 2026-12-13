# fx-smc-lab — інструкції для Claude

Вебдодаток технічного й алгоритмічного аналізу FX / металів / індексів за SMC/ICT і класичними концепціями.
Стек: Next.js 14 (app router) + TypeScript + Tailwind + lightweight-charts 4.2 + Web Worker.

## Структура
- `src/lib/types.ts` — усі доменні типи.
- `src/lib/engine/` — ядро: `smcDetector` (потоковий, з confirmedAt), `htf` (HTF Bias), `backtest`, `metrics`,
  `research`, `discovery` (конвеєр + модуляція), `indicators` + `classic` (не-SMC стратегії: тренд, пробій, mean reversion, price action), `longterm` (фільтр «прибуткова понад рік», лише звітність), `risk`, `export`.
- `src/lib/data/` — реальні дані (`yahoo.ts`, `realData.ts`, маршрут `src/app/api/market`), CSV-імпорт, ресемплінг. `generator.ts` і `dataset.ts` — синтетика ЛИШЕ для тестів.
- `src/lib/calendar/` — `calendar.ts` (імпорт JSON, nextHighImpact); `generator.ts` — лише для тестів.
- `src/workers/` — Web Worker і `PipelineClient`.
- `src/app`, `src/components` — UI.
- `tests/` — vitest: lookahead (префікс-інваріантність, у т.ч. `classic.test.ts`), метрики, конвеєр.

## Скіли та агенти
Скіли: `.claude/skills/{smc-ict-market-structure, strategy-discovery-and-modulation, backtest-and-risk-engine, chart-trades-and-calendar-ui}`.
Агенти: `.claude/agents/{research-quant, chart-smc-visualization, backtest-risk-calendar, qa-anti-overfitting-auditor}`.
Перед зміною модуля читай відповідний скіл; після суттєвих змін запускай агента `qa-anti-overfitting-auditor`.

## Неприпустимо
- Використовувати дані бару t+1 для рішення на барі t (дивись `confirmedAt`, `closedHtfAt`).
- Читати `NewsEvent.actual` у бектесті.
- Оптимізувати параметри на OOS.
- Ламати сортування рейтингу (#1 — найкраща).

## Команди
`npm run dev` · `npm test` · `npm run typecheck` · `npm run build`
