# Широкий пошук правил з перевіркою на прихованих періодах — 2026-12-13

## Висновок коротко

- **Перебір не дає переваги.** Правила, відібрані як найкращі на періоді розробки, на схованих періодах у середньому не кращі за випадковий вибір з усіх правил:
  перевірка 0 — E 0.000R проти −0.026R у всіх правил; A — −0.135R проти −0.077R; B — −0.009R проти +0.002R. Тобто оптимізація під минуле тут нічого не додає.
- **9 «фіналістів»** (усі — 4H слідування за трендом у бік EMA200: EMA 9/21 і 10/30 cross, Supertrend 10×3, Ichimoku TK) були відібрані в розробці двічі,
  у плюсі на всіх трьох схованих періодах і витримують витрати ×1.5 (+0.1…+0.2R на угоду, 5–7 з 9 активів у плюсі). Найкращий — EMA 9/21 cross · EMA200 · 2R · SL 1.5×ATR:
  +1.3R / 141, +11.2R / 121, +23.3R / 131 угод.
  **Але** вся родина «4H EMA cross + EMA200» (120 варіантів) на перевірці A була в мінусі (−0.121R на угоду) — фіналісти можуть бути вдалим вибором параметрів, а не перевагою.
  Це список для спостереження наперед (paper-trading), не підтверджена стратегія.
- **Єдина родина, що в середньому в плюсі на всіх трьох схованих періодах без жодного відбору** — 1H SMC MSS → FVG (72 варіанти): +0.121R, +0.018R, +0.059R на угоду.
  Перевага мала й нестабільна (на A майже нуль).
- AMT (профіль за часом, TPO) у середньому в мінусі на всіх трьох періодах.
- Даних мало: ~2.5 року 1H з Yahoo, тож кожен схований період — 6 місяців. Для серйозного висновку потрібні 5–10 років (Dukascopy локально).

Дані: Yahoo 1H (FX з 2024-02-26, метали/індекси з 2024-07-22, до 2026-12-11), 4H — ресемплінг. 9 інструментів. Витрати — профілі інструментів застосунку. Ризик на угоду не впливає на R.

Перевірено **6536 правил** (58824 прогонів правило×ТФ×стиль×актив, кожен у двох складках).

| Складка | Розробка (пошук бачить) | Перевірка (схована) |
|---|---|---|
| 0 | до 2025-06-11 | 2025-06-11 … 2025-12-10 |
| A | до 2025-12-11 | 2025-12-11 … 2026-06-10 |
| B | до 2026-06-11 | 2026-06-11 … 2026-12-11 |

## 1. Універсальні правила (одне правило на всі активи)

Відбір у розробці: ≥ 10 угод на ≥ 7 активах, плюс на ≥ 6 з 9, сумарний PF ≥ 1.15. Перевірка — ті самі параметри на всіх активах.

### Складка 0: відібрано 183 правил

На перевірці разом: -5.7R на 25443 угод (E -0.000R), у плюсі 102 з 183. Нуль (усі 6396 правил): середнє E -0.026R на угоду.

| ТФ | Концепція | Правило | Розробка R / угод / PF | активів у плюсі | Перевірка R / угод / PF | активів у плюсі |
|---|---|---|---:|---:|---:|---:|
| 1H | TREND | MACD 12/26/9 cross · EMA200 · вихід за сигналом · SL 1.5×ATR | +144.4 / 1826 / 1.15 | 7/9 | +16.7 / 912 / 1.04 | 4/9 |
| 1H | TREND | MACD 12/26/9 cross · EMA200 · HTF Bias · вихід за сигналом · SL 1.5×ATR | +99.9 / 1319 / 1.15 | 6/9 | -31.0 / 652 / 0.91 | 4/9 |
| 1H | TREND | EMA 10/30 cross · 3R · SL 3×ATR | +91.9 / 525 / 1.24 | 8/9 | +47.6 / 227 / 1.30 | 7/9 |
| 1H | MEANREV | BB 20/2.5 reversion · HTF Bias · 3R · SL 2×ATR | +72.8 / 409 / 1.24 | 7/9 | -29.6 / 193 / 0.81 | 3/9 |
| 1H | AMT | AMT: прийняття поза VA (3 закр.) · HTF Bias · 3R · SL 2×ATR | +69.5 / 455 / 1.20 | 6/9 | -37.0 / 242 / 0.82 | 3/9 |
| 1H | TREND | Ichimoku TK 9/26 · HTF Bias · вихід за сигналом · SL 1.5×ATR | +68.9 / 830 / 1.16 | 7/9 | -36.6 / 408 / 0.84 | 3/9 |
| 1H | AMT | AMT: прийняття поза VA (3 закр.) · EMA200 · HTF Bias · 3R · SL 2×ATR | +66.2 / 395 / 1.22 | 7/9 | -37.1 / 208 / 0.79 | 2/9 |
| 4H | TREND | Supertrend 10×2 · EMA200 · 3R · SL 1.5×ATR | +60.9 / 235 / 1.36 | 7/9 | +3.0 / 153 / 1.02 | 4/9 |
| 1H | BREAKOUT | BB 20/1.5 squeeze breakout · EMA200 · 3R · SL 3×ATR | +55.1 / 279 / 1.27 | 8/9 | +0.5 / 135 / 1.00 | 2/9 |
| 4H | TREND | Supertrend 10×2 · EMA200 · вихід за сигналом · SL 1.5×ATR | +55.1 / 275 / 1.35 | 8/9 | +9.9 / 177 / 1.08 | 3/9 |
| 4H | TREND | Supertrend 10×2 · EMA200 · 2R · SL 1.5×ATR | +54.1 / 261 / 1.34 | 8/9 | -0.1 / 160 / 1.00 | 5/9 |
| 1H | TREND | Ichimoku TK 9/26 · HTF Bias · вихід за сигналом · SL 3×ATR | +53.5 / 825 / 1.23 | 8/9 | -13.6 / 408 / 0.89 | 3/9 |
| 1H | SMC | CHoCH → FVG · Sweep · HTF swing · Liq ≥2R | +51.5 / 251 / 1.28 | 6/9 | +10.8 / 138 / 1.11 | 4/9 |
| 1H | MEANREV | BB 30/2 reversion · HTF Bias · 3R · SL 2×ATR | +51.2 / 380 / 1.18 | 6/9 | -32.5 / 189 / 0.79 | 3/9 |
| 4H | MEANREV | BB 20/2 reversion · 2R · SL 2×ATR | +50.8 / 422 / 1.19 | 6/9 | +12.4 / 265 / 1.07 | 6/9 |
| 1H | AMT | AMT: прийняття поза VA (2 закр.) · EMA200 · HTF Bias · 3R · SL 3×ATR | +49.1 / 447 / 1.28 | 7/9 | -14.1 / 233 / 0.85 | 3/9 |
| 1H | BREAKOUT | BB 20/2 squeeze breakout · EMA200 · 3R · SL 3×ATR | +48.5 / 257 / 1.26 | 8/9 | +17.6 / 118 / 1.20 | 6/9 |
| 1H | BREAKOUT | BB 20/1.5 squeeze breakout · EMA200 · HTF Bias · 3R · SL 3×ATR | +48.3 / 222 / 1.30 | 6/9 | +5.4 / 104 / 1.07 | 5/9 |
| 4H | MEANREV | RSI(14) 25/75 reversal · 2R · SL 1.5×ATR | +46.8 / 175 / 1.46 | 8/9 | -9.2 / 90 / 0.86 | 4/9 |
| 4H | TREND | EMA 9/21 cross · EMA200 · 2R · SL 1.5×ATR | +46.3 / 217 / 1.35 | 8/9 | +1.3 / 141 / 1.01 | 6/9 |
| 1H | SMC | BOS → FVG · HTF swing · Liq ≥2R | +46.1 / 241 / 1.26 | 6/9 | -4.4 / 143 / 0.96 | 3/9 |
| 1H | TREND | Ichimoku TK 9/26 · HTF Bias · 3R · SL 3×ATR | +44.8 / 787 / 1.15 | 7/9 | -18.4 / 380 / 0.88 | 4/9 |
| 4H | TREND | Supertrend 14×2.5 · EMA200 · 3R · SL 1.5×ATR | +44.4 / 182 / 1.34 | 7/9 | +7.3 / 122 / 1.08 | 4/9 |
| 4H | TREND | EMA 9/21 cross · EMA200 · 3R · SL 1.5×ATR | +44.3 / 199 / 1.30 | 6/9 | +16.1 / 136 / 1.16 | 5/9 |
| 4H | TREND | EMA 9/21 cross · HTF Bias · 2R · SL 1.5×ATR | +44.2 / 169 / 1.44 | 9/9 | +5.1 / 108 / 1.07 | 4/9 |
| … | | ще 158 | | | | |

