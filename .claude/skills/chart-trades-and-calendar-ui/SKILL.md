---
name: chart-trades-and-calendar-ui
description: Як рендерити в fx-smc-lab свічковий графік (lightweight-charts v4 + Canvas-оверлей), шари SMC/ICT, історичні угоди (Entry/SL/TP, часткові, тривалість, R), маркери новин і синхронізацію з Trade Log без просідання FPS; дизайн-токени терміналу. Використовуй при роботі з src/components/** та src/app/**.
---

# Chart, Trades & Calendar UI

## Дизайн-токени «Графіт + неон» (tailwind.config.ts, globals.css)
Фон `#0B0B0F` (+ зерно 3.5%), панелі `#15151C`, вторинна поверхня `#1C1C25`, роздільники `#24242E`, неонова межа `rgba(198,255,61,.12)` (`border-edge`);
текст `#ECECF1` / приглушений `#8A8A99`. Акценти: lime `#C6FF3D` (активне, primary, фокус, вибраний рядок), magenta `#FF3DCB` (OOS, обрана угода, порівняння).
Bull `#3DFFB4`; bear/збиток/просадка/High `#FF4D6D`; Medium/часткові `#FFB547`; Low `#E8E36A`. POI/ліквідність — lime і magenta з низькою альфою.
Шрифти: Space Grotesk (UI; кирилиця — fallback Onest) + JetBrains Mono з `tabular-nums` для всіх чисел (`.num`).
Форма: кутова (радіус ≤ 4px), `clip-path` лише для 1–2 hero-елементів (`.clip-corner`, `.clip-tag`), неонове світіння на hover/focus (`shadow-neon`), 150 мс, `prefers-reduced-motion`.
Утиліти: `.btn`, `.btn-primary`, `.inp`, `.card`, `.lbl`, `.seg` (сегментований перемикач, `aria-pressed`), `.th/.td`.

## Лейаут
Ліва панель (232px / 64px): логотип, розділи (`store.section`), інструменти, статус конвеєра, запуск. Верхня смуга: ТФ, стиль, Період бектесту (`settings.backtestMonths`, за замовч. 6), шари, режим угод, новини, CSV.
Розділ «Графік» — графік на всю висоту + колонка KPI/equity; інші розділи — графік ≥ 56vh і картка розділу знизу.
Вікно бектесту (`result.window`): затемнення до `startIndex`, лайм-лінія «Старт бектесту», маджента-пунктир «IS | OOS» (overlay.ts); видимий діапазон = вікно (>1500 барів — останні ~600), кнопка «Показати все вікно».

## Графік
- `lightweight-charts@4.2` — свічки + volume. Дані — `time` у секундах (UTCTimestamp).
- SMC-шари, угоди й новини — ОДИН `<canvas>` поверх графіка (pointer-events: none), перемальовується в `requestAnimationFrame`
  при `subscribeVisibleLogicalRangeChange` / resize / зміні шарів. Координати: `timeScale().logicalToCoordinate(index)` і `series.priceToCoordinate(price)`.
- Малюй лише об'єкти, що перетинають видимий логічний діапазон. Ціль ≥ 55 FPS на 15k барах.
- Анти-шум: кожен шар — перемикач; зони від `index` до `invalidatedAt` або правого краю; інвалідовані — 25% прозорості, максимум ~30.

## Угоди на графіку
- Вхід: ▲ (LONG, зелений) / ▼ (SHORT, червоний) на `entryIndex`.
- Прямокутники ризику (SL, червоний 15%) і цілі (TP, зелений 15%) від входу до виходу; лінія partial — помаранчева пунктирна.
- Лінія утримання вхід → кожен вихід; мітка `+3.1R` / `−1.0R` / `BE` (|r| < 0.1) і тривалість (`fmtDuration`).
- Підсвічування тригера: зона `trigger.zoneId` + рівень події `trigger.eventId` (+ sweep, якщо є).
- Фільтри: Усі / Wins / Losses / Останні N; режим порівняння топ-3 стратегій (різні кольори маркерів).
- Синхронізація: клік у Trade Log → `timeScale().setVisibleLogicalRange` навколо угоди + виділення; клік на графіку → hit-test угод → картка деталей.

## Новини
Маркери біля нижньої осі (колір за impact), тултип: час, валюта, назва, Actual/Forecast/Previous.
Таймер до наступної High-Impact у верхній панелі (оновлення раз на секунду, лише текстовий вузол).

## Продуктивність
- Важкі розрахунки — тільки через `PipelineClient` (Web Worker). Детекція для графіка — `client.detect` або main thread (<50 мс на 15k).
- Таблиці > 200 рядків — віртуалізація (фіксована висота рядка + slice за scrollTop).
- Не тримай масиви барів у часто оновлюваному React state — `useRef` + явний redraw.
