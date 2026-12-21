from typeface import text,raster,letters,Image,ImageDraw
from PIL import ImageFont,ImageOps,ImageColor
from functools import lru_cache
from pathlib import Path
import numpy as np
# Sampled from the recorded title and gameplay, in display RGB.
CREAM,GOLD,EMBER,RED,OXBLOOD,PLUM,INK,NAVY,COAL,BLUE,ICE,STEEL=[
    '#'+v for v in 'ffecbc f7b71b f27933 e13e28 a01723 421b44 221a3b 151425 0b0b15 5f92dc bad1ea 42416b'.split()]
def block(d,x,y,w,h,c,b=8):
    # Stepped corner, centred about x.
    a=x-w//2
    d.rectangle((a+b,y,a+w-1-b,y+h-1),fill=c)
    d.rectangle((a,y+b,a+w-1,y+h-1-b),fill=c)
def star(d,x,y,r,c):
    d.rectangle((x-r,y-3*r,x+r-1,y+3*r-1),fill=c)
    d.rectangle((x-3*r,y-r,x+3*r-1,y+r-1),fill=c)

def stamp(im,icon,cx,cy,size):
    # Preserve the store artwork inside an arcade-style stepped silhouette.
    a=icon.resize((size,size),Image.Resampling.LANCZOS)
    m=Image.new('L',a.size)
    d=ImageDraw.Draw(m)
    for j,k in [(0,4),(1,2),(2,1),(4,0)]:
        t=size//32
        d.rectangle((j*t,k*t,size-1-j*t,size-1-k*t),fill=255)
    im.paste(a,(cx-size//2,cy-size//2),m)

def wings(im,y,edge,pulse=0):
    d=ImageDraw.Draw(im)
    for i,c in enumerate([GOLD,EMBER,RED,OXBLOOD]):
        lim=edge-i*14
        top=y+20*i-40
        for j in range(3):
            a=lim-j*5
            fill=CREAM if pulse and i==0 else c
            d.rectangle((0,top+5*j,a,top+5*j+4),fill=fill)
            d.rectangle((im.width-1-a,top+5*j,im.width,top+5*j+4),fill=fill)
    for x in [edge-64,im.width-edge+64]:
        star(d,x,y-90,4,CREAM if pulse else GOLD)

def rim(im,y,reverse=False):
    d=ImageDraw.Draw(im)
    for i,(dy,c) in enumerate([(0,OXBLOOD),(4,EMBER),(8,GOLD)]):
        yy=y+dy if not reverse else y-dy-4
        d.rectangle((0,yy,im.width-1,yy+3),fill=c)
    for x in range(0,im.width,22):
        yy=y+12 if not reverse else y-19
        if x<96 or x>im.width-96:d.rectangle((x,yy,x+10,yy+6),fill=RED)

@lru_cache(48)
def tile(ch,status,unit):
    a=Image.new('RGB',(16,18),COAL);d=ImageDraw.Draw(a)
    if status==0:
        block(d,8,1,16,16,NAVY,2)
        d.rectangle((5,9,10,10),STEEL)
    else:
        button=ch in 'AB'
        hot=status==2
        y=2 if hot else 0
        block(d,8,3,16,15,OXBLOOD if button or hot else STEEL,2)
        block(d,8,y,16,15,GOLD if hot else RED if button else ICE,2)
        d.rectangle((2,y,13,y),CREAM if hot or button else '#fff8ec')
        if button:
            text(a,ch,y+4,1,CREAM if not hot else COAL)
        else:
            arrow=Image.new('L',(11,11));p=ImageDraw.Draw(arrow)
            for k in range(6):p.line((5-k,k,5+k,k),fill=255)
            p.rectangle((4,6,6,10),fill=255)
            a.paste(COAL,(3,y+2,14,y+13),arrow.rotate('ULDR'.index(ch)*90))
    return a.resize((16*unit,18*unit),Image.Resampling.NEAREST)


def fit(im,t,y,width,height,color,shade=None,cx=None):
    if not t:return
    center=cx or im.width//2
    if set(t.upper())<=set(letters)|{' '} and width>=raster(t.upper()).width*2:
        t=t.upper()
        sx=min(width//raster(t).width,height//8)
        sy=min(height//8,round(sx*1.4))
        text(im,t,y-4*sy,sx,color,shade,sy=sy,cx=center)
    else:
        # Preserve the actual store spelling for unsupported glyphs.
        for fname in ['C:/Windows/Fonts/arialbd.ttf','DejaVuSans-Bold.ttf','Arial.ttf']:
            try:font=ImageFont.truetype(fname,height);break
            except OSError:pass
        else:raise ValueError('Install Arial or DejaVu Sans for this app name')
        mask=Image.new('L',(max(1,int(font.getlength(t)))+height,height*2))
        ImageDraw.Draw(mask).text((4,1),t,font=font,fill=255,anchor='lt')
        mask=mask.crop(mask.getbbox())
        mask.thumbnail((width,height))
        x=center-mask.width//2;y-=mask.height//2
        im.paste(color,(x,y,x+mask.width,y+mask.height),mask)

def palette(p,samples):
    global CREAM,GOLD,EMBER,RED,OXBLOOD,PLUM,INK,NAVY,COAL,BLUE,ICE,STEEL
    import direction
    GOLD,EMBER,RED=direction.colors(samples,p.get('accent','auto'))
    # Neutral surfaces carry a small tint from the selected game color.
    def blend(c,base,k):return tuple(round(x*k+y*(1-k)) for x,y in zip(c,base))
    CREAM=(248,247,239)
    OXBLOOD=blend(RED,(20,24,32),.42)
    PLUM=blend(RED,(22,25,34),.24)
    INK=(27,30,39)
    NAVY=blend(EMBER,(15,20,29),.12)
    COAL=(12,15,21)
    BLUE=EMBER
    ICE=blend(GOLD,(235,240,245),.17)
    STEEL=blend(EMBER,(55,64,76),.28)
    tile.cache_clear()
    return [GOLD,EMBER,RED]
