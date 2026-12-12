#!/usr/bin/env python3
"""
Повноцінний бектест «MSS → OB · Any session · 2R» (5M) на довгій історії кількох активів.
Вхід: тека з SYMBOL_5M.csv[.gz] (наприклад, з Dukascopy). Вихід: Markdown у stdout.
  * якість даних: пропуски, вихідні, нульові бари, час відкриття тижня (перевірка часового поясу/DST);
  * по активах і роках: угоди, WR, сер. R, сума R, Max DD і найгірший день при ризику 0.25 %;
  * In-Sample (перші 2/3 часу) vs Out-of-Sample (останні 1/3); відбір активів ЛИШЕ за IS і перевірка на OOS;
  * Monte Carlo FTMO (бутстреп днів) для всіх активів, для відібраних за IS (на OOS-днях) і для XAUUSD.
Параметри стратегії фіксовані (defaultParams додатка), на цих даних нічого не оптимізується.
Запуск: python python/full_backtest_report.py <dir> [--risk 0.25] [--mc 3000]
"""
import argparse
import contextlib
import glob
import io
import os
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mss_ob_backtest as m  # noqa: E402

WARMUP_MS = 14 * m.DAY


def year_of(ts):
    return datetime.fromtimestamp(ts / 1000, tz=timezone.utc).year


def stats(trades, risk):
    n = len(trades)
    if not n:
        return dict(n=0, wr=0.0, avg=0.0, sum=0.0, dd=0.0, worst=0.0)
    bal = peak = dd = 0.0
    days = defaultdict(float)
    for t in sorted(trades, key=lambda x: x['exit_time']):
        bal += risk * t['r']
        peak = max(peak, bal)
        dd = max(dd, peak - bal)
        days[m.prague_day(t['exit_time'])] += risk * t['r']
    s = sum(t['r'] for t in trades)
    return dict(n=n, wr=sum(1 for t in trades if t['r'] > 0) / n, avg=s / n, sum=s, dd=dd, worst=min(days.values()))


def row(label, s, extra=''):
    return (f"| {label} | {s['n']} | {s['wr'] * 100:.0f} % | {s['avg']:+.2f} | {s['sum']:+.1f} | {s['dd']:.2f} % | {s['worst']:+.2f} % |{extra}")


def quality(sym, bars):
    step = 5 * m.MIN
    gaps = Counter()
    big = []
    weekend = zero = 0
    week_open = Counter()
    for i, b in enumerate(bars):
        wd = datetime.fromtimestamp(b.time / 1000, tz=timezone.utc).weekday()
        if wd == 5:
            weekend += 1
        if b.high == b.low:
            zero += 1
        if i:
            d = b.time - bars[i - 1].time
            if d > step:
                if d >= 36 * m.HOUR:  # вихідні: де відкрився тиждень за NY
                    h = m.ny_minutes(b.time)
                    week_open[f'{h // 60:02d}:{h % 60:02d}'] += 1
                elif d > 30 * m.MIN:
                    gaps['>30 хв'] += 1
                    big.append((d, bars[i - 1].time))
                else:
                    gaps['5–30 хв'] += 1
    big.sort(reverse=True)
    wo = ', '.join(f'{k} NY ×{v}' for k, v in week_open.most_common(3))
    top = '; '.join(f"{m.fmt_ts(t)} ({d / m.HOUR:.0f} год)" for d, t in big[:3])
    return (f"| {sym} | {m.fmt_ts(bars[0].time)[:10]} … {m.fmt_ts(bars[-1].time)[:10]} | {len(bars):,} | {gaps['5–30 хв']:,} | "
            f"{gaps['>30 хв']:,} | {weekend:,} | {zero / len(bars) * 100:.1f} % | {wo} | {top} |")


