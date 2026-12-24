# python .laptop/smalldiff.py -> one line per phone/tablet png: before vs after changed pixels
import glob,os,sys,io,numpy as np
from PIL import Image
sys.stdout=io.TextIOWrapper(sys.stdout.buffer,encoding='utf8')
B='C:/wt-revamp-baseline/laptop/before'; A='C:/wt-revamp-baseline/laptop/after'
fs=sorted(glob.glob(B+'/*__phone_*.png')+glob.glob(B+'/*__tablet_*.png')); n=0; bad=[]
for f in fs:
    g=A+'/'+os.path.basename(f)
    if not os.path.exists(g): bad.append((os.path.basename(f),'MISSING after')); continue
    a=np.array(Image.open(f).convert('RGB')).astype(np.int16); b=np.array(Image.open(g).convert('RGB')).astype(np.int16); n+=1
    if a.shape!=b.shape: bad.append((os.path.basename(f),f'SIZE {a.shape} vs {b.shape}')); continue
    d=int((a!=b).any(axis=2).sum())
    if d: bad.append((os.path.basename(f),d))
print('compared',n,'of',len(fs),'files; differing:',len(bad))
for x in bad: print(x)
