import type { InstrumentProfile, Timeframe, TradeStyle } from './types';

/**
 * Профілі інструментів. Усі витрати — у ціні інструмента.
 * spread — повний спред; commission — round-turn еквівалент у ціні;
 * slippage — на кожне виконання (вхід і вихід);
 * swapLong/swapShort — за одну ніч (rollover 17:00 NY), середа ×3.
 * Значення орієнтовні (типовий ECN / CFD-брокер), редагуються у UI.
 */
export const INSTRUMENTS: InstrumentProfile[] = [
  {
    symbol: 'EURUSD', name: 'Euro / US Dollar', kind: 'fx', digits: 5, pip: 0.0001, startPrice: 1.085, annualVol: 0.075,
    spread: 0.00008, commission: 0.00007, slippage: 0.00002, swapLong: -0.000065, swapShort: 0.00002,
    currencies: ['EUR', 'USD'], factorBetas: { USD: -0.8, EUR: 0.35 },
  },
  {
    symbol: 'GBPUSD', name: 'British Pound / US Dollar', kind: 'fx', digits: 5, pip: 0.0001, startPrice: 1.27, annualVol: 0.085,
    spread: 0.00012, commission: 0.00007, slippage: 0.00003, swapLong: -0.00005, swapShort: 0.000005,
    currencies: ['GBP', 'USD'], factorBetas: { USD: -0.7, EUR: 0.25, GBP: 0.4 },
  },
  {
    symbol: 'USDJPY', name: 'US Dollar / Japanese Yen', kind: 'fx', digits: 3, pip: 0.01, startPrice: 150.2, annualVol: 0.095,
    spread: 0.01, commission: 0.007, slippage: 0.003, swapLong: 0.012, swapShort: -0.021,
    currencies: ['USD', 'JPY'], factorBetas: { USD: 0.6, EQ: 0.2, JPY: -0.45 },
  },
  {
    symbol: 'XAUUSD', name: 'Gold / US Dollar', kind: 'metal', digits: 2, pip: 0.1, startPrice: 2620, annualVol: 0.16,
    spread: 0.25, commission: 0.07, slippage: 0.06, swapLong: -0.55, swapShort: 0.2,
    currencies: ['USD'], factorBetas: { USD: -0.4, METAL: 0.7, EQ: -0.05 },
  },
  {
    symbol: 'XAGUSD', name: 'Silver / US Dollar', kind: 'metal', digits: 3, pip: 0.001, startPrice: 30.5, annualVol: 0.28,
    spread: 0.025, commission: 0.005, slippage: 0.005, swapLong: -0.009, swapShort: 0.003,
    currencies: ['USD'], factorBetas: { USD: -0.35, METAL: 0.65, EQ: 0.1 },
  },
  {
    symbol: 'NQ100', name: 'Nasdaq 100', kind: 'index', digits: 2, pip: 0.25, startPrice: 21000, annualVol: 0.22,
    spread: 1.0, commission: 0.5, slippage: 0.5, swapLong: -3.5, swapShort: 1.0,
    currencies: ['USD'], factorBetas: { EQ: 0.9 },
  },
  {
    symbol: 'ES500', name: 'S&P 500', kind: 'index', digits: 2, pip: 0.25, startPrice: 6000, annualVol: 0.16,
    spread: 0.5, commission: 0.2, slippage: 0.25, swapLong: -1.0, swapShort: 0.3,
    currencies: ['USD'], factorBetas: { EQ: 0.95 },
  },
  {
    symbol: 'US30', name: 'Dow Jones 30', kind: 'index', digits: 1, pip: 1, startPrice: 44000, annualVol: 0.15,
    spread: 2.0, commission: 0.8, slippage: 1.0, swapLong: -7.0, swapShort: 2.0,
    currencies: ['USD'], factorBetas: { EQ: 0.85 },
  },
  {
    symbol: 'DAX40', name: 'DAX 40', kind: 'index', digits: 1, pip: 1, startPrice: 20000, annualVol: 0.17,
    spread: 1.0, commission: 0.5, slippage: 0.5, swapLong: -3.0, swapShort: 0.8,
    currencies: ['EUR'], factorBetas: { EQ: 0.7, EUR: 0.2 },
  },
];

/** Базові активи, що показуються першими (ТЗ п.3) */
export const BASE_SYMBOLS = ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'NQ100', 'ES500'];

export const TIMEFRAMES: Timeframe[] = ['5M', '15M', '1H', '4H', '1D'];

export const TF_MS: Record<Timeframe, number> = {
  '5M': 5 * 60_000,
  '15M': 15 * 60_000,
  '1H': 60 * 60_000,
  '4H': 4 * 60 * 60_000,
  '1D': 24 * 60 * 60_000,
  '1W': 7 * 24 * 60 * 60_000,
};

/** HTF, з якого береться HTF Bias для кожного робочого ТФ */
export const HTF_OF: Record<Timeframe, Timeframe> = {
  '5M': '1H',
  '15M': '4H',
  '1H': '4H',
  '4H': '1D',
  '1D': '1W',
  '1W': '1W',
};

/** Які стилі допустимі на ТФ (глосарій: Intraday 5M–1H, Swing 1H–1D) */
export const STYLES_FOR_TF: Record<Timeframe, TradeStyle[]> = {
  '5M': ['Intraday'],
  '15M': ['Intraday'],
  '1H': ['Intraday', 'Swing'],
  '4H': ['Swing'],
  '1D': ['Swing'],
  '1W': ['Swing'],
};

/** Мінімальна кількість угод для статистичної значущості (ТЗ п.4.2) */
export const MIN_TRADES: Record<TradeStyle, number> = { Intraday: 30, Swing: 15 };

/** Кількість барів генерованої історії на ТФ */
export const DEFAULT_BARS: Record<Timeframe, number> = {
  '5M': 40000, // ≈ 6 міс. бектесту + прогрів
  '15M': 14500,
  '1H': 9000,
  '4H': 6000,
  '1D': 3000,
  '1W': 600,
};

export function getInstrument(symbol: string): InstrumentProfile {
  const p = INSTRUMENTS.find((i) => i.symbol === symbol);
  if (p) return p;
  // невідомий символ (CSV-імпорт) — нейтральний профіль, буде відкалібровано по даним
  return {
    symbol, name: symbol, kind: 'fx', digits: 5, pip: 0.0001, startPrice: 1, annualVol: 0.1,
    spread: 0, commission: 0, slippage: 0, swapLong: 0, swapShort: 0, currencies: ['USD'], factorBetas: {},
  };
}

/** Для CSV з невідомим символом — підбирає витрати пропорційно до ціни */
export function calibrateProfile(symbol: string, lastPrice: number, medianRange: number): InstrumentProfile {
  const base = getInstrument(symbol);
  if (INSTRUMENTS.some((i) => i.symbol === symbol)) return base;
  const digits = lastPrice < 10 ? 5 : lastPrice < 1000 ? 3 : 2;
  return {
    ...base,
    digits,
    pip: Math.pow(10, -(digits - 1)),
    startPrice: lastPrice,
    spread: medianRange * 0.04,
    commission: medianRange * 0.03,
    slippage: medianRange * 0.01,
    swapLong: -lastPrice * 0.00012,
    swapShort: lastPrice * 0.00003,
  };
}
