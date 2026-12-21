"""Draw display lettering directly on an integer arcade grid."""
from PIL import Image, ImageDraw
from functools import lru_cache
# Each byte is a bitmap scanline. Letter spacing is independent of display scale.
letters = {
 'A':'387cc6c6fec6c6c6','B':'fcc6c6fcc6c6c6fc','C':'7cc6c0c0c0c0c67c',
 'D':'f8ccc6c6c6c6ccf8','E':'fec0c0fcc0c0c0fe','F':'fec0c0fcc0c0c0c0',
 'G':'7ec0c0c0dec6c67e','H':'c6c6c6fec6c6c6c6','I':'fc303030303030fc',
 'J':'3e0c0c0c0ccccc78','K':'c6ccd8f0f8dcccc6','L':'c0c0c0c0c0c0c0fe',
 'M':'c6eefefed6c6c6c6','N':'c6e6f6fedec6c6c6','O':'7cc6c6c6c6c6c67c',
 'P':'fcc6c6c6fcc0c0c0','Q':'7cc6c6c6c6dacc76','R':'fcc6c6c6fcd8ccc6',
 'S':'7ec0c07c060606fc','T':'fc30303030303030','U':'c6c6c6c6c6c6c67c',
 'V':'c6c6c6c6c66c6c38','W':'c6c6c6d6fefeeec6','X':'c6c66c38386cc6c6',
 'Y':'c6c6c66c38303030','Z':'fe060c183060c0fe','?':'7cc6060c18300030',
 '!':'c0c0c0c0c0c000c0',':':'0000c0c000c0c000','.':'000000000000c0c0',
 '1':'30703030303030fc','2':'7cc6060c183060fe','3':'fc06063c060606fc',
 '4':'0c1c3c6cccfe0c0c','5':'fec0c0fc060606fc','6':'7cc0c0fcc6c6c67c',
 '7':'fe060c1830303030','8':'7cc6c67cc6c6c67c','9':'7cc6c67e0606067c',
 '0':'7cc6ced6e6c6c67c','-':'000000fc00000000'
}
@lru_cache(None)
def raster(value,gap=1):
    pts=[];off=0
    for c in value:
        if c==' ':
            off+=4+gap
            continue
        gl=[(x,y) for y,n in enumerate(bytes.fromhex(letters[c])) for x in range(8) if n & (128>>x)]
        pts.extend((x+off,y) for x,y in gl)
        off+=1+gap+max(x for x,y in gl)
    mask=Image.new('L',(off-gap,8))
    ImageDraw.Draw(mask).point(pts,fill=255)
    return mask

@lru_cache(128)
def label(value,sx,sy,gap):
    m=raster(value,gap)
    return m.resize((m.width*sx,m.height*sy),Image.Resampling.NEAREST)

def text(im,value,y,scale,ink,shadow=None,*,sy=None,gap=1,cx=None,reveal=None):
    sy=sy or scale
    mask=label(value,scale,sy,gap)
    left=(cx if cx is not None else im.width//2)-mask.width//2
    if left<0 or left+mask.width>im.width:raise ValueError((value,mask.width))
    if reveal is not None: mask=mask.crop((0,0,int(mask.width*reveal),mask.height))
    if shadow:
        depth=max(2,int(sy*.84))
        im.paste(shadow,(left,y+depth,left+mask.width,y+depth+mask.height),mask)
    im.paste(ink,(left,y,left+mask.width,y+mask.height),mask)
    return left
