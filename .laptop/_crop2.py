# python .laptop/_crop2.py <name> <oldSet> <newSet> <page> <size> <o_y0> <o_y1> <n_y0> <n_y1> [x0=240] -> docs/responsive/preview_round_crops/<name>.png (old left, new right, 0.6x)
import sys
from PIL import Image
name,o,n,page,size=sys.argv[1:6]; oy0,oy1,ny0,ny1=[int(v) for v in sys.argv[6:10]]; x0=int(sys.argv[10]) if len(sys.argv)>10 else 240
R='C:/wt-revamp-baseline/laptop'
a=Image.open(f'{R}/{o}/{page}__{size}.png'); b=Image.open(f'{R}/{n}/{page}__{size}.png')
ca=a.crop((x0,oy0,a.width,min(a.height,oy1))); cb=b.crop((x0,ny0,b.width,min(b.height,ny1)))
h=max(ca.height,cb.height); W=ca.width+cb.width+16
im=Image.new('RGB',(W,h),'white'); im.paste(ca,(0,0)); im.paste(cb,(ca.width+16,0))
im=im.resize((int(W*0.6),int(h*0.6))); im.save(f'docs/responsive/preview_round_crops/{name}.png',optimize=True); print(name,im.size)
