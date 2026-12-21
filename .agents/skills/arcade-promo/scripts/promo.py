"""CLI for an agent-directed arcade campaign. All projects live outside the skill."""
import argparse,sys,json,subprocess as sp
from contextlib import ExitStack
from pathlib import Path
from PIL import Image
import numpy as np
import cv2
import media,art,score,direction
import layout as editorial

def read(p):
    return json.loads((p/'plan.json').read_text(encoding='utf-8-sig'))
def frame(src,t):
    import io
    b=sp.check_output(['ffmpeg','-v','error','-ss',str(t),'-i',str(src),'-frames:v','1','-f','image2pipe','-c:v','png','-'])
    return Image.open(io.BytesIO(b)).convert('RGB')

def check(p):
    def rect(r):
        x,y,w,h=r
        if not (x>=0 and y>=0 and w>0 and h>0 and x+w<=p['size'][0] and y+h<=p['size'][1]):
            raise ValueError('Crop exceeds the source frame')
    rect(p['field'])
    if 'brand' in p:
        if not p['brand'].strip() or not p['category'].strip():raise ValueError('Identify the advertised app and category')
        rows=p['benefits']
        if not rows or rows[0][0]!=0 or any(type(t)!=int or not 0<=t<600 or not u.strip() or not v.strip() for t,u,v in rows) or any(b[0]<=a[0] for a,b in zip(rows,rows[1:])):raise ValueError('Check product messages and frame order')

    if p.get('style','rpg') not in direction.STYLES:raise ValueError('Unknown style')
    if p.get('music','adventure') not in direction.MUSIC:raise ValueError('Unknown music')
    if p['logo']:rect(p['logo']['rect'])
    if not p['game'].strip() or not all(len(p[k])==2 and all(s.strip() for s in p[k]) for k in ['hook','challenge']):
        raise ValueError('Set game, hook and challenge after viewing the source')
    if not 0<=p['audio_gain']<=1:raise ValueError('audio_gain out of range')
    if len(p['combo'])>10 or set(p['combo'])-set('UDLRBA'):raise ValueError('Invalid combo')
    if sum(c['beats'] for c in p['cuts'])!=50:raise ValueError('Cuts must total 50 beats')
    if any(type(f)!=int or not 0<=f<600 for f in p['hits']):raise ValueError('Check impact frames')
    intervals=[]
    for c in p['cuts']:
        t,b=c['start'],c['beats']
        if type(b)!=int or b<1 or not 0<=t<=p['duration']-.4*b+.001:raise ValueError(c)
        if c['left'] is not None and not 0<=c['left']<=1:raise ValueError(c)
        if not c['action'].strip():raise ValueError('Describe and verify each action')
        if any(t<end-.001 and t+.4*b>start+.001 for start,end in intervals):raise ValueError('Repeated source ranges')
        intervals.append((t,t+.4*b))

