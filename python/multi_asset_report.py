#!/usr/bin/env python3
"""
Зведений бектест «MSS → OB · Any session · 2R» на кількох активах (ризик 0.25 %).
Запуск: python python/multi_asset_report.py <dir з CSV виду SYMBOL_TF.csv> [--months 12] [--risk 0.25]
Якщо поруч лежить ts_SYMBOL_TF.json (scripts/export-strategy-trades.ts) — звіряє угоди з рушієм додатка.
Пише results.md і results.json у ту саму теку.
"""
import argparse
import glob
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mss_ob_backtest as m  # noqa: E402


def run_one(path, symbol, risk, months):
    bars = m.load_csv(path)
    diffs = sorted(bars[i].time - bars[i - 1].time for i in range(1, min(len(bars), 500)))
    step = min(m.TF_MS.values(), key=lambda v: abs(m.math.log(diffs[len(diffs) // 2] / v)))
    last = len(bars) - 1
    start = 0
    frm = bars[last].time - months * 30.4375 * m.DAY
    while start < last and bars[start].time < frm:
        start += 1
    split = start + int((len(bars) - start) * 0.7)
    det = m.detect_smc(bars, swing_n=2)
    P = m.default_params(step, risk)
    profile = m.INSTRUMENTS[symbol]
    trades = m.run_backtest(bars, det, P, profile, step, start, last, split)
    met = m.compute_metrics(trades, risk)
    days = {}
    for t in trades:
        k = m.prague_day(t['exit_time'])
        days[k] = days.get(k, 0.0) + risk * t['r']
    # фіксований ризик від початкового капіталу (як на пропі): просадка в % від стартового балансу
    bal = peak = dd = 0.0
    for t in sorted(trades, key=lambda x: (x['exit_time'], x['id'])):
        bal += risk * t['r']
        peak = max(peak, bal)
        dd = max(dd, peak - bal)
    row = dict(
        symbol=symbol, period_from=m.fmt_ts(bars[start].time)[:10], period_to=m.fmt_ts(bars[last].time)[:10],
        bars=last - start + 1, trades=met['trades'], win_rate=met['win_rate'], avg_r=met['expectancy_r'],
        total_r=sum(t['r'] for t in trades), pf=met['profit_factor'], net_pct=bal, max_dd_pct=dd,
        worst_day_pct=min(days.values(), default=0.0), max_loss_streak=met['max_loss_streak'],
        oos_trades=sum(1 for t in trades if t['sample'] == 'OOS'),
        oos_avg_r=(sum(t['r'] for t in trades if t['sample'] == 'OOS') / max(1, sum(1 for t in trades if t['sample'] == 'OOS'))),
    )
    ref = os.path.join(os.path.dirname(path), 'ts_' + os.path.basename(path).replace('.csv', '.json'))
    if os.path.exists(ref):
        with open(ref, encoding='utf-8') as f:
            rt = json.load(f)['trades']
        a = {(t['entry_time'], t['exit_time'], t['dir']): t['r'] for t in trades}
        b = {(t['entryTime'], t['exitTime'], t['dir']): t['r'] for t in rt}
        common = set(a) & set(b)
        row['parity'] = dict(py=len(a), app=len(b), common=len(common), max_dr=max((abs(a[k] - b[k]) for k in common), default=0.0))
    return row


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('dir')
    ap.add_argument('--months', type=float, default=12)
    ap.add_argument('--risk', type=float, default=0.25)
    a = ap.parse_args()
    rows = []
    for path in sorted(glob.glob(os.path.join(a.dir, '*.csv'))):
        parts = os.path.basename(path)[:-4].split('_')
        if len(parts) != 2:
            continue
        sym, tf = parts
        if sym not in m.INSTRUMENTS:
            continue
        try:
            r = run_one(path, sym, a.risk, a.months)
            r['tf'] = tf
            rows.append(r)
        except SystemExit as e:
            print(sym, tf, 'пропущено:', e)
    hdr = '| Актив | ТФ | Період | Угод | WR | Сер. R | Сума R | PF | Net % | Max DD % | Найгірший день % | OOS угод / сер. R | Звірка з додатком |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|'
    lines = [hdr]
    for r in rows:
        p = r.get('parity')
        par = '—' if not p else ('1:1' if p['py'] == p['app'] == p['common'] and p['max_dr'] < 1e-9 else f"{p['common']}/{p['app']} спільних, ΔR {p['max_dr']:.1e}")
        pf = '∞' if r['pf'] == float('inf') else f"{r['pf']:.2f}"
        lines.append(f"| {r['symbol']} | {r['tf']} | {r['period_from']} … {r['period_to']} | {r['trades']} | {r['win_rate'] * 100:.0f} % | {r['avg_r']:+.2f} | {r['total_r']:+.1f} | {pf} | "
                     f"{r['net_pct']:+.2f} | {r['max_dd_pct']:.2f} | {r['worst_day_pct']:+.2f} | {r['oos_trades']} / {r['oos_avg_r']:+.2f} | {par} |")
    md = f"# MSS → OB · Any session · 2R — ризик {a.risk} % на угоду, вікно {a.months:g} міс.\n\nNet % і Max DD % — від початкового капіталу (фіксований ризик, як на пропі).\n\n" + '\n'.join(lines) + '\n'
    with open(os.path.join(a.dir, 'results.md'), 'w', encoding='utf-8') as f:
        f.write(md)
    with open(os.path.join(a.dir, 'results.json'), 'w', encoding='utf-8') as f:
        json.dump(rows, f, ensure_ascii=False, indent=1, default=str)
    print(md)


if __name__ == '__main__':
    main()