### Складка A: відібрано 174 правил

На перевірці разом: -2549.1R на 18877 угод (E -0.135R), у плюсі 35 з 174. Нуль (усі 6424 правил): середнє E -0.077R на угоду.

| ТФ | Концепція | Правило | Розробка R / угод / PF | активів у плюсі | Перевірка R / угод / PF | активів у плюсі |
|---|---|---|---:|---:|---:|---:|
| 1H | TREND | EMA 10/30 cross · 3R · SL 3×ATR | +139.4 / 752 / 1.26 | 9/9 | -82.0 / 218 / 0.57 | 2/9 |
| 1H | TREND | Supertrend 20×3 · 3R · SL 3×ATR | +125.6 / 761 / 1.23 | 8/9 | -30.0 / 259 / 0.86 | 3/9 |
| 1H | TREND | Supertrend 14×2.5 · 3R · SL 3×ATR | +112.2 / 814 / 1.19 | 8/9 | -81.0 / 275 / 0.66 | 2/9 |
| 4H | TREND | Supertrend 10×2 · 3R · SL 1.5×ATR | +81.9 / 596 / 1.19 | 6/9 | -59.9 / 235 / 0.70 | 1/9 |
| 1H | SMC | CHoCH → FVG · HTF swing · Liq ≥2R | +80.2 / 485 / 1.23 | 6/9 | -53.7 / 169 / 0.63 | 2/9 |
| 4H | TREND | Supertrend 20×3 · EMA200 · вихід за сигналом · SL 2×ATR | +75.5 / 282 / 1.46 | 7/9 | -32.8 / 99 / 0.53 | 2/9 |
| 4H | MEANREV | RSI(14) 30/70 reversal · 3R · SL 1.5×ATR | +74.8 / 515 / 1.20 | 7/9 | -48.7 / 182 / 0.69 | 2/9 |
| 4H | MEANREV | BB 20/2 reversion · 3R · SL 2×ATR | +74.5 / 521 / 1.20 | 8/9 | -35.3 / 189 / 0.77 | 3/9 |
| 4H | MEANREV | RSI(7) 20/80 reversal · 3R · SL 2×ATR | +67.0 / 439 / 1.21 | 7/9 | -33.9 / 141 / 0.71 | 1/9 |
| 4H | TREND | Supertrend 10×3 · EMA200 · вихід за сигналом · SL 3×ATR | +66.3 / 275 / 1.54 | 8/9 | -17.7 / 93 / 0.63 | 3/9 |
| 1H | BREAKOUT | BB 20/2 squeeze breakout · EMA200 · 3R · SL 3×ATR | +66.1 / 375 / 1.24 | 8/9 | -10.1 / 127 / 0.90 | 4/9 |
| 4H | TREND | Supertrend 10×2 · EMA200 · вихід за сигналом · SL 1.5×ATR | +64.9 / 452 / 1.23 | 8/9 | -30.9 / 191 / 0.75 | 2/9 |
| 4H | TREND | Supertrend 10×2 · EMA200 · 3R · SL 1.5×ATR | +63.9 / 388 / 1.22 | 7/9 | -28.0 / 162 / 0.79 | 4/9 |
| 4H | TREND | Ichimoku TK 9/26 · 3R · SL 1.5×ATR | +63.1 / 298 / 1.29 | 7/9 | -36.6 / 126 / 0.66 | 1/9 |
| 4H | TREND | Ichimoku TK 9/26 · HTF Bias · 3R · SL 1.5×ATR | +62.8 / 213 / 1.42 | 6/9 | -26.4 / 86 / 0.64 | 3/9 |
| 1H | SMC | CHoCH → FVG · Sweep · HTF swing · Liq ≥2R | +62.3 / 389 / 1.22 | 6/9 | -56.7 / 137 / 0.54 | 1/9 |
| 4H | TREND | Supertrend 20×3 · EMA200 · вихід за сигналом · SL 3×ATR | +61.2 / 283 / 1.48 | 8/9 | -24.4 / 99 / 0.55 | 2/9 |
| 1H | BREAKOUT | BB 20/2 squeeze breakout · EMA200 · вихід за сигналом · SL 1.5×ATR | +61.0 / 509 / 1.19 | 6/9 | +22.4 / 176 / 1.20 | 5/9 |
| 4H | TREND | EMA 9/21 cross · EMA200 · 3R · SL 1.5×ATR | +60.4 / 335 / 1.24 | 7/9 | -3.0 / 106 / 0.96 | 5/9 |
| 4H | TREND | Supertrend 20×3 · EMA200 · вихід за сигналом · SL 1.5×ATR | +59.4 / 281 / 1.30 | 6/9 | -28.9 / 99 / 0.62 | 2/9 |
| 1H | BREAKOUT | BB 20/2 squeeze breakout · HTF Bias · 3R · SL 3×ATR | +56.4 / 338 / 1.23 | 6/9 | -6.3 / 97 / 0.92 | 4/9 |
| 4H | TREND | Supertrend 10×2 · EMA200 · вихід за сигналом · SL 2×ATR | +56.0 / 452 / 1.24 | 8/9 | -32.2 / 191 / 0.70 | 2/9 |
| 4H | MEANREV | RSI(14) 25/75 reversal · 3R · SL 2×ATR | +55.6 / 247 / 1.32 | 7/9 | -25.0 / 71 / 0.59 | 2/9 |
| 1H | BREAKOUT | BB 20/1.5 squeeze breakout · EMA200 · 3R · SL 3×ATR | +55.5 / 414 / 1.18 | 7/9 | -18.9 / 134 / 0.83 | 4/9 |
| 4H | TREND | Supertrend 10×3 · EMA200 · 3R · SL 3×ATR | +54.0 / 176 / 1.49 | 6/9 | +5.4 / 56 / 1.15 | 5/9 |
| … | | ще 149 | | | | |

### Складка B: відібрано 76 правил

На перевірці разом: -61.0R на 6802 угод (E -0.009R), у плюсі 29 з 76. Нуль (усі 6423 правил): середнє E +0.002R на угоду.