def mc_block(title, trades, day_bars, start_idx, risk, mc, day_filter=None):
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        if day_filter is None:
            m.ftmo_report(trades, day_bars, start_idx, risk, mc, 252, 42)
        else:
            # лише дні OOS
            k = start_idx
            while k < len(day_bars) and day_bars[k].time < day_filter:
                k += 1
            m.ftmo_report(trades, day_bars, k, risk, mc, 252, 42)
    return f"\n**{title}**\n\n```\n{buf.getvalue().strip()}\n```\n"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('dir')
    ap.add_argument('--risk', type=float, default=0.25)
    ap.add_argument('--mc', type=int, default=3000)
    a = ap.parse_args()
    files = sorted(glob.glob(os.path.join(a.dir, '*_5M.csv')) + glob.glob(os.path.join(a.dir, '*_5M.csv.gz')))
    P = m.default_params(5 * m.MIN, a.risk)
    res = {}
    qrows = []
    day_ref = None
    for path in files:
        sym = os.path.basename(path).split('_')[0]
        if sym not in m.INSTRUMENTS:
            continue
        bars = m.load_csv(path)
        qrows.append(quality(sym, bars))
        start = 0
        while start < len(bars) - 1 and bars[start].time < bars[0].time + WARMUP_MS:
            start += 1
        split_t = bars[start].time + (bars[-1].time - bars[start].time) * 2 / 3
        split = next(i for i in range(start, len(bars)) if bars[i].time >= split_t)
        det = m.detect_smc(bars, swing_n=2)
        trades = m.run_backtest(bars, det, P, m.INSTRUMENTS[sym], 5 * m.MIN, start, len(bars) - 1, split)
        for t in trades:
            t['symbol'] = sym
        res[sym] = dict(trades=trades, start=bars[start].time, end=bars[-1].time, split=bars[split].time)
        if sym == 'EURUSD' or day_ref is None:
            day_ref = (bars, start, bars[split].time)
        print(f'{sym}: {len(bars)} барів, {len(trades)} угод', file=sys.stderr)
        del det

    out = []
    out.append(f"# MSS → OB · Any session · 2R — повний бектест 5M, ризик {a.risk} % на угоду\n")
    out.append("Параметри фіксовані (як у додатку за замовчуванням), нічого не підбиралось на цих даних. "
               "Витрати — профілі інструментів додатка (спред + комісія + проковзування + свопи). "
               "Max DD і найгірший день — у % від початкового капіталу при фіксованому ризику.\n")
    out.append("## Якість даних\n")
    out.append("| Актив | Період | Барів | Пропуски 5–30 хв | Пропуски >30 хв (будні) | Барів у суботу | Бари high=low | Відкриття тижня | Найбільші пропуски |\n|---|---|---|---|---|---|---|---|---|")
    out += qrows
    out.append("\n## Підсумок по активах: In-Sample (перші 2/3) vs Out-of-Sample (останні 1/3)\n")
    out.append("| Актив | Угод | WR | Сер. R | Сума R | Max DD | Найгірший день | IS: угод / сер. R | OOS: угод / сер. R |\n|---|---|---|---|---|---|---|---|---|")
    all_tr = []
    for sym, r in res.items():
        tr = r['trades']
        all_tr += tr
        si = stats([t for t in tr if t['sample'] == 'IS'], a.risk)
        so = stats([t for t in tr if t['sample'] == 'OOS'], a.risk)
        out.append(row(sym, stats(tr, a.risk), f" {si['n']} / {si['avg']:+.2f} | {so['n']} / {so['avg']:+.2f} |"))
    out.append(row('**Усі разом**', stats(all_tr, a.risk), f" {stats([t for t in all_tr if t['sample'] == 'IS'], a.risk)['avg']:+.2f} | {stats([t for t in all_tr if t['sample'] == 'OOS'], a.risk)['avg']:+.2f} |"))

    out.append("\n## По роках\n")
    out.append("| Актив | Рік | Угод | WR | Сер. R | Сума R | Max DD | Найгірший день |\n|---|---|---|---|---|---|---|---|")
    for sym, r in list(res.items()) + [('Усі', dict(trades=all_tr))]:
        by = defaultdict(list)
        for t in r['trades']:
            by[year_of(t['exit_time'])].append(t)
        for y in sorted(by):
            s = stats(by[y], a.risk)
            out.append(f"| {sym} | {y} | {s['n']} | {s['wr'] * 100:.0f} % | {s['avg']:+.2f} | {s['sum']:+.1f} | {s['dd']:.2f} % | {s['worst']:+.2f} % |")

    # Відбір без підгонки: беремо активи, прибуткові на IS, і дивимось їх лише на OOS
    sel = [s for s, r in res.items() if stats([t for t in r['trades'] if t['sample'] == 'IS'], a.risk)['avg'] > 0]
    oos_sel = [t for s in sel for t in res[s]['trades'] if t['sample'] == 'OOS']
    out.append("\n## Чесна перевірка відбору активів\n")
    out.append(f"Відібрано за IS (сер. R > 0): **{', '.join(sel) or 'жодного'}**. Ті самі активи на OOS: "
               + (row('OOS відібраних', stats(oos_sel, a.risk)).replace('|', '·').strip('· ') if oos_sel else 'немає угод') + "\n")

    out.append("\n## Monte Carlo FTMO (бутстреп торгових днів, горизонт 252 дні)\n")
    bars_ref, start_ref, split_ref = day_ref
    out.append(mc_block('Усі 9 активів, уся історія', all_tr, bars_ref, start_ref, a.risk, a.mc))
    if oos_sel:
        out.append(mc_block(f"Відібрані за IS ({', '.join(sel)}), лише OOS-період", oos_sel, bars_ref, start_ref, a.risk, a.mc, split_ref))
    if 'XAUUSD' in res:
        out.append(mc_block('XAUUSD, уся історія', res['XAUUSD']['trades'], bars_ref, start_ref, a.risk, a.mc))
        out.append(mc_block('XAUUSD, лише OOS-період', [t for t in res['XAUUSD']['trades'] if t['sample'] == 'OOS'], bars_ref, start_ref, a.risk, a.mc, split_ref))
    print('\n'.join(out))


if __name__ == '__main__':
    main()
