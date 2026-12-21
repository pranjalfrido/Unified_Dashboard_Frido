# Reads theme_scan_<main|extra>_<tag>.json: off-palette colours (A4) and font family / size outliers (A5).
import json, sys, glob, colorsys, collections
tag = sys.argv[1]
ALLOW = {c.lower() for c in ['#1f5a3d','#2f7a55','#5e9a78','#8fb8a0','#c4dccd','#6b7c86','#95a3ab','#3f4d55',
  '#b5483b','#c9826f','#d9a25a','#b8862b','#9a6a12','#b7791f','#e24b4a','#c0392b','#d0675b','#d99a1c','#d9a441','#e29b91','#e9a59b','#f1c9c4','#8f2f24','#1f8a4c','#2f9d63']}  # palette + slate shades + semantic red / amber
def neutral(h):
    r,g,b=[int(h[i:i+2],16) for i in (1,3,5)]
    return max(r,g,b)-min(r,g,b) <= 22
def greenish(h):
    r,g,b=[int(h[i:i+2],16)/255 for i in (1,3,5)]
    hh,s,v=colorsys.rgb_to_hsv(r,g,b); return 0.30<=hh<=0.48
mode = sys.argv[2] if len(sys.argv)>2 else 'all'
data = {}
for f in glob.glob(f'C:/wt-revamp-baseline/laptop/theme_scan_*_{tag}.json'): data.update(json.load(open(f,encoding='utf8')))
print('pages', len(data))
off = collections.defaultdict(list)
for pg, d in sorted(data.items()):
    for c, v in d['col'].items():
        if c in ALLOW: continue
        if neutral(c): kind='neutral'
        elif greenish(c): kind='green-off-palette'
        else: kind='OTHER'
        off[(kind,c)].append((pg, v['n'], v['where'][0]))
for (kind,c),lst in sorted(off.items()):
    if kind=='neutral' and mode!='all' : continue
    print(kind, c, len(lst),'pages; e.g.', ', '.join(f'{p}:{w}' for p,n,w in lst[:4]))
print('--- fonts')
fam = collections.Counter(); sz = collections.Counter(); where = collections.defaultdict(list)
for pg, d in data.items():
    for k, v in d['fonts'].items():
        f, s = k.split('|'); fam[f]+=v['n']; sz[s]+=v['n']; where[(f,s)].append((pg,v['n'],v['ex'][0]))
print('families', dict(fam)); print('sizes', sorted(((float(k[:-2]),v) for k,v in sz.items())))
if len(sys.argv)>3:
    for (f,s),lst in sorted(where.items()):
        if (f != sys.argv[3]) : print('FAMILY', f, s, [(p,n,e) for p,n,e in lst[:3]])