| ТФ | Концепція | Правило | Розробка R / угод / PF | активів у плюсі | Перевірка R / угод / PF | активів у плюсі |
|---|---|---|---:|---:|---:|---:|
| 1H | BREAKOUT | BB 20/2 squeeze breakout · EMA200 · вихід за сигналом · SL 1.5×ATR | +83.4 / 685 / 1.19 | 6/9 | -1.2 / 184 / 0.99 | 4/9 |
| 1H | BREAKOUT | BB 20/2 squeeze breakout · EMA200 · вихід за сигналом · SL 2×ATR | +66.4 / 670 / 1.20 | 7/9 | -5.5 / 181 / 0.95 | 5/9 |
| 4H | TREND | Supertrend 10×3 · EMA200 · 3R · SL 3×ATR | +59.4 / 232 / 1.40 | 6/9 | +0.8 / 65 / 1.02 | 5/9 |
| 4H | TREND | EMA 9/21 cross · EMA200 · 2R · SL 1.5×ATR | +58.9 / 479 / 1.19 | 7/9 | +23.3 / 131 / 1.29 | 7/9 |
| 1H | BREAKOUT | BB 20/2 squeeze breakout · EMA200 · вихід за сигналом · SL 1.5×ATR | +58.7 / 680 / 1.16 | 6/9 | -11.7 / 185 / 0.90 | 4/9 |
| 1H | TREND | EMA 9/21 cross · EMA200 · LO/NY AM · вихід за сигналом · SL 2×ATR | +58.5 / 733 / 1.18 | 7/9 | -4.2 / 189 / 0.96 | 4/9 |
| 4H | TREND | EMA 9/21 cross · EMA200 · 3R · SL 1.5×ATR | +57.4 / 441 / 1.17 | 6/9 | +33.1 / 122 / 1.38 | 6/9 |
| 4H | TREND | Supertrend 10×2 · EMA200 · 3R · SL 3×ATR | +54.5 / 313 / 1.27 | 7/9 | -15.1 / 82 / 0.76 | 3/9 |
| 1H | BREAKOUT | BB 20/2 squeeze breakout · HTF Bias · 3R · SL 3×ATR | +50.1 / 435 / 1.15 | 7/9 | -6.0 / 112 / 0.93 | 5/9 |
| 1H | BREAKOUT | BB 20/2 squeeze breakout · EMA200 · HTF Bias · 3R · SL 3×ATR | +49.3 / 382 / 1.17 | 7/9 | -6.2 / 101 / 0.92 | 3/9 |
| 4H | TREND | Supertrend 10×3 · EMA200 · вихід за сигналом · SL 3×ATR | +48.7 / 368 / 1.29 | 6/9 | -3.5 / 101 / 0.93 | 4/9 |
| 1H | TREND | EMA 21/55 cross · EMA200 · HTF Bias · 3R · SL 3×ATR | +47.4 / 398 / 1.16 | 6/9 | +14.8 / 103 / 1.19 | 5/9 |
| 1H | BREAKOUT | BB 20/2 squeeze breakout · LO/NY AM · вихід за сигналом · SL 1.5×ATR | +47.3 / 505 / 1.16 | 6/9 | +10.6 / 123 / 1.14 | 5/9 |
| 1H | AMT | AMT: повернення у Value Area (1 закр.) · HTF Bias · 3R | +47.3 / 338 / 1.18 | 7/9 | -30.4 / 98 / 0.64 | 4/9 |
| 4H | TREND | Ichimoku TK 9/26 · HTF Bias · 2R · SL 1.5×ATR | +46.9 / 316 / 1.23 | 7/9 | +4.7 / 83 / 1.09 | 6/9 |
| 1H | BREAKOUT | BB 20/2 squeeze breakout · EMA200 · вихід за сигналом · SL 3×ATR | +45.7 / 663 / 1.20 | 7/9 | -0.4 / 177 / 0.99 | 5/9 |
| 4H | TREND | MACD 8/21/9 cross · EMA200 · 3R · SL 3×ATR | +45.3 / 365 / 1.19 | 7/9 | -17.9 / 103 / 0.77 | 2/9 |
| 4H | TREND | EMA 9/21 cross · EMA200 · 1.5R · SL 2×ATR | +44.5 / 442 / 1.18 | 8/9 | +16.6 / 120 / 1.25 | 6/9 |
| 4H | TREND | EMA 9/21 cross · EMA200 · HTF Bias · 2R · SL 1.5×ATR | +44.4 / 319 / 1.22 | 7/9 | +23.0 / 91 / 1.42 | 6/9 |
| 4H | TREND | EMA 9/21 cross · EMA200 · 2R · SL 2×ATR | +43.0 / 412 / 1.16 | 7/9 | +26.1 / 114 / 1.38 | 6/9 |
| 1H | BREAKOUT | BB 20/2 squeeze breakout · EMA200 · HTF Bias · вихід за сигналом · SL 1.5×ATR | +42.9 / 501 / 1.16 | 6/9 | -2.0 / 137 / 0.97 | 5/9 |
| 4H | TREND | EMA 9/21 cross · EMA200 · 1.5R · SL 3×ATR | +42.1 / 326 / 1.23 | 8/9 | +23.4 / 87 / 1.54 | 6/9 |
| 1H | AMT | AMT: повернення у Value Area (1 закр.) · EMA200 · HTF Bias · 3R | +41.6 / 255 / 1.31 | 7/9 | -13.7 / 80 / 0.75 | 4/9 |
| 4H | TREND | EMA 9/21 cross · HTF Bias · 2R · SL 1.5×ATR | +40.5 / 375 / 1.17 | 7/9 | +23.9 / 101 / 1.39 | 8/9 |
| 1H | SMC | MSS → OTE 0.705 · HTF Bias · HTF swing · Liq ≥2R | +40.5 / 168 / 1.34 | 6/9 | +15.2 / 33 / 1.70 | 6/9 |
| … | | ще 51 | | | | |

**Відібрані в A і B та в плюсі на перевірці обох: 9.** Деталі — у розділі 4.

## 2. Найкращі правила під кожен актив (як робить оптимізатор)

Відбір у розробці: на кожному активі й ТФ топ-3 правила за сумою R (≥ 25 угод, PF ≥ 1.2). Перевірка — ті самі параметри на тому самому активі.

### Складка 0: 54 відібраних, на перевірці -23.1R на 2920 угод (E -0.008R), у плюсі 24 з 54

<details><summary>Таблиця</summary>

