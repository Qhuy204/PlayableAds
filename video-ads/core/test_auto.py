import json
import sys
from pathlib import Path

import cv2
import numpy as np

import auto


def compare(job):
    files = sorted((job/"plans").glob("*.json"))
    plans = [json.loads(f.read_text(encoding="utf8")) for f in files]
    assert len(plans)==2
    hooks = [p["shots"][0]["layers"][0].pop("text") for p in plans]
    assert hooks[0]!=hooks[1] and plans[0]==plans[1]
    selection = json.loads((job/"selection.json").read_text())
    if plans[0].get("filmCredit"):
        assert len(json.loads((job/"transcript.json").read_text())["lines"])>5
        assert any(l["type"]=="sub" for l in plans[0]["shots"][0]["layers"])
    else:
        intervals = selection["selected"]
        assert len(intervals)>=2
        assert all(a["end"]<b["start"] for a,b in zip(intervals,intervals[1:]))
    decoded = []
    for path in files:
        video = auto.s.ROOT/"dist/video-board"/f"plans-{path.stem}-cut.mp4"
        clip = cv2.VideoCapture(str(video))
        frames = []
        for t in (.8,3,5,7,10):
            clip.set(cv2.CAP_PROP_POS_MSEC,t*1000)
            ok,image = clip.read()
            assert ok
            frames.append(cv2.resize(image,(160,90),interpolation=cv2.INTER_AREA))
        clip.release()
        decoded.append(frames)
        audio = auto.decode(video,selection["seconds"],plans[0]["endSeconds"],
                            "-vn","-ar","16000","-ac","1","-f","f32le")
        assert np.max(np.abs(np.frombuffer(audio,"<f4")))>0.05
        if path==files[0]:
            reference_audio = audio
        else:
            assert audio==reference_audio
    # Different hook pixels affect inter-frame compression until the next keyframe.
    psnr = [cv2.PSNR(x,y) for x,y in zip(*decoded)]
    assert psnr[0]<35 and min(psnr[1:])>40,psnr
    print(job.name,"PASS: hooks differ, body matches, audio present, shots:",len(plans[0]["shots"]))


if __name__=="__main__":
    for name in sys.argv[1:]:
        compare(Path(name))
