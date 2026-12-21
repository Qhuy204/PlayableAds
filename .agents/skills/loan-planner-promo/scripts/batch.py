import csv
import io
import json
import subprocess
import sys
from bisect import bisect_right
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path

from PIL import Image,ImageDraw,ImageFilter,ImageFont

NAVY='#101c2d'
LIME='#c1eb50'
PAPER='#faf7f2'
PALE='#f1eee9'
GRAY='#50585e'
SMALL=['What would you pay|each month?', 'Lower monthly payments.|What’s the catch?',
       'How much goes|to interest?', 'Which term|would you pick?']
HEAD=['Monthly cost?', 'Lower payments?', 'How much interest?', 'Which term fits?']

@lru_cache(None)
def font(size,weight):
    return ImageFont.truetype(['segoeui.ttf','segoeuib.ttf','seguibl.ttf'][weight],size)

def money(n):
    return f'${n:,.2f}'

def calc(p,n,apr):
    r=apr/1200
    m=p*r/(1-(1+r)**-n)
    return m,m*n

def layout(info,amount,n,caption,focus,pulse=-1):
    apr=info['apr']
    monthly,total=calc(amount,n,apr)
    img=Image.new('RGB',(720,1280),'#edece7')
    d=ImageDraw.Draw(img)
    def label(x,y,s,size,color=NAVY,weight=1,anchor='lm',limit=680):
        while font(size,weight).getlength(s)>limit:
            size-=1
        d.text((x,y),s,fill=color,font=font(size,weight),anchor=anchor)
    def rect(box,r,fill,stroke=None,w=2):
        d.rounded_rectangle(box,r,fill,stroke,w)
    def card(box,r,color):
        shadow=Image.new('L',img.size)
        ImageDraw.Draw(shadow).rounded_rectangle(box,r,28)
        img.paste(NAVY,(0,8,720,1288),shadow.filter(ImageFilter.GaussianBlur(9)))
        rect(box,r,color)
    d.rectangle((0,0,720,296),NAVY)
    label(22,15,'9:41',21,PAPER)
    for i in range(4):
        rect((591+i*9,19-4*i,596+i*9,24),2,PAPER)
    for r in [6,12,18]:
        d.arc((646-r,26-r,646+r,26+r),223,317,PAPER,3)
    rect((674,8,706,23),4,None,PAPER)
    rect((678,12,700,19),2,PAPER)
    rect((708,13,710,18),1,PAPER)
    rect((23,43,69,89),11,LIME)
    d.polygon([(50,48),(34,68),(45,68),(41,84),(59,61),(48,61)],NAVY)
    label(81,65,'Loan Planner',33,PAPER,2)
    rect((475,47,699,85),19,LIME)
    label(587,65,'Loan calculator',23,NAVY,1,'mm')
    label(360,141,HEAD[info['hook']],51,PAPER,2,'mm')
    card((18,193,702,550),23,PAPER)
    if focus=='amount':
        rect((23,198,697,361),19,'#f1f8da',LIME,4)
    label(360,227,'LOAN AMOUNT',23,GRAY,1,'mm')
    label(360,286,f'${amount:,}',108,NAVY,2,'mm')
    for j,(title,value,key) in enumerate([
        ('Term',f'{n} months','term'),('APR',f'{apr}%','apr'),
        ('Monthly payment',money(monthly),'monthly'),('Total repayment',money(total),'total')]):
        x,y=47+316*(j%2),367+84*(j//2)
        hi=focus==key or (focus=='compare' and j>=2)
        rect((x,y,x+307,y+78),12,'#f3f9dd' if hi else PALE,LIME if hi else None,4)
        label(x+16,y+19,title,20,GRAY,0)
        label(x+16,y+51,value,30,NAVY,2)
    for j,term in enumerate(info['choices']):
        x=19+j*173
        rect((x,568,x+161,622),12,LIME if term==n else PAPER,NAVY if term==n else '#cacbc7')
        label(x+81,594,f'{term} mo',24,NAVY,2,'mm')
        if pulse>=0 and term==n:
            r=9+pulse*3
            d.ellipse((x+121-r,599-r,x+121+r,599+r),outline='#769926',width=3)
    card((18,640,702,898),20,PAPER)
    rows=[('Compare loan terms','See how your monthly payment changes'),
          ('See the full schedule','Review principal and interest'),
          ('Track your balance','Set a payment reminder')]
    for j,(title,detail) in enumerate(rows):
        y=683+j*85
        if j:
            d.line((48,y-43,672,y-43),'#dfded8',2)
        d.ellipse((46,y-22,90,y+22),'#e9f3ca')
        if j==0:
            for k in range(3):
                rect((57+k*9,y+3-k*7,62+k*9,y+11),1,NAVY)
        elif j==1:
            rect((56,y-11,80,y+12),4,None,NAVY,3)
            d.line((56,y-4,80,y-4),NAVY,3)
        else:
            d.line([(56,y),(64,y+8),(80,y-9)],NAVY,4)
        label(106,y-13,title,24,NAVY,2)
        label(106,y+15,detail,20,GRAY,0)
    card((18,922,702,1005),17,LIME)
    if focus=='cta':
        rect((23,927,697,1000),14,None,NAVY,3)
    label(360,961,'INSTALL NOW',35,NAVY,2,'mm')
    for j,line in enumerate(caption.split('|')):
        size=36
        while font(size,2).getlength(line)>650:
            size-=1
        w=font(size,2).getlength(line)/2+16
        y=1054+j*50
        rect((360-w,y-25,360+w,y+27),10,NAVY)
        label(360,y-2,line,size,LIME if j else PAPER,2,'mm')
    label(360,1189,'Loan Planner: Loan Calculator',24,NAVY,1,'mm')
    label(360,1223,'Illustrative estimate only. Not a loan offer.',19,GRAY,0,'mm')
    label(360,1250,'Fixed APR, monthly payments, no fees. Amounts rounded.',18,GRAY,0,'mm')
    return img

def render(path):
    info=json.loads(path.read_text())
    p,n,apr,t=map(info.get,['amount','term','apr','frames'])
    short=max(2,n//2)
    long=n+max(3,n//2)
    info['choices']=[short,n,long,long+max(3,n//2)]
    m,total=calc(p,n,apr)
    beats=[
        (0,n,SMALL[info['hook']],'amount'),
        (t[1],n,f'${p:,} over {n} months|at {apr}% APR','amount'),
        (t[1]+int(.4*(t[2]-t[1])),n,f'${p:,} over {n} months|at {apr}% APR','term'),
        (t[1]+int(.68*(t[2]-t[1])),n,f'${p:,} over {n} months|at {apr}% APR','apr'),
        (t[2],n,f'Estimated monthly payment|{money(m)}','monthly'),
        ((t[2]+t[3])//2,n,f'Total repayment|{money(total)}','total'),
        (t[3],short,f'Shorter term: {short} months|{money(calc(p,short,apr)[0])} per month','compare'),
        (t[4],long,f'Longer term: {long} months|{money(calc(p,long,apr)[0])} per month','monthly'),
        ((t[4]+t[5])//2,long,f'More interest overall|{money(calc(p,long,apr)[1]-p)} in interest','total'),
        (t[5],n,'Compare both numbers|before you decide.','compare'),
        (t[6],n,'Find Loan Planner|on Google Play.','cta')]
    dest=path.parents[1]/'videos'/(path.stem+'.mp4')
    if not dest.exists():
        cmd=['ffmpeg','-n','-loglevel','error','-f','image2pipe','-framerate','30','-vcodec','png','-i','-',
             '-i',str(path.with_suffix('.wav')),'-c:v','libx264','-threads','3','-preset','veryfast','-crf','16',
             '-pix_fmt','yuv420p','-profile:v','main','-af',f'loudnorm=I=-16:TP=-2:LRA=8,atrim=end={t[-1]/30:.6f}','-ar','48000',
             '-c:a','aac','-b:a','128k','-movflags','+faststart',str(dest)]
        proc=subprocess.Popen(cmd,stdin=subprocess.PIPE)
        last=None
        with proc.stdin:
            for f in range(t[-1]):
                at,term,cap,focus=beats[bisect_right([b[0] for b in beats],f)-1]
                pulse=(f-at)//2 if at in (t[3],t[4],t[5]) and f-at<14 else -1
                amount=round(p*(1-max(0,1-f/19)**3))
                key=(amount,term,cap,focus,pulse)
                if last!=key:
                    buf=io.BytesIO()
                    layout(info,*key).save(buf,format='PNG',compress_level=1)
                    data=buf.getvalue()
                    last=key
                proc.stdin.write(data)
        if proc.wait():
            raise RuntimeError(dest)
    print(dest.name,flush=True)
    return [dest.name,p,n,apr,round(m,2),round(total,2),round(total-p,2)]

if __name__=='__main__':
    root=Path(sys.argv[1])
    (root/'videos').mkdir(exist_ok=True)
    paths=sorted((root/'voice').glob('*.json'))
    assert len(paths)==20
    with ProcessPoolExecutor(3) as pool:
        results=list(pool.map(render,paths))
    with (root/'examples.csv').open('w',newline='') as file:
        writer=csv.writer(file)
        writer.writerow(['File','USD','Months','APR (%)','Monthly','Total','Interest'])
        writer.writerows(results)
