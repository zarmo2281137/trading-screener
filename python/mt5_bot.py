#!/usr/bin/env python3
"""
MT5-бот для стратегії «MSS → OB · Any session · 2R» (5M) з fx-smc-lab.

Логіка входу/виходу — та сама, що в бектесті (python/mss_ob_backtest.py, звірений 1:1 з додатком):
  * на кожному ЗАКРИТОМУ 5M-барі запускається SMC-детектор на останніх `history_bars` барах;
  * якщо на цьому барі підтверджено MSS з Order Block — ставиться ЛІМІТ-ордер на проксимальній межі OB,
    SL за OB / початком ноги + 0.25·ATR, TP = 2R, фільтр Premium/Discount;
  * ордер знімається через 3 год, якщо ціна дійшла до TP без заповнення, або о 16:00 NY;
  * позиція закривається за SL/TP, о 16:00 NY (EOD) або через 20 год.

Захист під правила FTMO (усе налаштовується в config.json):
  * розмір позиції — фіксований % (0.25) від ПОЧАТКОВОГО балансу, без мартингейла/сітки/усереднення;
  * одна позиція або один ордер на символ, обмеження кількості одночасних позицій;
  * денний стоп (за замовч. 3 % від початкового капіталу, рахується від балансу о 00:00 CE(S)T, як у FTMO);
  * загальний стоп (за замовч. 7 % від початкового капіталу) — закрити все і зупинитися назавжди;
  * перевірка «найгіршого випадку» перед входом: поточний денний збиток + ризик відкритих + новий ризик;
  * блок входів навколо важливих новин (JSON-календар) і за ≥2 год до закриття ринку на вихідні;
  * фільтр спреду; ліміт запитів до сервера (FTMO: ≤2000 на день для EA).

Режими: "dry_run" (за замовч.) — лише лог, нічого не відправляє; "demo" — торгує лише якщо рахунок DEMO;
"live" — потребує ще й allow_live=true. Бібліотека MetaTrader5 працює лише на Windows з встановленим терміналом MT5.

Запуск (Windows):  pip install MetaTrader5   ;   python python/mt5_bot.py --config python/config.json
Це не фінансова порада. Результати на реальному рахунку можуть суттєво відрізнятися від бектесту.
"""
from __future__ import annotations

import argparse
import json
import logging
import math
import os
import sys
import time
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mss_ob_backtest as eng  # noqa: E402

M5_MS = 5 * eng.MIN

DEFAULT_CONFIG = {
    "mode": "dry_run",                 # dry_run | demo | live
    "allow_live": False,
    "terminal_path": None,             # шлях до terminal64.exe або null (вже запущений термінал)
    "login": None, "password": None, "server": None,  # null = використати рахунок, залогінений у терміналі
    "magic": 2602250,
    "comment": "MSS-OB-2R",
    # символ додатка (профіль) -> назва в терміналі брокера (для FTMO індекси мають суфікс .cash)
    "symbols": {"XAUUSD": "XAUUSD"},
    "risk_pct": 0.25,
    "risk_base": "initial",            # initial (як на пропі) | balance
    "initial_balance": None,           # null = взяти з state або поточний баланс при першому запуску
    "daily_loss_stop_pct": 3.0,        # FTMO 2-Step: ліміт 5 %; для 1-Step (ліміт 3 %) ставте 2.0
    "max_drawdown_stop_pct": 7.0,      # FTMO: ліміт 10 %
    "max_open_positions": 3,
    "max_spread_points": None,         # напр. {"XAUUSD": 40}; null = без фільтра
    "server_utc_offset_hours": "auto", # FTMO: UTC+2 взимку / UTC+3 влітку; "auto" — за часом тіку
    "history_bars": 3000,
    "poll_seconds": 5,
    "news_file": None,                 # JSON: [{"time": "2026-12-12T13:30:00Z", "currency": "USD", "impact": "High"}, ...]
    "news_window_min": 30,
    "news_currencies": {"XAUUSD": ["USD"], "EURUSD": ["EUR", "USD"], "GBPUSD": ["GBP", "USD"], "USDJPY": ["USD", "JPY"],
                        "XAGUSD": ["USD"], "NQ100": ["USD"], "ES500": ["USD"], "US30": ["USD"], "DAX40": ["EUR"]},
    "friday_cutoff_ny": "14:45",       # після цього в п'ятницю нових входів немає (FTMO: не відкривати за ≤2 год до закриття)
    "deviation_points": 20,
    "state_file": "mt5_bot_state.json",
    "log_file": "mt5_bot.log",
    "max_requests_per_day": 1500,
}

