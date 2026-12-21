"""Resolve two public links and prepare a local review project."""
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from html.parser import HTMLParser
from urllib.request import Request,urlopen
from PIL import Image,ImageDraw
import io,json,sys,subprocess as sp,re,shutil
import numpy as np
import cv2

def key(url):
    u=urlparse(url)
    host=(u.hostname or '').removeprefix('www.').removeprefix('m.')
    path=u.path.strip('/').split('/')
    if host=='youtu.be': v=path[0]
    elif host in ['youtube.com','music.youtube.com']:
        v=path[1] if len(path)>1 and path[0] in ('shorts','live','embed') else parse_qs(u.query).get('v',[''])[0]
    else: v=''
    if not re.fullmatch('[a-zA-Z0-9_-]{11}',v): raise ValueError('Expected a YouTube video URL')
    return v

class Listing(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags={}
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='meta' and a.get('property') in ['og:title','og:image']:
            self.tags[a['property']]=a.get('content','')
        if tag=='img' and a.get('alt')=='Icon image':
            self.tags.setdefault('icon',a.get('src',''))

def get(url):
    with urlopen(Request(url,headers={'User-Agent':'Mozilla/5.0','Accept-Language':'en-US'}),timeout=40) as resp:
        return resp.read(12000000)

def store(url,out):
    u=urlparse(url)
    package=parse_qs(u.query).get('id',[''])[0]
    if u.hostname!='play.google.com' or u.path.rstrip('/')!='/store/apps/details' or not re.fullmatch(r'[\w.]+',package):
        raise ValueError('Expected a Google Play app details URL with id=')
    page='https://play.google.com/store/apps/details?id='+package
    listing=Listing()
    listing.feed(get(page+'&hl=en').decode('utf-8'))
    title=re.sub(r'\s*[-–]\s*(?:Apps|Games) on Google Play\s*$','',listing.tags.get('og:title','')).strip()
    icon=listing.tags.get('icon') or listing.tags.get('og:image','')
    if not title or not (urlparse(icon).hostname or '').endswith('.googleusercontent.com'):
        raise ValueError('Check listing availability and verify the app title and icon')
    icon=icon.split('=')[0]+'=s512'
    Image.open(io.BytesIO(get(icon))).convert('RGBA').save(out/'icon.png')
    return dict(app=title,store=page,package=package,icon_url=icon)

def download(v,out):
    url='https://www.youtube.com/watch?v='+v
    # Prefer the isolated package installed next to the project if present.
    if (out/'.deps/yt_dlp').exists():
        exe=[sys.executable,'-m','yt_dlp']
    else:exe=['yt-dlp'] if shutil.which('yt-dlp') else [sys.executable,'-m','yt_dlp']
    import os
    env=os.environ.copy()
    if (out/'.deps/yt_dlp').exists():env['PYTHONPATH']=str(out/'.deps')
    cmd=exe+['--ignore-config','--no-playlist','--js-runtimes','node','--no-progress',
        '-f','bv*[height<=1080]+ba/b[height<=1080]/b/bv','--merge-output-format','mp4',
        '-o',str(out/'source.%(ext)s'),'--print','after_move:filepath','--',url]
    return Path(sp.check_output(cmd,env=env,text=True).strip().splitlines()[-1]).resolve()

def probe(path):
    return json.loads(sp.check_output(['ffprobe','-v','error','-show_format','-show_streams','-of','json',str(path)]))

def save(path,data):
    path.write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')

def sheet(samples,path,ncols=5):
    canvas=Image.new('RGB',(ncols*264,202*((len(samples)+ncols-1)//ncols)),'#101014')
    draw=ImageDraw.Draw(canvas)
    for j,(label,im) in enumerate(samples):
        x=(j%ncols)*264;y=j//ncols*202
        im=im.copy();im.thumbnail((260,176))
        canvas.paste(im,(x+(264-im.width)//2,y+1))
        draw.text((x+5,y+178),label,fill='white')
    canvas.save(path,quality=93)

BEATS=[4,5,3,4,4,4,4,4,4,2,2,4,6]
def scan(src,out,duration):
    # Decode a small continuous proxy for normal runs, seek across distant windows on longplays.
    n=39 if duration>90 else 26
    width=min(duration/n,18)
    candidates=[]; overview=[]
    for j in range(n):
        center=(j+.5)*duration/n
        lo=max(0,center-width/2)
        data=sp.check_output(['ffmpeg','-v','error','-ss',str(lo),'-i',str(src),'-t',str(width),
          '-vf','fps=4,scale=256:176:force_original_aspect_ratio=decrease,pad=256:176:(ow-iw)/2:(oh-ih)/2',
          '-pix_fmt','rgb24','-an','-f','rawvideo','-'])
        frames=np.frombuffer(data,np.uint8).reshape(-1,176,256,3)
        if len(frames)<2:continue
        gray=frames.astype(np.float32).mean(3)
        motion=np.r_[0,np.minimum(np.abs(np.diff(gray,axis=0)),60).mean((1,2))]
        activity=np.minimum(gray.std((1,2))/42,1)*np.minimum((gray>32).mean((1,2))*6,1)
        scores=np.convolve(motion*activity,np.ones(min(5,len(gray))),'same')
        k=int(scores.argmax())
        t=round(lo+(k+.5)/4,3)
        candidates.append((t,float(scores[k]),Image.fromarray(frames[k])))
        overview.append((f'{t:.2f}s',Image.fromarray(frames[k])))
    if not candidates:raise ValueError('No decodable gameplay samples')
    sheet(overview,out/'overview.jpg')
    # Make a conservative proposal. Leave semantic ranking and match cuts to the editor.
    chosen=[]
    for t,s,im in sorted(candidates,key=lambda a:-a[1]):
        start=max(0,min(t-.8,duration-2.45))
        if all(abs(start-old[0])>2.45 for old in chosen):
            chosen.append((start,s,im))
        if len(chosen)==len(BEATS):break
    if len(chosen)<len(BEATS):
        chosen=[(float(x),0,None) for x in np.linspace(0,duration-2.5,len(BEATS))]
        if duration<32:
            chosen=[(float(x),0,None) for x in np.cumsum([0]+BEATS[:-1])*.4]
    else:
        chosen=[chosen[0]]+sorted(chosen[2:],key=lambda x:x[0])+[chosen[1]]
    return [dict(start=round(a[0],3),beats=b,action='',left=None) for a,b in zip(chosen,BEATS)]

def prepare(youtube,google,out,cached=None):
    v=key(youtube)
    out.mkdir(exist_ok=True,parents=True)
    if (out/'plan.json').exists():raise FileExistsError('Use a fresh folder or edit the existing plan.json')
    if (out/'input.txt').exists() and (out/'input.txt').read_text()!=v:raise ValueError('Choose a fresh output directory')
    (out/'input.txt').write_text(v)
    details=store(google,out)
    print(details['app'],flush=True)
    src=Path(cached).resolve() if cached else download(v,out)
    info=probe(src)
    video=next(s for s in info['streams'] if s['codec_type']=='video')
    duration=float(video.get('duration') or info['format']['duration'])
    if duration<20:raise ValueError('Under 20s of source. Adapt the timeline to its real length.')
    w,h=video['width'],video['height']
    print(src,w,h,duration,flush=True)
    cuts=scan(src,out,duration)
    p=dict(youtube='https://www.youtube.com/watch?v='+v,**details,source=src.name if src.parent==out else str(src),
        duration=duration,size=[w,h],game='',brand='',category='',benefits=[],logo=None,field=[0,0,w,h],
        hook=['',''],challenge=['',''],combo='',notice='',accent='auto',style='rpg',music='adventure',audio_gain=.55,
        hits=[24,84,216,312,408,468,504,576],cuts=cuts)
    save(out/'plan.json',p)
    print(out/'overview.jpg',out/'plan.json',flush=True)
