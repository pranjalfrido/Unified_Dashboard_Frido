import json,glob,os,sys
new=sys.argv[1]; old='C:/wt-revamp-baseline/laptop/after'
for f in sorted(glob.glob(f'{new}/*__1366x768.json')):
    n=os.path.basename(f)[:-15]
    try: a=json.load(open(f'{old}/{n}__1366x768.json'))
    except: continue
    b=json.load(open(f))
    def hd(j):
        c=[x for x in j['cards'] if x['width']>=0.55*j['root']['clientWidth'] and x['height']>=100]
        return c[0]['height'] if c else None
    ha,hb=hd(a),hd(b)
    print(f"{n:38s} {ha} -> {hb}   gut {b['leftGutter']}/{b['rightGutter']} empty {b['maxBottomEmpty']} ovf {len([o for o in b['overflowElements'] if not o['scrollsOnPurpose'] and not o['ellipsis']])} vs {len([o for o in a['overflowElements'] if not o['scrollsOnPurpose'] and not o['ellipsis']])}")
