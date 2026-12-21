# Ported from navigator_handoff/courier_allocation/discovery/pass4/p4_common.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
"""PASS 4 shared pieces: warehouse by pickup pincode, ClickPost account names, current rules seen on the screenshots,
weight caps. Read-only, local cache only."""
import os, sys, json
import numpy as np, pandas as pd
from paths import WORK as DISC, CFG_DIR, SLIM  # DISC = the run's work dir (was discovery/)
from cfg import CACHE, disp, cls, dc, CFG  # noqa: E402

from paths import OUT  # noqa: E402

# ---------------------------------------------------------------- warehouses by pickup pincode (Suraj, 16 Dec)
PICKUP = pd.read_csv(os.path.join(CFG_DIR, 'warehouse_pickup_pincodes.csv'), dtype={'pickup_pincode': str})
ACTIVE_PINS = dict(zip(PICKUP.pickup_pincode, PICKUP.facility))
ACTIVE_PINS['412105'] = 'Pune'   # Suraj default, pass 4b (16 Dec): 412105 added to Pune pickup pincodes (input file left as given)
# pincodes seen in ClickPost that are NOT on the active list (history; kept for mapping old AWBs, never put in new rules)
HIST_PINS = {'122001': 'Delhi', '600052': 'Chennai', '500078': 'Hyderabad', '411045': 'Pune', '562123': 'Bengaluru'}
WH_PINS = {f: sorted(p for p, ff in ACTIVE_PINS.items() if ff == f) for f in sorted(set(ACTIVE_PINS.values()))}
WH_CODE = {'Pune': 'PNQ', 'Mumbai': 'MUM', 'Delhi': 'GGN', 'Bengaluru': 'BLR', 'Kolkata': 'KOL', 'Hyderabad': 'HYD', 'Chennai': 'CHN'}


def wh_by_pin(ppin, facility_by_city=None):
    """Warehouse from the pickup pincode. Bengaluru / Hyderabad / Chennai city pincodes that are not warehouses are the
    Delhivery_HLD store pickups (rule #8) -> 'Store (hyperlocal)'."""
    p = str(ppin)
    if p in ACTIVE_PINS: return ACTIVE_PINS[p]
    if p in HIST_PINS: return HIST_PINS[p]
    if p[:2] in ('56', '50', '60') and p.isdigit(): return 'Store (hyperlocal)'
    return facility_by_city if facility_by_city else 'Other'


# ---------------------------------------------------------------- ClickPost account names ("Courier - account")
from cfg import ACCOUNTS  # noqa: E402
CP_COURIER = {k: v['courier'] for k, v in ACCOUNTS.items() if v.get('courier')}  # courier label ClickPost shows before the account name (api/data/alloc/account_map.json)


def cp_name(acct):
    if not isinstance(acct, str) or not acct: return ''
    return f"{CP_COURIER.get(acct, acct)} - {acct}"


def cp_label(acct):
    """ClickPost name + our display name + class, e.g. 'Shadowfax - test (Shadowfax (forward), express)'."""
    if not isinstance(acct, str) or not acct: return ''
    return f"{cp_name(acct)} [{dc(acct)}]"


# ---------------------------------------------------------------- weight caps (ClickPost: weight <= grams)
CAP_OF_BAND = {'0-0.5kg': 2000, '0.5-1kg': 2000, '1-2kg': 2000, '2-5kg': 5000, '5-10kg': 10000, '10kg+': 30000}
CAPS = [2000, 5000, 10000, 30000]
CAP_LABEL = {2000: '2kg', 5000: '5kg', 10000: '10kg', 30000: '30kg'}

# ---------------------------------------------------------------- current rules seen on the two screenshots (16 Dec 2026)
CURRENT_RULES = json.load(open(os.path.join(CFG_DIR, 'clickpost_rules.json'), encoding='utf8'))
