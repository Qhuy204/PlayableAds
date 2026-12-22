"""Resolve two public links and prepare a local review project."""
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from html.parser import HTMLParser
from urllib.request import Request,urlopen
from PIL import Image,ImageDraw
import io,json,sys,subprocess as sp,re,shutil
import numpy as np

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
BEAT=.4

def finder():
    """The shared highlight finder in video-ads/core, wherever this skill is installed."""
    for base in [*Path(__file__).resolve().parents,Path.cwd(),*Path.cwd().parents]:
        folder=base/'video-ads/core'
        if (folder/'highlights.py').exists():
            sys.path.insert(0,str(folder))
            import highlights
            return highlights
    raise FileNotFoundError('Need video-ads/core/highlights.py. Run from the workspace that contains it.')

def hit_beat(beats):
    # The hit lands on a beat, with setup before it and at least as much result after it.
    return max(1,beats//2)

def arrange(found,duration):
    """Put real hits in the slots: strongest opens, second closes, the rest in source order."""
    longest=max(BEATS)*BEAT
    best=[v for v in found if v['peak']+.4<duration][:len(BEATS)]
    order=best[:1]+sorted(best[2:],key=lambda v:v['peak'])
    order+= [None]*(len(BEATS)-1-len(order))+([best[1]] if len(best)>1 else [None])
    cuts=[]
    for v,beats in zip(order,BEATS):
        start=0 if v is None else max(0,min(v['peak']-hit_beat(beats)*BEAT,duration-beats*BEAT))
        cuts.append(dict(start=round(start,3),beats=beats,action='',left=None,peak=v and v['peak']))
    used=[c['start'] for c in cuts if c['peak'] is not None]
    for c in cuts:
        if c['peak'] is not None:continue
        spots=[t for t in np.arange(0,duration-longest,.25) if all(abs(t-u)>=longest for u in used)]
        if not spots:break
        c['start']=round(float(max(spots,key=lambda t:min([abs(t-u) for u in used] or [0]))),3)
        used.append(c['start'])
    else:
        ordered=sorted(cuts,key=lambda c:c['start'])
        if all(a['start']+a['beats']*BEAT<=b['start'] for a,b in zip(ordered,ordered[1:])):return cuts
    # Short source: 13 separate hits do not fit. Cover it in order and keep the hits that fall inside.
    slack=max(0,duration-sum(BEATS)*BEAT)/len(BEATS)
    at=0;cuts=[]
    for beats in BEATS:
        size=beats*BEAT
        inside=[v for v in found if at+.3<=v['peak']<=at+size-.35]
        cuts.append(dict(start=round(at,3),beats=beats,action='',left=None,peak=inside[0]['peak'] if inside else None))
        at+=size+slack
    return cuts

def impacts(cuts,found,limit=8):
    """Output frames (30 fps) of the strongest real hits, for the flash and boom."""
    score={v['peak']:v['score'] for v in found}
    at=0;hits=[]
    for c in cuts:
        if c.get('peak') is not None:hits.append((score[c['peak']],round((at+c['peak']-c['start'])*30)))
        at+=c['beats']*BEAT
    return sorted(max(0,min(599,f)) for _,f in sorted(hits,reverse=True)[:limit])

def scan(src,out,duration):
    # Reads every second of the source. Proposal only: the editor checks moments.jpg and decides.
    found=finder().scan(src,out)['moments']
    cuts=arrange(found,duration)
    empty=sum(c['peak'] is None for c in cuts)
    if empty:print(f'{empty} of {len(cuts)} cuts have no detected hit: choose them yourself from overview.jpg',flush=True)
    return cuts,impacts(cuts,found)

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
    cuts,hits=scan(src,out,duration)
    p=dict(youtube='https://www.youtube.com/watch?v='+v,**details,source=src.name if src.parent==out else str(src),
        duration=duration,size=[w,h],game='',brand='',category='',benefits=[],logo=None,field=[0,0,w,h],
        hook=['',''],challenge=['',''],combo='',notice='',accent='auto',style='rpg',music='adventure',audio_gain=.55,
        hits=hits,cuts=cuts)
    save(out/'plan.json',p)
    print(out/'moments.jpg',out/'overview.jpg',out/'plan.json',flush=True)