| Актив | ТФ | Концепція | Правило | Розробка R / угод | Перевірка R / угод |
|---|---|---|---|---:|---:|
| EURUSD | 1H | TREND | EMA 9/21 cross · EMA200 · 3R · SL 2×ATR | +34.6 / 118 | -16.9 / 44 |
| EURUSD | 1H | TREND | EMA 20/50 cross · 3R · SL 3×ATR | +29.2 / 81 | +21.2 / 20 |
| EURUSD | 1H | AMT | AMT: прийняття поза VA (2 закр.) · 3R · SL 1.5×ATR | +21.7 / 108 | -0.7 / 43 |
| EURUSD | 4H | TREND | Supertrend 10×2 · 3R · SL 1.5×ATR | +30.6 / 53 | +17.1 / 17 |
| EURUSD | 4H | MEANREV | BB 20/2.5 reversion · 3R · SL 1.5×ATR | +28.7 / 44 | -3.9 / 19 |
| EURUSD | 4H | BREAKOUT | Donchian 10/5 (Turtle) · 3R · SL 1.5×ATR | +23.4 / 88 | +16.7 / 29 |
| GBPUSD | 1H | TREND | MACD 8/21/9 cross · EMA200 · 3R · SL 1.5×ATR | +45.1 / 234 | -0.4 / 107 |
| GBPUSD | 1H | AMT | AMT: прийняття поза VA (2 закр.) · EMA200 · вихід за сигналом · SL 1.5×ATR | +38.7 / 73 | +2.7 / 36 |
| GBPUSD | 1H | TREND | MACD 12/26/9 cross · EMA200 · 3R · SL 1.5×ATR | +33.6 / 206 | -9.3 / 93 |
| GBPUSD | 4H | MEANREV | RSI(3) < 15 над SMA200 · 3R · SL 1.5×ATR | +28.1 / 48 | -9.6 / 24 |
| GBPUSD | 4H | MEANREV | RSI(2) < 10 над SMA200 · 3R · SL 1.5×ATR | +26.1 / 61 | -6.1 / 32 |
| GBPUSD | 4H | BREAKOUT | Donchian 20/10 (Turtle) · EMA200 · 3R · SL 2×ATR | +25.1 / 44 | +6.0 / 13 |
| USDJPY | 1H | TREND | MACD 12/26/9 cross · EMA200 · вихід за сигналом · SL 1.5×ATR | +72.9 / 271 | +7.2 / 111 |
| USDJPY | 1H | TREND | MACD 8/21/9 cross · EMA200 · HTF Bias · вихід за сигналом · SL 1.5×ATR | +68.6 / 273 | +10.4 / 99 |
| USDJPY | 1H | TREND | MACD 8/21/9 cross · EMA200 · вихід за сигналом · SL 1.5×ATR | +68.1 / 338 | +11.8 / 130 |
| USDJPY | 4H | TREND | EMA 20/50 cross · вихід за сигналом · SL 2×ATR | +19.7 / 27 | -17.8 / 26 |
| USDJPY | 4H | BREAKOUT | Donchian 55/20 (Turtle) · EMA200 · HTF Bias · 3R · SL 2×ATR | +17.9 / 26 | -1.9 / 10 |
| USDJPY | 4H | BREAKOUT | Donchian 10/5 (Turtle) · 3R · SL 3×ATR | +17.8 / 26 | -3.3 / 14 |
| XAUUSD | 1H | TREND | EMA 9/21 cross · EMA200 · вихід за сигналом · SL 1.5×ATR | +45.7 / 96 | +33.1 / 62 |
| XAUUSD | 1H | TREND | EMA 9/21 cross · EMA200 · вихід за сигналом · SL 2×ATR | +44.7 / 96 | +22.5 / 62 |
| XAUUSD | 1H | TREND | EMA 10/30 cross · EMA200 · вихід за сигналом · SL 1.5×ATR | +41.3 / 76 | +3.1 / 50 |
| XAUUSD | 4H | TREND | MACD 8/21/9 cross · вихід за сигналом · SL 1.5×ATR | +27.4 / 91 | +14.1 / 66 |
| XAUUSD | 4H | TREND | MACD 8/21/9 cross · EMA200 · вихід за сигналом · SL 1.5×ATR | +21.5 / 48 | +12.0 / 37 |
| XAUUSD | 4H | BREAKOUT | Donchian 10/5 (Turtle) · EMA200 · 3R · SL 1.5×ATR | +20.1 / 35 | +7.4 / 39 |
| XAGUSD | 1H | TREND | Supertrend 14×2.5 · 2R · SL 2×ATR | +26.1 / 95 | +10.0 / 65 |
| XAGUSD | 1H | TREND | Supertrend 14×2.5 · 1.5R · SL 2×ATR | +19.4 / 115 | +4.1 / 74 |
| XAGUSD | 1H | MEANREV | BB 20/2 reversion · 1.5R · SL 3×ATR | +19.4 / 86 | -3.7 / 64 |
| XAGUSD | 4H | MEANREV | BB 30/2 reversion · 2R · SL 1.5×ATR | +12.2 / 37 | -5.9 / 31 |
| XAGUSD | 4H | MEANREV | RSI(7) 20/80 reversal · 3R · SL 1.5×ATR | +11.7 / 26 | -1.8 / 28 |
| XAGUSD | 4H | MEANREV | BB 30/2 reversion · 3R · SL 1.5×ATR | +10.4 / 28 | +1.1 / 29 |
| NQ100 | 1H | TREND | Supertrend 10×3 · вихід за сигналом · SL 1.5×ATR | +35.8 / 129 | -24.9 / 78 |
| NQ100 | 1H | TREND | MACD 8/21/9 cross · 2R · SL 2×ATR | +34.7 / 268 | -14.0 / 170 |
| NQ100 | 1H | TREND | MACD 8/21/9 cross · 3R · SL 2×ATR | +34.5 / 260 | -17.6 / 166 |
| NQ100 | 4H | TREND | MACD 8/21/9 cross · 2R · SL 1.5×ATR | +19.1 / 51 | -9.9 / 50 |
| NQ100 | 4H | MEANREV | RSI(7) 20/80 reversal · 2R · SL 2×ATR | +18.5 / 29 | -2.3 / 20 |
| NQ100 | 4H | TREND | MACD 8/21/9 cross · вихід за сигналом · SL 1.5×ATR | +17.8 / 87 | +0.1 / 79 |
| ES500 | 1H | TREND | MACD 8/21/9 cross · 2R · SL 2×ATR | +27.7 / 280 | -21.7 / 169 |
| ES500 | 1H | MEANREV | BB 20/2.5 reversion · HTF Bias · 3R · SL 2×ATR | +26.4 / 37 | +0.6 / 21 |
| ES500 | 1H | MEANREV | BB 20/2 reversion · HTF Bias · 2R · SL 2×ATR | +26.3 / 74 | +1.9 / 37 |
| ES500 | 4H | TREND | EMA 9/21 cross · 3R · SL 1.5×ATR | +20.2 / 37 | +4.3 / 22 |
| ES500 | 4H | TREND | EMA 9/21 cross · 2R · SL 1.5×ATR | +13.7 / 38 | +1.6 / 27 |
| ES500 | 4H | TREND | Supertrend 10×3 · вихід за сигналом · SL 1.5×ATR | +10.0 / 32 | -8.4 / 23 |
| US30 | 1H | TREND | MACD 8/21/9 cross · 3R · SL 3×ATR | +46.8 / 59 | -8.1 / 46 |
| US30 | 1H | BREAKOUT | Donchian 40/15 (Turtle) · EMA200 · HTF Bias · 3R · SL 1.5×ATR | +35.7 / 113 | +5.1 / 74 |
| US30 | 1H | TREND | MACD 8/21/9 cross · EMA200 · 3R · SL 1.5×ATR | +34.9 / 179 | +19.5 / 108 |
| US30 | 4H | TREND | Supertrend 10×2 · вихід за сигналом · SL 1.5×ATR | +23.8 / 49 | -8.5 / 44 |
| US30 | 4H | TREND | Supertrend 10×2 · 2R · SL 1.5×ATR | +20.5 / 44 | -4.6 / 36 |
| US30 | 4H | TREND | EMA 9/21 cross · вихід за сигналом · SL 1.5×ATR | +20.0 / 36 | -13.5 / 38 |
| DAX40 | 1H | TREND | Supertrend 10×2 · вихід за сигналом · SL 1.5×ATR | +55.8 / 142 | -11.7 / 67 |
| DAX40 | 1H | BREAKOUT | ORB 60 хв (LO/NY) · HTF Bias · 3R | +48.5 / 132 | -3.3 / 45 |
| DAX40 | 1H | TREND | Supertrend 10×2 · вихід за сигналом · SL 2×ATR | +48.3 / 142 | -8.0 / 67 |
| DAX40 | 4H | BREAKOUT | Donchian 20/10 (Turtle) · 2R · SL 1.5×ATR | +10.8 / 47 | -4.7 / 21 |
| DAX40 | 4H | TREND | MACD 8/21/9 cross · EMA200 · вихід за сигналом · SL 1.5×ATR | +10.2 / 35 | -11.8 / 22 |
| DAX40 | 4H | BREAKOUT | Donchian 20/10 (Turtle) · вихід за сигналом · SL 1.5×ATR | +10.1 / 26 | -2.1 / 16 |

