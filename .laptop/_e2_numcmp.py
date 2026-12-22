import sys,glob,os,collections,re
a,b=sys.argv[1],sys.argv[2]
def toks(p):
    t=open(p,encoding='utf-8').read().split('\n')
    c=collections.Counter()
    for line in t[1:]:
        for x in line.split('\t'):
            x=x.strip()
            if re.search(r'\d',x) and len(x)<40: c[x]+=1
    return c
nf=0;tl=0;tn=0
for f in sorted(glob.glob(f'{a}/*.txt')):
    g=f.replace(a,b,1)
    if not os.path.exists(g): print('MISSING',g); continue
    A,B=toks(f),toks(g); lost=A-B; new=B-A
    nf+=1; tl+=sum(lost.values()); tn+=sum(new.values())
    if lost: print(os.path.basename(f),'LOST',sum(lost.values()),list(lost.items())[:5].__repr__().encode('ascii','replace').decode())
print(a,'vs',b,'files',nf,'lost',tl,'new numeric cells',tn)
