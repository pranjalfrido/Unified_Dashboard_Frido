"""Where the courier-allocation job reads and writes. Set by run_alloc.py through environment variables, so the
ported discovery scripts keep their logic and only their paths change.

ALLOC_CACHE  folder with base.pkl (or base_*.csv) and the ledger cube json        (C:/alloc_cache locally)
ALLOC_WORK   scratch folder for intermediate CSV / pickles (was discovery/)        (default <repo>/.alloc_work)
ALLOC_CFG    config folder (alloc_config.json, rate_cards.json, ...)               (default <repo>/api/data/alloc)
ALLOC_LEDGER ledger cube json (public/logistics-cost-data.json in the nightly job) (default: first logistics-cost-data*.json in the cache)
"""
import glob, os

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
CACHE = os.environ.get('ALLOC_CACHE', os.path.join(REPO, '.alloc_cache')).replace('\\', '/').rstrip('/') + '/'
WORK = os.environ.get('ALLOC_WORK', os.path.join(REPO, '.alloc_work'))
CFG_DIR = os.environ.get('ALLOC_CFG', os.path.join(REPO, 'api', 'data', 'alloc'))
OUT = os.path.join(WORK, 'out_analysis') + os.sep
ENRICHED = os.environ.get('ALLOC_ENRICHED', os.path.join(WORK, 'enriched.pkl'))
SLIM = os.environ.get('ALLOC_SLIM', os.path.join(WORK, 'slim_p4.pkl'))
BASE_CSV_GLOB = CACHE + 'base_20*.csv'


def _ledger():
    if os.environ.get('ALLOC_LEDGER'): return os.environ['ALLOC_LEDGER']
    hits = sorted(glob.glob(CACHE + 'logistics-cost-data*.json'))
    return hits[0] if hits else os.path.join(REPO, 'public', 'logistics-cost-data.json')


LEDGER = _ledger()