log = logging.getLogger("mt5bot")


# ---------------------------------------------------------------------------
# Чиста логіка (без MT5) — тестується офлайн
# ---------------------------------------------------------------------------
def strategy_params(risk_pct: float) -> dict:
    return eng.default_params(M5_MS, risk_pct)


def signal_on_last_bar(bars, P, swing_n=2):
    """Сигнал після закриття останнього бару (як крок 3 бектесту). Повертає dict або None."""
    det = eng.detect_smc(bars, swing_n=swing_n)
    t = len(bars) - 1
    evs = det.structure_at.get(t)
    if not evs:
        return None
    for ev in reversed(evs):
        if not eng.trigger_matches(P["trigger"], ev.type):
            continue
        if P["killzones"] != "ANY" and det.session[t] not in P["killzones"]:
            continue
        setup = eng.build_entry(bars, det, P, ev, t)
        if setup:
            return dict(dir=ev.dir, entry=setup["entry"], sl=setup["sl"], tp=setup["tp"],
                        bar_time=bars[t].time, event_level=ev.level, atr=det.atr[t])
    return None


def ny_hm(ts_ms: int) -> int:
    return eng.ny_minutes(ts_ms)


def ny_weekday(ts_ms: int) -> int:
    """0=Пн … 6=Нд за часом Нью-Йорка."""
    return datetime.fromtimestamp(eng.to_ny(ts_ms) / 1000, tz=timezone.utc).weekday()


def in_eod_window(now_ms: int) -> bool:
    """16:00–17:00 NY: стратегія пласка (EOD у бектесті), нових входів немає."""
    return 16 * 60 <= ny_hm(now_ms) < 17 * 60


def friday_blocked(now_ms: int, cutoff: str) -> bool:
    h, m = map(int, cutoff.split(":"))
    wd = ny_weekday(now_ms)
    return (wd == 4 and ny_hm(now_ms) >= h * 60 + m) or wd == 5 or (wd == 6 and ny_hm(now_ms) < 17 * 60)


def load_news(path):
    if not path or not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        raw = json.load(f)
    out = []
    for e in raw:
        if str(e.get("impact", "High")).lower() != "high":
            continue
        t = e["time"]
        ts = int(t) if isinstance(t, (int, float)) else int(datetime.fromisoformat(str(t).replace("Z", "+00:00")).timestamp() * 1000)
        out.append((ts, e.get("currency", "USD")))
    return sorted(out)


def news_blocked(news, now_ms, currencies, window_min):
    w = window_min * eng.MIN
    return any(abs(ts - now_ms) <= w and cur in currencies for ts, cur in news)


def lots_for_risk(risk_money, loss_per_lot, vmin, vmax, vstep):
    if loss_per_lot <= 0:
        return 0.0
    raw = risk_money / loss_per_lot
    vol = math.floor(raw / vstep + 1e-9) * vstep
    vol = min(vol, vmax)
    return round(vol, 8) if vol >= vmin else 0.0