</details>

### Складка A: 54 відібраних, на перевірці -307.4R на 2672 угод (E -0.115R), у плюсі 14 з 54

<details><summary>Таблиця</summary>

| Актив | ТФ | Концепція | Правило | Розробка R / угод | Перевірка R / угод |
|---|---|---|---|---:|---:|
| EURUSD | 1H | TREND | EMA 20/50 cross · 3R · SL 3×ATR | +50.4 / 101 | -8.3 / 26 |
| EURUSD | 1H | TREND | EMA 21/55 cross · 3R · SL 3×ATR | +38.2 / 102 | -14.1 / 28 |
| EURUSD | 1H | TREND | Supertrend 14×2.5 · 3R · SL 2×ATR | +35.7 / 234 | -34.1 / 66 |
| EURUSD | 4H | TREND | Supertrend 10×2 · 3R · SL 1.5×ATR | +47.7 / 70 | -13.1 / 34 |
| EURUSD | 4H | BREAKOUT | Donchian 10/5 (Turtle) · 3R · SL 1.5×ATR | +40.0 / 117 | -16.1 / 39 |
| EURUSD | 4H | TREND | Supertrend 10×2 · 2R · SL 2×ATR | +38.9 / 74 | -16.0 / 29 |
| GBPUSD | 1H | TREND | Supertrend 10×2 · 3R · SL 3×ATR | +42.0 / 144 | -10.6 / 36 |
| GBPUSD | 1H | AMT | AMT: прийняття поза VA (2 закр.) · EMA200 · вихід за сигналом · SL 1.5×ATR | +41.4 / 109 | -2.3 / 35 |
| GBPUSD | 1H | TREND | MACD 8/21/9 cross · HTF Bias · 3R · SL 3×ATR | +36.4 / 130 | -14.0 / 34 |
| GBPUSD | 4H | TREND | Supertrend 10×2 · вихід за сигналом · SL 1.5×ATR | +33.1 / 108 | -11.5 / 47 |
| GBPUSD | 4H | BREAKOUT | Donchian 10/5 (Turtle) · 2R · SL 2×ATR | +31.7 / 109 | -13.2 / 35 |
| GBPUSD | 4H | BREAKOUT | Donchian 20/10 (Turtle) · EMA200 · 3R · SL 2×ATR | +31.2 / 57 | -1.1 / 16 |
| USDJPY | 1H | TREND | MACD 8/21/9 cross · HTF Bias · вихід за сигналом · SL 1.5×ATR | +96.9 / 422 | -26.9 / 129 |
| USDJPY | 1H | TREND | MACD 12/26/9 cross · вихід за сигналом · SL 1.5×ATR | +82.6 / 736 | -10.3 / 237 |
| USDJPY | 1H | TREND | MACD 12/26/9 cross · EMA200 · вихід за сигналом · SL 1.5×ATR | +80.2 / 382 | -19.4 / 124 |
| USDJPY | 4H | MEANREV | RSI(7) 20/80 reversal · 3R · SL 1.5×ATR | +25.1 / 77 | -6.4 / 20 |
| USDJPY | 4H | TREND | MACD 12/26/9 cross · 2R · SL 2×ATR | +22.7 / 86 | -5.3 / 26 |
| USDJPY | 4H | TREND | Supertrend 14×2.5 · HTF Bias · 3R · SL 1.5×ATR | +22.4 / 34 | -2.0 / 10 |
| XAUUSD | 1H | TREND | EMA 9/21 cross · EMA200 · вихід за сигналом · SL 1.5×ATR | +78.8 / 158 | +20.7 / 63 |
| XAUUSD | 1H | TREND | EMA 9/21 cross · EMA200 · вихід за сигналом · SL 2×ATR | +67.2 / 158 | +28.7 / 63 |
| XAUUSD | 1H | BREAKOUT | Donchian 40/15 (Turtle) · 3R · SL 1.5×ATR | +59.1 / 212 | +8.7 / 73 |
| XAUUSD | 4H | TREND | MACD 8/21/9 cross · вихід за сигналом · SL 1.5×ATR | +41.5 / 157 | +3.4 / 67 |
| XAUUSD | 4H | TREND | MACD 8/21/9 cross · EMA200 · вихід за сигналом · SL 1.5×ATR | +33.5 / 85 | +8.9 / 36 |
| XAUUSD | 4H | TREND | EMA 9/21 cross · EMA200 · вихід за сигналом · SL 1.5×ATR | +33.1 / 42 | +9.5 / 7 |
| XAGUSD | 1H | TREND | Ichimoku TK 9/26 · HTF Bias · вихід за сигналом · SL 1.5×ATR | +44.9 / 100 | -2.7 / 37 |
| XAGUSD | 1H | TREND | Supertrend 14×2.5 · 2R · SL 2×ATR | +36.1 / 160 | -12.4 / 59 |
| XAGUSD | 1H | TREND | Ichimoku TK 9/26 · HTF Bias · вихід за сигналом · SL 2×ATR | +34.3 / 99 | +3.8 / 37 |
| XAGUSD | 4H | TREND | Supertrend 10×3 · EMA200 · вихід за сигналом · SL 2×ATR | +23.8 / 31 | +7.2 / 7 |
| XAGUSD | 4H | TREND | MACD 8/21/9 cross · 3R · SL 1.5×ATR | +23.5 / 78 | -8.1 / 42 |
| XAGUSD | 4H | BREAKOUT | Donchian 10/5 (Turtle) · HTF Bias · вихід за сигналом · SL 1.5×ATR | +21.8 / 48 | -0.6 / 22 |
| NQ100 | 1H | TREND | MACD 8/21/9 cross · 3R · SL 2×ATR | +41.5 / 212 | -19.8 / 85 |
| NQ100 | 1H | TREND | EMA 9/21 cross · вихід за сигналом · SL 1.5×ATR | +39.3 / 314 | -3.7 / 108 |
| NQ100 | 1H | TREND | EMA 9/21 cross · вихід за сигналом · SL 2×ATR | +35.2 / 314 | -3.5 / 108 |
| NQ100 | 4H | TREND | MACD 8/21/9 cross · 3R · SL 1.5×ATR | +28.1 / 76 | -15.4 / 39 |
| NQ100 | 4H | MEANREV | RSI(7) 20/80 reversal · 3R · SL 2×ATR | +24.7 / 42 | +1.2 / 20 |
| NQ100 | 4H | TREND | MACD 8/21/9 cross · HTF Bias · 3R · SL 1.5×ATR | +18.7 / 46 | -13.7 / 28 |
| ES500 | 1H | MEANREV | BB 20/2 reversion · 3R · SL 3×ATR | +35.8 / 104 | -13.4 / 29 |
| ES500 | 1H | SMC | BOS → OB · HTF swing · Liq ≥2R | +31.0 / 26 | -6.2 / 18 |
| ES500 | 1H | TREND | Supertrend 14×2.5 · 3R · SL 3×ATR | +30.9 / 82 | -16.1 / 34 |
| ES500 | 4H | TREND | EMA 9/21 cross · 3R · SL 1.5×ATR | +24.6 / 59 | -7.7 / 19 |
| ES500 | 4H | MEANREV | RSI(14) 25/75 reversal · 3R · SL 2×ATR | +16.7 / 26 | -1.1 / 5 |
| ES500 | 4H | TREND | EMA 9/21 cross · 2R · SL 1.5×ATR | +15.3 / 65 | -6.9 / 27 |
| US30 | 1H | TREND | MACD 12/26/9 cross · 1.5R · SL 1.5×ATR | +61.7 / 423 | -16.9 / 138 |
| US30 | 1H | TREND | MACD 8/21/9 cross · EMA200 · 3R · SL 1.5×ATR | +54.4 / 287 | +2.1 / 98 |
| US30 | 1H | TREND | MACD 12/26/9 cross · 2R · SL 1.5×ATR | +51.4 / 454 | -13.3 / 176 |
| US30 | 4H | TREND | Supertrend 10×2 · EMA200 · 2R · SL 1.5×ATR | +17.1 / 40 | -4.1 / 27 |
| US30 | 4H | TREND | EMA 20/50 cross · 1.5R · SL 2×ATR | +17.0 / 27 | -7.4 / 17 |
| US30 | 4H | TREND | EMA 21/55 cross · вихід за сигналом · SL 1.5×ATR | +16.9 / 34 | -8.6 / 17 |
| DAX40 | 1H | TREND | MACD 8/21/9 cross · 3R · SL 1.5×ATR | +49.1 / 170 | -17.0 / 51 |
| DAX40 | 1H | BREAKOUT | ORB 60 хв (LO/NY) · HTF Bias · 3R | +45.2 / 177 | +13.7 / 46 |
| DAX40 | 1H | BREAKOUT | Donchian 10/5 (Turtle) · вихід за сигналом · SL 1.5×ATR | +44.1 / 235 | +7.2 / 62 |
| DAX40 | 4H | MEANREV | BB 20/2 reversion · 3R · SL 2×ATR | +17.0 / 31 | -5.0 / 12 |
| DAX40 | 4H | MEANREV | RSI(7) 20/80 reversal · 3R · SL 1.5×ATR | +15.7 / 33 | +3.4 / 12 |
| DAX40 | 4H | MEANREV | RSI(7) 20/80 reversal · 1.5R · SL 3×ATR | +14.0 / 30 | +2.6 / 12 |

