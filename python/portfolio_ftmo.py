#!/usr/bin/env python3
"""
Портфель «MSS → OB · Any session · 2R» на кількох активах одночасно (ризик 0.25 % на кожну угоду)
і перевірка правил FTMO на об'єднаному потоці угод.
Запуск: python python/portfolio_ftmo.py <dir з SYMBOL_TF.csv[.gz]> [--symbols EURUSD,GBPUSD,...] [--risk 0.25]
"""
import argparse
import glob
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mss_ob_backtest as m  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('dir')
    ap.add_argument('--symbols', default='')
    ap.add_argument('--risk', type=float, default=0.25)
    ap.add_argument('--months', type=float, default=12)
    ap.add_argument('--mc', type=int, default=5000)
    ap.add_argument('--horizon', type=int, default=252)
    a = ap.parse_args()
    want = {s.strip().upper() for s in a.symbols.split(',') if s.strip()}
    all_trades, ref = [], None
    for path in sorted(glob.glob(os.path.join(a.dir, '*.csv')) + glob.glob(os.path.join(a.dir, '*.csv.gz'))):
        base = os.path.basename(path).split('.')[0]
        parts = base.split('_')
        if len(parts) != 2 or parts[0] not in m.INSTRUMENTS or (want and parts[0] not in want):
            continue
        bars = m.load_csv(path)
        diffs = sorted(bars[i].time - bars[i - 1].time for i in range(1, min(len(bars), 500)))
        step = min(m.TF_MS.values(), key=lambda v: abs(m.math.log(diffs[len(diffs) // 2] / v)))
        last, start = len(bars) - 1, 0
        frm = bars[last].time - a.months * 30.4375 * m.DAY
        while start < last and bars[start].time < frm:
            start += 1
        det = m.detect_smc(bars, swing_n=2)
        tr = m.run_backtest(bars, det, m.default_params(step, a.risk), m.INSTRUMENTS[parts[0]], step, start, last)
        for t in tr:
            t['symbol'] = parts[0]
            t['id'] = len(all_trades) + 1
            all_trades.append(t)
        print(f"{parts[0]:7s} {m.fmt_ts(bars[start].time)} … {m.fmt_ts(bars[last].time)}  угод {len(tr):3d}  сума R {sum(t['r'] for t in tr):+6.1f}")
        # спільні дні — за активом з найдовшою історією у вікні (FX торгується 24/5)
        if ref is None or bars[start].time < ref[0][ref[1]].time:
            ref = (bars, start)
    if not all_trades:
        raise SystemExit('Немає угод')
    met = m.compute_metrics(all_trades, a.risk)
    print(f"\nПортфель: {met['trades']} угод · WR {met['win_rate'] * 100:.1f} % · E {met['expectancy_r']:+.3f}R · "
          f"сума {sum(t['r'] for t in all_trades):+.1f}R · PF {met['profit_factor']:.2f} · макс. серія збитків {met['max_loss_streak']}")
    m.ftmo_report(all_trades, ref[0], ref[1], a.risk, a.mc, a.horizon, 42)


if __name__ == '__main__':
    main()
