import csv
import json
import subprocess
import sys
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED

from PIL import Image

root=Path(sys.argv[1])
sheet=Image.new('RGB',(5*225,4*400))
story=Image.new('RGB',(5*225,2*400))
with (root/'examples.csv').open() as file:
    rows=list(csv.reader(file))[1:]
assert len(rows)==20
for j in (1,2,3):
    assert len({r[j] for r in rows})==20
for i,(name,p,n,a,m,total,interest) in enumerate(rows):
    path=root/'videos'/name
    info=json.loads((root/'voice'/(path.stem+'.json')).read_text())
    t=info['frames']
    r=float(a)/1200
    monthly=float(p)/sum((1+r)**(-k) for k in range(1,int(n)+1))
    assert [round(x,2) for x in [monthly,monthly*int(n),monthly*int(n)-float(p)]]==list(map(float,[m,total,interest]))
    streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(path)]))['streams']
    v,s=streams
    assert (v['width'],v['height'],v['codec_name'],v['pix_fmt'],v['profile'],v['r_frame_rate'])==(720,1280,'h264','yuv420p','Main','30/1')
    assert s['codec_name']=='aac' and abs(float(s['duration'])-float(v['duration']))<.05
    assert int(v['nb_frames'])==t[-1]
    def grab(frame):
        raw=subprocess.check_output(['ffmpeg','-v','error','-ss',str(frame/30),'-i',str(path),'-frames:v','1','-vf','scale=225:400','-pix_fmt','rgb24','-f','rawvideo','-'])
        return Image.frombytes('RGB',(225,400),raw)
    sheet.paste(grab(t[2]-12),(i%5*225,i//5*400))
    if i in (2,19):
        for j,frame in enumerate([24,t[2]+15,t[3]+20,t[4]+25,t[-1]-6]):
            story.paste(grab(frame),(j*225,0 if i==2 else 400))
sheet.save(root/'preview.jpg',quality=95)
story.save(root/'story.jpg',quality=95)
print('20/20 streams, metadata, unique inputs and payment calculations passed')
with ZipFile(root/'loan-planner-20.zip','x',ZIP_DEFLATED) as z:
    for p in [root/'examples.csv',root/'preview.jpg',root/'story.jpg',*[root/'videos'/r[0] for r in rows]]:
        z.write(p,p.name)
with ZipFile(root/'loan-planner-20.zip') as z:
    assert z.testzip() is None