</details>

### Складка B: 54 відібраних, на перевірці -68.5R на 1984 угод (E -0.035R), у плюсі 25 з 54

<details><summary>Таблиця</summary>

| Актив | ТФ | Концепція | Правило | Розробка R / угод | Перевірка R / угод |
|---|---|---|---|---:|---:|
| EURUSD | 1H | TREND | EMA 20/50 cross · 3R · SL 3×ATR | +42.1 / 127 | -11.2 / 21 |
| EURUSD | 1H | TREND | EMA 21/55 cross · 3R · SL 2×ATR | +39.2 / 193 | -16.7 / 44 |
| EURUSD | 1H | TREND | EMA 20/50 cross · 2R · SL 3×ATR | +30.6 / 160 | -8.3 / 24 |
| EURUSD | 4H | TREND | Supertrend 10×2 · 3R · SL 1.5×ATR | +34.6 / 104 | -4.2 / 22 |
| EURUSD | 4H | TREND | Supertrend 14×2.5 · 3R · SL 1.5×ATR | +28.2 / 89 | +3.4 / 23 |
| EURUSD | 4H | BREAKOUT | BB 20/1.5 squeeze breakout · 3R · SL 1.5×ATR | +25.2 / 32 | -3.6 / 7 |
| GBPUSD | 1H | BREAKOUT | BB 20/2 squeeze breakout · EMA200 · вихід за сигналом · SL 1.5×ATR | +43.0 / 109 | -1.0 / 27 |
| GBPUSD | 1H | AMT | AMT: прийняття поза VA (2 закр.) · EMA200 · вихід за сигналом · SL 1.5×ATR | +39.1 / 144 | -7.9 / 34 |
| GBPUSD | 1H | BREAKOUT | BB 20/2 squeeze breakout · EMA200 · HTF Bias · вихід за сигналом · SL 1.5×ATR | +37.5 / 79 | -6.6 / 22 |
| GBPUSD | 4H | BREAKOUT | Donchian 20/10 (Turtle) · EMA200 · 3R · SL 2×ATR | +30.1 / 73 | +4.6 / 17 |
| GBPUSD | 4H | MEANREV | BB 20/2.5 reversion · 3R · SL 1.5×ATR | +27.6 / 79 | -3.5 / 18 |
| GBPUSD | 4H | BREAKOUT | Donchian 10/5 (Turtle) · EMA200 · 3R · SL 2×ATR | +23.9 / 88 | +1.4 / 20 |
| USDJPY | 1H | TREND | Ichimoku TK 7/22 · вихід за сигналом · SL 2×ATR | +77.4 / 296 | -2.3 / 70 |
| USDJPY | 1H | TREND | Ichimoku TK 7/22 · вихід за сигналом · SL 1.5×ATR | +74.9 / 300 | +2.0 / 71 |
| USDJPY | 1H | TREND | Ichimoku TK 9/26 · вихід за сигналом · SL 1.5×ATR | +73.9 / 263 | +8.2 / 61 |
| USDJPY | 4H | MEANREV | BB 20/2 reversion · вихід за сигналом · SL 1.5×ATR | +22.2 / 170 | +3.4 / 46 |
| USDJPY | 4H | TREND | MACD 12/26/9 cross · 3R · SL 1.5×ATR | +20.7 / 113 | +13.2 / 17 |
| USDJPY | 4H | PRICE_ACTION | Pin bar @ 20-bar extreme · 3R | +20.6 / 49 | +0.4 / 7 |
| XAUUSD | 1H | TREND | EMA 9/21 cross · EMA200 · вихід за сигналом · SL 1.5×ATR | +99.6 / 221 | +1.7 / 59 |
| XAUUSD | 1H | TREND | MACD 12/26/9 cross · EMA200 · вихід за сигналом · SL 1.5×ATR | +96.5 / 409 | +24.3 / 102 |
| XAUUSD | 1H | TREND | EMA 9/21 cross · EMA200 · вихід за сигналом · SL 2×ATR | +96.0 / 221 | +1.1 / 59 |
| XAUUSD | 4H | TREND | EMA 9/21 cross · вихід за сигналом · SL 1.5×ATR | +47.4 / 93 | +8.2 / 31 |
| XAUUSD | 4H | TREND | MACD 8/21/9 cross · вихід за сигналом · SL 1.5×ATR | +44.9 / 224 | +6.7 / 67 |
| XAUUSD | 4H | TREND | EMA 9/21 cross · EMA200 · вихід за сигналом · SL 1.5×ATR | +42.6 / 49 | +8.8 / 15 |
| XAGUSD | 1H | TREND | Ichimoku TK 9/26 · HTF Bias · вихід за сигналом · SL 1.5×ATR | +42.2 / 137 | +0.9 / 40 |
| XAGUSD | 1H | AMT | AMT: повернення у Value Area (2 закр.) · 3R | +42.1 / 65 | -0.2 / 17 |
| XAGUSD | 1H | TREND | EMA 21/55 cross · EMA200 · вихід за сигналом · SL 2×ATR | +40.2 / 100 | +11.0 / 39 |
| XAGUSD | 4H | BREAKOUT | Donchian 10/5 (Turtle) · вихід за сигналом · SL 1.5×ATR | +36.3 / 120 | -7.0 / 50 |
| XAGUSD | 4H | TREND | Supertrend 14×2.5 · EMA200 · вихід за сигналом · SL 1.5×ATR | +33.0 / 43 | +9.3 / 14 |
| XAGUSD | 4H | BREAKOUT | Donchian 10/5 (Turtle) · вихід за сигналом · SL 2×ATR | +31.0 / 116 | -9.5 / 50 |
| NQ100 | 1H | AMT | AMT: failed auction за PDH/PDL · 3R | +43.2 / 96 | -0.6 / 28 |
| NQ100 | 1H | MEANREV | BB 20/2 reversion · HTF Bias · 3R · SL 2×ATR | +42.4 / 116 | -19.8 / 39 |
| NQ100 | 1H | MEANREV | BB 20/2 reversion · HTF Bias · 3R · SL 1.5×ATR | +32.3 / 162 | -9.2 / 44 |
| NQ100 | 4H | MEANREV | RSI(7) 20/80 reversal · 3R · SL 2×ATR | +25.9 / 62 | -1.1 / 13 |
| NQ100 | 4H | TREND | MACD 8/21/9 cross · EMA200 · вихід за сигналом · SL 1.5×ATR | +18.8 / 119 | -4.8 / 35 |
| NQ100 | 4H | PRICE_ACTION | Engulfing @ 10-bar extreme · HTF Bias · 3R | +17.7 / 30 | +2.8 / 5 |
| ES500 | 1H | MEANREV | BB 20/2 reversion · HTF Bias · 2R · SL 3×ATR | +33.3 / 100 | -10.3 / 27 |
| ES500 | 1H | MEANREV | BB 20/2 reversion · HTF Bias · 3R · SL 2×ATR | +32.8 / 134 | -26.1 / 36 |
| ES500 | 1H | MEANREV | RSI(3) < 15 над SMA200 · LO/NY AM · 3R · SL 1.5×ATR | +30.9 / 163 | -2.9 / 51 |
| ES500 | 4H | TREND | EMA 9/21 cross · EMA200 · 3R · SL 1.5×ATR | +22.5 / 46 | -8.3 / 15 |
| ES500 | 4H | TREND | EMA 9/21 cross · EMA200 · 2R · SL 1.5×ATR | +17.2 / 51 | -4.9 / 16 |
| ES500 | 4H | TREND | EMA 9/21 cross · 3R · SL 1.5×ATR | +16.8 / 78 | -16.4 / 19 |
| US30 | 1H | MEANREV | BB 20/2 reversion · 3R · SL 1.5×ATR | +78.7 / 391 | -22.7 / 106 |
| US30 | 1H | TREND | MACD 8/21/9 cross · EMA200 · 3R · SL 1.5×ATR | +56.5 / 385 | -2.2 / 123 |
| US30 | 1H | MEANREV | BB 20/2.5 reversion · 3R · SL 2×ATR | +49.2 / 216 | -10.6 / 65 |
| US30 | 4H | SMC | BOS → OTE 0.705 · HTF Bias · HTF swing · Liq ≥2R | +22.4 / 25 | -3.3 / 10 |
| US30 | 4H | SMC | BOS → OTE 0.705 · HTF Bias · HTF swing · Liq ≥2R | +22.4 / 25 | -3.3 / 10 |
| US30 | 4H | SMC | BOS → OTE 0.705 · Sweep · HTF swing · 3R | +20.5 / 30 | +0.7 / 7 |
| DAX40 | 1H | TREND | Supertrend 10×2 · вихід за сигналом · SL 1.5×ATR | +63.2 / 265 | +19.0 / 64 |
| DAX40 | 1H | TREND | MACD 12/26/9 cross · вихід за сигналом · SL 1.5×ATR | +62.4 / 365 | +12.7 / 81 |
| DAX40 | 1H | BREAKOUT | Donchian 10/5 (Turtle) · вихід за сигналом · SL 1.5×ATR | +59.3 / 329 | +14.6 / 75 |
| DAX40 | 4H | MEANREV | RSI(7) 20/80 reversal · 1.5R · SL 1.5×ATR | +20.4 / 50 | +0.3 / 7 |
| DAX40 | 4H | MEANREV | RSI(7) 20/80 reversal · 3R · SL 1.5×ATR | +19.2 / 45 | +0.8 / 7 |
| DAX40 | 4H | MEANREV | RSI(7) 20/80 reversal · 1.5R · SL 3×ATR | +16.7 / 42 | +0.2 / 7 |

