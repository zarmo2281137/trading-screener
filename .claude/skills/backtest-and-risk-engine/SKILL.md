---
name: backtest-and-risk-engine
description: Формули й правила бектесту fx-smc-lab — порядок подій усередині бару, ліміт-входи, SL/TP/часткові/беззбиток/трейлінг, спред/комісія/проковзування/нічні свопи, фільтр новин, метрики (Win Rate, PF, Expectancy R, Max DD, Composite Score), контроль корельованої експозиції, експорт JSON/CSV. Використовуй при зміні backtest.ts, metrics.ts, risk.ts, export.ts або профілів інструментів.
---

# Backtest & Risk Engine

Код: `src/lib/engine/backtest.ts`, `metrics.ts`, `risk.ts`, `export.ts`, `src/lib/instruments.ts`, `src/lib/time.ts`.

## Хронологія бару t (без lookahead)
1. **Відкрита позиція** (увійшла до t): SL має пріоритет (якщо в барі досяжні і SL, і TP → SL). Геп за SL → вихід по open.
   Далі partial (50% на `partialAtR`), далі TP. BE/трейлінг оновлюються ПІСЛЯ бару й діють з t+1.
   Вихід по close: новина High-Impact у `(close, close+step+X]` (BLOCK), `maxHoldBars`, для Intraday — перетин 16:00 NY.
2. **Ліміт-ордер** (створений до t): скасування, якщо ціна торкнулась TP без заповнення або неоднозначно в одному барі;
   заповнення `low <= entry` (long); геп → по open; SL у барі заповнення → збиток; TP у барі заповнення не рахується.
3. **Після закриття t**: тригер з `confirmedAt === t`, фільтри (HTF Bias з закритого HTF-бару, killzone бару t,
   sweep у `[t−lookback, t]`, новини `[close−X, close+X]`), побудова входу (`buildEntry`). Ордер діє з t+1.
   З новин використовуються лише `time` та `impact` (розклад відомий заздалегідь); `actual` — ніколи.

## Вхід / SL / TP
- FVG: proximal край або CE (50%); SL за min(дальня межа, legOrigin) − buffer·ATR.
- OB: high (long) / mean threshold; SL за OB/legOrigin. Breaker: SL за дальньою межею breaker.
- OTE: 0.618 (PROXIMAL) / 0.705 (MID) ноги; SL за legOrigin.
- Ризик має бути 0.15–8 ATR. P/D-фільтр: вхід у Discount (long) / Premium (short) ноги.
- TP: `entry ± rr·risk` або найближчий активний рівень BSL/SSL з R:R ∈ [minRR, 10].

## Витрати (у ціні → R)
`costR = (spread + commission + Σ slippage·pct) / risk + swapR`; slippage — лише на стоп/ринкових виходах.
`swapR = −swap_side · nights · pct / risk`; nights = кількість rollover 17:00 NY між входом і виходом, середа ×3, вихідні без нарахувань.
`r = grossR − costR`.

## Метрики (глосарій)
- Win: `r > 0`; Loss: `r ≤ 0` (BE після витрат зазвичай трохи від'ємний).
- `Expectancy = WR·AvgWin_R − LR·AvgLoss_R` (≡ mean(r)); `PF = ΣR⁺ / |ΣR⁻|` (∞, якщо збитків немає).
- Equity: `E_k = E_{k−1}·(1 + risk%·r_k)`, старт 100; `MaxDD% = max (Peak − E)/Peak·100`; `Net Profit % = E_end − 100`.
- Composite (0..100) = 40·clamp(E·n/(n+20) / 0.5) + 25·clamp((min(PF,3)−1)/2) + 20·clamp(1 − DD/30) + 15·OOS_consistency.

## Ризик портфеля
`σ_p = sqrt(Σ_i Σ_j w_i w_j ρ_ij)`, `w = dir·risk%`. Кластери |ρ| ≥ 0.7 (union-find), ліміти на портфель і кластер (`checkRiskLimits`).

## Експорт
`strategiesToJson` — конфігурації + метрики (без масиву угод), Infinity → "Infinity". `tradesToCsv` — журнал угод.

## Обов'язкові тести
`tests/metrics.test.ts` (формули, свопи, сортування), `tests/lookahead.test.ts` (префікс-інваріантність бектесту).
