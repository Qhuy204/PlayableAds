"""Distinct editorial treatments. Gameplay pixels remain untouched."""
from functools import lru_cache
from PIL import Image, ImageDraw
import art as a

class Layout:
    def __init__(self,p,icon,title,tall):
        self.p,self.icon,self.title,self.tall=p,icon,title,tall
        self.style=p.get('style','rpg')
        self.w,self.h=(1080,1920) if tall else (1296,1620)
        fw,fh=p['field'][2:]
        self.gh=min(1064,round(self.w*fh/fw))
        if tall and any(c['left'] is not None for c in p['cuts']):self.gh=1064
        # Give gameplay its own position in each composition.
        self.y={'action':150 if tall else 110,
                'platform':250 if tall else 170,
                'rpg':210 if tall else 160,
                'puzzle':275 if tall else 180,
                'sports':180 if tall else 140}[self.style]

    def motif(self,im,box,pulse=False):
        d=ImageDraw.Draw(im);x,y,r,b=box
        hi=a.CREAM if pulse else a.GOLD
        if self.style=='action':
            # Short tactical brackets and a single impact rule.
            for xx,sgn in [(x,1),(r,-1)]:
                d.line([(xx,y+30),(xx,y),(xx+sgn*60,y)],fill=hi,width=6)
                d.line([(xx,b-30),(xx,b),(xx+sgn*60,b)],fill=a.EMBER,width=4)
        elif self.style=='platform':
            for xx in range(x,r-20,42):
                d.polygon([(xx,y+12),(xx+13,y),(xx+29,y),(xx+16,y+12)],fill=hi)
            d.line((x,b,r,b),fill=a.EMBER,width=3)
        elif self.style=='puzzle':
            for xx in range(x,r-18,30):
                d.rectangle((xx,y,xx+16,y+16),fill=hi if (xx-x)//30%3 else a.EMBER)
            d.line((x,b,r,b),fill=a.STEEL,width=3)
        elif self.style=='sports':
            d.line((x,y,r,y),fill=hi,width=5)
            for xx in range(x,r,26):d.line((xx,b-9,xx,b),fill=a.ICE,width=3)
        else:
            # Quiet paired rules with small menu markers.
            d.line((x,y,r,y),fill=a.STEEL,width=3)
            d.line((x,y,x+72,y),fill=hi,width=6)
            d.rectangle((r-12,y-5,r,y+5),fill=a.EMBER)

    def logo(self,im,cy,bound):
        left=self.style in ('rpg','sports')
        cx=bound//2+52 if left else self.w//2
        if self.title:
            s=min(bound/self.title.width,100/self.title.height)
            pic=self.title.resize((max(1,round(self.title.width*s)),max(1,round(self.title.height*s))),Image.Resampling.NEAREST)
            im.paste(pic,(cx-pic.width//2,cy-pic.height//2))
        else:a.fit(im,self.p['game'],cy,bound,90,a.CREAM,cx=cx)

    @lru_cache(4)
    def base(self,pulse):
        w,h=self.w,self.h
        im=Image.new('RGB',(w,h),a.COAL);d=ImageDraw.Draw(im)
        d.rectangle((0,0,w,self.y-1),fill=a.NAVY)
        # The area below the game is an editorial panel, styled by genre.
        top=self.y+self.gh+36
        bottom=h-(112 if self.tall else 82)
        if self.style=='rpg':
            d.rectangle((34,top,w-34,bottom),fill=a.STEEL)
            d.rectangle((40,top+6,w-40,bottom-6),fill=a.NAVY)
            d.rectangle((48,top+14,w-48,bottom-14),outline=a.EMBER,width=3)
            for xx in (48,w-62):
                for yy in (top+14,bottom-28):
                    d.rectangle((xx,yy,xx+14,yy+14),fill=a.GOLD)
        elif self.style=='puzzle':
            for xx in range(40,w-40,34):
                d.rectangle((xx,top+8,xx+22,top+30),fill=a.STEEL if xx%3 else a.EMBER)
            d.rectangle((40,bottom-5,w-40,bottom),fill=a.EMBER)
        elif self.style=='sports':
            d.rectangle((40,top,w-40,bottom),fill=a.NAVY)
            d.line((40,top,w-40,top),fill=a.GOLD,width=7)
            for xx in range(40,w-40,24):d.line((xx,bottom-12,xx,bottom),fill=a.STEEL,width=3)
        elif self.style=='action':
            for xx,sgn in [(40,1),(w-40,-1)]:
                d.line([(xx,top+50),(xx,top),(xx+sgn*70,top)],fill=a.GOLD,width=6)
                d.line([(xx,bottom-50),(xx,bottom),(xx+sgn*70,bottom)],fill=a.EMBER,width=5)
        else:
            for xx in range(40,w-60,46):
                d.polygon([(xx,top+18),(xx+16,top),(xx+32,top),(xx+16,top+18)],fill=a.EMBER)
            d.line((40,bottom,w-40,bottom),fill=a.STEEL,width=4)
        if self.p.get('brand'):
            cy=self.y//2-6
            side=min(self.y-46,134)
            a.stamp(im,self.icon,56+side//2,cy,side)
            cx=(w+side+44)//2
            a.fit(im,self.p['brand'],cy,w//2-side-64,78,a.CREAM,cx=(side+100+w//2)//2)
            d.rectangle((w//2+45,cy-29,w//2+49,cy+29),fill=a.STEEL)
            a.fit(im,self.p['category'],cy,w//2-106,48,a.GOLD,cx=3*w//4+20)
        else:
            left=self.style in ('rpg','sports')
            self.logo(im,self.y//2, min(680,w-260) if left else w-200)
            if left:
                a.stamp(im,self.icon,w-95,self.y//2,90)
        self.motif(im,(42,self.y-20,w-42,self.y-5),pulse)
        y=self.y+self.gh
        self.motif(im,(42,y+12,w-42,y+28),pulse)
        cy=h-(64 if self.tall else 45)
        if self.p.get('brand'):
            a.fit(im,self.p.get('notice') or self.p['app'],cy,w-96,32,a.ICE)
        else:
            a.stamp(im,self.icon,65,cy,56)
            a.fit(im,self.p['app'],cy,w-155,36,a.ICE,cx=(w+110)//2)
        return im

    def compose(self,source,cut,f):
        im=self.base(any(0<=f-i<4 for i in self.p['hits'])).copy()
        x,y,fw,fh=self.p['field']
        pic=source.crop((x,y,x+fw,y+fh))
        if self.tall and cut['left'] is not None:
            cw=min(fw,round(fh*self.w/self.gh));xx=round(cut['left']*(fw-cw))
            pic=pic.crop((xx,0,xx+cw,fh))
        s=min(self.w/pic.width,self.gh/pic.height)
        size=(round(pic.width*s),round(pic.height*s))
        if size!=pic.size:pic=pic.resize(size,Image.Resampling.NEAREST if s>=1 else Image.Resampling.LANCZOS)
        im.paste(pic,((self.w-pic.width)//2,self.y+(self.gh-pic.height)//2))
        top=self.y+self.gh+35
        bottom=self.h-(105 if self.tall else 75)
        mid=(top+bottom)//2
        first=f<348;dt=f if first else f-348
        u,v=self.p['hook' if first else 'challenge']
        if self.p.get('benefits'):
            start,u,v=next(row for row in reversed(self.p['benefits']) if row[0]<=f)
            dt=f-start if start else 12
            if self.style=='rpg':
                count=len(self.p['benefits'])
                d=ImageDraw.Draw(im)
                for i,row in enumerate(self.p['benefits']):
                    x=94+i*64
                    d.rectangle((x,top+54,x+48,top+64),fill=a.GOLD if row[0]==start else a.STEEL)
                a.fit(im,u,mid-54,self.w-150,96,a.CREAM)
                if dt>=6:a.fit(im,v,mid+65,self.w-150,94,a.GOLD)
                return im
        # Different type hierarchies and alignment for each treatment.
        if self.style=='rpg':
            def left_text(t,cy,height,color):
                # Align both lines to the same pixel margin.
                if set(t.upper())<=set(a.letters)|{' '}:
                    width=a.raster(t.upper()).width
                    sx=min((self.w-230)//width,height//8)
                    a.fit(im,t,cy,self.w-230,height,color,cx=92+width*sx//2)
                else:
                    a.fit(im,t,cy,self.w-230,height,color,cx=self.w//2)
            left_text(u,mid-68,96,a.CREAM)
            if dt>=12:left_text(v,mid+68,112,a.GOLD)
            d=ImageDraw.Draw(im);x=self.w-90;y=bottom-50
            d.polygon([(x-20,y-10),(x+4,y-10),(x-8,y+5)],fill=a.GOLD if f%24<12 else a.STEEL)
        elif self.style=='sports':
            cx=self.w//2
            a.fit(im,u,mid-44,self.w-150,64,a.ICE,cx=cx)
            if dt>=12:a.fit(im,v,mid+44,self.w-150,82,a.GOLD,cx=cx)
        elif self.style=='puzzle':
            a.fit(im,u,mid-44,self.w-140,70,a.CREAM)
            if dt>=12:a.fit(im,v,mid+44,self.w-140,78,a.GOLD)
        else:
            a.fit(im,u,mid-50,self.w-110,80,a.CREAM)
            if dt>=12:a.fit(im,v,mid+50,self.w-110,90,a.GOLD)
        if first and self.p.get('combo'):
            # Optional input sequence in a separate strip below the headline.
            keys=self.p['combo'];step=min(72,(self.w-100)//len(keys))
            for j,ch in enumerate(keys):
                t=f-(48+j*24);state=0 if t<0 else 2 if t<5 else 1
                im.paste(a.tile(ch,state,3),((self.w-step*len(keys))//2+j*step,min(bottom-54,mid+100)))
        return im

    def end(self,f):
        w,h=self.w,self.h
        im=Image.new('RGB',(w,h),a.NAVY);d=ImageDraw.Draw(im)
        if self.p.get('brand'):
            a.fit(im,self.p['brand'],245 if self.tall else 185,w-180,148,a.CREAM)
        else:self.logo(im,220 if self.tall else 175,w-220)
        cy=650 if self.tall else 490;side=310 if self.tall else 250
        self.motif(im,(70,cy-side//2-40,w-70,cy+side//2+40),f<4)
        a.stamp(im,self.icon,w//2,cy,side)
        if f>=6:a.fit(im,self.p['app'],cy+side//2+120,w-110,92,a.CREAM)
        if f>=24:
            y=cy+side//2+(250 if self.tall else 205)
            if self.style=='rpg':
                a.block(d,w//2,y, min(860,w-100),140,a.STEEL,12)
                a.block(d,w//2,y+5,min(840,w-120),130,a.GOLD,10)
            elif self.style=='puzzle':
                d.rectangle((85,y,w-85,y+140),fill=a.GOLD)
                for xx in range(85,w-85,32):d.rectangle((xx,y,xx+12,y+7),fill=a.EMBER)
            else:
                d.rectangle((85,y,w-85,y+140),fill=a.GOLD)
                d.rectangle((85,y+132,w-85,y+140),fill=a.EMBER)
            a.fit(im,'GET '+self.p['brand'] if self.p.get('brand') else 'DOWNLOAD NOW',y+70,w-230,72,a.COAL)
            a.fit(im,'ON GOOGLE PLAY',y+185,w-160,38,a.ICE)
        a.fit(im,self.p.get('notice',''),h-90,w-100,28,a.ICE)
        return im
