#!/usr/bin/env python3
"""
MSS -> OB · Any session · 2R — Python-порт стратегії з fx-smc-lab (trading-screener).

Що робить скрипт
  1. Завантажує OHLC (CSV у форматі додатка/TradingView або Yahoo через yfinance).
  2. Запускає ТОЙ САМИЙ потоковий SMC-детектор, що й додаток (src/lib/engine/smcDetector.ts):
     свінги (N=2), FVG, BOS/CHoCH/MSS, Order Block, ліквідність і sweep-и, усе з confirmedAt.
  3. Бектестить стратегію так само, як src/lib/engine/backtest.ts:
     тригер MSS -> ліміт-ордер на проксимальній межі OB -> SL за OB / початком ноги + 0.25*ATR -> TP = 2R,
     будь-яка сесія, без HTF Bias, без sweep, фільтр Premium/Discount, ордер живе 3 год,
     утримання до 20 год, закриття о 16:00 NY (EOD), витрати: спред + комісія + проковзування + свопи.
  4. Друкує статистику при ризику 0.25 % на угоду і перевіряє правила FTMO (2-Step і 1-Step):
     історичні ковзні старти + Monte Carlo (бутстреп торгових днів).

Залежності: лише стандартна бібліотека Python 3.9+. Для --yahoo потрібен `pip install yfinance`.

Приклади
  python python/mss_ob_backtest.py --csv data/EURUSD_15M.csv --symbol EURUSD
  python python/mss_ob_backtest.py --yahoo EURUSD=X --interval 15m --symbol EURUSD   # Yahoo дає лише ~60 днів 15m
  python python/mss_ob_backtest.py --csv data.csv --symbol XAUUSD --risk 0.25 --trades-out trades.csv
  python python/mss_ob_backtest.py --csv data.csv --compare ts_trades.json            # звірка з рушієм додатка

Це інструмент дослідження, а не торгова порада. Бектест не гарантує майбутніх результатів.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import random
import re
import sys
from bisect import bisect_left
from datetime import datetime, timezone
from typing import Dict, List, Optional

try:
    from zoneinfo import ZoneInfo
except ImportError:  # pragma: no cover
    ZoneInfo = None  # type: ignore

MIN = 60_000
HOUR = 3_600_000
DAY = 86_400_000

# ---------------------------------------------------------------------------
# Профілі інструментів (src/lib/instruments.ts). Усі витрати — у ціні інструмента:
# spread — повний спред; commission — round-turn у ціні; slippage — на стоп/ринковий вихід;
# swap_long/short — за ніч (rollover 17:00 NY, середа x3).
# ---------------------------------------------------------------------------
INSTRUMENTS: Dict[str, dict] = {
    'EURUSD': dict(spread=0.00008, commission=0.00007, slippage=0.00002, swap_long=-0.000065, swap_short=0.00002),
    'GBPUSD': dict(spread=0.00012, commission=0.00007, slippage=0.00003, swap_long=-0.00005, swap_short=0.000005),
    'USDJPY': dict(spread=0.01, commission=0.007, slippage=0.003, swap_long=0.012, swap_short=-0.021),
    'XAUUSD': dict(spread=0.25, commission=0.07, slippage=0.06, swap_long=-0.55, swap_short=0.2),
    'XAGUSD': dict(spread=0.025, commission=0.005, slippage=0.005, swap_long=-0.009, swap_short=0.003),
    'NQ100': dict(spread=1.0, commission=0.5, slippage=0.5, swap_long=-3.5, swap_short=1.0),
    'ES500': dict(spread=0.5, commission=0.2, slippage=0.25, swap_long=-1.0, swap_short=0.3),
    'US30': dict(spread=2.0, commission=0.8, slippage=1.0, swap_long=-7.0, swap_short=2.0),
    'DAX40': dict(spread=1.0, commission=0.5, slippage=0.5, swap_long=-3.0, swap_short=0.8),
}

TF_MS = {'5M': 5 * MIN, '15M': 15 * MIN, '1H': HOUR, '4H': 4 * HOUR, '1D': DAY}


class Bar:
    __slots__ = ('time', 'open', 'high', 'low', 'close', 'volume')

    def __init__(self, time: int, o: float, h: float, l: float, c: float, v: float = 0.0):
        self.time, self.open, self.high, self.low, self.close, self.volume = time, o, h, l, c, v


# ---------------------------------------------------------------------------
# Час Нью-Йорка (src/lib/time.ts): US DST з 2-ї неділі березня 07:00 UTC до 1-ї неділі листопада 06:00 UTC.
# ---------------------------------------------------------------------------
_dst_cache: Dict[int, tuple] = {}


def _utc_ms(y: int, mo: int, d: int, h: int = 0, mi: int = 0, s: int = 0) -> int:
    return int(datetime(y, mo, d, h, mi, s, tzinfo=timezone.utc).timestamp()) * 1000


def _js_weekday(y: int, mo: int, d: int) -> int:  # 0 = неділя, як getUTCDay()
    return (datetime(y, mo, d).weekday() + 1) % 7


def _dst_bounds(year: int):
    b = _dst_cache.get(year)
    if b:
        return b
    first_sun_mar = 1 + ((7 - _js_weekday(year, 3, 1)) % 7)
    start = _utc_ms(year, 3, first_sun_mar + 7, 7)
    first_sun_nov = 1 + ((7 - _js_weekday(year, 11, 1)) % 7)
    end = _utc_ms(year, 11, first_sun_nov, 6)
    _dst_cache[year] = (start, end)
    return start, end


def ny_offset_hours(ts: int) -> int:
    y = datetime.fromtimestamp(ts / 1000, tz=timezone.utc).year
    s, e = _dst_bounds(y)
    return -4 if s <= ts < e else -5


def to_ny(ts: int) -> int:
    return ts + ny_offset_hours(ts) * HOUR


def ny_minutes(ts: int) -> int:
    return (to_ny(ts) // MIN) % 1440


KILLZONES = {'ASIA': (20 * 60, 24 * 60), 'LONDON': (2 * 60, 5 * 60), 'NY_AM': (7 * 60, 10 * 60), 'NY_PM': (13 * 60 + 30, 16 * 60)}


def session_of(ts: int) -> Optional[str]:
    m = ny_minutes(ts)
    for s, (a, b) in KILLZONES.items():
        if a <= m < b:
            return s
    return None


def trading_day_key(ts: int) -> int:
    """Торговий день починається о 17:00 NY."""
    return (to_ny(ts) + 7 * HOUR) // DAY


def trading_week_key(ts: int) -> int:
    return (trading_day_key(ts) + 3) // 7


def rollover_nights(a: int, b: int) -> int:
    if b <= a:
        return 0
    nights = 0
    for d in range(trading_day_key(a) + 1, trading_day_key(b) + 1):
        weekday = (d - 1 + 4) % 7  # 0=Нд..6=Сб для дня d-1
        if weekday in (0, 6):
            continue
        nights += 3 if weekday == 3 else 1
    return nights


# ---------------------------------------------------------------------------
# Дані
# ---------------------------------------------------------------------------
def _parse_time(s: str) -> Optional[int]:
    t = s.strip().replace('"', '')
    if re.fullmatch(r'\d{10}', t):
        return int(t) * 1000
    if re.fullmatch(r'\d{13}', t):
        return int(t)
    m = re.match(r'^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?', t)
    if m:
        return _utc_ms(int(m[1]), int(m[2]), int(m[3]), int(m[4] or 0), int(m[5] or 0), int(m[6] or 0))
    m = re.match(r'^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?', t)
    if m:  # DD/MM/YYYY
        return _utc_ms(int(m[3]), int(m[2]), int(m[1]), int(m[4] or 0), int(m[5] or 0), int(m[6] or 0))
    try:
        dt = datetime.fromisoformat(t.replace('Z', '+00:00'))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return int(dt.timestamp() * 1000)
    except ValueError:
        return None


def load_csv(path: str) -> List[Bar]:
    """CSV як в імпорті додатка: Date/Time,Open,High,Low,Close[,Volume]; час — UTC."""
    if path.endswith('.gz'):
        import gzip
        with gzip.open(path, 'rt', encoding='utf-8-sig') as f:
            text = f.read()
    else:
        with open(path, newline='', encoding='utf-8-sig') as f:
            text = f.read()
    lines = [l for l in text.splitlines() if l.strip()]
    delim = max([',', ';', '\t'], key=lambda d: len(lines[0].split(d)))
    header = [h.strip().lower().replace('<', '').replace('>', '').replace('"', '') for h in lines[0].split(delim)]
    start = 1
    if not any(re.search(r'open|close|high|low', h) for h in header):
        header = ['datetime', 'open', 'high', 'low', 'close', 'volume'] if len(header) >= 6 and len(header) != 7 \
            else ['date', 'time', 'open', 'high', 'low', 'close', 'volume']
        start = 0

    def col(rx):
        return next((k for k, h in enumerate(header) if re.fullmatch(rx, h)), -1)

    i_date = col(r'date|datetime|date/time|timestamp|time_?stamp|gmt time|local time')
    i_time = col(r'time')
    i_o, i_h, i_l, i_c = col(r'o(pen)?'), col(r'h(igh)?'), col(r'l(ow)?'), col(r'c(lose)?')
    i_v = col(r'v|vol|volume|tickvol|tick_volume')
    d_idx = i_date if i_date >= 0 else 0
    if min(i_o, i_h, i_l, i_c) < 0:
        raise SystemExit('CSV: не знайдено колонки Open/High/Low/Close')
    bars: Dict[int, Bar] = {}
    for line in lines[start:]:
        c = line.split(delim)
        ts = _parse_time(f'{c[d_idx]} {c[i_time]}' if i_time >= 0 and i_time != d_idx else c[d_idx])
        try:
            o, h, l, cl = float(c[i_o]), float(c[i_h]), float(c[i_l]), float(c[i_c])
        except (ValueError, IndexError):
            continue
        if ts is None or not all(map(math.isfinite, (o, h, l, cl))):
            continue
        v = float(c[i_v]) if 0 <= i_v < len(c) and c[i_v].strip() else 0.0
        if ts not in bars:  # як у додатку: дублікати часу відкидаються (лишається перший)
            bars[ts] = Bar(ts, o, max(h, o, cl), min(l, o, cl), cl, v)
    return [bars[k] for k in sorted(bars)]


def load_yahoo(ticker: str, interval: str, period: str) -> List[Bar]:
    try:
        import yfinance as yf  # type: ignore
    except ImportError:
        raise SystemExit('Для --yahoo встановіть yfinance: pip install yfinance')
    df = yf.download(ticker, interval=interval, period=period, auto_adjust=False, progress=False)
    if df is None or df.empty:
        raise SystemExit(f'Yahoo не повернув даних для {ticker} {interval}')
    if hasattr(df.columns, 'levels'):
        df.columns = [c[0] for c in df.columns]
    out = []
    for idx, r in df.iterrows():
        ts = int(idx.tz_convert('UTC').timestamp() * 1000) if idx.tzinfo else int(idx.replace(tzinfo=timezone.utc).timestamp() * 1000)
        o, h, l, c = float(r['Open']), float(r['High']), float(r['Low']), float(r['Close'])
        if all(map(math.isfinite, (o, h, l, c))):
            out.append(Bar(ts, o, max(h, o, c), min(l, o, c), c, float(r.get('Volume', 0) or 0)))
    # останній бар може бути незакритим — відкидаємо його, як це робить завантажувач додатка
    return out[:-1]


# ---------------------------------------------------------------------------
# SMC-детектор (порт smcDetector.ts). Обробка бару i використовує лише бари [0..i].
# ---------------------------------------------------------------------------
class Obj:
    """Легкий контейнер подій детектора (атрибути як у TS-типах)."""

    def __init__(self, **kw):
        self.__dict__.update(kw)


DETECTOR = dict(swing_n=2, atr_period=14, displacement_body_atr=1.0, min_fvg_atr=0.15, eq_tol_atr=0.1,
                mss_sweep_lookback=20, ob_lookback=30)
LEVEL_MAX_AGE = 600
ZONE_MAX_AGE = 800


def compute_atr(bars: List[Bar], period: int) -> List[float]:
    atr = [0.0] * len(bars)
    s = 0.0
    for i, b in enumerate(bars):
        pc = bars[i - 1].close if i > 0 else b.open
        tr = max(b.high - b.low, abs(b.high - pc), abs(b.low - pc))
        if i < period:
            s += tr
            atr[i] = s / (i + 1)
        else:
            atr[i] = (atr[i - 1] * (period - 1) + tr) / period  # Wilder
    return atr


def detect_smc(bars: List[Bar], **cfg) -> Obj:
    C = {**DETECTOR, **cfg}
    n = len(bars)
    N = C['swing_n']
    atr = compute_atr(bars, C['atr_period'])
    step = bars[1].time - bars[0].time if n > 1 else DAY
    intraday = step < DAY
    session_tf = step <= HOUR

    swings, structure, zones, liquidity, sweeps = [], [], [], [], []
    trend = [0] * n
    session: List[Optional[str]] = [None] * n
    ids = [0]

    def nid():
        ids[0] += 1
        return ids[0]

    cur_trend = 0
    last_sh = last_sl = None
    active_levels: list = []
    active_zones: list = []
    ob_sweep_since = set()
    cur_day = cur_week = None
    day_hi = wk_hi = sess_hi = -math.inf
    day_lo = wk_lo = sess_lo = math.inf
    cur_sess = None

    def add_level(side, source, price, from_index):
        lv = Obj(id=nid(), side=side, source=source, price=price, fromIndex=from_index, toIndex=None, sweptAt=None, brokenAt=None)
        liquidity.append(lv)
        active_levels.append(lv)
        return lv

    weekly_ok = n > 1 and bars[1].time - bars[0].time < 7 * DAY

    for i in range(n):
        b = bars[i]
        a = atr[i]

        # 0. Межі дня/тижня -> PDH/PDL, PWH/PWL; сесійні хай/лой
        dk = trading_day_key(b.time)
        wk = trading_week_key(b.time)
        if dk != cur_day:
            if cur_day is not None and intraday:
                add_level('BSL', 'PDH', day_hi, i)
                add_level('SSL', 'PDL', day_lo, i)
            cur_day, day_hi, day_lo = dk, -math.inf, math.inf
        if wk != cur_week:
            if cur_week is not None and weekly_ok:
                add_level('BSL', 'PWH', wk_hi, i)
                add_level('SSL', 'PWL', wk_lo, i)
            cur_week, wk_hi, wk_lo = wk, -math.inf, math.inf
        s = session_of(b.time) if session_tf else None
        session[i] = s
        if s != cur_sess:
            if cur_sess and cur_sess != 'NY_PM' and math.isfinite(sess_hi):
                tag = 'ASIA' if cur_sess == 'ASIA' else 'LONDON' if cur_sess == 'LONDON' else 'NY'
                add_level('BSL', f'{tag}_H', sess_hi, i)
                add_level('SSL', f'{tag}_L', sess_lo, i)
            cur_sess, sess_hi, sess_lo = s, -math.inf, math.inf

        # 1. Зняття ліквідності / пробій рівнів
        for k in range(len(active_levels) - 1, -1, -1):
            lv = active_levels[k]
            if lv.fromIndex > i:
                continue
            done = False
            if lv.side == 'BSL':
                if b.high > lv.price:
                    if b.close < lv.price:
                        lv.sweptAt = i
                        sweeps.append(Obj(id=nid(), side='BSL', dir=-1, index=i, confirmedAt=i, level=lv.price, source=lv.source))
                    else:
                        lv.brokenAt = i
                    done = True
            elif b.low < lv.price:
                if b.close > lv.price:
                    lv.sweptAt = i
                    sweeps.append(Obj(id=nid(), side='SSL', dir=1, index=i, confirmedAt=i, level=lv.price, source=lv.source))
                else:
                    lv.brokenAt = i
                done = True
            if not done and i - lv.fromIndex > LEVEL_MAX_AGE:
                done = True
            if done:
                lv.toIndex = i
                del active_levels[k]
        last_sweep_idx = len(sweeps)

        # 2. Життєвий цикл зон, підтверджених до бару i
        for k in range(len(active_zones) - 1, -1, -1):
            z = active_zones[k]
            if z.confirmedAt >= i:
                continue
            if z.mitigatedAt is None and ((z.dir == 1 and b.low <= z.top) or (z.dir == -1 and b.high >= z.bottom)):
                z.mitigatedAt = i
            if z.kind == 'OB' and sweeps and sweeps[-1].index == i and sweeps[-1].dir != z.dir:
                ob_sweep_since.add(z.id)
            inval = b.close < z.bottom if z.dir == 1 else b.close > z.top
            if inval:
                z.invalidatedAt = i
                del active_zones[k]
                if z.kind == 'OB' and abs(b.close - b.open) >= C['displacement_body_atr'] * a and z.id in ob_sweep_since:
                    br = Obj(id=nid(), kind='BREAKER', dir=-z.dir, top=z.top, bottom=z.bottom, index=z.index, confirmedAt=i,
                             invalidatedAt=None, mitigatedAt=None)
                    zones.append(br)
                    active_zones.append(br)
                continue
            if i - z.confirmedAt > ZONE_MAX_AGE:
                del active_zones[k]

        # 3. FVG (свічки i-2, i-1, i)
        if i >= 2:
            c1, c2, c3 = bars[i - 2], bars[i - 1], b
            z = None
            if c3.low > c1.high and c2.close > c2.open and c3.low - c1.high >= C['min_fvg_atr'] * a:
                z = Obj(id=nid(), kind='FVG', dir=1, top=c3.low, bottom=c1.high, index=i - 2, confirmedAt=i, invalidatedAt=None, mitigatedAt=None)
            elif c3.high < c1.low and c2.close < c2.open and c1.low - c3.high >= C['min_fvg_atr'] * a:
                z = Obj(id=nid(), kind='FVG', dir=-1, top=c1.low, bottom=c3.high, index=i - 2, confirmedAt=i, invalidatedAt=None, mitigatedAt=None)
            if z:
                zones.append(z)
                active_zones.append(z)

        # 4. Структура: пробій ТІЛОМ (close) останнього підтвердженого свінгу
        for d in (1, -1):
            sw = last_sh if d == 1 else last_sl
            if not sw:
                continue
            if not (b.close > sw.price if d == 1 else b.close < sw.price):
                continue
            sw.brokenAt = i
            o_idx = sw.index
            for j in range(sw.index, i + 1):
                if (bars[j].low < bars[o_idx].low) if d == 1 else (bars[j].high > bars[o_idx].high):
                    o_idx = j
            origin = bars[o_idx].low if d == 1 else bars[o_idx].high
            extreme = max(bars[j].high for j in range(o_idx, i + 1)) if d == 1 else min(bars[j].low for j in range(o_idx, i + 1))
            disp, disp_start = False, -1
            for j in range(o_idx, i + 1):
                if (bars[j].close - bars[j].open) * d >= C['displacement_body_atr'] * atr[j]:
                    disp = True
                    if disp_start < 0:
                        disp_start = j
            fvg = None
            for k in range(len(zones) - 1, -1, -1):
                z = zones[k]
                if z.confirmedAt > i:
                    continue
                if z.confirmedAt < o_idx:
                    break
                if z.kind == 'FVG' and z.dir == d and z.index >= o_idx - 1:
                    fvg = z
                    break
            sweep_id = None
            for k in range(last_sweep_idx - 1, -1, -1):
                swp = sweeps[k]
                if swp.index < i - C['mss_sweep_lookback']:
                    break
                if swp.dir == d:
                    sweep_id = swp.id
                    break
            if cur_trend == d or cur_trend == 0:
                typ = 'BOS'
            else:
                typ = 'MSS' if disp and fvg else 'CHoCH'
            ev = Obj(id=nid(), type=typ, dir=d, index=i, confirmedAt=i, level=sw.price, swingIndex=sw.index,
                     legOriginIndex=o_idx, legOrigin=origin, legExtreme=extreme, displacement=disp,
                     fvgInLeg=fvg.id if fvg else None, sweepBefore=sweep_id, obId=None)
            # Order Block: остання протилежна свічка перед імпульсом, що дав BOS/MSS і залишив FVG
            if fvg and typ in ('BOS', 'MSS'):
                impulse_start = disp_start if disp_start >= 0 else fvg.index + 1
                lo = max(0, o_idx - 3, i - C['ob_lookback'])
                for j in range(impulse_start - 1, lo - 1, -1):
                    is_opp = bars[j].close < bars[j].open if d == 1 else bars[j].close > bars[j].open
                    if is_opp:
                        ob = Obj(id=nid(), kind='OB', dir=d, top=bars[j].high, bottom=bars[j].low, index=j, confirmedAt=i,
                                 sourceId=ev.id, invalidatedAt=None, mitigatedAt=None)
                        zones.append(ob)
                        active_zones.append(ob)
                        ev.obId = ob.id
                        break
            structure.append(ev)
            cur_trend = d
            if d == 1:
                last_sh = None
            else:
                last_sl = None

        # 5. Підтвердження свінгу c = i - N
        c = i - N
        if c >= N:
            is_h = all(bars[c].high > bars[c - k].high and bars[c].high > bars[c + k].high for k in range(1, N + 1))
            is_l = all(bars[c].low < bars[c - k].low and bars[c].low < bars[c + k].low for k in range(1, N + 1))
            if is_h:
                sw = Obj(kind='high', index=c, confirmedAt=i, price=bars[c].high, brokenAt=None)
                swings.append(sw)
                last_sh = sw
                tol = C['eq_tol_atr'] * a
                eq = next((l for l in active_levels if l.side == 'BSL' and l.source in ('SWING', 'EQH') and abs(l.price - sw.price) <= tol), None)
                if eq:
                    eq.toIndex = i
                    active_levels.remove(eq)
                    add_level('BSL', 'EQH', max(eq.price, sw.price), i + 1)
                else:
                    add_level('BSL', 'SWING', sw.price, i + 1)
            if is_l:
                sw = Obj(kind='low', index=c, confirmedAt=i, price=bars[c].low, brokenAt=None)
                swings.append(sw)
                last_sl = sw
                tol = C['eq_tol_atr'] * a
                eq = next((l for l in active_levels if l.side == 'SSL' and l.source in ('SWING', 'EQL') and abs(l.price - sw.price) <= tol), None)
                if eq:
                    eq.toIndex = i
                    active_levels.remove(eq)
                    add_level('SSL', 'EQL', min(eq.price, sw.price), i + 1)
                else:
                    add_level('SSL', 'SWING', sw.price, i + 1)

        # 6. Екстремуми дня/тижня/сесії (після перевірок)
        day_hi, day_lo = max(day_hi, b.high), min(day_lo, b.low)
        wk_hi, wk_lo = max(wk_hi, b.high), min(wk_lo, b.low)
        if s:
            sess_hi, sess_lo = max(sess_hi, b.high), min(sess_lo, b.low)
        trend[i] = cur_trend

    structure_at: Dict[int, list] = {}
    for e in structure:
        structure_at.setdefault(e.confirmedAt, []).append(e)
    return Obj(atr=atr, swings=swings, structure=structure, zones=zones, liquidity=liquidity, sweeps=sweeps,
               trend=trend, session=session, structure_at=structure_at, zone_by_id={z.id: z for z in zones})


def zone_active_at(z, t: int) -> bool:
    return z.confirmedAt <= t and (z.invalidatedAt is None or z.invalidatedAt > t)


def level_active_at(l, t: int) -> bool:
    return l.fromIndex <= t and (l.toIndex is None or l.toIndex > t)


# ---------------------------------------------------------------------------
# Параметри стратегії (defaultParams() з discovery.ts для Intraday + назва MSS -> OB · Any session · 2R)
# ---------------------------------------------------------------------------
def default_params(tf_ms: int, risk_pct: float) -> dict:
    return dict(
        style='Intraday', trigger='MSS', entry='OB', require_sweep=False, sweep_lookback=20,
        use_htf_bias=False, killzones='ANY', use_premium_discount=True, entry_level='PROXIMAL',
        sl_buffer_atr=0.25, tp_mode='RR', rr=2.0, min_rr=2.0, partial_at_r=None, partial_pct=0.5,
        breakeven_at_r=None, trail_atr=None,
        order_expiry_bars=max(3, round(3 * HOUR / tf_ms)),
        max_hold_bars=max(4, round(20 * HOUR / tf_ms)),
        risk_pct=risk_pct,
    )


def strategy_name(P: dict) -> str:
    kz = 'Any session' if P['killzones'] == 'ANY' else '/'.join({'ASIA': 'Asia', 'LONDON': 'LO', 'NY_AM': 'NY AM', 'NY_PM': 'NY PM'}[k] for k in P['killzones'])
    tp = f"{P['rr']:g}R" if P['tp_mode'] == 'RR' else f"Liq ≥{P['min_rr']:g}R"
    parts = [f"{P['trigger']} → {P['entry']}", 'Sweep' if P['require_sweep'] else None, 'HTF Bias' if P['use_htf_bias'] else None, kz, tp]
    return ' · '.join(p for p in parts if p)


def trigger_matches(want: str, got: str) -> bool:
    if want == 'BOS':
        return got == 'BOS'
    if want == 'MSS':
        return got == 'MSS'
    return got in ('CHoCH', 'MSS')


def build_entry(bars, det, P, ev, t):
    """Ліміт-вхід, SL і TP від тригера на барі t (порт buildEntry)."""
    d = ev.dir
    atr = det.atr[t]
    close = bars[t].close
    buf = P['sl_buffer_atr'] * atr
    leg_range = abs(ev.legExtreme - ev.legOrigin)
    if leg_range <= 0:
        return None
    if P['entry'] == 'OTE':
        lvl = 0.705 if P['entry_level'] == 'MID' else 0.618
        entry = ev.legExtreme - d * lvl * leg_range
        sl = ev.legOrigin - d * buf
        zone = None
    else:
        zone = None
        if P['entry'] == 'FVG' and ev.fvgInLeg is not None:
            zone = det.zone_by_id.get(ev.fvgInLeg)
        elif P['entry'] == 'OB' and ev.obId is not None:
            zone = det.zone_by_id.get(ev.obId)
        elif P['entry'] == 'BREAKER':
            for z in reversed(det.zones):
                if z.confirmedAt > t:
                    continue
                if t - z.confirmedAt > 200:
                    break
                if z.kind == 'BREAKER' and z.dir == d and zone_active_at(z, t) and (z.top < close if d == 1 else z.bottom > close):
                    zone = z
                    break
        if not zone or not zone_active_at(zone, t):
            return None
        entry = (zone.top + zone.bottom) / 2 if P['entry_level'] == 'MID' else (zone.top if d == 1 else zone.bottom)
        zone_far = zone.bottom if d == 1 else zone.top
        if P['entry'] == 'BREAKER':
            sl = zone_far - d * buf
        else:
            sl = (min(zone_far, ev.legOrigin) if d == 1 else max(zone_far, ev.legOrigin)) - d * buf
    if d * (close - entry) <= 0:  # ліміт має бути "за" поточною ціною
        return None
    risk = d * (entry - sl)
    if not (0.15 * atr < risk < 8 * atr):
        return None
    if P['use_premium_discount']:  # long лише в Discount ноги, short лише в Premium
        eq = ev.legOrigin + d * 0.5 * leg_range
        if d * (entry - eq) > 0:
            return None
    if P['tp_mode'] == 'RR':
        tp = entry + d * P['rr'] * risk
    else:
        best = None
        for l in det.liquidity:
            if l.side != ('BSL' if d == 1 else 'SSL') or not level_active_at(l, t):
                continue
            rr = d * (l.price - entry) / risk
            if P['min_rr'] <= rr <= 10 and (best is None or d * (l.price - best) < 0):
                best = l.price
        if best is None:
            return None
        tp = best
    if d * (tp - entry) / risk < min(P['min_rr'], P['rr'] if P['tp_mode'] == 'RR' else P['min_rr']):
        return None
    partial = entry + d * P['partial_at_r'] * risk if P['partial_at_r'] is not None and P['partial_at_r'] * risk < d * (tp - entry) else None
    return dict(entry=entry, sl=sl, tp=tp, partial=partial, zone_id=zone.id if zone else None)


# ---------------------------------------------------------------------------
# Бектест (порт runBacktest). Хронологія бару t:
#  1) ведення позиції на OHLC бару t (SL має пріоритет, якщо в барі досяжні і SL, і TP);
#  2) перевірка ліміт-ордера на барі t (TP на барі заповнення не рахується);
#  3) після ЗАКРИТТЯ бару t — новий сигнал за подіями з confirmedAt <= t; ордер активний з t+1.
# ---------------------------------------------------------------------------
def run_backtest(bars, det, P, profile, step_ms, start=0, end=None, split_index=None):
    last = min(end if end is not None else len(bars) - 1, len(bars) - 1)
    split_index = split_index if split_index is not None else len(bars)
    trades = []
    intraday = P['style'] == 'Intraday'
    pend = None
    pos = None
    sweeps = det.sweeps
    sweep_ptr = 0

    def close_part(t, price, pct, reason, slip):
        nonlocal pos
        if slip:
            pos['slip_cost'] += profile['slippage'] * pct
        r = (pos['dir'] * (price - pos['entry_raw']) / pos['risk']) * pct
        ex_time = bars[t].time + (step_ms if reason in ('TIME', 'EOD', 'NEWS') else 0)
        pos['exits'].append(dict(time=ex_time, index=t, price=price - pos['dir'] * profile['slippage'] if slip else price, pct=pct, reason=reason, r=r))
        nights = rollover_nights(bars[pos['entry_index']].time, bars[t].time + step_ms)
        swap = profile['swap_long'] if pos['dir'] == 1 else profile['swap_short']
        pos['swap_cost'] += -swap * nights * pct
        pos['remaining'] -= pct
        if pos['remaining'] <= 1e-9:
            finalize(t)

    def finalize(t):
        nonlocal pos
        gross = sum(e['r'] for e in pos['exits'])
        base_cost = (profile['spread'] + profile['commission'] + pos['slip_cost']) / pos['risk']
        swap_r = pos['swap_cost'] / pos['risk']
        cost_r = base_cost + swap_r
        entry_time = bars[pos['entry_index']].time
        exit_time = pos['exits'][-1]['time']
        trades.append(dict(
            id=len(trades) + 1, dir=pos['dir'], signal_time=bars[pos['signal_index']].time,
            entry_index=pos['entry_index'], entry_time=entry_time, entry=pos['entry_raw'] + pos['dir'] * profile['spread'] / 2,
            entry_raw=pos['entry_raw'], sl=pos['sl0'], tp=pos['tp'], exit_index=t, exit_time=exit_time,
            exit_reason=pos['exits'][-1]['reason'], gross_r=gross, cost_r=cost_r, swap_r=swap_r, r=gross - cost_r,
            risk_price=pos['risk'], sample='OOS' if pos['entry_index'] >= split_index else 'IS',
        ))
        pos = None

    def is_eod(bt):
        m0, m1 = ny_minutes(bt), ny_minutes(bt + step_ms)
        return m0 < 16 * 60 and (m1 >= 16 * 60 or m1 < m0)

    for t in range(start, last + 1):
        b = bars[t]
        atr = det.atr[t]

        # 1. Ведення позиції
        if pos and pos['entry_index'] < t:
            p = pos
            d = p['dir']
            hit_sl = b.low <= p['sl'] if d == 1 else b.high >= p['sl']
            if hit_sl:
                gap = b.open < p['sl'] if d == 1 else b.open > p['sl']
                reason = 'BE' if p['be_done'] and abs(p['sl'] - p['entry_raw']) < 1e-12 else 'TRAIL' if p['partial_done'] and P['trail_atr'] else 'SL'
                close_part(t, b.open if gap else p['sl'], p['remaining'], reason, True)
            else:
                if p['partial'] is not None and not p['partial_done'] and (b.high >= p['partial'] if d == 1 else b.low <= p['partial']):
                    p['partial_done'] = True
                    close_part(t, p['partial'], min(P['partial_pct'], p['remaining']), 'PARTIAL', False)
                if pos and (b.high >= p['tp'] if d == 1 else b.low <= p['tp']):
                    close_part(t, p['tp'], p['remaining'], 'TP', False)
            if pos:
                p['best'] = max(p['best'], b.high) if d == 1 else min(p['best'], b.low)
                if P['breakeven_at_r'] is not None and not p['be_done'] and d * (p['best'] - p['entry_raw']) >= P['breakeven_at_r'] * p['risk']:
                    p['be_done'] = True
                    if d * (p['entry_raw'] - p['sl']) > 0:
                        p['sl'] = p['entry_raw']
                if P['trail_atr'] and p['partial_done']:
                    trail = p['best'] - d * P['trail_atr'] * atr
                    if d * (trail - p['sl']) > 0:
                        p['sl'] = trail
                held = t - p['entry_index'] + 1
                if held >= P['max_hold_bars']:
                    close_part(t, b.close, p['remaining'], 'TIME', True)
                elif intraday and step_ms < DAY and is_eod(b.time):
                    close_part(t, b.close, p['remaining'], 'EOD', True)

        # 2. Відкладений ліміт-ордер
        if not pos and pend and pend['created_at'] < t:
            o = pend
            d = o['dir']
            touched_tp = b.high >= o['tp'] if d == 1 else b.low <= o['tp']
            filled = b.low <= o['entry'] if d == 1 else b.high >= o['entry']
            gap_through = b.open < o['entry'] if d == 1 else b.open > o['entry']
            if t > o['expires_at']:
                pend = None
            elif touched_tp and not filled:
                pend = None  # ціна пішла до цілі без нас
            elif touched_tp and filled and not gap_through:
                pend = None  # неоднозначно -> вважаємо пропущеним
            elif filled:
                entry_raw = b.open if gap_through else o['entry']
                risk = abs(entry_raw - o['sl'])
                pos = dict(dir=d, entry_raw=entry_raw, sl0=o['sl'], sl=o['sl'], tp=o['tp'], risk=risk, partial=o['partial'],
                           partial_done=False, be_done=False, remaining=1.0, entry_index=t, signal_index=o['created_at'],
                           exits=[], slip_cost=0.0, swap_cost=0.0, best=entry_raw)
                pend = None
                if risk <= 0 or (b.low <= o['sl'] if d == 1 else b.high >= o['sl']):
                    gap_sl = b.open <= o['sl'] if d == 1 else b.open >= o['sl']
                    close_part(t, b.open if gap_sl else o['sl'], 1.0, 'SL', True)
            elif intraday and is_eod(b.time):
                pend = None

        # 3. Новий сигнал після закриття бару t
        while sweep_ptr < len(sweeps) and sweeps[sweep_ptr].index < t - P['sweep_lookback']:
            sweep_ptr += 1
        if pos or pend:
            continue
        evs = det.structure_at.get(t)
        if not evs:
            continue
        for ev in reversed(evs):
            if not trigger_matches(P['trigger'], ev.type):
                continue
            d = ev.dir
            if P['use_htf_bias']:
                raise SystemExit('HTF Bias не портовано: ця стратегія (MSS → OB · Any session · 2R) його не використовує')
            if intraday and P['killzones'] != 'ANY' and det.session[t] not in P['killzones']:
                continue
            sweep_id = None
            if P['require_sweep']:
                k = sweep_ptr
                while k < len(sweeps) and sweeps[k].index <= t:
                    if sweeps[k].dir == d:
                        sweep_id = sweeps[k].id
                    k += 1
                if sweep_id is None:
                    continue
            setup = build_entry(bars, det, P, ev, t)
            if not setup:
                continue
            pend = dict(dir=d, entry=setup['entry'], sl=setup['sl'], tp=setup['tp'], partial=setup['partial'],
                        created_at=t, expires_at=t + P['order_expiry_bars'])
            break
    return trades


# ---------------------------------------------------------------------------
# Метрики (як metrics.ts: equity з реінвестом E_k = E_{k-1}·(1 + risk%·R_k))
# ---------------------------------------------------------------------------
def compute_metrics(trades, risk_pct):
    n = len(trades)
    wins = [t['r'] for t in trades if t['r'] > 0]
    losses = [-t['r'] for t in trades if t['r'] <= 0]
    eq = peak = 100.0
    mdd = 0.0
    max_streak = streak = 0
    for t in sorted(trades, key=lambda x: (x['exit_time'], x['id'])):
        eq *= 1 + risk_pct / 100 * t['r']
        peak = max(peak, eq)
        mdd = max(mdd, (peak - eq) / peak * 100)
        streak = streak + 1 if t['r'] <= 0 else 0
        max_streak = max(max_streak, streak)
    gp, gl = sum(wins), sum(losses)
    wr = len(wins) / n if n else 0.0
    return dict(
        trades=n, wins=len(wins), losses=len(losses), win_rate=wr,
        avg_win_r=gp / len(wins) if wins else 0.0, avg_loss_r=gl / len(losses) if losses else 0.0,
        expectancy_r=(gp - gl) / n if n else 0.0,
        profit_factor=gp / gl if gl > 0 else (math.inf if gp > 0 else 0.0),
        net_profit_pct=eq - 100, max_drawdown_pct=mdd, max_loss_streak=max_streak,
        avg_cost_r=sum(t['cost_r'] for t in trades) / n if n else 0.0,
    )


# ---------------------------------------------------------------------------
# FTMO (перевірено 2026-12-12 на ftmo.com/en/how-to-pass-ftmo-challenge/):
#  2-Step: Challenge +10 %, Verification +5 %; Max Daily Loss 5 % від початкового капіталу (від балансу
#          о 00:00 CE(S)T, з урахуванням плаваючих збитків); Max Loss 10 % статичний; мін. 4 торгові дні; без ліміту часу.
#  1-Step: +10 %; Max Daily Loss 3 %; Max Loss 10 % трейлінговий по балансу кінця дня; найкращий день <= 50 % прибутку.
# Ризик на угоду — фіксований % ПОЧАТКОВОГО капіталу (як зазвичай торгують на пропі).
# ---------------------------------------------------------------------------
PRAGUE = ZoneInfo('Europe/Prague') if ZoneInfo else None


def prague_day(ts: int) -> str:
    dt = datetime.fromtimestamp(ts / 1000, tz=timezone.utc)
    return (dt.astimezone(PRAGUE) if PRAGUE else dt).strftime('%Y-%m-%d')


def build_days(trades, bars, start_idx):
    """Список торгових днів (CE(S)T) вікна бектесту з угодами кожного дня (за часом виходу) і ознакою відкриття."""
    days: Dict[str, dict] = {}
    for b in bars[start_idx:]:
        k = prague_day(b.time)
        if datetime.strptime(k, '%Y-%m-%d').weekday() < 5:  # недільне вечірнє відкриття ринку — не окремий день
            days.setdefault(k, dict(trades=[], opened=False))
    for t in trades:
        days.setdefault(prague_day(t['exit_time']), dict(trades=[], opened=False))['trades'].append(t)
        days.setdefault(prague_day(t['entry_time']), dict(trades=[], opened=False))['opened'] = True
    return [days[k] for k in sorted(days)]


def run_phase(days, risk_pct, target, daily_lim, max_loss, trailing=False, min_days=0, best_day_cap=None):
    """Проходить дні по черзі. Повертає ('pass'|'fail_daily'|'fail_max'|'open', днів використано).
    Денний збиток консервативно: найгірша точка дня = мінімум кумулятивного закритого P&L мінус ще одна
    повна збиткова угода (ризик + витрати), якщо позиція була відкрита в цей день."""
    bal = 0.0  # у % від початкового капіталу
    floor = -max_loss
    trading_days = 0
    day_pnls = []
    for k, day in enumerate(days):
        start_bal = bal
        worst = 0.0
        cum = 0.0
        for t in day['trades']:
            if t['r'] < 0:  # плаваючий збиток перед закриттям ≈ реалізованому
                worst = min(worst, cum + risk_pct * t['r'])
            cum += risk_pct * t['r']
            worst = min(worst, cum)
        if day['opened']:
            trading_days += 1
        if worst <= -daily_lim:
            return 'fail_daily', k + 1
        bal = start_bal + cum
        if start_bal + worst <= floor:
            return 'fail_max', k + 1
        day_pnls.append(cum)
        if trailing:
            floor = max(floor, bal - max_loss)
        if bal >= target and trading_days >= min_days:
            if best_day_cap is None or max(day_pnls) <= best_day_cap * bal:
                return 'pass', k + 1
    return 'open', len(days)


def ftmo_report(trades, bars, start_idx, risk_pct, mc_runs, horizon_days, seed):
    days = build_days(trades, bars, start_idx)
    n_days = len(days)
    trade_days = sum(1 for d in days if d['opened'])
    print('\n=== FTMO ===')
    print(f'Днів у вікні (CE(S)T): {n_days}, днів з відкриттям угоди: {trade_days}, угод/тиждень ≈ {len(trades) / max(1, n_days) * 5:.2f}')
    worst_day = min((sum(risk_pct * t['r'] for t in d['trades']) for d in days), default=0.0)
    print(f'Найгірший день за історією: {worst_day:+.2f} % (ліміт 5 % у 2-Step, 3 % у 1-Step)')

    phases = {
        '2-Step · Challenge (+10 %)': dict(target=10, daily_lim=5, max_loss=10, min_days=4),
        '2-Step · Verification (+5 %)': dict(target=5, daily_lim=5, max_loss=10, min_days=4),
        '1-Step (+10 %, DD 3 %/10 % trailing)': dict(target=10, daily_lim=3, max_loss=10, trailing=True, best_day_cap=0.5),
    }
    # Історичні ковзні старти: старт челенджу в кожен день вікна, далі — реальна послідовність угод
    print('\nІсторичні старти (кожен день вікна; "не завершено" = дані закінчились раніше, ніж ціль/порушення):')
    for name, ph in phases.items():
        res = [run_phase(days[s:], risk_pct, **ph)[0] for s in range(n_days)]
        c = {k: res.count(k) for k in ('pass', 'fail_daily', 'fail_max', 'open')}
        print(f"  {name:40s} пройдено {c['pass']:4d} · порушення {c['fail_daily'] + c['fail_max']:4d} · не завершено {c['open']:4d}  (з {n_days})")

    # Monte Carlo: бутстреп ТОРГОВИХ ДНІВ (з порожніми днями) — зберігає частоту угод і їх групування в дні
    rng = random.Random(seed)
    print(f'\nMonte Carlo: {mc_runs} симуляцій, горизонт {horizon_days} торгових днів (~{horizon_days / 21:.0f} міс.), бутстреп днів історії:')
    for name, ph in phases.items():
        outcomes, pass_days = [], []
        for _ in range(mc_runs):
            seq = [days[rng.randrange(n_days)] for _ in range(horizon_days)]
            r, k = run_phase(seq, risk_pct, **ph)
            outcomes.append(r)
            if r == 'pass':
                pass_days.append(k)
        p = lambda key: outcomes.count(key) / mc_runs * 100  # noqa: E731
        med = sorted(pass_days)[len(pass_days) // 2] if pass_days else None
        print(f"  {name:40s} пройдено {p('pass'):5.1f} % · порушення {p('fail_daily') + p('fail_max'):5.1f} % "
              f"(денний {p('fail_daily'):.1f} %) · не встигли {p('open'):5.1f} %"
              + (f' · медіана {med} днів (~{med / 21:.1f} міс.)' if med else ''))
    # Обидві фази 2-Step поспіль
    both, both_days = 0, []
    for _ in range(mc_runs):
        seq = [days[rng.randrange(n_days)] for _ in range(horizon_days)]
        r1, k1 = run_phase(seq, risk_pct, **phases['2-Step · Challenge (+10 %)'])
        if r1 != 'pass':
            continue
        r2, k2 = run_phase(seq[k1:], risk_pct, **phases['2-Step · Verification (+5 %)'])
        if r2 == 'pass':
            both += 1
            both_days.append(k1 + k2)
    med = sorted(both_days)[len(both_days) // 2] if both_days else None
    print(f"  {'2-Step повністю (Challenge + Verification)':40s} пройдено {both / mc_runs * 100:5.1f} %"
          + (f' · медіана {med} днів (~{med / 21:.1f} міс.)' if med else ''))
    e = sum(t['r'] for t in trades) / len(trades) if trades else 0
    if e > 0:
        need = 10 / risk_pct
        print(f'\nДля +10 % при ризику {risk_pct} % треба +{need:.0f}R чистими; при E={e:.3f}R це ≈ {need / e:.0f} угод '
              f'(≈ {need / e / max(1e-9, len(trades) / max(1, n_days)) / 21:.1f} міс. за поточної частоти).')
    else:
        print('\nОчікування на угоду ≤ 0 — ціль FTMO недосяжна без зміни стратегії.')


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------
def fmt_ts(ts: int) -> str:
    return datetime.fromtimestamp(ts / 1000, tz=timezone.utc).strftime('%Y-%m-%d %H:%M')


def compare_with_ts(trades, path):
    with open(path, encoding='utf-8') as f:
        ref = json.load(f)['trades']
    key = lambda t: (t['entryTime'], t['exitTime'], t['dir'])  # noqa: E731
    py = {(t['entry_time'], t['exit_time'], t['dir']): t for t in trades}
    ts = {key(t): t for t in ref}
    common = set(py) & set(ts)
    max_dr = max((abs(py[k]['r'] - ts[k]['r']) for k in common), default=0.0)
    print(f'\n=== Звірка з додатком ({path}) ===')
    print(f'Угод: Python {len(trades)} · додаток {len(ref)} · спільних {len(common)} · макс. |ΔR| = {max_dr:.2e}')
    only_py, only_ts = sorted(set(py) - common), sorted(set(ts) - common)
    for k in only_py[:5]:
        print('  лише в Python:', fmt_ts(k[0]), fmt_ts(k[1]), k[2])
    for k in only_ts[:5]:
        print('  лише в додатку:', fmt_ts(k[0]), fmt_ts(k[1]), k[2])
    print(f"Сума R: Python {sum(t['r'] for t in trades):+.4f} · додаток {sum(t['r'] for t in ref):+.4f}")


def main(argv=None):
    ap = argparse.ArgumentParser(description='Бектест MSS → OB · Any session · 2R (порт fx-smc-lab) + перевірка FTMO')
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument('--csv', help='CSV: Date/Time,Open,High,Low,Close[,Volume], час UTC')
    src.add_argument('--yahoo', help='тікер Yahoo, напр. EURUSD=X, GC=F (потрібен yfinance)')
    ap.add_argument('--interval', default='15m', help='для --yahoo: 5m/15m/1h (Yahoo: 5m/15m ≈ 60 днів, 1h ≈ 730 днів)')
    ap.add_argument('--period', default='60d', help='для --yahoo, напр. 60d, 730d')
    ap.add_argument('--symbol', default='EURUSD', help='профіль витрат: ' + ', '.join(INSTRUMENTS))
    ap.add_argument('--risk', type=float, default=0.25, help='ризик на угоду, %% капіталу (за замовч. 0.25)')
    ap.add_argument('--months', type=float, default=12, help='вікно бектесту від кінця даних, міс. (0 = уся історія)')
    ap.add_argument('--is-split', type=float, default=0.7, help='частка вікна In-Sample (лише для розмітки IS/OOS)')
    ap.add_argument('--swing-n', type=int, default=2, help='N свінгу (у додатку за замовч. 2)')
    # параметри, які модуляція в додатку може змінити (у назві стратегії їх не видно)
    ap.add_argument('--entry-level', choices=['PROXIMAL', 'MID'], default='PROXIMAL')
    ap.add_argument('--sl-buffer-atr', type=float, default=0.25)
    ap.add_argument('--rr', type=float, default=2.0)
    ap.add_argument('--partial-at-r', type=float, default=None)
    ap.add_argument('--breakeven-at-r', type=float, default=None)
    ap.add_argument('--expiry-bars', type=int, default=None, help='життя ліміт-ордера в барах (за замовч. 3 год)')
    ap.add_argument('--no-premium-discount', action='store_true')
    ap.add_argument('--spread', type=float, help='перевизначити спред (у ціні)')
    ap.add_argument('--commission', type=float, help='перевизначити комісію round-turn (у ціні)')
    ap.add_argument('--trades-out', help='зберегти угоди в CSV')
    ap.add_argument('--compare', help='JSON з угодами додатка (scripts/export-strategy-trades.ts) для звірки')
    ap.add_argument('--mc', type=int, default=5000, help='кількість Monte Carlo симуляцій')
    ap.add_argument('--horizon', type=int, default=252, help='горизонт MC у торгових днях')
    ap.add_argument('--seed', type=int, default=42)
    a = ap.parse_args(argv)

    bars = load_csv(a.csv) if a.csv else load_yahoo(a.yahoo, a.interval, a.period)
    if len(bars) < 200:
        raise SystemExit(f'Замало барів: {len(bars)}')
    diffs = sorted(bars[i].time - bars[i - 1].time for i in range(1, min(len(bars), 500)))
    step_ms = min(TF_MS.values(), key=lambda v: abs(math.log(diffs[len(diffs) // 2] / v)))
    if step_ms > HOUR:
        raise SystemExit('Стратегія Intraday: потрібен ТФ 5M, 15M або 1H')
    profile = dict(INSTRUMENTS.get(a.symbol.upper(), INSTRUMENTS['EURUSD']))
    if a.symbol.upper() not in INSTRUMENTS:
        print(f'! Профіль {a.symbol} невідомий — беру витрати EURUSD; задайте --spread/--commission', file=sys.stderr)
    if a.spread is not None:
        profile['spread'] = a.spread
    if a.commission is not None:
        profile['commission'] = a.commission

    P = default_params(step_ms, a.risk)
    P.update(entry_level=a.entry_level, sl_buffer_atr=a.sl_buffer_atr, rr=a.rr, partial_at_r=a.partial_at_r,
             breakeven_at_r=a.breakeven_at_r, use_premium_discount=not a.no_premium_discount)
    if a.expiry_bars:
        P['order_expiry_bars'] = a.expiry_bars

    # Вікно як у додатку: останні N місяців; бари до вікна — прогрів детектора
    last = len(bars) - 1
    start = 0
    if a.months and a.months > 0:
        frm = bars[last].time - a.months * 30.4375 * DAY
        while start < last and bars[start].time < frm:
            start += 1
    split = start + int((len(bars) - start) * a.is_split)

    det = detect_smc(bars, swing_n=a.swing_n)
    trades = run_backtest(bars, det, P, profile, step_ms, start, last, split)
    m = compute_metrics(trades, a.risk)

    tf_name = next(k for k, v in TF_MS.items() if v == step_ms)
    print(f'Стратегія: {strategy_name(P)}   ({a.symbol} {tf_name}, ризик {a.risk} % на угоду)')
    print(f'Дані: {len(bars)} барів {fmt_ts(bars[0].time)} … {fmt_ts(bars[-1].time)} UTC; вікно бектесту з {fmt_ts(bars[start].time)}')
    print(f"Витрати: спред {profile['spread']}, комісія {profile['commission']}, проковзування {profile['slippage']} (у ціні)")
    print('\n=== Результат ===')
    pf = '∞' if math.isinf(m['profit_factor']) else f"{m['profit_factor']:.2f}"
    print(f"Угод {m['trades']} (W {m['wins']} / L {m['losses']}) · Win rate {m['win_rate'] * 100:.1f} % · "
          f"Expectancy {m['expectancy_r']:+.3f}R · PF {pf}")
    print(f"Avg win {m['avg_win_r']:.2f}R · Avg loss {m['avg_loss_r']:.2f}R · сер. витрати {m['avg_cost_r']:.3f}R/угоду · "
          f"макс. серія збитків {m['max_loss_streak']}")
    print(f"Net {m['net_profit_pct']:+.2f} % · Max DD {m['max_drawdown_pct']:.2f} % (реінвест, як у додатку)")
    for smp in ('IS', 'OOS'):
        sub = [t for t in trades if t['sample'] == smp]
        if sub:
            ms = compute_metrics(sub, a.risk)
            print(f"  {smp}: {ms['trades']} угод, WR {ms['win_rate'] * 100:.1f} %, E {ms['expectancy_r']:+.3f}R")
    if trades and m['trades'] < 30:
        print('! Менше 30 угод — статистично ненадійно (у додатку мінімум для Intraday = 30).')

    if a.trades_out:
        with open(a.trades_out, 'w', newline='', encoding='utf-8') as f:
            w = csv.writer(f)
            w.writerow(['id', 'dir', 'signal_utc', 'entry_utc', 'exit_utc', 'entry', 'sl', 'tp', 'exit_reason', 'gross_r', 'cost_r', 'r', 'sample'])
            for t in trades:
                w.writerow([t['id'], 'LONG' if t['dir'] == 1 else 'SHORT', fmt_ts(t['signal_time']), fmt_ts(t['entry_time']),
                            fmt_ts(t['exit_time']), f"{t['entry']:.6f}", f"{t['sl']:.6f}", f"{t['tp']:.6f}", t['exit_reason'],
                            f"{t['gross_r']:.4f}", f"{t['cost_r']:.4f}", f"{t['r']:.4f}", t['sample']])
        print(f'Угоди збережено: {a.trades_out}')
    if a.compare:
        compare_with_ts(trades, a.compare)
    if trades:
        ftmo_report(trades, bars, start, a.risk, a.mc, a.horizon, a.seed)


if __name__ == '__main__':
    main()
