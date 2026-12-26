"""NavAI speed baseline from Cloud Run logs (read-only).

Usage (you need only `gcloud` read access to logging; no credentials file is opened):
  gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="frido-data-connector" AND jsonPayload.target:*' --freshness=30d --limit=20000 --format=json > logs.json
  gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="frido-data-connector" AND httpRequest.requestUrl:"/chat"' --freshness=30d --limit=5000 --format=json > req.json
  gcloud logging read 'resource.type="cloud_run_revision" AND resource.labels.service_name="frido-data-connector" AND textPayload:"Starting new instance"' --freshness=30d --limit=2000 --format=json > starts.json
  python scripts/log-baseline.py logs.json req.json starts.json [out.json]

Joins each POST /chat request (start time + latency from the request log) with the chat_usage line and the tool lines
(dashboard_api, bigquery, supabase, pnl, ...) written during that request. The logs hold no question text, so questions
are grouped by how much work they took (loop steps) and by topic.
"""
import json, sys
from datetime import datetime, timedelta

def ts(s):
    s = s.rstrip('Z')
    if '.' in s:
        a, b = s.split('.')
        s = a + '.' + b[:6]
    return datetime.fromisoformat(s)

logs, reqs, starts = (json.load(open(p, encoding='utf8')) for p in sys.argv[1:4])
out_path = sys.argv[4] if len(sys.argv) > 4 else None

TOOLS = {'dashboard_api', 'bigquery', 'supabase', 'repo', 'pnl', 'cn_received', 'oos_loss', 'inventory_cost', 'inventory_opportunity'}
usage = sorted([(ts(x['timestamp']), x['jsonPayload'], x['resource']['labels'].get('revision_name')) for x in logs if x['jsonPayload'].get('target') == 'chat_usage'], key=lambda r: r[0])
tools = sorted([(ts(x['timestamp']), x['jsonPayload']) for x in logs if x['jsonPayload'].get('target') in TOOLS], key=lambda r: r[0])
opus_retry = sorted([ts(x['timestamp']) for x in logs if x['jsonPayload'].get('target') == 'answer_numbers_opus_retry'])
replaced = sorted([ts(x['timestamp']) for x in logs if x['jsonPayload'].get('target') == 'answer_numbers_replaced'])
start_t = sorted([(ts(x['timestamp']), x['resource']['labels'].get('revision_name')) for x in starts])

rows = []
for x in reqs:
    h = x.get('httpRequest', {})
    if h.get('requestMethod') != 'POST':
        continue
    t0 = ts(x['timestamp']); lat = float(h.get('latency', '0s').rstrip('s')); t1 = t0 + timedelta(seconds=lat)
    rev = x['resource']['labels'].get('revision_name')
    u = [r for r in usage if t0 <= r[0] <= t1 + timedelta(seconds=2) and r[2] == rev]
    tl = [r for r in tools if t0 <= r[0] <= t1 + timedelta(seconds=1)]
    cold = any(t0 - timedelta(seconds=20) <= s <= t0 + timedelta(seconds=1) and rv == rev for s, rv in start_t)
    row = {'t': x['timestamp'], 'rev': rev, 'status': h.get('status'), 'total_s': round(lat, 2), 'cold_start_near': cold,
           'tool_calls': len(tl), 'tool_s': round(sum((r[1].get('duration') or 0) for r in tl) / 1000, 2),
           'tools': [[r[1].get('target'), (r[1].get('command') or '')[:120], r[1].get('duration'), r[1].get('resultSize')] for r in tl],
           'opus_retry': any(t0 <= s <= t1 for s in opus_retry), 'numbers_replaced': any(t0 <= s <= t1 for s in replaced)}
    if u:
        p = u[-1][1]
        calls = [c.split(':') for c in (p.get('per_request') or '').split()]
        inp = sum(int(c[1]) for c in calls); out = sum(int(c[2]) for c in calls); cr = sum(int(c[3]) for c in calls); cw = sum(int(c[4]) for c in calls)
        row.update({'steps': p.get('steps') if p.get('steps') is not None else 0, 'model_calls': len(calls), 'models': p.get('models'), 'topics': p.get('topics'), 'why': p.get('why') or p.get('why_opus'),
                    'tokens_in_uncached': inp, 'tokens_cache_read': cr, 'tokens_cache_write': cw, 'tokens_out': out,
                    'cache_hit': round(cr / (inp + cr + cw), 3) if (inp + cr + cw) else None,
                    'avg_prompt_tokens_per_call': round((inp + cr + cw) / len(calls)) if calls else 0})
        row['model_s_est'] = round(max(0, lat - row['tool_s']), 2)
    rows.append(row)

