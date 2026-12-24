# python .laptop/_numcmp.py <oldSet> <newSet> <size> [--pages a,b] [--full]  -> per page numeric tokens only in old / only in new (multiset)
import sys,glob,os,collections,io
sys.stdout=io.TextIOWrapper(sys.stdout.buffer,encoding='utf8')
R='C:/wt-revamp-baseline/laptop'
old,new,size=sys.argv[1:4]
only=sys.argv[sys.argv.index('--pages')+1].split(',') if '--pages' in sys.argv else None
def nums(p):
    t=open(p,encoding='utf8').read(); head=t.split('---FULLTEXT---')[0].splitlines()[1:]
    return collections.Counter(x.strip() for x in head if x.strip())
tot=0;n=0
for f in sorted(glob.glob(f'{R}/{old}/*__{size}.txt')):
    pid=os.path.basename(f).split('__')[0]
    if only and pid not in only: continue
    g=f'{R}/{new}/{pid}__{size}.txt'
    if not os.path.exists(g): print(pid,'MISSING in',new); continue
    n+=1; b,a=nums(f),nums(g); rem=b-a; add=a-b
    if rem or add:
        tot+=1
        print(f'## {pid}: only-old {sum(rem.values())} only-new {sum(add.values())}')
        print('  old:',dict(rem)); print('  new:',dict(add))
print('pages compared',n,'with differences:',tot)