</details>

Правил «під актив», що були в топ-3 і в плюсі на перевірці щонайменше у двох складках: **9**.

- GBPUSD 4H BREAKOUT: Donchian 20/10 (Turtle) · EMA200 · 3R · SL 2×ATR — перевірка B -1.1R / 16 угод
- XAUUSD 1H TREND: EMA 9/21 cross · EMA200 · вихід за сигналом · SL 1.5×ATR — перевірка B +20.7R / 63 угод
- XAUUSD 1H TREND: EMA 9/21 cross · EMA200 · вихід за сигналом · SL 2×ATR — перевірка B +28.7R / 63 угод
- XAUUSD 4H TREND: MACD 8/21/9 cross · вихід за сигналом · SL 1.5×ATR — перевірка B +3.4R / 67 угод
- XAUUSD 4H TREND: MACD 8/21/9 cross · EMA200 · вихід за сигналом · SL 1.5×ATR — перевірка B +8.9R / 36 угод
- US30 1H TREND: MACD 8/21/9 cross · EMA200 · 3R · SL 1.5×ATR — перевірка B +2.1R / 98 угод
- XAUUSD 4H TREND: EMA 9/21 cross · EMA200 · вихід за сигналом · SL 1.5×ATR — перевірка B +9.5R / 7 угод
- DAX40 4H MEANREV: RSI(7) 20/80 reversal · 3R · SL 1.5×ATR — перевірка B +3.4R / 12 угод
- DAX40 4H MEANREV: RSI(7) 20/80 reversal · 1.5R · SL 3×ATR — перевірка B +2.6R / 12 угод

## 3. Концепції загалом (усі правила, без відбору)

Середнє E на угоду всіх правил концепції на періодах перевірки — тобто «типовий» результат без підгонки.

| Концепція | Правил | E перевірки 0 | E перевірки A | E перевірки B |
|---|---:|---:|---:|---:|
| SMC | 1152 | +0.079R | -0.182R | +0.155R |
| TREND | 2304 | -0.027R | -0.074R | -0.018R |
| BREAKOUT | 1176 | -0.043R | -0.047R | -0.053R |
| MEANREV | 1440 | -0.069R | -0.025R | -0.015R |
| PRICE_ACTION | 144 | -0.108R | -0.117R | -0.116R |
| AMT | 320 | -0.091R | -0.012R | -0.064R |

## 3б. Сімейства правил без відбору

Середнє E на угоду ВСІХ варіантів сімейства (усі довжини, SL, виходи, фільтри HTF) на кожному прихованому періоді, 9 активів. Якщо тримається вся родина, а не кілька вибраних параметрів, — це сильніший знак.

