# python .laptop/mont.py <out> <h_px_of_source> <scale> png1 png2 [png3]  -> side by side crops of the top h px (sidebar cut off)
import sys
from PIL import Image
out,h,sc=sys.argv[1],int(sys.argv[2]),float(sys.argv[3]); ims=[]
for p in sys.argv[4:]:
    im=Image.open(p); w=im.width; c=im.crop((240 if w<1500 else 240,0,w,min(h,im.height))); c=c.resize((int(c.width*sc),int(c.height*sc))); ims.append(c)
W=sum(i.width for i in ims)+8*(len(ims)-1); H=max(i.height for i in ims)
o=Image.new('RGB',(W,H),'white'); x=0
for i in ims: o.paste(i,(x,0)); x+=i.width+8
o.save(out); print(o.size)
