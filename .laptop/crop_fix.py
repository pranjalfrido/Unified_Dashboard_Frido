# python .laptop/crop_pair.py <name> <page> <size> <b_y0> <b_y1> <a_y0> <a_y1> [x0=240] -> docs/responsive/laptop_polish_crops/<name>.png  (before left, after right, downscaled)
import sys,os
from PIL import Image,ImageDraw
name,page,size=sys.argv[1:4]; by0,by1,ay0,ay1=[int(v) for v in sys.argv[4:8]]; x0=int(sys.argv[8]) if len(sys.argv)>8 and sys.argv[8].isdigit() else 240
R='C:/wt-revamp-baseline/laptop'
b=Image.open(f'{R}/after_prefix/{page}__{size}.png'); a=Image.open(f'{R}/after/{page}__{size}.png')
def cr(im,y0,y1): return im.crop((x0,max(0,y0),im.width,min(im.height,y1)))
cb,ca=cr(b,by0,by1),cr(a,ay0,ay1)
sc=min(1.0,700/cb.width)
cb=cb.resize((int(cb.width*sc),int(cb.height*sc)),Image.LANCZOS); ca=ca.resize((int(ca.width*sc),int(ca.height*sc)),Image.LANCZOS)
H=max(cb.height,ca.height)+22; W=cb.width+ca.width+30
o=Image.new('RGB',(W,H),'white'); d=ImageDraw.Draw(o)
d.text((6,4),f'BEFORE FIX  {page} {size}',fill=(120,0,0)); d.text((cb.width+36,4),f'AFTER FIX',fill=(0,100,40))
o.paste(cb,(0,22)); o.paste(ca,(cb.width+30,22))
os.makedirs('docs/responsive/laptop_polish_crops',exist_ok=True)
out=f'docs/responsive/laptop_polish_crops/{name}.png'; o=o.convert('P',palette=Image.ADAPTIVE,colors=128) if '--q' in sys.argv else o
o.save(out,optimize=True); print(out,o.size,os.path.getsize(out)//1024,'KB')
