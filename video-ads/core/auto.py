"""Offline shot selection, optional subtitle correction and controlled hook tests."""
import argparse
import json
import os
import re
import subprocess
import wave
from pathlib import Path

import numpy as np

import highlights
import studio as s
from inspect_cut import audit


def decode(src, offset, length, *args):
    return subprocess.check_output(["ffmpeg","-v","error","-ss",str(offset),"-t",str(length),
                                    "-i",str(src),*args,"pipe:1"])


def transcript(audio, model, language):
    from faster_whisper import WhisperModel
    engine = WhisperModel(model,device="cpu",compute_type="int8",local_files_only=True)
    segments,info = engine.transcribe(audio,language=language,vad_filter=True,
                                      word_timestamps=True,beam_size=3)
    return [dict(start=float(seg.start),end=float(seg.end),text=seg.text.strip(),
                 confidence=round(float(np.mean([w.probability for w in seg.words])),3))
            for seg in segments if seg.words],info.language


def subtitles(file, offset, length):
    def seconds(text):
        h,m,sec,ms = map(int,re.split("[:,.]",text))
        return 3600*h+60*m+sec+ms/1000-offset
    lines = []
    for block in re.split(r"\n\s*\n",file.read_text(encoding="utf-8-sig").strip()):
        _,time,*text = block.splitlines()
        a,b = map(seconds,time.split(" --> "))
        if 0<=a<b<=length:
            lines.append(dict(start=a,end=b,text=" ".join(text)))
    return lines


