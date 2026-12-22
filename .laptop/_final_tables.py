# python .laptop/_final_tables.py [set=after] > tables.md : per page, 3 sizes: gutters L/R, min vertical gap, headline height, max bottom-empty, overflow (real); flags
import json,glob,os,sys,io
sys.stdout=io.TextIOWrapper(sys.stdout.buffer,encoding='utf8')
R='C:/wt-revamp-baseline/laptop'; SET=sys.argv[1] if len(sys.argv)>1 else 'after'
def gl(x): return [g.get('gap',g) if isinstance(g,dict) else g for g in x]
def vals(m):
    vg=gl(m['verticalGaps']); 
    ov=[o for o in m['overflowElements'] if not o['scrollsOnPurpose'] and not o['ellipsis'] and 'nav.dsb' not in o['sel']]
    real=[o for o in ov if o['scrollWidth']-o['clientWidth']>6 and '.pane.off' not in o['sel'] and 'xu-kl' not in o['sel'] and 'iv-kl' not in o['sel'] and 'xu-wn' not in o['sel'] and 'xc-eye' not in o['sel']]
    h=(m.get('headlineCard') or {}).get('height')
    return dict(lg=m['leftGutter'],rg=m['rightGutter'],mg=min(vg) if vg else None,head=h,emp=m['maxBottomEmpty'],real=len(real),ov=len(ov),api=m['flags'].get('apiError'))
ids=sorted({os.path.basename(p).split('__')[0] for p in glob.glob(f'{R}/{SET}/*__1366x768.json')})
bad=[]
for size in ['1366x768','1920x1080','1280x720']:
    W=int(size.split('x')[0]); gut=32 if W>=1440 else 24
    print(f'\n#### {size}\n\n| page | gutter L/R | min v-gap | headline | max bottom-empty | overflow real(all) | flags |\n|---|---|---|---|---|---|---|')
    for pid in ids:
        f=f'{R}/{SET}/{pid}__{size}.json'
        if not os.path.exists(f): print(f'| {pid} | missing |'); continue
        v=vals(json.load(open(f))); fl=[]
        if v['lg'] is None or abs(v['lg']-gut)>2 or abs(v['rg']-gut)>2: fl.append('GUTTER')
        if v['mg'] is not None and v['mg']<15.5: fl.append('GAP<16')
        if v['emp']>60: fl.append('EMPTY>60')
        if v['real']: fl.append('OVERFLOW')
        if v['head'] and v['head']>500: fl.append('HEAD>500')
        if v['api']: fl.append('API-ERR')
        if fl: bad.append((size,pid,fl))
        print(f"| {pid} | {v['lg']:g}/{v['rg']:g} | {v['mg'] if v['mg'] is None else round(v['mg'],1)} | {v['head'] if v['head'] is None else round(v['head'],1)} | {v['emp']:g} | {v['real']}({v['ov']}) | {' '.join(fl)} |")
print('\n#### FLAGGED SUMMARY')
for s,p,f in bad: print(s,p,' '.join(f), file=sys.stderr)
