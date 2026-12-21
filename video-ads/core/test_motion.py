import json
import sys
from pathlib import Path

import cv2

import studio as s


def check(out):
    out.mkdir(parents=True,exist_ok=False)
    styles = json.loads((s.ROOT/"templates/video-ads/direction.json").read_text())
    s.run("-f","lavfi","-i","color=0x345069:s=720x1280:d=2:r=30",out/"plate.mp4")
    for key, package, recipe in [("caller","com.tranquilmind.calliq.caller","reveal"),
                                 ("drama","com.tranquiltmt.amethia","shock")]:
        p = s.plan(package,recipe,"9:16")
        p.update(evidence="Motion test",shots=[dict(seconds=2,source="plate.mp4",
                  start=0,caption="",layers=styles[key])])
        path = out/(key+".json")
        s.write(path,p)
        s.render(path,out/"preview",False)
        cap = cv2.VideoCapture(str(out/"preview"/f"{out.name}-{key}-cut.mp4"))
        frames = []
        for n in [1,21,50,59]:
            cap.set(cv2.CAP_PROP_POS_FRAMES,n)
            ok, image = cap.read()
            assert ok
            frames.append(cv2.resize(image,(180,320)))
        assert cv2.absdiff(frames[0],frames[1]).mean() > 1
        assert cv2.absdiff(frames[2],frames[3]).mean() > 10
        cv2.imwrite(str(out/(key+".jpg")),cv2.hconcat(frames))
        cap.release()


if __name__=="__main__":
    check(Path(sys.argv[1]))