def designs(root,p,src):
    icon=Image.open(root/'icon.png').convert('RGB')
    title=None
    if p['logo']:
        x,y,w,h=p['logo']['rect']
        title=frame(src,p['logo']['time']).crop((x,y,x+w,y+h))
    samples=[]
    for c in p['cuts']:
        samples.append(frame(src,c['start']+c['beats']*.2))
    x,y,w,h=p['field']
    palette=art.palette(p,[im.crop((x,y,x+w,y+h)) for im in samples])
    media.save(root/'direction.json',dict(style=p.get('style','rpg'),music=p.get('music','adventure'),palette=palette))
    layouts=[editorial.Layout(p,icon,title,t) for t in (True,False)]
    for layout in layouts:
        images=[]
        n=0
        for c,im in zip(p['cuts'],samples):
            img=layout.compose(im,c,n+6*c['beats'])
            n+=12*c['beats']
            images.append(img.resize((layout.w//4,layout.h//4)))
        images.append(layout.end(74).resize(images[0].size))
        w,h=images[0].size
        review=Image.new('RGB',(5*w,h*((len(images)+4)//5)))
        for j,a in enumerate(images):review.paste(a,(j%5*w,j//5*h))
        review.save(root/f'proof-{layout.w}.jpg',quality=94)
    return layouts

def verify(folder):
    report=[]
    for w,h in [(1080,1920),(1296,1620)]:
        path=folder/f'arcade-{w}x{h}.mp4'
        info=media.probe(path)
        v,a=info['streams']
        if (v['width'],v['height'],v['codec_name'],a['codec_name'])!=(w,h,'h264','aac') or any(abs(float(s['duration'])-24)>.04 for s in (v,a)):
            raise ValueError('Invalid stream metadata')
        cap=cv2.VideoCapture(str(path));n=0;alerts=[];shots=[]
        while True:
            ok,img=cap.read()
            if not ok:break
            if n<600 and img[h//2-210:h//2+140].mean()<2:alerts.append(n)
            if n in [0,24,48,107,108,167,216,265,336,360,411,480,575,599,624,719]:
                shots.append(Image.fromarray(cv2.cvtColor(img,cv2.COLOR_BGR2RGB)).resize((w//4,h//4)))
            n+=1
        cap.release()
        if n!=720:raise ValueError(f'Bad decode {n} frames')
        review=Image.new('RGB',(w,h))
        for j,im in enumerate(shots):review.paste(im,(j%4*(w//4),j//4*(h//4)))
        review.save(folder/f'qa-{w}.jpg',quality=93)
        report.append(dict(file=path.name,frames=n,bytes=path.stat().st_size,dark_frames=alerts))
    media.save(folder/'verify.json',report)
    print(report)

def build(root,name):
    p=read(root);check(p)
    src=root/p['source']
    layouts=designs(root,p,src)
    if not name:return
    if not name.replace('-','').replace('_','').isalnum():raise ValueError('Invalid export name')
    folder=root/name
    folder.mkdir()
    media.save(folder/'plan.json',p)
    info=media.probe(src)
    audio=any(s['codec_type']=='audio' for s in info['streams'])
    def seek(c):return ['ffmpeg','-v','error','-ss',str(c['start']),'-i',str(src)]
    live=[]
    for c in p['cuts']:
        n=c['beats']*19200
        a=np.zeros(n)
        if audio and p['audio_gain']:
            buf=sp.check_output(seek(c)+['-t',str(n/48000),'-vn','-ac','1','-ar','48000','-f','f32le','-'])
            x=np.frombuffer(buf,np.float32)[:n]
            a[:len(x)]=x
        live.append(a)
    score.score(p,live,folder/'mix.wav')
    with ExitStack() as stack:
        jobs=[]
        for l in layouts:
            cmd=['ffmpeg','-v','error','-nostdin','-n','-f','rawvideo','-pix_fmt','rgb24','-s',f'{l.w}x{l.h}',
                 '-framerate','30','-i','-','-i',str(folder/'mix.wav'),'-vf','scale=out_color_matrix=bt709,format=yuv420p',
                 '-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-c:v','libx264','-threads','5',
                 '-preset','fast','-crf','16','-c:a','aac','-b:a','256k','-movflags','+faststart',str(folder/f'arcade-{l.w}x{l.h}.mp4')]
            jobs.append((l,stack.enter_context(sp.Popen(cmd,stdin=sp.PIPE))))
        f=0
        w,h=p['size']
        for c in p['cuts']:
            print(f,c['start'],c['action'],flush=True)
            cmd=seek(c)+['-vf','fps=30','-frames:v',str(c['beats']*12),'-pix_fmt','rgb24','-an','-f','rawvideo','-']
            with sp.Popen(cmd,stdout=sp.PIPE) as dec:
                for k in range(c['beats']*12):
                    b=dec.stdout.read(w*h*3)
                    if len(b)!=w*h*3:raise RuntimeError('Source ended early. Move the cut inwards.')
                    img=Image.frombytes('RGB',(w,h),b)
                    for l,job in jobs:job.stdin.write(l.compose(img,c,f).tobytes())
                    f+=1
                if dec.wait():raise RuntimeError('decode')
        for l,job in jobs:
            for k in range(120):job.stdin.write(l.end(k).tobytes())
            job.stdin.close()
        for l,job in jobs:
            if job.wait():raise RuntimeError('encode')
    verify(folder)

if __name__=='__main__':
    cli=argparse.ArgumentParser()
    sub=cli.add_subparsers(dest='mode',required=True)
    prep=sub.add_parser('prepare')
    prep.add_argument('youtube');prep.add_argument('google');prep.add_argument('folder',type=Path)
    prep.add_argument('--source',type=Path)
    for mode in ['proof','render','verify','inspect']:
        parser=sub.add_parser(mode)
        parser.add_argument('folder',type=Path)
        if mode=='render':parser.add_argument('--name',default='cut-01')
        if mode=='inspect':parser.add_argument('seconds',nargs='+',type=float)
    opt=cli.parse_args()
    root=opt.folder.resolve()
    if opt.mode=='prepare':media.prepare(opt.youtube,opt.google,root,opt.source)
    elif opt.mode=='verify':verify(root)
    elif opt.mode=='inspect':
        src=root/read(root)['source']
        media.sheet([(str(t),frame(src,t)) for t in opt.seconds],root/'detail.jpg',4)
    else:build(root,getattr(opt,'name',None))
