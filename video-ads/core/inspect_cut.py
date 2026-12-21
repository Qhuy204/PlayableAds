import json
import re
import subprocess
import sys
from pathlib import Path

import cv2

import studio as s


def audit(file, out):
    meta = json.loads(file.with_suffix(".json").read_text(encoding="utf8"))
    timeline = [cue["time"] for cue in meta["cues"]]+[meta["seconds"]]
    s.verify(file,s.SIZES[meta["ratio"]],round(timeline[-1]*30))
    times = set()
    for a,b in zip(timeline,timeline[1:]):
        times.update([a+.12,(a+b)/2,b-.14])
    times.update(range(1,int(timeline[-1])))
    video = cv2.VideoCapture(str(file))
    thumbs = []
    for t in sorted(times):
        video.set(cv2.CAP_PROP_POS_FRAMES,round(t*30))
        ok,frame = video.read()
        if not ok:
            raise ValueError(t)
        width = 160 if frame.shape[0]>frame.shape[1] else 300
        thumb = cv2.resize(frame,(width,round(width*frame.shape[0]/frame.shape[1])))
        cv2.putText(thumb,f"{t:.2f}",(4,15),0,.44,(0,240,255),1)
        thumbs.append(thumb)
    video.release()
    cols = 6 if width==160 else 4
    while len(thumbs)%cols:
        thumbs.append(thumbs[-1])
    sheet = cv2.vconcat([cv2.hconcat(thumbs[i:i+cols]) for i in range(0,len(thumbs),cols)])
    out.mkdir(parents=True,exist_ok=True)
    if not cv2.imwrite(str(out/(file.stem+".jpg")),sheet):
        raise OSError(out)
    log = subprocess.run(["ffmpeg","-i",str(file),"-vn","-af","ebur128=peak=true",
                          "-f","null","-"],capture_output=True,check=True).stderr.decode(errors="replace")
    loudness = float(re.findall(r"I:\s+([-\d.inf]+) LUFS",log)[-1])
    peak = float(re.findall(r"Peak:\s+([-\d.inf]+) dBFS",log)[-1])
    print(file.name,loudness,"LUFS",peak,"dBTP",len(times),"frames sampled")
    if not -35<loudness<-8 or peak>0:
        raise ValueError("Review audio levels")
    s.write(out/(file.stem+".json"),dict(lufs=loudness,truePeak=peak,samples=sorted(times)))


if __name__=="__main__":
    for name in sys.argv[2:]:
        audit(Path(name),Path(sys.argv[1]))
