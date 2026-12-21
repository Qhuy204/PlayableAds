"""Time-local RGBA tracks, independent of recipe and underlying footage."""
import subprocess
from functools import lru_cache

from PIL import Image, ImageDraw, ImageFont


@lru_cache(256)
def face(path, size):
    return ImageFont.truetype(path, size)


def words(draw, center, text, width, size, color, font, stroke=0):
    for n in range(round(size), 15, -1):
        f = face(font, n)
        if draw.textlength(text, f) <= width:
            draw.text(center, text, font=f, anchor="mm", fill=color,
                      stroke_width=stroke, stroke_fill="#101018")
            return
    raise ValueError("Split text: " + text)


def frame(base, layers, t, duration, font):
    im = base.copy()
    w,h = im.size
    for layer in layers:
        begin,end = layer.get("in",0),layer.get("out",duration)
        if not 0 <= begin < end <= duration+.017:
            raise ValueError(f"Layer outside shot: {layer}")
        if not begin <= t < end:
            continue
        age = t-begin
        phase = age/(end-begin)
        progress = 1-(1-min(1,age/.32))**3
        x,y = w*layer.get("x",.5),h*layer.get("y",.5)
        color = layer.get("color","#6af3bc")
        kind = layer["type"]
        line = layer.get("text","")
        d = ImageDraw.Draw(im)
        if kind=="phone":
            r = min(h*.39,w*.7)*layer.get("scale",1)
            x += (1-progress)*r*.35
            b = r*.49
            d.rounded_rectangle((x-b,y-r,x+b,y+r),r*.13,"#101621","#99acb9",4)
            d.rounded_rectangle((x-b+10,y-r+10,x+b-10,y+r-10),r*.12,"#eff3f5")
            d.rounded_rectangle((x-r*.11,y-r+18,x+r*.11,y-r+38),10,"#101621")
            words(d,(x,y-.72*r),"DEMO",b,r*.052,"#33475b",font)
            d.circle((x,y-.34*r),r*.19,color)
            words(d,(x,y-.35*r),layer.get("symbol","?"),b,r*.22,"#132332",font)
            words(d,(x,y),line,1.75*b,r*.094,"#101621",font)
            words(d,(x,y+.16*r),layer.get("detail",""),1.72*b,r*.064,"#354a5f",font)
            for j,length in enumerate((.53,.71,.45)):
                a = x-.36*r
                top = y+r*(.46+j*.105)
                d.rounded_rectangle((a,top,a+length*r,top+r*.037),7,"#c8d5de")
        elif kind=="focus":
            radius = min(w,h)*layer.get("radius",.09)
            d.circle((x,y),radius*(1.5-progress*.5),outline=color,width=5)
            d.arc((x-radius-10,y-radius-10,x+radius+10,y+radius+10),
                  phase*360,phase*360+100,color,7)
        elif kind=="wipe":
            edge = w*phase
            d.polygon([(0,0),(edge*1.2,0),(edge*1.2-.2*w,h),(0,h)],color)
        elif kind=="shutter":
            edge = h*phase**2*.52
            d.rectangle((0,0,w,edge),color)
            d.rectangle((0,h-edge,w,h),color)
        elif kind in ("title","sub","chapter"):
            title = kind=="title"
            chapter = kind=="chapter"
            pos = (x,y+round((1-progress)*(0 if kind=="sub" else 34)))
            size = layer.get("size",56 if title else 36)
            words(d,pos,line,w*.89,size,layer.get("color","white"),
                  layer.get("font","georgiab.ttf" if chapter else font),2)
            if chapter:
                length = progress*w*.11
                d.line((x-length,y+size,x+length,y+size),layer.get("accent","#eac692"),3)
        else:
            raise ValueError("Unknown layer "+kind)
    return im


def encode(path, base, layers, frames, font):
    w,h = base.size
    cmd = ["ffmpeg","-v","error","-n","-f","rawvideo","-pix_fmt","rgba","-s",f"{w}x{h}",
           "-r","30","-i","pipe:0","-c:v","qtrle",str(path)]
    with subprocess.Popen(cmd,stdin=subprocess.PIPE) as proc:
        for i in range(frames):
            proc.stdin.write(frame(base,layers,i/30,frames/30,font).tobytes())
    if proc.returncode:
        raise RuntimeError("Motion encoding failed")
