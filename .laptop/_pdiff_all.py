# python .laptop/_pdiff_all.py <setA> <setB> [--pages a,b] : pixel diff of every phone/tablet png present in both sets
import sys,glob,os,io,numpy as np
from PIL import Image
sys.stdout=io.TextIOWrapper(sys.stdout.buffer,encoding='utf8')
R='C:/wt-revamp-baseline/laptop'; A,B=sys.argv[1:3]
only=sys.argv[sys.argv.index('--pages')+1].split(',') if '--pages' in sys.argv else None
n=0;bad=[];sizes=[];missing=[]
for f in sorted(glob.glob(f'{R}/{A}/*__phone_*.png')+glob.glob(f'{R}/{A}/*__tablet_*.png')):
    nm=os.path.basename(f); pid=nm.split('__')[0]
    if only and pid not in only: continue
    g=f'{R}/{B}/{nm}'
    if not os.path.exists(g): missing.append(nm); continue
    a=np.array(Image.open(f).convert('RGB')); b=np.array(Image.open(g).convert('RGB')); n+=1
    if a.shape!=b.shape: sizes.append((nm,a.shape,b.shape)); continue
    d=int((a!=b).any(axis=2).sum())
    if d: bad.append((nm,d))
print('compared',n,'identical',n-len(bad)-len(sizes),'diff',bad,'size-diff',sizes,'missing-in-B',len(missing))
if missing: print('missing sample',missing[:5])
