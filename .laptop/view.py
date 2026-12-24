# python .laptop/view.py <png> <out> [x0 y0 x1 y1] [scale]  -> crop/downscale for viewing
import sys
from PIL import Image
im=Image.open(sys.argv[1]); box=tuple(int(v) for v in sys.argv[3:7]) if len(sys.argv)>=7 else (0,0)+im.size
sc=float(sys.argv[7]) if len(sys.argv)>7 else 1
c=im.crop(box); 
if sc!=1: c=c.resize((int(c.width*sc),int(c.height*sc)))
c.save(sys.argv[2]); print(im.size,c.size)
