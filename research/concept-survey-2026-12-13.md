# Огляд усіх концепцій на реальних даних — 2026-12-13

Дані: Yahoo 1H (FX з 2024-02-26, метали/індекси з 2024-07-22, до 2026-12-11), 9 інструментів, 1H і 4H (ресемплінг). Повний конвеєр, витрати профілів інструментів, ризик 0.3%, вікно 18 міс, IS 70% / OOS 30%. Фільтр «прибуткова понад рік» — engine/longterm.ts.

Команди: `npx tsx scripts/concept-survey.ts <dir> 18 0` і `... 18 6`.

## 1. Вікно 18 міс до 2026-12-11

| Концепція | Знайдено | Прибуткові понад рік |
|---|---:|---:|
| SMC | 92 | 6 |
| TREND | 80 | 27 |
| BREAKOUT | 55 | 18 |
| MEANREV | 86 | 28 |
| PRICE_ACTION | 70 | 15 |
- SMC: GBPUSD 1H MSS → FVG · Sweep · HTF swing · 3R (12м 20.8R, 30 уг.)
- SMC: GBPUSD 1H MSS → FVG · HTF swing · 3R (12м 9.3R, 37 уг.)
- SMC: USDJPY 1H BOS → FVG · HTF swing · Liq ≥3R (12м 2.4R, 24 уг.)
- SMC: XAUUSD 1H BOS → OTE 0.705 · Sweep · HTF Bias · Any session · 2.5R (12м 8.2R, 26 уг.)
- SMC: NQ100 1H BOS → OTE 0.705 · Sweep · Any session · Liq ≥3R (12м 16.4R, 33 уг.)
- SMC: US30 1H BOS → OTE 0.705 · HTF swing · Liq ≥2R (12м 40.7R, 91 уг.)
- TREND: EURUSD 1H EMA 20/50 cross · HTF Bias · 4R (12м 29.9R, 33 уг.)
- TREND: EURUSD 1H EMA 20/50 cross · HTF Bias · вихід за сигналом (12м 42.7R, 46 уг.)
- TREND: EURUSD 1H Supertrend 10×3 · HTF Bias · LO/NY AM · вихід за сигналом (12м 12.3R, 29 уг.)
- TREND: EURUSD 4H MACD 12/26/9 cross · HTF Bias · вихід за сигналом (12м 12.3R, 59 уг.)
- TREND: GBPUSD 1H Supertrend 10×2 · HTF Bias · LO/NY AM · 4R (12м 14.4R, 44 уг.)
- TREND: GBPUSD 1H EMA 9/21 cross · LO/NY AM · вихід за сигналом (12м 23.4R, 98 уг.)
- TREND: GBPUSD 1H EMA 9/21 cross · LO/NY AM · 4R (12м 16.2R, 91 уг.)
- TREND: GBPUSD 4H Supertrend 10×2 · 3R (12м 11.8R, 37 уг.)
- TREND: USDJPY 1H EMA 20/50 cross · LO/NY AM · вихід за сигналом (12м 12.3R, 35 уг.)
- TREND: USDJPY 4H MACD 12/26/9 cross · 2.5R (12м 15.9R, 36 уг.)
- TREND: USDJPY 4H MACD 12/26/9 cross · 3R (12м 21.4R, 43 уг.)
- TREND: XAUUSD 1H EMA 20/50 cross · EMA200 · вихід за сигналом (12м 24.3R, 71 уг.)
- TREND: XAUUSD 4H MACD 12/26/9 cross · HTF Bias · вихід за сигналом (12м 32.9R, 56 уг.)
- TREND: XAGUSD 1H EMA 20/50 cross · EMA200 · вихід за сигналом (12м 25.6R, 68 уг.)
- TREND: XAGUSD 1H EMA 20/50 cross · EMA200 · 1.5R (12м 9.1R, 52 уг.)
- TREND: XAGUSD 4H EMA 9/21 cross · EMA200 · HTF Bias · вихід за сигналом (12м 25.5R, 23 уг.)
- TREND: XAGUSD 4H EMA 9/21 cross · EMA200 · вихід за сигналом (12м 22.6R, 33 уг.)
- TREND: NQ100 1H Supertrend 10×3 · EMA200 · HTF Bias · 4R (12м 24.7R, 47 уг.)
- TREND: NQ100 1H Supertrend 10×3 · EMA200 · 2R (12м 23.3R, 89 уг.)
- TREND: NQ100 1H EMA 9/21 cross · EMA200 · LO/NY AM · 2R (12м 12.5R, 34 уг.)
- TREND: NQ100 1H EMA 20/50 cross · EMA200 · HTF Bias · 2.5R (12м 13.4R, 28 уг.)
- TREND: NQ100 1H EMA 9/21 cross · LO/NY AM · 4R (12м 6.0R, 62 уг.)
- TREND: NQ100 4H EMA 9/21 cross · EMA200 · 2.5R (12м 9.5R, 22 уг.)
- TREND: US30 1H Supertrend 10×2 · 3R (12м 35.4R, 131 уг.)
- TREND: US30 1H EMA 20/50 cross · EMA200 · 2R (12м 8.5R, 71 уг.)
- TREND: DAX40 1H MACD 12/26/9 cross · вихід за сигналом (12м 90.4R, 159 уг.)
- TREND: DAX40 1H Supertrend 10×2 · 2R (12м 36.2R, 74 уг.)
- BREAKOUT: EURUSD 1H BB 20/2 squeeze breakout · вихід за сигналом (12м 14.0R, 62 уг.)
- BREAKOUT: GBPUSD 4H Donchian 20/10 (Turtle) · EMA200 · 3R (12м 6.1R, 34 уг.)
- BREAKOUT: USDJPY 1H Donchian 55/20 (Turtle) · LO/NY AM · 3R (12м 6.3R, 75 уг.)
- BREAKOUT: USDJPY 1H Donchian 55/20 (Turtle) · LO/NY AM · вихід за сигналом (12м 6.3R, 75 уг.)
- BREAKOUT: XAUUSD 1H BB 20/2 squeeze breakout · EMA200 · HTF Bias · вихід за сигналом (12м 32.8R, 28 уг.)
- BREAKOUT: XAUUSD 1H BB 20/2 squeeze breakout · EMA200 · вихід за сигналом (12м 39.2R, 42 уг.)
- BREAKOUT: XAUUSD 1H Donchian 55/20 (Turtle) · EMA200 · HTF Bias · вихід за сигналом (12м 62.1R, 103 уг.)
- BREAKOUT: XAUUSD 1H Donchian 55/20 (Turtle) · HTF Bias · вихід за сигналом (12м 58.9R, 109 уг.)
- BREAKOUT: XAUUSD 4H Donchian 20/10 (Turtle) · EMA200 · 3R (12м 27.9R, 42 уг.)
- BREAKOUT: XAGUSD 1H Donchian 55/20 (Turtle) · EMA200 · HTF Bias · вихід за сигналом (12м 34.8R, 82 уг.)
- BREAKOUT: XAGUSD 1H Donchian 55/20 (Turtle) · HTF Bias · вихід за сигналом (12м 33.4R, 86 уг.)
- BREAKOUT: XAGUSD 1H BB 20/2 squeeze breakout · EMA200 · 3R (12м 19.2R, 39 уг.)
- BREAKOUT: XAGUSD 4H Donchian 20/10 (Turtle) · EMA200 · HTF Bias · вихід за сигналом (12м 20.3R, 25 уг.)
- BREAKOUT: XAGUSD 4H Donchian 55/20 (Turtle) · EMA200 · HTF Bias · вихід за сигналом (12м 20.7R, 25 уг.)
- BREAKOUT: NQ100 1H Donchian 20/10 (Turtle) · EMA200 · HTF Bias · 1R (12м 15.1R, 221 уг.)
- BREAKOUT: ES500 1H BB 20/2 squeeze breakout · 4R (12м 6.8R, 62 уг.)
- BREAKOUT: US30 1H Donchian 20/10 (Turtle) · LO/NY AM · вихід за сигналом (12м 6.8R, 145 уг.)
- BREAKOUT: DAX40 1H BB 20/2 squeeze breakout · вихід за сигналом (12м 6.1R, 20 уг.)
- MEANREV: EURUSD 4H RSI(2) < 10 над SMA200 · вихід за сигналом (12м 15.9R, 100 уг.)
- MEANREV: EURUSD 4H RSI(2) < 10 над SMA200 · HTF Bias · вихід за сигналом (12м 15.4R, 99 уг.)
- MEANREV: GBPUSD 1H BB 20/2.5 reversion · EMA200 · вихід за сигналом (12м 4.7R, 49 уг.)
- MEANREV: GBPUSD 4H BB 20/2 reversion · HTF Bias · вихід за сигналом (12м 17.7R, 42 уг.)
- MEANREV: GBPUSD 4H BB 20/2 reversion · 1.5R (12м 20.4R, 73 уг.)
- MEANREV: XAUUSD 1H BB 20/2.5 reversion · EMA200 · 4R (12м 22.3R, 24 уг.)
- MEANREV: XAUUSD 1H BB 20/2.5 reversion · EMA200 · HTF Bias · 4R (12м 5.1R, 22 уг.)
- MEANREV: XAUUSD 1H BB 20/2.5 reversion · EMA200 · HTF Bias · 2.5R (12м 4.9R, 21 уг.)
- MEANREV: XAUUSD 1H BB 20/2.5 reversion · EMA200 · HTF Bias · 1R (12м 5.6R, 22 уг.)
- MEANREV: XAUUSD 4H RSI(2) < 5 над SMA200 · 2.5R (12м 10.8R, 20 уг.)
- MEANREV: XAGUSD 1H RSI(2) < 5 над SMA200 · HTF Bias · 4R (12м 24.8R, 33 уг.)
- MEANREV: XAGUSD 1H RSI(2) < 5 над SMA200 · HTF Bias · LO/NY AM · вихід за сигналом (12м 6.2R, 49 уг.)
- MEANREV: XAGUSD 4H BB 20/2 reversion · EMA200 · вихід за сигналом (12м 11.8R, 21 уг.)
- MEANREV: XAGUSD 4H RSI(2) < 10 над SMA200 · HTF Bias · 1.5R (12м 10.4R, 36 уг.)
- MEANREV: NQ100 1H BB 20/2.5 reversion · EMA200 · HTF Bias · 3R (12м 8.3R, 23 уг.)
- MEANREV: NQ100 1H RSI(2) < 5 над SMA200 · HTF Bias · 3R (12м 17.1R, 69 уг.)
- MEANREV: NQ100 1H BB 20/2.5 reversion · EMA200 · HTF Bias · вихід за сигналом (12м 1.6R, 26 уг.)
- MEANREV: NQ100 4H RSI(14) 30/70 reversal · вихід за сигналом (12м 10.7R, 38 уг.)
- MEANREV: NQ100 4H RSI(14) 30/70 reversal · 1R (12м 7.6R, 38 уг.)
- MEANREV: ES500 1H RSI(14) 30/70 reversal · LO/NY AM · вихід за сигналом (12м 4.9R, 38 уг.)
- MEANREV: ES500 4H RSI(14) 30/70 reversal · 1R (12м 10.2R, 33 уг.)
- MEANREV: ES500 4H BB 20/2 reversion · вихід за сигналом (12м 15.4R, 70 уг.)
- MEANREV: US30 1H RSI(14) 30/70 reversal · LO/NY AM · вихід за сигналом (12м 23.7R, 58 уг.)
- MEANREV: US30 1H RSI(14) 30/70 reversal · LO/NY AM · 4R (12м 16.6R, 52 уг.)
- MEANREV: US30 4H RSI(14) 30/70 reversal · вихід за сигналом (12м 8.8R, 32 уг.)
- MEANREV: DAX40 1H RSI(14) 30/70 reversal · вихід за сигналом (12м 4.7R, 69 уг.)
- MEANREV: DAX40 1H RSI(14) 30/70 reversal · вихід за сигналом (12м 4.2R, 69 уг.)
- MEANREV: DAX40 4H RSI(14) 30/70 reversal · вихід за сигналом (12м 9.0R, 22 уг.)
- PRICE_ACTION: EURUSD 1H Engulfing @ 10-bar extreme · EMA200 · HTF Bias · 2R (12м 13.4R, 59 уг.)
- PRICE_ACTION: EURUSD 4H Pin bar @ 20-bar extreme · 3R (12м 4.7R, 20 уг.)
- PRICE_ACTION: GBPUSD 4H Engulfing @ 10-bar extreme · 4R (12м 16.6R, 31 уг.)
- PRICE_ACTION: XAUUSD 1H Inside bar breakout · 3R (12м 40.5R, 98 уг.)
- PRICE_ACTION: XAUUSD 4H Inside bar breakout · 4R (12м 23.2R, 40 уг.)
- PRICE_ACTION: XAUUSD 4H Inside bar breakout · EMA200 · 4R (12м 23.8R, 35 уг.)
- PRICE_ACTION: XAGUSD 1H Engulfing @ 10-bar extreme · HTF Bias · LO/NY AM · 2.5R (12м 6.2R, 21 уг.)
- PRICE_ACTION: XAGUSD 4H Inside bar breakout · EMA200 · HTF Bias · 4R (12м 9.3R, 34 уг.)
- PRICE_ACTION: NQ100 1H Inside bar breakout · LO/NY AM · 3R (12м 21.6R, 61 уг.)
- PRICE_ACTION: NQ100 1H Inside bar breakout · EMA200 · 3R (12м 11.0R, 100 уг.)
- PRICE_ACTION: ES500 4H Inside bar breakout · EMA200 · HTF Bias · 4R (12м 15.3R, 26 уг.)
- PRICE_ACTION: ES500 4H Inside bar breakout · HTF Bias · 4R (12м 15.2R, 29 уг.)
- PRICE_ACTION: DAX40 1H Pin bar @ 20-bar extreme · LO/NY AM · 4R (12м 11.9R, 22 уг.)
- PRICE_ACTION: DAX40 4H Inside bar breakout · 1.5R (12м 7.9R, 33 уг.)
- PRICE_ACTION: DAX40 4H Engulfing @ 10-bar extreme · 3R (12м 12.6R, 20 уг.)