def metrics(src, offset, length, audio):
    raw = decode(src,offset,length,"-an","-vf","fps=4,scale=96:54,format=gray","-f","rawvideo")
    video = np.frombuffer(raw,np.uint8).reshape(-1,96*54).astype(np.float32)
    motion = np.abs(np.diff(video,axis=0,prepend=video[:1])).mean(axis=1)
    # Surges in picture and sound, not a busy average. Scene changes are not action.
    surge = highlights.signals(src,offset,length,audio=len(audio)>0)["total"]
    surge = surge[:len(surge)//2*2].reshape(-1,2).max(axis=1)
    activity = np.zeros(len(video))
    n = min(len(video),len(surge))
    activity[:n] = np.minimum(surge[:n]/max(float(surge.max()),.3),1)
    return activity,motion


def payoff(x):
    """The strongest hit that still has setup before it and its result after it."""
    a,b = min(2,len(x)//4),len(x)-min(3,len(x)//4)
    late = float(x[b:].max()) if b<len(x) else 0
    inside = float(x[a:b].max())
    return inside-.5*max(0,late-inside)


def peaks(activity, gap=16, limit=24):
    left,found = np.array(activity,dtype=float),[]
    while len(left) and len(found)<limit and left.max()>.25:
        k = int(left.argmax())
        found.append(dict(peak=k/4,score=float(left[k])))
        left[max(0,k-gap):k+gap+1] = 0
    return found


def windows(activity, motion, lines, target, length):
    # Dialogue windows only begin/end on utterance boundaries. Silent captures
    # use large visual changes, then fall back to a rolling time grid.
    if lines:
        spans = []
        for i,line in enumerate(lines):
            a = max(0,line["start"]-.12,lines[i-1]["end"] if i else 0)
            for j in range(i,len(lines)):
                b = min(length,lines[j]["end"]+.1,
                        lines[j+1]["start"] if j+1<len(lines) else length)
                if b-a>target*1.22 and j>i:
                    break
                if b-a>=.6:
                    spans.append((a,b,lines[i:j+1]))
    else:
        starts = [0]+[i/4 for i,x in enumerate(motion) if x>22]
        starts += list(range(1,int(length),max(1,int(target/2))))
        # Leave the result on screen: the hit sits past the middle, not on the last frame.
        starts += [max(0,min(length-target,m["peak"]-.6*target)) for m in peaks(activity)]
        spans = [(a,min(length,a+target),[]) for a in sorted(set(starts)) if length-a>=.6]
    ranked = []
    for a,b,group in spans:
        x = activity[int(a*4):int(b*4)]
        if not len(x):
            continue
        hook = bool(group and re.search(r"[?!]",group[0]["text"]))
        score = float(.9*payoff(x)+.3*x.mean()+.22*hook-.8*abs(1-(b-a)/target))
        if group:
            coverage = sum(l["end"]-l["start"] for l in group)/(b-a)
            score += .48*coverage + .14*("?" in group[0]["text"])
        ranked.append(dict(start=round(a,3),end=round(b,3),score=round(score,4),
                           peak=round((int(a*4)+int(np.argmax(x)))/4,2),lines=group))
    if not ranked:
        raise ValueError("No usable shot")
    return sorted(ranked,key=lambda v:-v["score"])


def captions(group,start,seconds):
    layers = []
    for line in group:
        words = line["text"].split()
        chunks = []
        for word in words:
            if not chunks or len(chunks[-1])+len(word)>42:
                chunks.append(word)
            else:
                chunks[-1] += " "+word
        a,b = max(0,line["start"]-start),min(seconds,line["end"]-start)
        for i,text in enumerate(chunks):
            if b>a:
                layers.append({"type":"sub","text":text,"y":.91,"size":33,
                               "in":a+(b-a)*i/len(chunks),"out":a+(b-a)*(i+1)/len(chunks)})
    return layers


def voice(path,text,delay,hold):
    env = dict(os.environ,CUT_SPEECH=text,CUT_AUDIO=str(path.with_suffix(".raw.wav")))
    script = """$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Speech
    $v=New-Object System.Speech.Synthesis.SpeechSynthesizer
    $v.SetOutputToWaveFile($env:CUT_AUDIO);$v.Speak($env:CUT_SPEECH);$v.Dispose()"""
    subprocess.run(["powershell.exe","-NoProfile","-NonInteractive","-Command",script],env=env,check=True)
    with wave.open(env["CUT_AUDIO"]) as src, wave.open(str(path),"wb") as dst:
        if src.getnframes()/src.getframerate()>hold:
            raise ValueError("Voice longer than CTA; shorten copy or increase endSeconds")
        dst.setparams(src.getparams())
        dst.writeframes(bytes(round(delay*src.getframerate())*src.getsampwidth()*src.getnchannels()))
        dst.writeframes(src.readframes(src.getnframes()))


def build(cfg, job):
    src = Path(cfg["source"]).resolve()
    meta = s.probe(src)
    offset = cfg.get("offset",0)
    length = float(meta["format"]["duration"])-offset
    length = min(length,cfg.get("length",length))
    target = min(cfg.get("target",12),length)
    hooks = cfg["hooks"]
    if offset<0 or target<1 or not hooks or len(set(hooks))!=len(hooks):
        raise ValueError("Check range and unique hooks")
    category = s.APPS[cfg["app"]]["category"]
    if category not in ("caller","drama"):
        raise ValueError("Auto direction supports caller and drama")
    job.mkdir(parents=True)
    audio = np.array([],dtype=np.float32)
    if any(stream["codec_type"]=="audio" for stream in meta["streams"]):
        audio = np.frombuffer(decode(src,offset,length,"-vn","-ac","1","-ar","16000","-f","f32le"),"<f4")
    lines,language = [],None
    if len(audio) and cfg.get("transcribe",True):
        lines,language = transcript(audio,cfg.get("model","small"),cfg.get("language"))
    s.write(job/"transcript.json",dict(offset=offset,language=language,lines=lines))
    if cfg.get("srt"):
        lines = subtitles(Path(cfg["srt"]),offset,length)
        if not lines:
            raise ValueError("No reference subtitles in range")
    activity,motion = metrics(src,offset,length,audio)
    ranked = windows(activity,motion,lines,target,length)
    s.write(job/"ranking.json",dict(offset=offset,candidates=ranked[:20]))
    selected = [ranked[0]]
    if cfg.get("montage"):
        selected = select_montage(activity,motion,lines,target,length)
    duration = sum(round((b-a)*30) for a,b in ranges(selected,motion))/30
    if category=="drama":
        recipe = "question" if any("?" in l["text"] for v in selected for l in v["lines"]) else "cliffhanger"
    else:
        recipe = "block" if cfg.get("feature")=="block" else "reveal"
    p = s.plan(cfg["app"],recipe,cfg.get("ratio","9:16"))
    for key in ["evidence","filmCredit","brand","cta","icon","music","musicGain","endSeconds","references","palette"]:
        if key in cfg:
            p[key] = str(Path(cfg[key]).resolve()) if key in ("icon","music") and cfg[key] else cfg[key]
    if cfg.get("voiceText"):
        wavefile = job/"voice.wav"
        voice(wavefile,cfg["voiceText"],duration,p["endSeconds"])
        p.update(voice=str(wavefile.resolve()),voiceGain=cfg.get("voiceGain",1))
    shots = []
    for begin,end in ranges(selected,motion):
        labels = [l for l in lines if l["start"]>=begin-.001 and l["end"]<=end+.034]
        layers = captions(labels,begin,end-begin)
        shots.append(dict(source=str(src),start=offset+begin,seconds=end-begin,
                          caption="",layers=layers,mute=cfg.get("mute",False)))
    s.write(job/"selection.json",dict(offset=offset,selected=selected,seconds=duration))
    plans = job/"plans"
    for i,hook in enumerate(hooks):
        intro = {"type":"chapter" if category=="drama" else "title","text":hook,
                 "y":cfg.get("hookY",.12),"out":min(2,shots[0]["seconds"]),"size":42}
        p["shots"] = [dict(shots[0],layers=[intro,*shots[0]["layers"]]),*shots[1:]]
        s.write(plans/f"{job.name}-{i+1:02d}.json",p)
    print(recipe,offset+selected[0]["start"],duration,len(shots),"shots",len(hooks),"variants")


def select_montage(activity,motion,lines,target,length):
    chosen = []
    if not lines and length<=90:
        # Short screen capture: first, best and last screen.
        # A swipe has two edges. Start on the settled state, not mid-swipe.
        changes = [i/4 for i,x in enumerate(motion) if x>22]
        stable = []
        for i,t in enumerate(changes):
            until = changes[i+1] if i+1<len(changes) else length
            a,b = t+.25,min(until-.18,t+.25+target/3)
            if b-a>=1.5:
                score = payoff(activity[int(a*4):int(b*4)])
                stable.append(dict(start=a,end=b,peak=t,score=score,lines=[]))
        if len(stable)>=3:
            return [stable[0],max(stable[1:-1],key=lambda item:item["score"]),stable[-1]]
    for v in windows(activity,motion,lines,target/3,length):
        if v["end"]-v["start"]<max(1,target/6):
            continue
        if all(v["end"]<=c["start"] or v["start"]>=c["end"] for c in chosen):
            chosen.append(v)
        if len(chosen)==3:
            break
    if len(chosen)<2:
        return windows(activity,motion,lines,target,length)[:1]
    return sorted(chosen,key=lambda v:v["start"])


def ranges(selected,motion):
    for item in selected:
        start = item["start"]
        duration = int((item["end"]-start)*30+.0001)/30
        last = 0
        for j,m in enumerate(motion):
            local = round((j/4-start)*30)/30
            if (m>22 and local-last>=1.5 and duration-local>=1.5 and
                    not any(l["start"]<start+local<l["end"] for l in item["lines"])):
                yield start+last,start+local
                last = local
        yield start+last,start+duration


if __name__=="__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("brief",type=Path)
    cli.add_argument("job",type=Path)
    cli.add_argument("--render",action="store_true")
    args = cli.parse_args()
    build(json.loads(args.brief.read_text(encoding="utf-8-sig")),args.job)
    if args.render:
        for path in sorted((args.job/"plans").glob("*.json")):
            board = s.ROOT/"dist/video-board"
            s.render(path,board,False)
            audit(board/f"plans-{path.stem}-cut.mp4",args.job/"qa")
