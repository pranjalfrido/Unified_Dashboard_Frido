# python .laptop/report_tables.py > tables.md : per-size tables before -> after for the standard pages, and after-only tables for sweep pages
import json,glob,os,sys,io
sys.stdout=io.TextIOWrapper(sys.stdout.buffer,encoding='utf8')
R='C:/wt-revamp-baseline/laptop'
def load(d,pid,size):
    f=f'{R}/{d}/{pid}__{size}.json'
    return json.load(open(f)) if os.path.exists(f) else None
def vals(m,size):
    if not m: return None
    gaps=[g.get('gap',g) if isinstance(g,dict) else g for g in m['verticalGaps']+m['horizontalGaps']]
    odd=sorted({round(g) for g in gaps if not (15.5<=g<=16.5) and not (28<=g<=32) and not (38<=g<=64) and g<100})
    ov=[o for o in m['overflowElements'] if not o['scrollsOnPurpose'] and not o['ellipsis'] and 'nav.dsb' not in o['sel']]
    real=[o for o in ov if o['scrollWidth']-o['clientWidth']>6 and '.pane.off' not in o['sel'] and 'xu-kl' not in o['sel'] and 'iv-kl' not in o['sel'] and 'xu-wn' not in o['sel'] and 'xc-eye' not in o['sel']]
    h=(m.get('headlineCard') or {}).get('height')
    return dict(lg=m['leftGutter'],rg=m['rightGutter'],mg=min(gaps) if gaps else None,odd=odd,head=h,emp=m['maxBottomEmpty'],ov=len(ov),real=len(real))
def f(v,size):
    gut=32 if int(size.split('x')[0])>=1440 else 24
    flag=[]
    if v['lg'] is None or abs(v['lg']-gut)>2 or abs(v['rg']-gut)>2: flag.append('G')
    if v['odd']: flag.append('gap')
    if size=='1366x768' and v['head'] and v['head']>560: flag.append('H')
    if v['emp']>60: flag.append('E')
    if v['real']: flag.append('O')
    return f"{v['lg']:g}/{v['rg']:g} · {v['mg'] if v['mg'] is not None else '-'} · {v['head'] if v['head'] else '-'} · {v['emp']:g} · {v['ov']}({v['real']})"+(' **!'+''.join(flag)+'**' if flag else '')
mode=sys.argv[1] if len(sys.argv)>1 else 'std'
for size in ['1366x768','1280x720','1920x1080']:
    print(f'\n#### {size}' + (' (sweep pages, after only)' if mode=='sweep' else ' (before -> after)'))
    print('Cell = gutter L/R · min gap · headline height · max bottom-empty · overflow count (real clipped in brackets). `!G` gutter, `!gap` gap other than 16 (heading gaps 30 and 40-64 allowed; gaps over 100 are the "next card below" artefact next to a tall neighbour column), `!H` headline over 560 at 1366, `!E` bottom-empty over 60, `!O` real overflow.\n')
    print('| page | before | after |\n|---|---|---|' if mode=='std' else '| page | after |\n|---|---|')
    ids=sorted({os.path.basename(p).split('__')[0] for p in glob.glob(f'{R}/{"before" if mode=="std" else "sweep"}/*__{size}.json')})
    for pid in ids:
        if mode=='std':
            b=vals(load('before',pid,size),size); a=vals(load('after',pid,size),size)
            print(f"| {pid} | {f(b,size) if b else 'n/a'} | {f(a,size) if a else 'n/a'} |")
        else:
            a=vals(load('sweep',pid,size),size); print(f"| {pid} | {f(a,size) if a else 'n/a'} |")
