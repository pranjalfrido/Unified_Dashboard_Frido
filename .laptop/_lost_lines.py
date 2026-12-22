import glob,os,io,sys
sys.stdout=io.TextIOWrapper(sys.stdout.buffer,encoding='utf8')
B='C:/wt-revamp-baseline/laptop/before'; A='C:/wt-revamp-baseline/laptop/after'
def lines(p):
    t=open(p,encoding='utf8').read().split('---FULLTEXT---')[-1]
    return [x.strip() for x in t.splitlines() if x.strip()]
size=sys.argv[1] if len(sys.argv)>1 else '1366x768'
for f in sorted(glob.glob(f'{B}/*__{size}.txt')):
    pid=os.path.basename(f).split('__')[0]; g=f'{A}/{os.path.basename(f)}'
    if not os.path.exists(g): continue
    b=lines(f); a=set(lines(g))
    lost=[x for x in b if x not in a and len(x)>45 and x.count(' ')>=6]
    if lost:
        print('##',pid)
        for x in lost[:8]: print('   -',x[:150])
