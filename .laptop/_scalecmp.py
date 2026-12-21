# DPR1.5 @1280x720 (compact) vs DPR1 @1707x960 (Larger = real 75% zoom look): card rect match + pixel diff of the downscaled shot
import sys, json, numpy as np
from PIL import Image
R='C:/wt-revamp-baseline/laptop/'
def cmp(page, a='r2_dpr15', b='r2_ref1707', sa='1280x720', sb='1707x960'):
    A=Image.open(f'{R}{a}/{page}__{sa}.png').convert('RGB'); B=Image.open(f'{R}{b}/{page}__{sb}.png').convert('RGB')
    f=B.width/A.width
    A=A.resize((B.width,round(A.height*f)),Image.LANCZOS)
    h=min(A.height,B.height); an=np.array(A)[:h].astype(int); bn=np.array(B)[:h].astype(int)
    d=np.abs(an-bn).max(axis=2); 
    top=720
    best=1e9
    for dy in (-2,-1,0,1,2):
        a2=np.array(A)[max(dy,0):top+max(dy,0)].astype(int); b2=np.array(B)[max(-dy,0):top+max(-dy,0)].astype(int)
        dd=np.abs(a2-b2).max(axis=2); best=min(best,100*(dd>48).mean())
    ja=json.load(open(f'{R}{a}/{page}__{sa}.json')); jb=json.load(open(f'{R}{b}/{page}__{sb}.json'))
    ca,cb=ja['cards'],jb['cards']
    mx=0
    if len(ca)==len(cb):
        for x,y in zip(ca,cb): mx=max(mx,abs(x['left']-y['left']),abs(x['width']-y['width']))
    print(f'{page}: heights {A.height} vs {B.height}; cards {len(ca)}/{len(cb)} maxLeft/WidthDelta {mx:.1f}px; pixels differing >48: {100*(d>48).mean():.2f}%  mean abs {d.mean():.2f}; first-screen (720px, best +-2px shift) differing >48: {best:.2f}%; page body width {ja["root"]["clientWidth"]} vs {jb["root"]["clientWidth"]}')
for p in sys.argv[1:]: cmp(p)