| ТФ | Сімейство | Варіантів | E 0 (угод) | E A (угод) | E B (угод) |
|---|---|---:|---:|---:|---:|
| 1H | **SMC MSS→FVG** | 72 | +0.121 (1483) | +0.018 (1220) | +0.059 (1380) |
| 4H | SMC CHoCH→BREAKER | 24 | -0.131 (84) | -0.910 (111) | +0.951 (124) |
| 1H | SMC MSS→OB | 72 | +0.147 (1144) | -0.108 (1218) | +0.322 (1321) |
| 1H | SMC CHoCH→OB | 72 | +0.147 (1144) | -0.108 (1218) | +0.322 (1321) |
| 4H | ENGULFING + EMA200 | 6 | -0.100 (504) | +0.081 (418) | +0.303 (399) |
| 4H | SMC BOS→FVG | 24 | -0.033 (608) | +0.067 (538) | +0.256 (674) |
| 1H | SMC MSS→OTE | 72 | +0.056 (1885) | -0.111 (1691) | +0.150 (1822) |
| 4H | SMC MSS→BREAKER | 24 | -1.117 (24) | -0.728 (42) | +0.116 (46) |
| 4H | ENGULFING | 6 | -0.108 (815) | -0.026 (758) | +0.100 (661) |
| 4H | EMA_CROSS + EMA200 | 120 | +0.086 (8322) | -0.121 (7068) | +0.072 (8079) |
| 1H | RSI_REV + EMA200 | 216 | -0.136 (8216) | +0.070 (6462) | +0.054 (7822) |
| 4H | INSIDE_BAR | 6 | +0.012 (1003) | -0.125 (983) | +0.053 (1067) |
| 1H | SMC BOS→OB | 72 | -0.178 (2499) | -0.285 (2366) | +0.042 (1993) |
| 4H | SMC CHoCH→OTE | 24 | +0.121 (1814) | -0.377 (2108) | +0.034 (1908) |
| 1H | ICHIMOKU | 144 | -0.033 (48295) | -0.048 (44512) | +0.028 (44819) |
| 4H | INSIDE_BAR + EMA200 | 6 | +0.008 (811) | -0.064 (796) | +0.026 (827) |
| 4H | MACD + EMA200 | 48 | +0.011 (8672) | -0.064 (8369) | +0.022 (8501) |
| 4H | SMC BOS→OB | 24 | -0.048 (417) | +0.163 (462) | +0.020 (570) |
| 1H | MACD + EMA200 | 144 | -0.046 (83646) | -0.023 (79796) | +0.019 (79115) |
| 4H | PIN_BAR + EMA200 | 6 | -0.401 (216) | -0.226 (183) | +0.011 (135) |

Сімейств, у яких середнє всіх варіантів у плюсі на всіх трьох прихованих періодах: **1 з 76** (виділено жирним).

## 4. Фіналісти: детальна перевірка

Для кожного: R на кожному з трьох прихованих періодів (усі 9 активів разом) з витратами ×1 і ×1.5 (спред, комісія, проковзування), і R по активах на останньому періоді (B).

| ТФ | Правило | Перевірка 0 | Перевірка A | Перевірка B | B, витрати ×1.5 | Активи в плюсі (B) |
|---|---|---:|---:|---:|---:|---:|
| 4H | Supertrend 10×3 · EMA200 · 3R · SL 3×ATR | +17.9 / 65 | +5.4 / 56 | +0.8 / 65 | +0.3 / 65 | 5/9 |
| 4H | EMA 9/21 cross · EMA200 · 2R · SL 1.5×ATR | +1.3 / 141 | +11.2 / 121 | +23.3 / 131 | +21.5 / 131 | 7/9 |
| 4H | Ichimoku TK 9/26 · HTF Bias · 2R · SL 1.5×ATR | +27.7 / 76 | +8.2 / 93 | +4.7 / 83 | +3.6 / 83 | 6/9 |
| 4H | EMA 9/21 cross · EMA200 · 1.5R · SL 2×ATR | +1.9 / 128 | +1.5 / 112 | +16.6 / 120 | +15.4 / 120 | 6/9 |
| 4H | EMA 9/21 cross · EMA200 · HTF Bias · 2R · SL 1.5×ATR | +8.5 / 96 | +5.8 / 81 | +23.0 / 91 | +21.7 / 91 | 6/9 |
| 4H | EMA 9/21 cross · EMA200 · 2R · SL 3×ATR | +6.7 / 83 | +3.5 / 72 | +20.1 / 80 | +19.5 / 80 | 7/9 |
| 4H | Supertrend 10×3 · EMA200 · 1.5R · SL 3×ATR | +16.4 / 87 | +4.2 / 61 | +2.0 / 81 | +1.4 / 81 | 5/9 |
| 4H | EMA 9/21 cross · EMA200 · HTF Bias · 1.5R · SL 2×ATR | +8.6 / 92 | +4.1 / 76 | +15.8 / 87 | +14.9 / 87 | 5/9 |
| 4H | EMA 10/30 cross · EMA200 · 1.5R · SL 3×ATR | +17.6 / 89 | +5.1 / 66 | +13.9 / 83 | +13.3 / 83 | 6/9 |

R по активах на перевірці B (R / угод):

- 4H Supertrend 10×3 · EMA200 · 3R · SL 3×ATR: EURUSD -0.1/4 · GBPUSD +4.6/7 · USDJPY +1.9/9 · XAUUSD +0.6/6 · XAGUSD +4.8/7 · NQ100 -1.1/6 · ES500 +1.0/11 · US30 -6.7/10 · DAX40 -4.2/5
- 4H EMA 9/21 cross · EMA200 · 2R · SL 1.5×ATR: EURUSD +5.3/12 · GBPUSD +7.0/13 · USDJPY +0.5/17 · XAUUSD +5.9/15 · XAGUSD +6.6/14 · NQ100 +4.8/13 · ES500 -4.9/16 · US30 -2.6/20 · DAX40 +0.5/11
- 4H Ichimoku TK 9/26 · HTF Bias · 2R · SL 1.5×ATR: EURUSD +8.6/6 · GBPUSD +3.4/8 · USDJPY +3.2/6 · XAUUSD +1.9/10 · XAGUSD +1.6/13 · NQ100 -6.2/12 · ES500 -6.4/12 · US30 -3.2/12 · DAX40 +1.8/4
- 4H EMA 9/21 cross · EMA200 · 1.5R · SL 2×ATR: EURUSD +2.5/12 · GBPUSD +8.4/11 · USDJPY +2.5/15 · XAUUSD +2.9/12 · XAGUSD +3.1/14 · NQ100 +6.8/13 · ES500 -4.4/16 · US30 -4.5/19 · DAX40 -0.8/8
- 4H EMA 9/21 cross · EMA200 · HTF Bias · 2R · SL 1.5×ATR: EURUSD +4.4/10 · GBPUSD +1.2/10 · USDJPY +0.8/11 · XAUUSD +5.9/12 · XAGUSD +8.7/12 · NQ100 +3.8/11 · ES500 -0.3/9 · US30 -1.5/13 · DAX40 -0.1/3
- 4H EMA 9/21 cross · EMA200 · 2R · SL 3×ATR: EURUSD +3.7/8 · GBPUSD +1.6/7 · USDJPY -1.6/10 · XAUUSD +4.0/8 · XAGUSD +5.9/9 · NQ100 +4.9/8 · ES500 +1.4/12 · US30 +0.4/15 · DAX40 -0.1/3
- 4H Supertrend 10×3 · EMA200 · 1.5R · SL 3×ATR: EURUSD +1.3/6 · GBPUSD +3.2/9 · USDJPY +6.7/8 · XAUUSD +1.0/9 · XAGUSD +3.4/9 · NQ100 -2.1/8 · ES500 -1.5/13 · US30 -6.3/13 · DAX40 -3.7/6
- 4H EMA 9/21 cross · EMA200 · HTF Bias · 1.5R · SL 2×ATR: EURUSD +2.1/10 · GBPUSD +4.0/8 · USDJPY -1.1/11 · XAUUSD +4.0/11 · XAGUSD +5.2/12 · NQ100 +6.3/11 · ES500 -1.7/9 · US30 -2.4/12 · DAX40 -0.6/3
- 4H EMA 10/30 cross · EMA200 · 1.5R · SL 3×ATR: EURUSD +1.2/11 · GBPUSD +5.6/9 · USDJPY +6.9/8 · XAUUSD +4.5/8 · XAGUSD +4.4/8 · NQ100 +2.5/8 · ES500 -3.7/12 · US30 -4.5/14 · DAX40 -3.1/5
