"""Game-specific art direction and palette selection."""
import colorsys
import numpy as np
import cv2

STYLES = ('action', 'platform', 'rpg', 'puzzle', 'sports')
MUSIC = ('action', 'chiptune', 'adventure', 'sport')

def rgb(h, s, v):
    return tuple(round(c*255) for c in colorsys.hsv_to_rgb((h % 180)/180, s, v))

def colors(samples, accent='auto'):
    if accent != 'auto':
        from PIL import ImageColor
        return tuple(ImageColor.getrgb(c) for c in accent)
    pixels=np.concatenate([np.asarray(im)[::5,::5,:3].reshape(-1,3) for im in samples])
    hsv=cv2.cvtColor(pixels.reshape(-1,1,3),cv2.COLOR_RGB2HSV).reshape(-1,3)
    valid=hsv[(hsv[:,1]>75)&(hsv[:,2]>80)&(hsv[:,2]<250)]
    if len(valid)<30:
        return (rgb(105,.24,1),rgb(105,.45,.73),rgb(105,.52,.44))
    counts=np.bincount(valid[:,0]//5,weights=valid[:,1].astype(float),minlength=36)
    # Circular smoothing prevents adjacent red hues being split at zero.
    counts=counts+np.roll(counts,1)*.5+np.roll(counts,-1)*.5
    hue=int(counts.argmax()*5+2)
    return rgb(hue,.43,1),rgb(hue,.72,.80),rgb(hue,.72,.48)
