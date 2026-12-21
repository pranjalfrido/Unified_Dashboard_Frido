# Ported from navigator_handoff/courier_allocation/discovery/load.py (16 Dec 2026). Logic unchanged;
# only paths (scripts/alloc/paths.py) and report writing were changed.
import pandas as pd,glob,os
from cfg import CACHE
from paths import BASE_CSV_GLOB
P=CACHE+'base.pkl'
def load():
    if os.path.exists(P): return pd.read_pickle(P)
    fs=sorted(glob.glob(BASE_CSV_GLOB))
    d=pd.concat([pd.read_csv(f,dtype={'awb':str,'ppin':str,'pin':str,'awb4':str,'pickup_name':str},low_memory=False) for f in fs],ignore_index=True)
    for c in ['created_ts','pickup_ts','ofd1_ts','delivery_ts']: d[c]=pd.to_datetime(d[c].str.replace(' UTC',''),errors='coerce')
    for c in ['rto_mark_date','latest_ts_date','edd','order_date']: d[c]=pd.to_datetime(d[c],errors='coerce')
    d.to_pickle(P); return d
