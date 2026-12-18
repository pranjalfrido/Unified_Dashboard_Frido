# python .laptop/numcheck.py <size> [--only page,page] -> per page: numeric tokens only in before / only in after (multiset)
import sys,glob,os,collections,io
sys.stdout=io.TextIOWrapper(sys.stdout.buffer,encoding='utf8')
size=sys.argv[1]; B='C:/wt-revamp-baseline/laptop/t3before'; A='C:/wt-revamp-baseline/laptop/t3f'
only=sys.argv[sys.argv.index('--only')+1].split(',') if '--only' in sys.argv else None
def nums(p):
    t=open(p,encoding='utf8').read(); head=t.split('---FULLTEXT---')[0].splitlines()[1:]
    return collections.Counter(x.strip() for x in head if x.strip())
tot=0
for f in sorted(glob.glob(f'{B}/*__{size}.txt')):
    pid=os.path.basename(f).split('__')[0]
    if only and pid not in only: continue
    g=f'{A}/{pid}__{size}.txt'
    if not os.path.exists(g): print(pid,'MISSING after'); continue
    b,a=nums(f),nums(g); rem=b-a; add=a-b
    if rem or add:
        tot+=1
        print(f'## {pid}: removed {sum(rem.values())} added {sum(add.values())}')
        print('  only before:',dict(rem)); print('  only after :',dict(add))
print('pages with differences:',tot)