def pct(vals, p):
    v = sorted(vals)
    return round(v[min(len(v) - 1, int(p * len(v)))], 1) if v else None

def bucket(r):
    s = r.get('steps')
    if s is None: return 'no usage line (error / refused / flow)'
    if s <= 2: return 'simple (1-2 steps)'
    if s <= 4: return 'breakdown (3-4 steps)'
    return 'complex (5+ steps)'

ok = [r for r in rows if r['status'] == 200]
summary = {'requests': len(rows), 'ok': len(ok), 'status': {}, 'by_bucket': {}, 'overall': {}}
for r in rows: summary['status'][str(r['status'])] = summary['status'].get(str(r['status']), 0) + 1
summary['overall'] = {'p50': pct([r['total_s'] for r in ok], .5), 'p75': pct([r['total_s'] for r in ok], .75), 'p90': pct([r['total_s'] for r in ok], .9), 'max': pct([r['total_s'] for r in ok], .999)}
for b in sorted({bucket(r) for r in ok}):
    g = [r for r in ok if bucket(r) == b]
    m = [r for r in g if r.get('steps') is not None]
    summary['by_bucket'][b] = {
        'n': len(g), 'p50_s': pct([r['total_s'] for r in g], .5), 'p90_s': pct([r['total_s'] for r in g], .9),
        'avg_steps': round(sum(r['steps'] for r in m) / len(m), 2) if m else None,
        'avg_model_calls': round(sum(r['model_calls'] for r in m) / len(m), 2) if m else None,
        'avg_tool_s': round(sum(r['tool_s'] for r in g) / len(g), 1), 'avg_model_s_est': round(sum(r.get('model_s_est', 0) for r in g) / len(g), 1),
        'avg_prompt_tokens_per_call': round(sum(r['avg_prompt_tokens_per_call'] for r in m) / len(m)) if m else None,
        'cache_hit': round(sum(r['tokens_cache_read'] for r in m) / max(1, sum(r['tokens_in_uncached'] + r['tokens_cache_read'] + r['tokens_cache_write'] for r in m)), 3) if m else None,
        'cold_start_near': sum(r['cold_start_near'] for r in g), 'opus_retry': sum(r['opus_retry'] for r in g),
    }
tool_rows = [t for r in ok for t in r['tools']]
by_tool = {}
for name, cmd, dur, size in tool_rows:
    k = name
    if name == 'dashboard_api':
        try: k = 'dashboard_api:' + json.loads(cmd + ('"}' if not cmd.endswith('}') else '')).get('endpoint', '?')
        except Exception: k = 'dashboard_api:' + (cmd.split('"endpoint":"')[1].split('"')[0] if '"endpoint":"' in cmd else '?')
    by_tool.setdefault(k, []).append((dur or 0) / 1000)
summary['tools'] = {k: {'n': len(v), 'p50_s': pct(v, .5), 'p90_s': pct(v, .9), 'total_s': round(sum(v), 1)} for k, v in sorted(by_tool.items(), key=lambda kv: -sum(kv[1]))}
summary['cold_start_near'] = sum(r['cold_start_near'] for r in rows)
print(json.dumps(summary, indent=1))
if out_path: json.dump({'summary': summary, 'rows': rows}, open(out_path, 'w', encoding='utf8'), indent=1)
