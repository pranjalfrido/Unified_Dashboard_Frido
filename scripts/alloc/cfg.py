# Ported from navigator_handoff/courier_allocation/discovery/cfg.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
"""Loads alloc_config.json (editable settings) for every script."""
import json, os
from paths import CFG_DIR, CACHE
CFG = json.load(open(os.path.join(CFG_DIR, 'alloc_config.json'), encoding='utf8'))
WEIGHTS = CFG['weights']
GAPS = CFG['real_difference_gaps']
MIN = CFG['min_resolved']
CLASS = {k: v for k, v in CFG['service_class'].items() if not k.startswith('_')}
GROUP = CFG['comparison_group']
ACCOUNTS = json.load(open(os.path.join(CFG_DIR, 'account_map.json'), encoding='utf8'))['accounts']  # the one name file
DISPLAY = {k: v['display'] for k, v in ACCOUNTS.items() if v.get('display')}
PICKUP_ALERT = CFG['pickup_alert_below']
from asof import ACTIVE_SINCE  # noqa: E402,F401  (derived from the one as-of date)

def disp(a):
    return DISPLAY.get(a, a) if isinstance(a, str) else a

def cls(a):
    return CLASS.get(a, 'reverse') if isinstance(a, str) else None

def dc(a):
    """Display name with the class shown once: 'Bluedart B2C (surface)', 'Delhivery NDD (express)'."""
    n, c = disp(a), cls(a)
    return n if (c and f'({c}' in n.lower()) else f'{n} ({c})'

# Navigator fill-rate rule (api/sales-allocation.js): state -> nearest_wh from
# inventory_sales_allocation.state_region_nearest_wh; PNQ and MUM are one West cluster.
WH_CODE = {'BLR': 'Bengaluru', 'CHN': 'Chennai', 'GGN': 'Delhi', 'HYD': 'Hyderabad', 'KOL': 'Kolkata', 'MUM': 'West', 'PNQ': 'West'}
FAC_CLUSTER = {'Pune': 'West', 'Mumbai': 'West'}
