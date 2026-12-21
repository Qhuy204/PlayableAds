import json, sys, numpy as np
from pathlib import Path
from PIL import Image, ImageFilter
from scipy import ndimage as ndi
G = Path('gen/xmas'); A = Path('assets')
NAMES = {'S1':['miku','rin','len','luka','kaito','gumi'],'S2':['naruto','sasuke','sakura','luffy','zoro','nami'],
 'S3':['goku','vegeta','bulma','ash','misty','brock'],'S4':['tanjiro','nezuko','zenitsu','itadori','gojo','nobara'],
 'S5':['anya','loid','yor','moon','mercury','mars']}
fists = json.load(open(G/'fists.json')) if (G/'fists.json').exists() else {}
def key(im):
    a = np.asarray(im.convert('RGB')).astype(float); r,g,b = a[...,0],a[...,1],a[...,2]
    dom = g - np.maximum(r,b); al = np.where(dom<20,1.0,np.clip(1-(dom-20)/70,0,1))
    g2 = np.where(dom>0, np.minimum(g, np.maximum(r,b)+4), g)
    out = np.dstack([r,g2,b,al*255]).astype(np.uint8); im2 = Image.fromarray(out,'RGBA')
    al_img = im2.getchannel('A').filter(ImageFilter.GaussianBlur(0.6)); im2.putalpha(al_img); return im2
for sheet, names in NAMES.items():
    f = G/f'sheet-{sheet}.png'
    if not f.exists(): continue
    im = key(Image.open(f)); a = np.asarray(im)[...,3]/255
    lab,n = ndi.label(ndi.binary_dilation(a>0.5, iterations=12))
    objs = ndi.find_objects(lab); comps=[]
    for i,sl in enumerate(objs):
        if (lab[sl]==i+1).sum()>20000: comps.append(sl)
    comps.sort(key=lambda s:(round(s[0].start/ (im.height/2)), s[1].start))
    print(sheet, len(comps))
    for nm,sl in zip(names,comps):
        c = im.crop((sl[1].start,sl[0].start,sl[1].stop,sl[0].stop)); bb = c.getbbox(); c = c.crop(bb)
        s = 1000/max(c.size); c = c.resize((round(c.width*s),round(c.height*s)),Image.LANCZOS)
        cv = Image.new('RGBA',(1254,1254),(0,0,0,0)); cv.alpha_composite(c,(100,100)); cv.save(A/f'x-{nm}.png')
        ca = np.asarray(cv)[...,3]>128; left = ca[:, :100+int(c.width*0.45)]
        rows = np.where(left.any(1))[0]; yt = rows[0]; xs=[]
        for y in range(yt,yt+70):
            xx = np.where(left[y])[0]
            if len(xx): xs.append(xx)
        fists[f'x-{nm}.png'] = [int(np.median(np.concatenate(xs))), int(yt+40)]
json.dump(fists,open(G/'fists.json','w'),indent=1)
# backgrounds
for k in ['B1','B2','B3','B4']:
    f = G/f'sheet-{k}.png'
    if not f.exists(): continue
    im = Image.open(f).convert('RGB'); w,h = im.size; arr = np.asarray(im).astype(int)
    col = arr[:, w//3:2*w//3].mean(axis=(0,2)); mid = w//3+int(np.argmax(col)); print(k,w,h,'gap',mid,col.max())
    for j,(x0,x1) in enumerate([(0,mid-6),(mid+6,w)]):
        p = im.crop((x0,0,x1,h)); s = max(756/p.width,1344/p.height); p = p.resize((round(p.width*s),round(p.height*s)),Image.LANCZOS)
        l=(p.width-756)//2; t=(p.height-1344)//2; p.crop((l,t,l+756,t+1344)).save(A/f'bg-x{k[1]}{"ab"[j]}.png')
