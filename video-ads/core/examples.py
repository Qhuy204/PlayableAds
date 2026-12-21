"""Build two review cuts from the documented local sources."""
import json
import sys
import wave
from pathlib import Path

import numpy as np
from PIL import Image

import studio as s


def pulse(path, seconds):
    rate = 48000
    audio = np.zeros(round(seconds*rate))
    for i in range(int(seconds*2)):
        freq = [293.66,440,554.37,659.25,493.88,440,369.99,329.63][i%8]
        t = np.arange(min(rate,len(audio)-i*rate//2))/rate
        tone = np.sin(2*np.pi*t*freq)+.35*np.sin(4*np.pi*t*freq)
        audio[i*rate//2:i*rate//2+len(t)] += tone*np.minimum(1,t*100)*np.exp(-5*t)
    with wave.open(str(path),"wb") as f:
        f.setparams((1,2,rate,0,"NONE","NONE"))
        f.writeframes((audio*19000).astype("<i2").tobytes())


def caller(media,job):
    p = s.plan("com.tranquilmind.calliq.caller","block","9:16")
    p.update(icon=str(media/"call0.png"),cta="Explore Calliq",music="pulse.wav",musicGain=.85,
             evidence="Internal review. Calliq Google Play US listing and screenshots 1 and 5. Confirm distribution rights.",
             references=json.loads((media/"sources.json").read_text()),
             palette=["#092447","#90eaff","#f9fdff"])
    pulse(job/"pulse.wav",12)
    Image.new("RGB",(720,1280),"#092447").save(job/"ink.png")
    p["shots"]=[
        dict(source="ink.png",seconds=2,caption="",layers=[
            dict(type="phone",text="Missed call",detail="(202) 555-0148",scale=.78,y=.54),
            dict(type="title",text="Call back or block?",y=.12),
            {"type":"wipe","color":"#f5f9ff","in":1.78}]),
        dict(source=str(media/"call1.png"),seconds=3.5,caption="",layers=[
            {"type":"focus","color":"#064ad5","x":.67,"y":.54,"radius":.088,"in":.7,"out":2.45}]),
        dict(source=str(media/"call5.png"),seconds=3.5,caption="",push=1.025,
             transition="dip")]
    return p


def film(media):
    p = s.plan("com.tranquiltmt.amethia","cliffhanger","16:9")
    p.update(brand="Tears of Steel",cta="Watch the film at mango.blender.org",endSeconds=4,
             evidence="Independent film promo, not an app catalog claim. Adapted CC BY 3.0.",
             filmCredit="(CC) Blender Foundation | mango.blender.org",
             references=["https://mango.blender.org/sharing/",
                         "https://download.blender.org/demo/movies/ToS/tears_of_steel_720p.mov"],
             palette=["#101018","#f2bc88","#fff5e6"])
    lines = [(0,1.4,"Why don't you just admit that"),
             (1.4,3.5,"you're freaked out by my robot hand?"),
             (3.6,5.8,"I'm not freaked out by... it's..."),
             (6,7.2,"All right! Fine!"),(7.2,8.2,"I'm freaked out!"),
             (8.2,10,"I have nightmares that I'm being chased..."),
             (10,11.6,"by these giant robotic claws of death..."),
             (11.6,14.5,"Whatever, Thom. We're done.")]
    layers = [{"type":"sub","text":line,"in":start,"out":end,"y":.92,"size":34}
              for start,end,line in lines]
    p["shots"]=[dict(source=str(media/"film.mov"),start=30.8,seconds=16,caption="",
                     layers=layers+[{"type":"shutter","in":15.64,"color":"#101018"}])]
    return p


if __name__=="__main__":
    media,job = [Path(x).resolve() for x in sys.argv[1:]]
    job.mkdir(parents=True)
    s.write(job/"calliq.json",caller(media,job))
    s.write(job/"film.json",film(media))