# ---------------------------------------------------------------------------
# Робота з терміналом
# ---------------------------------------------------------------------------
class Bot:
    def __init__(self, cfg, mt5):
        self.cfg = cfg
        self.mt5 = mt5
        self.P = strategy_params(cfg["risk_pct"])
        self.state = self._load_state()
        self.news = load_news(cfg["news_file"])
        self.last_bar = {}          # symbol -> час останнього обробленого закритого бару (UTC ms)
        self.virtual = {}           # dry_run: symbol -> віртуальний ордер
        self.requests_today = 0
        self.offset_h = 0

    # ----- стан (переживає перезапуск) -----
    def _load_state(self):
        p = self.cfg["state_file"]
        if os.path.exists(p):
            with open(p, encoding="utf-8") as f:
                return json.load(f)
        return {}

    def _save_state(self):
        with open(self.cfg["state_file"], "w", encoding="utf-8") as f:
            json.dump(self.state, f, indent=1)

    # ----- підключення -----
    def connect(self):
        mt5, c = self.mt5, self.cfg
        kw = {k: c[k] for k in ("login", "password", "server") if c.get(k)}
        if c.get("terminal_path"):
            kw["path"] = c["terminal_path"]
        if not mt5.initialize(**kw):
            raise SystemExit(f"MT5 initialize() не вдалося: {mt5.last_error()}")
        acc = mt5.account_info()
        if acc is None:
            raise SystemExit("Немає даних рахунку — залогіньтесь у терміналі")
        is_demo = acc.trade_mode == mt5.ACCOUNT_TRADE_MODE_DEMO
        log.info("Рахунок %s, сервер %s, %s, баланс %.2f %s, режим бота: %s",
                 acc.login, acc.server, "DEMO" if is_demo else "REAL/CONTEST", acc.balance, acc.currency, c["mode"])
        if c["mode"] == "demo" and not is_demo:
            raise SystemExit("mode=demo, але рахунок не DEMO — зупиняюсь")
        if c["mode"] == "live" and not c["allow_live"]:
            raise SystemExit("mode=live потребує allow_live=true у конфігу")
        if not acc.trade_allowed or not mt5.terminal_info().trade_allowed:
            log.warning("Алготрейдинг вимкнено в терміналі (кнопка Algo Trading) — ордери не пройдуть")
        if "initial_balance" not in self.state:
            self.state["initial_balance"] = c["initial_balance"] or acc.balance
            self._save_state()
        for app_sym, sym in c["symbols"].items():
            if app_sym not in eng.INSTRUMENTS:
                log.warning("%s: немає профілю в додатку — сигнали рахуються, витрати брокера реальні", app_sym)
            if not mt5.symbol_select(sym, True):
                raise SystemExit(f"Символ {sym} недоступний у терміналі")
        self._detect_offset()

    def _detect_offset(self):
        o = self.cfg["server_utc_offset_hours"]
        if o != "auto":
            self.offset_h = int(o)
            return
        sym = next(iter(self.cfg["symbols"].values()))
        tick = self.mt5.symbol_info_tick(sym)
        guess = round((tick.time - time.time()) / 3600) if tick else 0
        if tick and abs(tick.time - time.time() - guess * 3600) < 600:
            self.offset_h = guess
        else:
            self.offset_h = 2  # ринок закритий/тік старий: FTMO взимку UTC+2
            log.warning("Не вдалося визначити зсув часу сервера — беру UTC+%d; задайте server_utc_offset_hours", self.offset_h)
        log.info("Час сервера = UTC%+d", self.offset_h)

    # ----- дані -----
    def closed_bars(self, sym, n, min_len=300):
        rates = self.mt5.copy_rates_from_pos(sym, self.mt5.TIMEFRAME_M5, 1, n)  # pos=1: без бару, що формується
        if rates is None or len(rates) < min(min_len, n):
            return None
        off = self.offset_h * 3600
        return [eng.Bar(int((int(r["time"]) - off) * 1000), float(r["open"]), float(r["high"]), float(r["low"]),
                        float(r["close"]), float(r["tick_volume"])) for r in rates]

    def my_positions(self, sym=None):
        res = self.mt5.positions_get(symbol=sym) if sym else self.mt5.positions_get()
        return [p for p in (res or []) if p.magic == self.cfg["magic"]]

    def my_orders(self, sym=None):
        res = self.mt5.orders_get(symbol=sym) if sym else self.mt5.orders_get()
        return [o for o in (res or []) if o.magic == self.cfg["magic"]]

    # ----- відправка запитів -----
    def send(self, req, what):
        if self.cfg["mode"] == "dry_run":
            log.info("DRY-RUN %s: %s", what, {k: v for k, v in req.items() if k not in ("magic",)})
            return True
        if self.requests_today >= self.cfg["max_requests_per_day"]:
            log.error("Досягнуто ліміт запитів на день — пропускаю %s", what)
            return False
        self.requests_today += 1
        r = self.mt5.order_send(req)
        ok = r is not None and r.retcode in (self.mt5.TRADE_RETCODE_DONE, self.mt5.TRADE_RETCODE_PLACED)
        (log.info if ok else log.error)("%s: retcode=%s %s", what, getattr(r, "retcode", None), getattr(r, "comment", self.mt5.last_error()))
        return ok

    def _filling(self, info):
        mt5 = self.mt5
        fm = getattr(info, "filling_mode", 0)
        if fm & 1:
            return mt5.ORDER_FILLING_FOK
        if fm & 2:
            return mt5.ORDER_FILLING_IOC
        return mt5.ORDER_FILLING_RETURN

    def cancel_order(self, o, why):
        self.send({"action": self.mt5.TRADE_ACTION_REMOVE, "order": o.ticket, "magic": self.cfg["magic"]}, f"зняти ордер {o.symbol} #{o.ticket} ({why})")

    def close_position(self, p, why):
        mt5 = self.mt5
        tick = mt5.symbol_info_tick(p.symbol)
        info = mt5.symbol_info(p.symbol)
        buy = p.type == mt5.POSITION_TYPE_BUY
        req = {"action": mt5.TRADE_ACTION_DEAL, "symbol": p.symbol, "volume": p.volume, "position": p.ticket,
               "type": mt5.ORDER_TYPE_SELL if buy else mt5.ORDER_TYPE_BUY, "price": tick.bid if buy else tick.ask,
               "deviation": self.cfg["deviation_points"], "magic": self.cfg["magic"], "comment": f"{self.cfg['comment']} {why}",
               "type_time": mt5.ORDER_TIME_GTC, "type_filling": self._filling(info)}
        self.send(req, f"закрити {p.symbol} #{p.ticket} ({why})")

    def flatten(self, why):
        for o in self.my_orders():
            self.cancel_order(o, why)
        for p in self.my_positions():
            self.close_position(p, why)
        self.virtual.clear()

    # ----- ризик-гарди FTMO -----
    def guards(self, now_ms):
        """Повертає (можна_торгувати, причина). Закриває все при порушенні внутрішніх лімітів."""
        acc = self.mt5.account_info()
        init = self.state["initial_balance"]
        day = eng.prague_day(now_ms)
        if self.state.get("day") != day:  # нова доба CE(S)T: баланс на 00:00 — база денного ліміту FTMO
            self.state.update(day=day, day_start_balance=acc.balance, halted_day=None)
            self.requests_today = 0
            self._save_state()
        if self.state.get("halted_forever"):
            return False, "загальний стоп уже спрацював (видаліть halted_forever у state, щоб продовжити)"
        if acc.equity <= init * (1 - self.cfg["max_drawdown_stop_pct"] / 100):
            log.critical("Еквіті %.2f ≤ загального стопу %.1f %% — закриваю все й зупиняюсь", acc.equity, self.cfg["max_drawdown_stop_pct"])
            self.flatten("total DD stop")
            self.state["halted_forever"] = True
            self._save_state()
            return False, "загальний стоп"
        floor = self.state["day_start_balance"] - init * self.cfg["daily_loss_stop_pct"] / 100
        if acc.equity <= floor:
            if self.state.get("halted_day") != day:
                log.critical("Денний стоп: еквіті %.2f ≤ %.2f — закриваю все до наступної доби CE(S)T", acc.equity, floor)
                self.flatten("daily stop")
                self.state["halted_day"] = day
                self._save_state()
            return False, "денний стоп"
        if self.state.get("halted_day") == day:
            return False, "денний стоп"
        if in_eod_window(now_ms):
            return False, "EOD 16:00–17:00 NY"
        if friday_blocked(now_ms, self.cfg["friday_cutoff_ny"]):
            return False, "вихідні / п'ятниця після cutoff"
        return True, ""

    def open_risk_money(self):
        """Скільки ще можна втратити на відкритих позиціях і ордерах бота (до SL)."""
        mt5, tot = self.mt5, 0.0
        for p in self.my_positions():
            if p.sl:
                otype = mt5.ORDER_TYPE_BUY if p.type == mt5.POSITION_TYPE_BUY else mt5.ORDER_TYPE_SELL
                loss = mt5.order_calc_profit(otype, p.symbol, p.volume, p.price_current, p.sl)
                tot += max(0.0, -(loss or 0.0))
        for o in self.my_orders():
            if o.sl:
                otype = mt5.ORDER_TYPE_BUY if o.type == mt5.ORDER_TYPE_BUY_LIMIT else mt5.ORDER_TYPE_SELL
                loss = mt5.order_calc_profit(otype, o.symbol, o.volume_current, o.price_open, o.sl)
                tot += max(0.0, -(loss or 0.0))
        return tot

    # ----- основний крок -----
    def manage_symbol(self, app_sym, sym, now_ms, can_trade, why):
        mt5, c = self.mt5, self.cfg
        positions, orders = self.my_positions(sym), self.my_orders(sym)
        # 1. Позиції: EOD (16:00 NY) і максимум утримання 20 год
        for p in positions:
            opened_ms = (p.time - self.offset_h * 3600) * 1000
            if in_eod_window(now_ms):
                self.close_position(p, "EOD")
            elif now_ms - opened_ms >= self.P["max_hold_bars"] * M5_MS:
                self.close_position(p, "TIME")
        bars = None
        new_bar = False
        info = mt5.symbol_info(sym)
        rates = mt5.copy_rates_from_pos(sym, mt5.TIMEFRAME_M5, 1, 1)
        if rates is not None and len(rates):
            t_last = int((int(rates[0]["time"]) - self.offset_h * 3600) * 1000)
            new_bar = self.last_bar.get(sym) != t_last
        # 2. Ордери: строк життя, TP досягнуто без заповнення, EOD/вихідні/стопи
        for o in orders:
            created_ms = (o.time_setup - self.offset_h * 3600) * 1000
            if not can_trade:
                self.cancel_order(o, why)
            elif now_ms - created_ms > (self.P["order_expiry_bars"] + 1) * M5_MS:
                self.cancel_order(o, "expiry")
            elif new_bar and o.tp:
                bars = bars or self.closed_bars(sym, 3)
                b = bars[-1]
                if (o.type == mt5.ORDER_TYPE_BUY_LIMIT and b.high >= o.tp) or (o.type == mt5.ORDER_TYPE_SELL_LIMIT and b.low <= o.tp):
                    self.cancel_order(o, "TP touched before fill")
        v = self.virtual.get(sym)
        if v and (not can_trade or now_ms - v["created"] > (self.P["order_expiry_bars"] + 1) * M5_MS):
            self.virtual.pop(sym, None)
        if not new_bar:
            return
        self.last_bar[sym] = t_last
        # 3. Новий сигнал лише якщо немає позиції/ордера на символі (як у бектесті)
        if not can_trade or self.my_positions(sym) or self.my_orders(sym) or sym in self.virtual:
            return
        if len(self.my_positions()) >= c["max_open_positions"]:
            return
        bars = self.closed_bars(sym, c["history_bars"])
        if not bars:
            return
        sig = signal_on_last_bar(bars, self.P)
        if not sig:
            return
        log.info("%s: сигнал MSS→OB %s вхід %.5f SL %.5f TP %.5f (бар %s UTC)", sym, "LONG" if sig["dir"] == 1 else "SHORT",
                 sig["entry"], sig["sl"], sig["tp"], eng.fmt_ts(sig["bar_time"]))
        if news_blocked(self.news, now_ms, c["news_currencies"].get(app_sym, ["USD"]), c["news_window_min"]) or \
           news_blocked(self.news, now_ms + self.P["order_expiry_bars"] * M5_MS, c["news_currencies"].get(app_sym, ["USD"]), c["news_window_min"]):
            log.info("%s: пропуск — важлива новина в межах вікна", sym)
            return
        tick = mt5.symbol_info_tick(sym)
        spread_pts = (tick.ask - tick.bid) / info.point
        lim = (c["max_spread_points"] or {}).get(app_sym) if isinstance(c["max_spread_points"], dict) else None
        if lim and spread_pts > lim:
            log.info("%s: пропуск — спред %.0f > %s пунктів", sym, spread_pts, lim)
            return
        d = sig["dir"]
        tick_size = info.trade_tick_size or info.point
        rnd = lambda x: round(round(x / tick_size) * tick_size, info.digits)  # noqa: E731
        entry, sl, tp = rnd(sig["entry"]), rnd(sig["sl"]), rnd(sig["tp"])
        # ліміт має бути "за" ринком і не ближче stops level
        market = tick.ask if d == 1 else tick.bid
        min_dist = (info.trade_stops_level or 0) * info.point
        if d * (market - entry) <= min_dist:
            log.info("%s: пропуск — ціна вже за рівнем входу або ближче stops level", sym)
            return
        otype = mt5.ORDER_TYPE_BUY if d == 1 else mt5.ORDER_TYPE_SELL
        loss_1lot = abs(mt5.order_calc_profit(otype, sym, 1.0, entry, sl) or 0.0)
        if loss_1lot <= 0:
            loss_1lot = abs(entry - sl) / tick_size * info.trade_tick_value
        acc = mt5.account_info()
        base = self.state["initial_balance"] if c["risk_base"] == "initial" else acc.balance
        risk_money = base * c["risk_pct"] / 100
        vol = lots_for_risk(risk_money, loss_1lot, info.volume_min, info.volume_max, info.volume_step)
        if vol <= 0:
            log.warning("%s: пропуск — мінімальний лот %.2f дає ризик більший за %.2f", sym, info.volume_min, risk_money)
            return
        # найгірший випадок дня: поточний денний P&L + ризик відкритого + новий ризик не має пробити денний стоп
        init = self.state["initial_balance"]
        floor = self.state["day_start_balance"] - init * c["daily_loss_stop_pct"] / 100
        worst = acc.equity - self.open_risk_money() - vol * loss_1lot
        if worst <= floor:
            log.info("%s: пропуск — у найгіршому випадку пробили б денний стоп", sym)
            return
        req = {"action": mt5.TRADE_ACTION_PENDING, "symbol": sym, "volume": vol,
               "type": mt5.ORDER_TYPE_BUY_LIMIT if d == 1 else mt5.ORDER_TYPE_SELL_LIMIT,
               "price": entry, "sl": sl, "tp": tp, "deviation": c["deviation_points"], "magic": c["magic"],
               "comment": c["comment"], "type_time": mt5.ORDER_TIME_GTC, "type_filling": mt5.ORDER_FILLING_RETURN}
        if self.send(req, f"ліміт {sym} {'BUY' if d == 1 else 'SELL'} {vol} лот, ризик {vol * loss_1lot:.2f}") and c["mode"] == "dry_run":
            self.virtual[sym] = {"created": now_ms}

    def run(self, max_loops=None):
        self.connect()
        loops = 0
        while max_loops is None or loops < max_loops:
            loops += 1
            now_ms = int(time.time() * 1000)
            try:
                can_trade, why = self.guards(now_ms)
                for app_sym, sym in self.cfg["symbols"].items():
                    self.manage_symbol(app_sym, sym, now_ms, can_trade, why)
            except Exception:  # noqa: BLE001 — бот не повинен падати через один збій мережі
                log.exception("Помилка в циклі")
            if max_loops is None or loops < max_loops:
                time.sleep(self.cfg["poll_seconds"])
        self.mt5.shutdown()


def load_config(path):
    cfg = dict(DEFAULT_CONFIG)
    if path:
        with open(path, encoding="utf-8") as f:
            cfg.update(json.load(f))
    if cfg["mode"] not in ("dry_run", "demo", "live"):
        raise SystemExit("mode має бути dry_run | demo | live")
    if cfg["risk_pct"] > 1.0:
        raise SystemExit("risk_pct > 1 % — це не схоже на налаштування для пропу; зупиняюсь")
    return cfg


def main():
    ap = argparse.ArgumentParser(description="MT5-бот MSS → OB · Any session · 2R (5M)")
    ap.add_argument("--config", default=None)
    a = ap.parse_args()
    cfg = load_config(a.config)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s",
                        handlers=[logging.StreamHandler(), logging.FileHandler(cfg["log_file"], encoding="utf-8")])
    try:
        import MetaTrader5 as mt5  # type: ignore
    except ImportError:
        raise SystemExit("Потрібен пакет MetaTrader5 (лише Windows): pip install MetaTrader5")
    Bot(cfg, mt5).run()


if __name__ == "__main__":
    main()
