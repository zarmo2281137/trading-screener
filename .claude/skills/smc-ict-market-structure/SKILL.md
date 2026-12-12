---
name: smc-ict-market-structure
description: Правила SMC/ICT для детектора fx-smc-lab — свінги, BOS/CHoCH/MSS, ліквідність (BSL/SSL, PDH/PDL, PWH/PWL, сесійні рівні), sweep, FVG, Order Block, Breaker, OTE, Premium/Discount, Killzones і правила "без візуального шуму". Використовуй при будь-якій зміні src/lib/engine/smcDetector.ts, src/lib/time.ts або шарів SMC на графіку.
---

# SMC / ICT Market Structure — канонічні правила

Джерело істини — глосарій ТЗ (розділ 0). Код: `src/lib/engine/smcDetector.ts`, `src/lib/time.ts`.
Будь-яке визначення нижче змінюється ТІЛЬКИ разом із тестами в `tests/lookahead.test.ts`.

## Головний інваріант: confirmedAt
Кожна подія має `index` (де намальована) і `confirmedAt` (після закриття якого бару вона відома).
- Детектор — потоковий: обробка бару `i` бачить лише `bars[0..i]`.
- Опубліковані поля (ціна, межі зони, рівень) НІКОЛИ не змінюються заднім числом. Щоб "оновити" рівень — закрий старий (`toIndex`) і створи новий.
- Поля життєвого циклу (`brokenAt`, `sweptAt`, `mitigatedAt`, `invalidatedAt`, `toIndex`) — індекси майбутніх барів; споживач на барі `t` порівнює їх з `t` (`zoneActiveAt`, `levelActiveAt`).
- Тест інваріантності префікса: `detect(bars[0..t])` ≡ `detect(bars)` для подій з `confirmedAt <= t`.

## Визначення (як у коді)
| Термін | Правило | confirmedAt |
|---|---|---|
| Swing High/Low | `high[c] > high[c±k]` (строго) для k=1..N; N=2 або 3 | `c + N` |
| BOS | `close > ` останнього підтвердженого непробитого Swing High при тренді bull (або тренд 0); дзеркально для bear | бар пробою |
| CHoCH | пробій тілом останнього протилежного свінгу ПРОТИ поточного тренду | бар пробою |
| MSS | CHoCH + displacement (тіло ≥ `displacementBodyAtr`·ATR у нозі) + FVG у нозі; `sweepBefore` фіксує попередній sweep (не обов'язковий) | бар пробою |
| Нога імпульсу | `legOrigin` = екстремум між зламаним свінгом і пробоєм; `legExtreme` = протилежний екстремум до бару пробою | — |
| BSL / SSL | рівні над swing high / під swing low, EQH/EQL (допуск `eqTolAtr`·ATR), PDH/PDL, PWH/PWL, Asia/London/NY H/L | `fromIndex` = перший бар, де рівень активний |
| Sweep | `high > BSL && close < BSL` (або дзеркально для SSL) на ОДНОМУ барі. Закриття за рівнем = пробій, не sweep | той самий бар |
| FVG bull | `low[i] > high[i-2]`, середня свічка бичача, розмір ≥ `minFvgAtr`·ATR; зона `[high[i-2], low[i]]` | `i` (3-тя свічка) |
| Order Block | остання протилежна свічка перед початком displacement, лише якщо імпульс дав BOS/MSS і залишив FVG; зона = high–low свічки | бар BOS/MSS |
| Breaker | OB, інвалідований імпульсною свічкою (тіло ≥ k·ATR) ПІСЛЯ зняття ліквідності протилежного боку; напрям інвертується | бар інвалідації |
| OTE | 0.618–0.786 ноги від `legExtreme`, середина 0.705 | бар тригера |
| Premium/Discount | EQ = 0.5 ноги; long — лише нижче EQ (Discount), short — вище (Premium) | — |
| PDH/PDL, PWH/PWL | торговий день стартує 17:00 NY, тиждень — неділя 17:00 NY | перший бар нового дня/тижня |

## Killzones (NY time, DST враховано в `time.ts`)
Asia 20:00–00:00 · London Open 02:00–05:00 · NY AM 07:00–10:00 · NY PM 13:30–16:00.
Сесійні рівні та killzones рахуються лише на ТФ ≤ 1H.

## Режим ринку
`HIGH_VOL`: ATR > 1.6× середнього ATR(100). `TREND`: efficiency ratio(20) > 0.3. Інакше `RANGE`.

## Анти-шум на графіку
- Кожен шар (свінги, структура, FVG, OB, Breaker, OTE, ліквідність, сесії, P/D) — окремий перемикач; за замовчуванням увімкнені лише структура + FVG/OB.
- Показуй лише ЖИВІ зони у видимому діапазоні + останні K (≈30) інвалідованих напівпрозоро.
- Зона малюється від `index` до `invalidatedAt` (або до правого краю), не на всю ширину.
- Рівні ліквідності: від `fromIndex` до `toIndex`; знятий рівень позначається ✕ на барі sweep.

## Чеклист перед зміною детектора
1. Чи використовує нова логіка лише `bars[0..i]`? 2. Чи має подія `confirmedAt`? 3. Чи не мутується опублікована ціна? 4. `npm test` зелений?
