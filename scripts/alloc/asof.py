"""One as-of date for the whole courier-allocation job (round 2, 16 Dec 2026).

Every window the analysis and the page use is derived from ALLOC_AS_OF (set by run_alloc.py --as-of YYYY-MM-DD,
normally the date of the ClickPost extract). With 2026-12-16 every value below equals the literal the discovery
scripts used, so the outputs are unchanged.

  12 months   = the last 12 full months before the as-of month    (2025-12-01 .. 2026-11-30)
  halves      = first 6 / last 6 of those months                   (Dec-May | Jun-Nov)
  recent      = the last 3 full months                             (2026-09, 2026-10, 2026-11 = "Sep-Nov")
  last month  = the last full month                                (2026-11)
  active      = shipped in the 30 days before the as-of date       (since 2026-11-16)
"""
import os
import pandas as pd

_a = os.environ.get('ALLOC_AS_OF')
if not _a:
    raise SystemExit('ALLOC_AS_OF is not set: run the job through run_alloc.py --as-of YYYY-MM-DD')
AS_OF = pd.Timestamp(_a).normalize()
AS_OF_STR = AS_OF.strftime('%Y-%m-%d')
_cur = AS_OF.to_period('M')
_last = _cur - 1
CUR_M = str(_cur)                                   # '2026-12' (partial month)
LAST_M = str(_last)                                 # '2026-11'
PREV_M = str(_last - 1)                             # '2026-10'
REC = [str(_last - 2), str(_last - 1), str(_last)]  # ['2026-09', '2026-10', '2026-11']
WIN_START = (_last - 11).start_time                 # 2025-12-01
WIN_END = pd.Timestamp(_last.end_time.date()) + pd.Timedelta(hours=23, minutes=59, seconds=59)   # 2026-11-30 23:59:59
WIN_END_EXCL = (_last + 1).start_time               # 2026-12-01
H1_END = pd.Timestamp((_last - 6).end_time.date()) + pd.Timedelta(hours=23, minutes=59, seconds=59)  # 2026-05-31 23:59:59
REC_START = (_last - 2).start_time                  # 2026-09-01
ACTIVE_SINCE = (AS_OF - pd.Timedelta(days=30)).strftime('%Y-%m-%d')   # '2026-11-16'
REC_LABEL = f"{(_last - 2).strftime('%b')}-{_last.strftime('%b')} {_last.year}"                # 'Sep-Nov 2026'
