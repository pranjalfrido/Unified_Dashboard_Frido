# usage: python .laptop/sweep_report.py <dir> <size> [--md]   -> one row per page + list of out-of-limit items
import json,glob,sys,os,re
d,size=sys.argv[1],sys.argv[2]
gut=32 if int(size.split('x')[0])>=1440 else 24
rows=[];issues=[]
for f in sorted(glob.glob(f'{d}/*__{size}.json')):
    if f.endswith('.bars.json'): continue
    m=json.load(open(f)); pid=os.path.basename(f).split('__')[0]
    lg,rg=m['leftGutter'],m['rightGutter']
    gaps=[g.get('gap',g) if isinstance(g,dict) else g for g in m['verticalGaps']]+[g.get('gap',g) if isinstance(g,dict) else g for g in m['horizontalGaps']]
    odd=sorted({round(g) for g in gaps if not (15.5<=g<=16.5) and not (38<=g<=64) and g<100 and not (28<=g<=32)})
    head=(m.get('headlineCard') or {}).get('height')
    ov=[o for o in m['overflowElements'] if not o['scrollsOnPurpose'] and not o['ellipsis'] and 'nav.dsb' not in o['sel']]
    bars=m.get('bars') or []
    badbars=[(b['title'][:26],b['maxThick'],b['minGap']) for b in bars if b['maxThick']>34.5]
    scan=m.get('scan') or {}
    rows.append((pid,lg,rg,min(gaps) if gaps else None,odd,head,m['maxBottomEmpty'],len(ov),badbars,scan))
    if lg is None or abs(lg-gut)>2 or abs(rg-gut)>2: issues.append(f'{pid}: gutter L{lg} R{rg} (want {gut})')
    if odd: issues.append(f'{pid}: gaps {odd}')
    rows_by_top={}
    for c in m['cards']: rows_by_top.setdefault(round(c['top']/3),[]).append(c)
    uneq=[(round(c0['top']),[round(c['height']) for c in cs]) for c0,cs in [(cs[0],cs) for cs in rows_by_top.values()] if len(cs)>1 and max(c['height'] for c in cs)-min(c['height'] for c in cs)>2]
    if uneq: issues.append(f'{pid}: unequal pair heights {uneq[:3]}')
    if m['maxBottomEmpty']>60: issues.append(f'{pid}: bottom-empty {m["maxBottomEmpty"]}')
    if size=='1366x768' and head and head>560: issues.append(f'{pid}: headline {head}')
    if ov: issues.append(f'{pid}: overflow {len(ov)}: '+'; '.join(f"{o['sel'][-50:]} {o['scrollWidth']}>{o['clientWidth']}" for o in ov[:3]))
    if badbars: issues.append(f'{pid}: bars>34 {badbars}')
    if m['flags']['apiError'] or m['flags']['loading']: issues.append(f'{pid}: flags {m["flags"]}')
    if scan:
        if scan['headingIssues']: issues.append(f'{pid}: headings {scan["headingIssues"][:3]}')
        if scan['offPalette']: issues.append(f'{pid}: off-palette {sorted(set(scan["offPalette"]))[:5]}')
        if scan['nested']: issues.append(f'{pid}: nested {scan["nested"][:2]}')
        if any(s>=0 and s%2 for s in scan['stands']): issues.append(f'{pid}: odd stands {scan["stands"]}')
        if scan['wrapped']: issues.append(f'{pid}: wrapped {scan["wrapped"][:3]}')
        if scan['truncNoTitle']: issues.append(f'{pid}: trunc no title {scan["truncNoTitle"][:3]}')
if '--md' in sys.argv:
    print('| page | gutter L/R | min gap | head | max empty | overflow |\n|---|---|---|---|---|---|')
    for r in rows: print(f'| {r[0]} | {r[1]}/{r[2]} | {r[3]} | {r[5]} | {r[6]} | {r[7]} |')
else:
    print(len(rows),'pages'); print('\n'.join(issues))
