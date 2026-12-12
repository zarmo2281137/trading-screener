"""
Офлайн-перевірка mt5_bot.py без терміналу MT5 (працює на будь-якій ОС):
  1) сигнал бота на «хвості» з history_bars барів == сигнал детектора на повній історії;
  2) прогін бота на фейковому терміналі бар за баром (dry-run вимкнено, рахунок DEMO) —
     угоди бота мають збігатися з угодами бектесту (час входу і напрям).
Запуск: python python/tests/test_mt5_bot_offline.py python/yearly/5M/XAUUSD_5M.csv.gz XAUUSD
"""
import os
import sys
import types

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import mss_ob_backtest as eng  # noqa: E402
import mt5_bot  # noqa: E402

OFF = 2  # зсув часу сервера, год


class FakeMT5(types.SimpleNamespace):
    TIMEFRAME_M5 = 5
    ACCOUNT_TRADE_MODE_DEMO = 0
    ORDER_TYPE_BUY, ORDER_TYPE_SELL, ORDER_TYPE_BUY_LIMIT, ORDER_TYPE_SELL_LIMIT = 0, 1, 2, 3
    POSITION_TYPE_BUY, POSITION_TYPE_SELL = 0, 1
    TRADE_ACTION_DEAL, TRADE_ACTION_PENDING, TRADE_ACTION_REMOVE = 1, 5, 8
    ORDER_TIME_GTC = 0
    ORDER_FILLING_FOK, ORDER_FILLING_IOC, ORDER_FILLING_RETURN = 0, 1, 2
    TRADE_RETCODE_DONE, TRADE_RETCODE_PLACED = 10009, 10008

    def __init__(self, bars, sym, contract):
        super().__init__()
        self.bars, self.sym, self.contract = bars, sym, contract
        self.k = 0
        self.orders, self.positions, self.closed = [], [], []
        self.balance = 100000.0
        self.ticket = 1

    # --- API ---
    def initialize(self, **kw): return True
    def shutdown(self): pass
    def last_error(self): return (0, 'ok')
    def symbol_select(self, s, f): return True
    def terminal_info(self): return types.SimpleNamespace(trade_allowed=True)

    def account_info(self):
        eq = self.balance + sum(self._pnl(p, self.bars[self.k].open) for p in self.positions)
        return types.SimpleNamespace(login=1, server='fake', trade_mode=0, balance=self.balance, equity=eq, currency='USD', trade_allowed=True)

    def symbol_info(self, s):
        return types.SimpleNamespace(point=0.01 if self.contract == 100 else 0.00001, digits=2 if self.contract == 100 else 5,
                                     trade_tick_size=0.01 if self.contract == 100 else 0.00001,
                                     trade_tick_value=1.0, volume_min=0.01, volume_max=100, volume_step=0.01,
                                     trade_stops_level=0, filling_mode=1)

    def symbol_info_tick(self, s):
        p = self.bars[self.k].open
        return types.SimpleNamespace(bid=p, ask=p, time=self.bars[self.k].time // 1000 + OFF * 3600)

    def copy_rates_from_pos(self, s, tf, pos, n):
        lo = max(0, self.k - n)
        return [dict(time=b.time // 1000 + OFF * 3600, open=b.open, high=b.high, low=b.low, close=b.close, tick_volume=b.volume)
                for b in self.bars[lo:self.k]]

    def order_calc_profit(self, otype, s, vol, po, pc):
        return (pc - po) * (1 if otype == 0 else -1) * self.contract * vol

    def positions_get(self, symbol=None): return list(self.positions)
    def orders_get(self, symbol=None): return list(self.orders)

    def order_send(self, r):
        now = self.bars[self.k].time // 1000 + OFF * 3600
        if r['action'] == self.TRADE_ACTION_PENDING:
            self.orders.append(types.SimpleNamespace(ticket=self.ticket, symbol=r['symbol'], type=r['type'], price_open=r['price'],
                                                     sl=r['sl'], tp=r['tp'], volume_current=r['volume'], magic=r['magic'], time_setup=now))
            self.ticket += 1
        elif r['action'] == self.TRADE_ACTION_REMOVE:
            self.orders = [o for o in self.orders if o.ticket != r['order']]
        elif r['action'] == self.TRADE_ACTION_DEAL:
            p = next(p for p in self.positions if p.ticket == r['position'])
            self._close(p, r['price'], 'MKT')
        return types.SimpleNamespace(retcode=self.TRADE_RETCODE_DONE, comment='')

    # --- симуляція бару k ---
    def _pnl(self, p, price):
        return (price - p.price_open) * (1 if p.type == 0 else -1) * self.contract * p.volume

    def _close(self, p, price, why):
        self.balance += self._pnl(p, price)
        self.positions.remove(p)
        self.closed.append(dict(entry_time=p.entry_ms, dir=1 if p.type == 0 else -1, exit=why, r=self._pnl(p, price)))

    def step(self):
        b = self.bars[self.k]
        for p in list(self.positions):
            d = 1 if p.type == 0 else -1
            if (b.low <= p.sl) if d == 1 else (b.high >= p.sl):
                self._close(p, b.open if (b.open < p.sl if d == 1 else b.open > p.sl) else p.sl, 'SL')
            elif (b.high >= p.tp) if d == 1 else (b.low <= p.tp):
                self._close(p, p.tp, 'TP')
        for o in list(self.orders):
            d = 1 if o.type == 2 else -1
            if (b.low <= o.price_open) if d == 1 else (b.high >= o.price_open):
                self.orders.remove(o)
                px = b.open if (b.open < o.price_open if d == 1 else b.open > o.price_open) else o.price_open
                p = types.SimpleNamespace(ticket=o.ticket, symbol=o.symbol, type=0 if d == 1 else 1, price_open=px, sl=o.sl, tp=o.tp,
                                          volume=o.volume_current, magic=o.magic, time=b.time // 1000 + OFF * 3600, entry_ms=b.time,
                                          price_current=px)
                self.positions.append(p)
                if (b.low <= p.sl) if d == 1 else (b.high >= p.sl):
                    self._close(p, p.sl, 'SL')
        self.k += 1


def main(path, sym):
    bars = eng.load_csv(path)
    P = mt5_bot.strategy_params(0.25)
    det = eng.detect_smc(bars, swing_n=2)
    start = 3000
    # 1) хвіст vs повна історія
    mism = checked = 0
    for t in range(start, len(bars)):
        full = None
        for ev in reversed(det.structure_at.get(t, [])):
            if eng.trigger_matches('MSS', ev.type):
                s = eng.build_entry(bars, det, P, ev, t)
                if s:
                    full = (ev.dir, round(s['entry'], 6), round(s['sl'], 6))
                    break
        if full is None and t % 50:
            continue
        w = mt5_bot.signal_on_last_bar(bars[t - 2999:t + 1], P)
        tail = (w['dir'], round(w['entry'], 6), round(w['sl'], 6)) if w else None
        checked += 1
        mism += tail != full
    print(f'1) сигнали на хвості 3000 барів vs повна історія: перевірено {checked}, розбіжностей {mism}')

    # 2) бот на фейковому терміналі
    contract = 100 if sym in ('XAUUSD',) else 100000
    fake = FakeMT5(bars, sym, contract)
    cfg = mt5_bot.load_config(None)
    cfg.update(mode='demo', symbols={sym: sym}, server_utc_offset_hours=OFF, state_file='/tmp/_bot_state.json',
               daily_loss_stop_pct=99, max_drawdown_stop_pct=99, friday_cutoff_ny='23:59')
    if os.path.exists(cfg['state_file']):
        os.remove(cfg['state_file'])
    bot = mt5_bot.Bot(cfg, fake)
    bot.connect()
    fake.k = start
    while fake.k < len(bars):
        now = bars[fake.k].time
        ok, why = bot.guards(now)
        bot.manage_symbol(sym, sym, now, ok, why)
        fake.step()
    bt = eng.run_backtest(bars, det, P, eng.INSTRUMENTS[sym], eng.TF_MS['5M'], start, len(bars) - 1)
    a = {(t['entry_time'], t['dir']) for t in bt}
    b = {(t['entry_time'], t['dir']) for t in fake.closed}
    print(f'2) угоди: бектест {len(a)}, бот {len(b)}, спільних {len(a & b)}')
    for x in sorted(a - b)[:5]:
        print('   лише в бектесті', eng.fmt_ts(x[0]), x[1])
    for x in sorted(b - a)[:5]:
        print('   лише в бота', eng.fmt_ts(x[0]), x[1])
    return mism, a, b


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
