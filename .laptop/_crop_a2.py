# python .laptop/_crop_a2.py  -> docs/responsive/preview_round_crops/a2_<page>.png (old headline left, new right, 1366)
import os
from PIL import Image,ImageDraw
R='C:/wt-revamp-baseline/laptop'; out='docs/responsive/preview_round_crops'; os.makedirs(out,exist_ok=True)
for page,y0,h in [('overview',100,620),('sales_overall',60,600),('pnl_channelwise_overall',170,680),('logistics_cost_overview',60,600),('ads_overall',60,600),('logistics_perf_forward',60,600)]:
    b=Image.open(f'{R}/after/{page}__1366x768.png'); a=Image.open(f'{R}/a2fin/{page}__1366x768.png')
    cb=b.crop((240,y0,1366,min(b.height,y0+h))); ca=a.crop((240,y0,1366,min(a.height,y0+h)))
    sc=0.62; cb=cb.resize((int(cb.width*sc),int(cb.height*sc)),Image.LANCZOS); ca=ca.resize((int(ca.width*sc),int(ca.height*sc)),Image.LANCZOS)
    H=max(cb.height,ca.height)+22; o=Image.new('RGB',(cb.width+ca.width+30,H),'white'); d=ImageDraw.Draw(o)
    d.text((6,4),f'BEFORE {page} 1366',fill=(120,0,0)); d.text((cb.width+36,4),'AFTER',fill=(0,100,40))
    o.paste(cb,(0,22)); o.paste(ca,(cb.width+30,22)); o=o.convert('P',palette=Image.ADAPTIVE,colors=128)
    o.save(f'{out}/a2_{page}.png',optimize=True); print(page,o.size,os.path.getsize(f'{out}/a2_{page}.png')//1024,'KB')
