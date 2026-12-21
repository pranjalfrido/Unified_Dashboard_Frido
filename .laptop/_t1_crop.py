# python .laptop/_t1_crop.py <name> <page> <size> <before_set> <b_y0> <b_y1> <a_y0> <a_y1> [x0] [x1] -> docs/responsive/preview_round2_crops/<name>.png
import sys,os
from PIL import Image,ImageDraw
name,page,size,bset=sys.argv[1:5]; by0,by1,ay0,ay1=[int(v) for v in sys.argv[5:9]]
x0=int(sys.argv[9]) if len(sys.argv)>9 else 0; x1=int(sys.argv[10]) if len(sys.argv)>10 else 99999
R='C:/wt-revamp-baseline/laptop'
b=Image.open(f'{R}/{bset}/{page}__{size}.png'); a=Image.open(f'{R}/t1m/{page}__{size}.png')
cr=lambda im,y0,y1: im.crop((x0,max(0,y0),min(im.width,x1),min(im.height,y1)))
cb,ca=cr(b,by0,by1),cr(a,ay0,ay1)
H=cb.height+ca.height+50; W=max(cb.width,ca.width)
o=Image.new('RGB',(W,H),'white'); d=ImageDraw.Draw(o)
d.text((6,4),f'BEFORE  {page} {size}',fill=(120,0,0)); o.paste(cb,(0,20))
d.text((6,cb.height+28),'AFTER',fill=(0,100,40)); o.paste(ca,(0,cb.height+44))
os.makedirs('docs/responsive/preview_round2_crops',exist_ok=True)
out=f'docs/responsive/preview_round2_crops/{name}.png'; o.save(out,optimize=True); print(out,o.size)
