import json, sys
from PIL import Image
R='C:/wt-revamp-baseline/laptop/'
OUT=R+'crops/'
def load(setn, page):
    b=R+setn+'/'+page+'__1366x768'
    return Image.open(b+'.png'), json.load(open(b+'.json'))
def cards(m, key): return [c for c in m['cards'] if key in c['sel']]
def crop(setn, tag, page, y0, y1, name):
    im,m=load(setn,page); im.crop((0,max(0,int(y0)),1366,min(im.size[1],int(y1)))).save(OUT+f'sr_{name}_real_{tag}.png')
def run(setn, tag):
    im,m=load(setn,'overview')
    cs=m['cards']
    hc=cards(m,'section.card.hc')[0]
    crop(setn,tag,'overview',hc['top']-80,hc['top']-4,'G')
    rc=cards(m,'rc-c'); crop(setn,tag,'overview',hc['top']-8,max(hc['top']+hc['height'],rc[-1]['top']+rc[-1]['height'])+8,'F')
    ps=cards(m,'ps2'); crop(setn,tag,'overview',ps[0]['top']-60,ps[0]['top']+ps[0]['height']+12,'A')
    mc=cards(m,'mc2'); crop(setn,tag,'overview',mc[0]['top']-56,mc[0]['top']+mc[0]['height']+12,'B')
    lo=cards(m,'lo2'); crop(setn,tag,'overview',lo[0]['top']-56,lo[0]['top']+lo[0]['height']+12,'C')
    im,m=load(setn,'inventory_health'); c=m['cards'][0]; crop(setn,tag,'inventory_health',c['top']-8,c['top']+c['height']+8,'D')
    im,m=load(setn,'pnl_productcost_overall'); r=cards(m,'pc-row2'); crop(setn,tag,'pnl_productcost_overall',r[0]['top']-8,r[0]['top']+r[0]['height']+8,'E')
    im,m=load(setn,'logistics_perf_forward'); t=cards(m,'xg-tcard'); crop(setn,tag,'logistics_perf_forward',t[0]['top']-60,t[0]['top']+t[0]['height']+8,'I')
    im,m=load(setn,'logistics_cost_overview'); c=m['cards'][0]; crop(setn,tag,'logistics_cost_overview',c['top']-8,c['top']+c['height']+8,'J')
run(sys.argv[1], sys.argv[2])