## 2. Перевірка «наперед»: останні 6 міс сховані від пошуку

Пошук і фільтр — на 18 міс, що закінчуються 6 міс тому; потім ті самі параметри без змін на наступних 6 міс.

| Концепція | Знайдено | Прибуткові понад рік | Наперед 6 міс: R / угод | у плюсі |
|---|---:|---:|---:|---:|
| SMC | 98 | 6 | -0.9 / 81 | 3/6 |
| TREND | 75 | 12 | +52.6 / 352 | 6/12 |
| BREAKOUT | 67 | 18 | -25.9 / 580 | 9/18 |
| MEANREV | 78 | 20 | +6.8 / 405 | 10/20 |
| PRICE_ACTION | 69 | 23 | -46.5 / 449 | 7/23 |
- SMC: XAUUSD 1H BOS → OTE 0.705 · Sweep · HTF Bias · Any session · 2.5R (12м 6.6R, 23 уг.) → наперед 6 міс: +5.5R / 15 уг.
- SMC: XAGUSD 1H CHoCH → OTE 0.705 · Sweep · HTF Bias · HTF swing · 3R (12м 12.1R, 26 уг.) → наперед 6 міс: -2.3R / 17 уг.
- SMC: NQ100 4H BOS → OTE 0.705 · HTF Bias · HTF swing · 4R (12м 8.4R, 28 уг.) → наперед 6 міс: +2.6R / 9 уг.
- SMC: ES500 1H CHoCH → OTE 0.705 · Sweep · LO/NY AM · Liq ≥2R (12м 8.9R, 23 уг.) → наперед 6 міс: -5.5R / 17 уг.
- SMC: DAX40 1H CHoCH → OTE 0.705 · HTF Bias · HTF swing · Liq ≥2R (12м 17.5R, 23 уг.) → наперед 6 міс: +2.3R / 12 уг.
- SMC: DAX40 1H BOS → OTE 0.705 · Any session · 3R (12м 9.7R, 38 уг.) → наперед 6 міс: -3.5R / 11 уг.
- TREND: EURUSD 4H Ichimoku TK 9/26 · 2R (12м 8.3R, 26 уг.) → наперед 6 міс: +1.5R / 8 уг.
- TREND: USDJPY 1H EMA 20/50 cross · 4R (12м 42.4R, 72 уг.) → наперед 6 міс: -10.4R / 41 уг.
- TREND: USDJPY 4H MACD 12/26/9 cross · 4R (12м 27.1R, 36 уг.) → наперед 6 міс: +8.0R / 15 уг.
- TREND: XAUUSD 1H MACD 12/26/9 cross · EMA200 · HTF Bias · LO/NY AM · вихід за сигналом (12м 33.3R, 50 уг.) → наперед 6 міс: -0.8R / 17 уг.
- TREND: XAUUSD 1H EMA 20/50 cross · EMA200 · вихід за сигналом (12м 28.1R, 61 уг.) → наперед 6 міс: +11.2R / 37 уг.
- TREND: XAUUSD 1H Ichimoku TK 9/26 · вихід за сигналом (12м 34.6R, 105 уг.) → наперед 6 міс: +31.9R / 52 уг.
- TREND: XAUUSD 1H Supertrend 10×2 · 3R (12м 21.2R, 115 уг.) → наперед 6 міс: -2.1R / 53 уг.
- TREND: NQ100 4H MACD 12/26/9 cross · EMA200 · вихід за сигналом (12м 11.0R, 59 уг.) → наперед 6 міс: -3.1R / 25 уг.
- TREND: ES500 1H MACD 12/26/9 cross · EMA200 · LO/NY AM · 3R (12м 10.3R, 70 уг.) → наперед 6 міс: -0.2R / 32 уг.
- TREND: ES500 1H MACD 12/26/9 cross · EMA200 · LO/NY AM · 2R (12м 10.0R, 70 уг.) → наперед 6 міс: +0.6R / 32 уг.
- TREND: ES500 4H Ichimoku TK 9/26 · 2.5R (12м 1.7R, 37 уг.) → наперед 6 міс: -4.6R / 18 уг.
- TREND: DAX40 1H MACD 12/26/9 cross · EMA200 · HTF Bias · вихід за сигналом (12м 11.8R, 54 уг.) → наперед 6 міс: +20.6R / 22 уг.
- BREAKOUT: EURUSD 1H BB 20/2 squeeze breakout · LO/NY AM · 3R (12м 18.7R, 27 уг.) → наперед 6 міс: -1.1R / 17 уг.
- BREAKOUT: EURUSD 1H BB 20/2 squeeze breakout · вихід за сигналом (12м 5.4R, 63 уг.) → наперед 6 міс: +7.6R / 34 уг.
- BREAKOUT: EURUSD 4H Donchian 20/10 (Turtle) · EMA200 · 2R (12м 2.7R, 26 уг.) → наперед 6 міс: +2.4R / 18 уг.
- BREAKOUT: GBPUSD 1H BB 20/2 squeeze breakout · EMA200 · HTF Bias · вихід за сигналом (12м 9.1R, 30 уг.) → наперед 6 міс: -6.6R / 22 уг.
- BREAKOUT: XAUUSD 1H BB 20/2 squeeze breakout · EMA200 · вихід за сигналом (12м 27.3R, 46 уг.) → наперед 6 міс: +2.1R / 18 уг.
- BREAKOUT: XAUUSD 1H BB 20/2 squeeze breakout · EMA200 · вихід за сигналом (12м 17.8R, 46 уг.) → наперед 6 міс: -4.7R / 17 уг.
- BREAKOUT: XAUUSD 1H BB 20/2 squeeze breakout · вихід за сигналом (12м 27.3R, 65 уг.) → наперед 6 міс: +4.7R / 24 уг.
- BREAKOUT: XAUUSD 1H Donchian 20/10 (Turtle) · HTF Bias · вихід за сигналом (12м 36.2R, 108 уг.) → наперед 6 міс: +10.3R / 58 уг.
- BREAKOUT: XAUUSD 1H Donchian 20/10 (Turtle) · EMA200 · HTF Bias · вихід за сигналом (12м 28.6R, 116 уг.) → наперед 6 міс: +5.0R / 58 уг.
- BREAKOUT: XAGUSD 1H BB 20/2 squeeze breakout · EMA200 · 4R (12м 11.2R, 33 уг.) → наперед 6 міс: -0.5R / 14 уг.
- BREAKOUT: XAGUSD 1H Donchian 55/20 (Turtle) · EMA200 · HTF Bias · вихід за сигналом (12м 55.0R, 95 уг.) → наперед 6 міс: -8.7R / 57 уг.
- BREAKOUT: XAGUSD 1H Donchian 55/20 (Turtle) · HTF Bias · вихід за сигналом (12м 48.1R, 101 уг.) → наперед 6 міс: -4.9R / 56 уг.
- BREAKOUT: XAGUSD 4H Donchian 55/20 (Turtle) · HTF Bias · 2.5R (12м 22.3R, 26 уг.) → наперед 6 міс: +3.8R / 12 уг.
- BREAKOUT: XAGUSD 4H Donchian 55/20 (Turtle) · EMA200 · HTF Bias · 2.5R (12м 21.8R, 26 уг.) → наперед 6 міс: +3.9R / 11 уг.
- BREAKOUT: ES500 1H BB 20/2 squeeze breakout · 3R (12м 5.7R, 55 уг.) → наперед 6 міс: +2.1R / 30 уг.
- BREAKOUT: US30 1H BB 20/2 squeeze breakout · HTF Bias · вихід за сигналом (12м 17.2R, 27 уг.) → наперед 6 міс: -5.0R / 17 уг.
- BREAKOUT: DAX40 1H ORB 60 хв (LO/NY) · HTF Bias · 4R (12м 13.8R, 86 уг.) → наперед 6 міс: -22.8R / 56 уг.
- BREAKOUT: DAX40 1H ORB 60 хв (LO/NY) · EMA200 · HTF Bias · 4R (12м 12.2R, 94 уг.) → наперед 6 міс: -13.6R / 61 уг.
- MEANREV: EURUSD 1H BB 20/2 reversion · EMA200 · HTF Bias · LO/NY AM · 2R (12м 5.9R, 23 уг.) → наперед 6 міс: -3.9R / 12 уг.
- MEANREV: GBPUSD 1H RSI(14) 30/70 reversal · LO/NY AM · 4R (12м 10.7R, 53 уг.) → наперед 6 міс: -8.9R / 31 уг.
- MEANREV: GBPUSD 4H RSI(14) 30/70 reversal · 2R (12м 10.2R, 37 уг.) → наперед 6 міс: -4.7R / 26 уг.
- MEANREV: USDJPY 1H RSI(14) 30/70 reversal · LO/NY AM · 4R (12м 5.0R, 41 уг.) → наперед 6 міс: -5.2R / 20 уг.
- MEANREV: USDJPY 4H BB 20/2.5 reversion · вихід за сигналом (12м 16.3R, 40 уг.) → наперед 6 міс: +0.6R / 23 уг.
- MEANREV: USDJPY 4H BB 20/2.5 reversion · HTF Bias · вихід за сигналом (12м 10.5R, 22 уг.) → наперед 6 міс: -1.8R / 10 уг.
- MEANREV: USDJPY 4H RSI(14) 30/70 reversal · вихід за сигналом (12м 13.7R, 40 уг.) → наперед 6 міс: -1.0R / 21 уг.
- MEANREV: XAUUSD 1H BB 20/2.5 reversion · HTF Bias · вихід за сигналом (12м 12.8R, 51 уг.) → наперед 6 міс: +12.3R / 21 уг.
- MEANREV: XAUUSD 4H RSI(2) < 10 над SMA200 · 3R (12м 16.3R, 21 уг.) → наперед 6 міс: +6.1R / 12 уг.
- MEANREV: NQ100 1H BB 20/2.5 reversion · EMA200 · HTF Bias · 3R (12м 17.2R, 29 уг.) → наперед 6 міс: +0.2R / 11 уг.
- MEANREV: NQ100 1H BB 20/2.5 reversion · EMA200 · HTF Bias · вихід за сигналом (12м 6.7R, 35 уг.) → наперед 6 міс: -0.8R / 13 уг.
- MEANREV: NQ100 1H RSI(2) < 5 над SMA200 · HTF Bias · 1.5R (12м 21.1R, 89 уг.) → наперед 6 міс: -6.2R / 43 уг.
- MEANREV: NQ100 4H RSI(14) 30/70 reversal · вихід за сигналом (12м 9.4R, 42 уг.) → наперед 6 міс: +5.6R / 16 уг.
- MEANREV: ES500 1H RSI(14) 30/70 reversal · LO/NY AM · 1.5R (12м 2.2R, 36 уг.) → наперед 6 міс: -0.9R / 25 уг.
- MEANREV: ES500 4H RSI(14) 30/70 reversal · 1R (12м 7.3R, 32 уг.) → наперед 6 міс: +4.6R / 15 уг.
- MEANREV: ES500 4H RSI(2) < 10 над SMA200 · HTF Bias · вихід за сигналом (12м 0.6R, 75 уг.) → наперед 6 міс: -4.0R / 38 уг.
- MEANREV: US30 1H RSI(14) 30/70 reversal · LO/NY AM · 4R (12м 33.8R, 47 уг.) → наперед 6 міс: +7.1R / 30 уг.
- MEANREV: US30 4H BB 20/2.5 reversion · вихід за сигналом (12м 9.5R, 32 уг.) → наперед 6 міс: +2.3R / 15 уг.
- MEANREV: US30 4H RSI(14) 30/70 reversal · вихід за сигналом (12м 6.7R, 36 уг.) → наперед 6 міс: +3.6R / 15 уг.
- MEANREV: DAX40 4H RSI(14) 30/70 reversal · вихід за сигналом (12м 5.5R, 21 уг.) → наперед 6 міс: +1.7R / 8 уг.
- PRICE_ACTION: EURUSD 1H Engulfing @ 10-bar extreme · EMA200 · HTF Bias · LO/NY AM · 4R (12м 12.4R, 31 уг.) → наперед 6 міс: -2.7R / 13 уг.
- PRICE_ACTION: EURUSD 1H Engulfing @ 10-bar extreme · HTF Bias · LO/NY AM · 4R (12м 9.2R, 40 уг.) → наперед 6 міс: -3.5R / 17 уг.
- PRICE_ACTION: EURUSD 4H Inside bar breakout · 2R (12м 3.5R, 52 уг.) → наперед 6 міс: -6.7R / 20 уг.
- PRICE_ACTION: GBPUSD 1H Engulfing @ 10-bar extreme · EMA200 · LO/NY AM · 2R (12м 6.0R, 25 уг.) → наперед 6 міс: -1.5R / 16 уг.
- PRICE_ACTION: GBPUSD 4H Engulfing @ 10-bar extreme · 3R (12м 6.0R, 30 уг.) → наперед 6 міс: +4.4R / 18 уг.
- PRICE_ACTION: USDJPY 1H Inside bar breakout · EMA200 · LO/NY AM · 4R (12м 6.4R, 30 уг.) → наперед 6 міс: -5.9R / 20 уг.
- PRICE_ACTION: XAUUSD 1H Inside bar breakout · EMA200 · HTF Bias · LO/NY AM · 2R (12м 13.4R, 30 уг.) → наперед 6 міс: -5.0R / 14 уг.
- PRICE_ACTION: XAUUSD 1H Inside bar breakout · EMA200 · HTF Bias · LO/NY AM · 2.5R (12м 9.9R, 30 уг.) → наперед 6 міс: -2.4R / 14 уг.
- PRICE_ACTION: XAUUSD 4H Inside bar breakout · EMA200 · 3R (12м 13.7R, 35 уг.) → наперед 6 міс: +0.9R / 19 уг.
- PRICE_ACTION: XAUUSD 4H Inside bar breakout · 3R (12м 23.3R, 39 уг.) → наперед 6 міс: -0.4R / 24 уг.
- PRICE_ACTION: XAGUSD 1H Inside bar breakout · LO/NY AM · 3R (12м 10.5R, 59 уг.) → наперед 6 міс: +0.4R / 31 уг.
- PRICE_ACTION: XAGUSD 1H Pin bar @ 20-bar extreme · EMA200 · 1.5R (12м 3.3R, 41 уг.) → наперед 6 міс: -5.4R / 14 уг.
- PRICE_ACTION: XAGUSD 4H Inside bar breakout · EMA200 · HTF Bias · 4R (12м 21.3R, 29 уг.) → наперед 6 міс: +2.6R / 17 уг.
- PRICE_ACTION: NQ100 1H Engulfing @ 10-bar extreme · EMA200 · LO/NY AM · 4R (12м 14.8R, 22 уг.) → наперед 6 міс: -2.6R / 19 уг.
- PRICE_ACTION: NQ100 1H Engulfing @ 10-bar extreme · LO/NY AM · 4R (12м 14.1R, 67 уг.) → наперед 6 міс: +0.5R / 33 уг.
- PRICE_ACTION: ES500 1H Inside bar breakout · EMA200 · 1R (12м 3.6R, 120 уг.) → наперед 6 міс: -14.7R / 59 уг.
- PRICE_ACTION: ES500 4H Pin bar @ 20-bar extreme · 3R (12м 10.1R, 23 уг.) → наперед 6 міс: -2.6R / 12 уг.
- PRICE_ACTION: ES500 4H Inside bar breakout · EMA200 · HTF Bias · 1R (12м 4.8R, 37 уг.) → наперед 6 міс: -3.4R / 13 уг.
- PRICE_ACTION: ES500 4H Inside bar breakout · HTF Bias · 1R (12м 4.8R, 39 уг.) → наперед 6 міс: -1.5R / 15 уг.
- PRICE_ACTION: US30 1H Inside bar breakout · EMA200 · LO/NY AM · 4R (12м 3.2R, 33 уг.) → наперед 6 міс: +1.1R / 17 уг.
- PRICE_ACTION: US30 4H Inside bar breakout · HTF Bias · 1.5R (12м 7.7R, 31 уг.) → наперед 6 міс: -2.5R / 17 уг.
- PRICE_ACTION: US30 4H Inside bar breakout · EMA200 · HTF Bias · 1.5R (12м 6.8R, 27 уг.) → наперед 6 міс: -3.0R / 15 уг.
- PRICE_ACTION: DAX40 4H Inside bar breakout · 1.5R (12м 8.3R, 37 уг.) → наперед 6 міс: +7.4R / 12 уг.

## Висновок

Класичні концепції проходять фільтр «понад рік» значно частіше за SMC (у 18-міс. вікні 88 проти 6), але це відбір найкращого з ~1000 кандидатів на кожен інструмент/ТФ. На 6 міс. наперед у плюсі лишилось 35 з 79 відібраних стратегій, сумарно −13.9R на 1867 угод — приблизно монетка. Тренд (+52.6R) тягнуть кілька стратегій на XAUUSD (Ichimoku, EMA 20/50) у сильному тренді золота; пробій і price action наперед збиткові. Стійкої переваги не знайдено; фільтр — інструмент відсіву, а не гарантія.
