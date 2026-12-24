# python .laptop/_y_crops.py : before/after crop pairs for agent Y (preview round 2)
from PIL import Image, ImageDraw
import json,os
R='C:/wt-revamp-baseline/laptop'; O='C:/wt-revamp/docs/responsive/preview_round2_crops'
def find(card_sel_part, page, setname, size, idx=0):
    d=json.load(open(f'{R}/{setname}/{page}__{size}.json'))
    cs=[c for c in d['cards'] if card_sel_part in c.get('sel','')]
    c=cs[idx]; return c
def crop(setname,page,size,top,h,left=240):
    im=Image.open(f'{R}/{setname}/{page}__{size}.png'); return im.crop((left,top,im.width,min(im.height,top+h)))
def pair(name,b,a):
    w=max(b.width,a.width); H=b.height+a.height+60
    im=Image.new('RGB',(w,H),'white'); d=ImageDraw.Draw(im)
    d.text((6,4),'BEFORE',fill='red'); im.paste(b,(0,20)); d.text((6,b.height+34),'AFTER',fill='green'); im.paste(a,(0,b.height+50))
    im.save(f'{O}/{name}.png'); print(name,im.size)
def card_by_text(setname,page,size,key):  # y of card whose selector contains key
    return find(key,page,setname,size)
