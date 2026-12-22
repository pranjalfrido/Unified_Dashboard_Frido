import sys,glob,os,collections,io
sys.stdout=io.TextIOWrapper(sys.stdout.buffer,encoding='utf8')
R='C:/wt-revamp-baseline/rel'
a,b=sys.argv[1:3]; size=sys.argv[3] if len(sys.argv)>3 else '1366x768'
def nums(p): return collections.Counter(x.strip() for x in open(p,encoding='utf8').read().splitlines() if x.strip())
for f in sorted(glob.glob(f'{R}/{a}/*__desk_{size}_off.txt')):
    pid=os.path.basename(f).split('__')[0]; g=f'{R}/{b}/{pid}__desk_{size}_off.txt'
    if not os.path.exists(g): print(pid,'MISSING'); continue
    x,y=nums(f),nums(g); rem=x-y; add=y-x
    if rem or add: print(f'## {pid}: only-main {sum(rem.values())} only-head {sum(add.values())}\n  main:',dict(rem),'\n  head:',dict(add))
    else: print(f'## {pid}: identical ({sum(x.values())} tokens)')
