---
name: chart-trades-and-calendar-ui
description: Як рендерити в fx-smc-lab свічковий графік (lightweight-charts v4 + Canvas-оверлей), шари SMC/ICT, історичні угоди (Entry/SL/TP, часткові, тривалість, R), маркери новин і синхронізацію з Trade Log без просідання FPS; дизайн-токени терміналу. Використовуй при роботі з src/components/** та src/app/**.
---

# Chart, Trades & Calendar UI

## Дизайн-токени (tailwind.config.ts)
Фон `#0A0D12`, панелі `#111620`, межі `#1E2634`; текст `#E5E7EB` / приглушений `#8B95A7`.
Bull/прибуток `#10B981`; bear/збиток/просадка/High-Impact `#EF4444`; Medium-Impact/часткові `#F59E0B`; Low `#EAB308`;
POI/ліквідність/виділення `#3B82F6` / `#8B5CF6`. Шрифти: Inter (UI), JetBrains Mono + `tabular-nums` для всіх чисел.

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
