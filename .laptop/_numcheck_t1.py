import sys,glob,os,collections,io
sys.stdout=io.TextIOWrapper(sys.stdout.buffer,encoding='utf8')
B,A,size=sys.argv[1],sys.argv[2],sys.argv[3]
def nums(p):
    t=open(p,encoding='utf8').read(); head=t.split('---FULLTEXT---')[0].splitlines()[1:]
    return collections.Counter(x.strip() for x in head if x.strip())
tot=0;n=0
for f in sorted(glob.glob(f'{B}/*__{size}.txt')):
    pid=os.path.basename(f).split('__')[0]; g=f'{A}/{pid}__{size}.txt'
    if not os.path.exists(g): print(pid,'MISSING'); continue
    n+=1; b,a=nums(f),nums(g); rem=b-a; add=a-b
    if rem or add: tot+=1; print(f'## {pid}: removed {dict(rem)} added {dict(add)}'[:400])
print(size,'pages',n,'with differences',tot)
