# Ported from navigator_handoff/courier_allocation/discovery/engine.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
"""Comparison engine shared by B (cells), D (reverse) and F (pincodes).
Monthly count tables -> head-to-head comparisons on COMMON MONTHS only (removes season / start-date bias).
REFINEMENT RUN: speed = AWB created -> delivered; weights and gaps by payment from alloc_config.json;
trade-off = any compared metric really WORSE (beyond its real-difference gap).
"""
import numpy as np, pandas as pd
from prep import two_prop_z
from cfg import WEIGHTS, GAPS, MIN

MIN_STRONG, MIN_IND = MIN['strong'], MIN['indicative']
# metric: (numerator, denominator, direction (+1 = higher is worse), gap key, kind)
FWD_METRICS = {
    'rto':   ('rto', 'resolved', +1, 'rto', 'prop'),
    'speed': ('sp_sum', 'sp_n', +1, 'speed_days', 'mean'),          # AWB created -> delivered (ranked)
    'fasr':  ('d1', 'att', -1, 'fasr', 'prop'),
    'lost':  ('lost_damaged', 'resolved', +1, 'lost', 'prop'),
    'sdp':   ('sdp', 'picked', -1, 'sdp', 'prop'),                  # same-day pickup
}
LABEL = {'rto': 'RTO', 'speed': 'speed (AWB->delivered)', 'fasr': 'FASR', 'lost': 'lost/damaged', 'sdp': 'same-day pickup',
         'pickup': 'pickup success', 'pick2d': 'pickup <=2d', 'del5d': 'delivered <=5d of pickup'}

def monthly_counts(d, keys):
    x = d.assign(
        att=d.ofd.ge(1), d1=d.ofd.eq(1) & d.delivered & d.ofd.ge(1),
        picked=d.pickup_ts.notna(), sdp=d.pick_days.eq(0) & d.pickup_ts.notna(),
        picked_am=d.pickup_ts.notna() & d.am, sdp_am=d.pick_days.eq(0) & d.pickup_ts.notna() & d.am,
        sp_n=d.speed.notna(), sp_sum=d.speed.fillna(0), sp_sq=d.speed.fillna(0) ** 2,
        tr_n=d.transit.notna(), tr_sum=d.transit.fillna(0), tr_sq=d.transit.fillna(0) ** 2,
        lostv=d.invoice_value.where(d.lost, 0))
    return x.groupby(keys + ['month'], dropna=False).agg(
        shipments=('awb', 'size'), resolved=('resolved', 'sum'), delivered=('delivered', 'sum'),
        rto=('rto', 'sum'), lost_damaged=('lost', 'sum'), att=('att', 'sum'), d1=('d1', 'sum'),
        edd_known=('edd_known', 'sum'), edd_miss=('edd_miss', 'sum'), picked=('picked', 'sum'),
        sdp=('sdp', 'sum'), picked_am=('picked_am', 'sum'), sdp_am=('sdp_am', 'sum'),
        sp_n=('sp_n', 'sum'), sp_sum=('sp_sum', 'sum'), sp_sq=('sp_sq', 'sum'),
        tr_n=('tr_n', 'sum'), tr_sum=('tr_sum', 'sum'), tr_sq=('tr_sq', 'sum'),
        invoice_value=('invoice_value', 'sum'), lost_value=('lostv', 'sum')).reset_index()

def gap_of(m, pay, metrics=FWD_METRICS):
    k = metrics[m][3]
    if k == 'rto': return GAPS['rto_COD'] if pay == 'COD' else GAPS['rto_Prepaid']
    return GAPS[k] if isinstance(k, str) else k

def compare(a, b, pay, metrics=FWD_METRICS):
    """a, b: Series of summed counts (same months). Returns metric -> (diff, z, real); sign-normalised: positive = a worse."""
    out = {}
    for m, (k, n, sgn, gk, kind) in metrics.items():
        if a.get(n, 0) < 1 or b.get(n, 0) < 1: out[m] = (np.nan, np.nan, False); continue
        if kind == 'mean':
            sq = k.replace('_sum', '_sq')
            ma, mb = a[k] / a[n], b[k] / b[n]
            va = max(a[sq] / a[n] - ma ** 2, 1e-6); vb = max(b[sq] / b[n] - mb ** 2, 1e-6)
            diff = ma - mb; z = diff / np.sqrt(va / a[n] + vb / b[n])
        else:
            diff = a[k] / a[n] - b[k] / b[n]
            z = float(two_prop_z(a[k], a[n], b[k], b[n]))
        g = gap_of(m, pay, metrics)
        rel_ok = abs(diff) >= GAPS['rto_relative'] * (b[k] / b[n]) if m == 'rto' else True
        real = (abs(z) >= 1.96) and (abs(diff) >= g) and rel_ok
        out[m] = (diff * sgn, z * sgn, real)
    return out

def harm(cmp, pay, metrics=FWD_METRICS, weights=None):
    """Weighted harm of a vs b in 'practical-gap units', discounted by evidence (|z|/1.96 capped at 1). Negative = a better."""
    weights = weights or WEIGHTS[pay]
    h = 0.0; wsum = 0.0
    for m, w in weights.items():
        if m.startswith('_') or m not in cmp: continue
        diff, z, _ = cmp[m]
        if np.isnan(diff) or np.isnan(z): continue
        h += w * (diff / gap_of(m, pay, metrics)) * min(1.0, abs(z) / 1.96); wsum += w
    return h / wsum if wsum else np.nan

# PASS 3 (16 Dec): a trade-off is only RTO, speed (AWB->delivered), FASR or lost really worse.
# Same-day pickup is NOT a trade-off metric: its delay is already inside AWB->delivered speed.
TRADEOFF_METRICS = ('rto', 'speed', 'fasr', 'lost')

def tradeoffs(cmp, pay, metrics=FWD_METRICS, only=None):
    """Metrics that get really worse (beyond the gap, z >= 1.96). Forward: only TRADEOFF_METRICS count."""
    only = TRADEOFF_METRICS if (only is None and metrics is FWD_METRICS) else only
    out = []
    for m, (diff, z, real) in cmp.items():
        if only is not None and m not in only: continue
        if real and diff > 0:
            unit = ' d' if metrics[m][4] == 'mean' else ' pt'
            out.append(f"{LABEL.get(m, m)} worse by {diff * (1 if unit == ' d' else 100):.1f}{unit}")
    return out

def gains(cmp, metrics=FWD_METRICS):
    out = []
    for m, (diff, z, real) in cmp.items():
        if real and diff < 0:
            unit = ' d' if metrics[m][4] == 'mean' else ' pt'
            out.append(f"{LABEL.get(m, m)} better by {abs(diff) * (1 if unit == ' d' else 100):.1f}{unit}")
    return out

def common(mc, acct_a, acct_b, months=None):
    A = mc[mc.account_code == acct_a].set_index('month'); B = mc[mc.account_code == acct_b].set_index('month')
    cm = sorted(set(A.index[A.resolved > 0]) & set(B.index[B.resolved > 0]))
    if months is not None: cm = [m for m in cm if m in months]
    num = [c for c in mc.columns if c not in ('account_code', 'month') and mc[c].dtype != object]
    return A.loc[cm, num].sum(), B.loc[cm, num].sum(), cm

def pickup_worse(cmp):
    """Text when same-day pickup is really worse (reported as a pickup alert, not a trade-off)."""
    diff, z, real = cmp.get('sdp', (np.nan, np.nan, False))
    return f"same-day pickup worse by {diff * 100:.1f} pt" if real and diff > 0 else ''
