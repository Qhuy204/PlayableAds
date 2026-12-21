"""Local, frame-timed ad edits. All media paths resolve relative to the plan."""
import argparse
import csv
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageColor, ImageDraw, ImageFont, ImageOps

import motion as tracks

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SIZES = {"9:16": (720, 1280), "4:5": (720, 900), "1:1": (720, 720), "16:9": (1280, 720)}
LOOKS = {
    "mint": ("#092d32", "#78f6bf"), "red": ("#380f23", "#ff886c"),
    "gold": ("#362536", "#ffd37a"), "blue": ("#102858", "#8edfff"),
    "paper": ("#f2e9d6", "#993c29"), "noir": ("#181722", "#dcb5ff")
}
STYLES = {
    "cinema": ("lower", "fade", "cut"),
    "headline": ("upper", "slide", "cut"),
    "editorial": ("lower", "slide", "dip"),
    "plain": ("lower", "hold", "cut"),
}
STYLE_GROUPS = {
    "cinema": "shock revenge identity cliffhanger question play retro practice",
    "headline": "reveal block sms clean private arrival zone swing island pov demo challenge",
    "editorial": "recap chapters compare repeat sign edit route hatch cards zodiac transform collection",
}


def table(path):
    result = {}
    with path.open(encoding="utf8") as f:
        for row in csv.DictReader(f, delimiter="|", restkey="extra"):
            if "beats" in row:
                row["beats"] = [row["beats"], *row.pop("extra", [])]
            if row["id"] in result:
                raise ValueError(row["id"])
            result[row["id"]] = row
    return result


APPS = table(HERE.parent / "app-registry/apps.csv")
RECIPES = table(ROOT / "templates/video-ads/recipes.csv")


def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("x", encoding="utf8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


def plan(package, recipe, ratio):
    app, r = APPS[package], RECIPES[recipe]
    if app["category"] != r["category"]:
        raise ValueError("Wrong category for " + recipe)
    shots = [dict(seconds=int(t), caption=line, start=0, source="")
             for t, line in zip(r["seconds"].split(), r["beats"], strict=True)]
    style = next((k for k,v in STYLE_GROUPS.items() if recipe in v.split()),"plain")
    return dict(app=package, brand=app["name"], recipe=recipe, ratio=ratio, look=r["look"],style=style,
                cta="Explore the app", icon="", music="", voice="", shots=shots,
                endSeconds=3, evidence="", references=[])


def text(draw, line, xy, width, size, color, font):
    for n in range(size, 11, -1):
        face = ImageFont.truetype(font, n)
        if draw.textlength(line, face) <= width:
            draw.text(xy, line, color, face, anchor="mm")
            return
    raise ValueError("Shorten caption: " + line)


def illustration(d, category, i, x, y, a, ink, bg):
    # Vector boards are intentionally distinct from real device screens.
    if category == "caller":
        for r in (115, 145, 175):
            d.circle((x, y), r, outline=a, width=3)
        d.circle((x, y), 90, a)
        d.arc((x-58, y-58, x+58, y+58), 95, 175, bg, 19)
        for dx, dy in [(-49, 4), (-4, 49)]:
            d.rounded_rectangle((x+dx-14, y+dy-12, x+dx+14, y+dy+12), 7, bg)
        if i:
            d.circle((x+80, y-62), 38, ink)
            d.line([(x+62,y-62),(x+76,y-49),(x+99,y-76)], bg, 8)
    elif category == "drama":
        d.circle((x+70, y-48), 126, a)
        for k in range(7):
            d.polygon([(x-220+k*54,y+156),(x-166+k*54,y-180),
                       (x-151+k*54,y-180),(x-205+k*54,y+156)], bg)
        dx = x - 63 + 40*i
        d.circle((dx, y-24), 39, ink)
        d.rounded_rectangle((dx-71,y+20,dx+71,y+151), 55, ink)
        d.rectangle((x-220,y+119,x+220,y+160), bg)
    else:
        for j in range(3):
            u, v = x-155+110*j, y-106+26*((j+i)%3)
            d.rounded_rectangle((u,v,u+95,v+173),18,a if j == i%3 else ink)
            d.circle((u+48,v+52),23,bg)
            d.line((u+18,v+122,u+77,v+122),bg,6)


def direction(p, shot):
    style = shot.get("style", p.get("style", "plain"))
    position, entrance, transition = STYLES[style]
    cy = float(shot.get("captionY", .17 if position == "upper" else .77))
    anchor = float(shot.get("anchorY", .5))
    if not .1 <= cy <= .9 or not 0 <= anchor <= 1:
        raise ValueError("captionY must be 0.1..0.9 and anchorY 0..1")
    return style, cy, anchor, shot.get("entrance", entrance), shot.get("transition", transition)


def card(p, index, draft, size, folder):
    w,h = size
    end = index == len(p["shots"])
    shot = {} if end else p["shots"][index]
    look = p.get("look","noir")
    palette = shot.get("palette",p.get("palette"))
    if palette is None:
        palette = (*LOOKS[look], "#191927" if look=="paper" else "#fffaf1")
    bg,a,ink = palette
    im = Image.new("RGBA", size, bg if end or draft else (0,0,0,0))
    d = ImageDraw.Draw(im)
    fontpath = shot.get("font",p.get("font"))
    font = str(folder / fontpath) if fontpath else "segoeuib.ttf"
    x,y = w//2,h//2
    app = APPS[p["app"]]
    if end:
        if p.get("filmCredit"):
            text(d,p["brand"],(x,y-83),w*.88,76,ink,"georgiab.ttf")
            text(d,p["cta"],(x,y+8),w*.86,38,a,font)
            text(d,p["filmCredit"],(x,y+120),w*.91,26,ink,font)
            text(d,"Adapted excerpt / CC BY 3.0",(x,y+164),w*.88,22,ink,font)
            return im
        if p.get("icon"):
            icon = ImageOps.contain(Image.open(folder / p["icon"]).convert("RGBA"), (136,136))
            im.alpha_composite(icon,(x-icon.width//2,y-94-icon.height//2))
        else:
            d.circle((x,y-94),64,a)
            text(d,p["brand"][0],(x,y-98),105,78,bg,font)
        text(d,p["brand"],(x,y+16),w*.86,53,ink,font)
        d.rounded_rectangle((x-230,y+81,x+230,y+166),42,a)
        text(d,p["cta"],(x,y+120),410,34,bg,font)
        store = "App Store" if app["platform"]=="ios" else "Google Play"
        text(d,store,(x,y+213),400,25,ink,font)
    else:
        if draft:
            illustration(d,app["category"],index,x,y-30,a,ink,bg)
            text(d,p["brand"],(x,h*.15),w*.85,29,a,font)
            for j in range(len(p["shots"])):
                u = x - len(p["shots"])*28 + 56*j
                d.rounded_rectangle((u,h*.89,u+46,h*.89+6),3,a if j==index else ink)
        line = p["shots"][index]["caption"]
        if line:
            style, fraction, *_ = direction(p,shot)
            cy = h*(.77 if draft else fraction)
            if not draft and shot.get("bare"):
                pass
            elif not draft and style=="cinema":
                d.rectangle((0,cy-48,w,cy+48),(0,0,0,174))
                ink = "#ffffff"
            elif not draft and style=="editorial":
                d.rectangle((w*.04,cy-44,w*.96,cy+44),bg)
                d.rectangle((w*.04,cy-44,w*.055,cy+44),a)
            elif not draft:
                if style=="headline":
                    bg,ink = a,bg
                d.rounded_rectangle((w*.04,cy-42,w*.96,cy+42),18,bg)
            text(d,line,(x,cy),w*.87,54 if draft else 39,ink,font)
    if draft:
        text(d,"STORYBOARD    /    %02d" % (index+1),(x,h*.06),w*.85,19,a,font)
    return im


def run(*args):
    subprocess.run(["ffmpeg","-v","error","-nostdin","-n",*map(str,args)], check=True)


def probe(path):
    return json.loads(subprocess.check_output(["ffprobe","-v","error","-show_streams",
        "-show_format","-of","json",str(path)]))


def verify(path, size, frames):
    streams = probe(path)["streams"]
    v = next(s for s in streams if s["codec_type"]=="video")
    audio = next(s for s in streams if s["codec_type"]=="audio")
    if ((v["width"],v["height"]) != size or v["codec_name"]!="h264" or
            v["pix_fmt"]!="yuv420p" or int(v["nb_frames"])!=frames or
            v["avg_frame_rate"]!="30/1" or audio["codec_name"]!="aac" or
            abs(float(audio["duration"])-frames/30)>.1):
        raise ValueError(f"MP4 QA failed: {path}")
    run("-xerror","-i",path,"-f","null","-")


def render(path, board, draft):
    p = json.loads(path.read_text(encoding="utf-8-sig"))
    folder = path.resolve().parent
    plan(p["app"],p["recipe"],p["ratio"])
    size = w,h = SIZES[p["ratio"]]
    if not p["shots"] or not p["brand"].strip() or not p["cta"].strip():
        raise ValueError("Empty plan")
    if not draft and not p["evidence"].strip():
        raise ValueError("Document listing, claims and footage rights in evidence first")
    name = folder.name + "-" + path.stem + ("-board" if draft else "-cut")
    if not all(c.isalnum() or c in "_-" for c in name):
        raise ValueError("Use simple plan filenames")
    board.mkdir(parents=True,exist_ok=True)
    if any(board.glob(name+".*")):
        raise FileExistsError(name)
    args, filters, pieces, cues = [], [], [], []
    total = inputs = 0
    with tempfile.TemporaryDirectory() as tmp:
        for i, shot in enumerate(p["shots"]+[dict(seconds=p["endSeconds"],caption=p["cta"])]):
            _, _, anchor, entrance, transition = direction(p,shot)
            if entrance not in ("hold","fade","slide") or transition not in ("cut","dip"):
                raise ValueError("Unknown entrance or transition")
            frames = round(shot["seconds"]*30)
            if frames < 15:
                raise ValueError("Each beat needs at least 0.5 seconds")
            cues.append({"time":total/30,"label":shot["caption"]})
            total += frames
            seconds = frames/30
            png = Path(tmp)/f"{i}.png"
            plate_image = card(p,i,draft,size,folder)
            layers = [] if draft else shot.get("layers",[])
            if layers:
                png = png.with_suffix(".mov")
                font = shot.get("font",p.get("font"))
                tracks.encode(png,plate_image,layers,frames,str(folder/font) if font else "segoeuib.ttf")
                entrance = "hold"
            else:
                plate_image.save(png)
            if not layers and not draft and i<len(p["shots"]) and entrance=="fade":
                args.extend(["-loop","1","-framerate","30","-t",str(seconds)])
            args.extend(["-i",png])
            image = inputs
            inputs += 1
            audio = "anullsrc=r=48000:cl=stereo"
            if not draft and i<len(p["shots"]):
                src = folder / shot["source"]
                start = shot.get("start",0)
                still = src.suffix.lower() in (".jpg",".jpeg",".webp",".png")
                if still:
                    meta = {"streams":[]}
                    args.extend(["-loop","1","-framerate","30","-t",str(seconds),"-i",src])
                else:
                    meta = probe(src)
                    video = next(s for s in meta["streams"] if s["codec_type"]=="video")
                    if start<0 or start+seconds>float(video.get("duration") or meta["format"]["duration"])+.001:
                        raise ValueError(f"Shot {i+1} outside source")
                    args.extend(["-ss",str(start),"-t",str(seconds),"-i",src])
                bg = shot.get("background",p.get("background","#000000"))
                fit = f"scale={w}:{h}:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1"
                source = f"[{inputs}:v]fps=30,tpad=stop_mode=clone:stop_duration=0.1"
                if still and shot.get("push"):
                    zoom = float(shot["push"])
                    if not 1 < zoom <= 2:
                        raise ValueError("push must be in (1,2]")
                    with Image.open(src) as asset:
                        sw,sh = asset.size
                    source += (f",scale=iw*2:ih*2,zoompan=z='1+{zoom-1}*on/{frames}':"
                               f"x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':s={sw}x{sh}:d=1:fps=30")
                if bg == "blur" or isinstance(bg,dict):
                    if bg == "blur":
                        filters.append(f"{source},split=2[back{i}][front{i}]")
                        back,front = f"[back{i}]",f"[front{i}]"
                    else:
                        # One still behind the full, uncropped moving source.
                        plate = Path(tmp)/f"plate{i}.png"
                        with Image.open(folder/bg["image"]) as art:
                            ImageOps.fit(art.convert("RGB"),size).save(plate)
                        args.extend(["-loop","1","-framerate","30","-t",str(seconds),"-i",plate])
                        back,front = f"[{inputs+1}:v]",source+","
                    effect = ",boxblur=20:2,eq=brightness=-0.18" if bg=="blur" else ""
                    filters.extend([f"{back}scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},setsar=1{effect}[plate{i}]",
                                    f"{front}{fit}[fit{i}]",
                                    f"[plate{i}][fit{i}]overlay=(W-w)/2:(H-h)*{anchor}:shortest=1[base{i}]"])
                else:
                    color = bytes(ImageColor.getrgb(bg)[:3]).hex()
                    filters.append(f"{source},{fit},pad={w}:{h}:(ow-iw)/2:(oh-ih)*{anchor}:color=0x{color}[base{i}]")
                label = f"[{image}:v]"
                if entrance=="fade":
                    filters.append(f"{label}format=rgba,fade=in:d=0.2:alpha=1[label{i}]")
                    label = f"[label{i}]"
                y = "max(0,24-120*t)" if entrance=="slide" else "0"
                motion = f"[base{i}]{label}overlay=0:'{y}':shortest={'1' if entrance=='fade' else '0'}"
                if transition=="dip":
                    motion += f",fade=out:st={seconds-.13}:d=0.13"
                if not shot.get("mute") and any(s["codec_type"]=="audio" for s in meta["streams"]):
                    audio = f"[{inputs}:a]aresample=48000,aformat=channel_layouts=stereo,apad"
                inputs += 2 if isinstance(bg,dict) else 1
            else:
                motion = (f"[{image}:v]zoompan=z='1+0.025*on/{frames}':x='iw/2-iw/zoom/2':"
                          f"y='ih/2-ih/zoom/2':d={frames}:s={w}x{h}:fps=30")
                if draft:
                    audio = f"sine=f={330+i*55}:r=48000:d=0.16,afade=t=out:d=0.16,apad"
            filters.extend([f"{motion},format=yuv420p,setsar=1,trim=end_frame={frames},setpts=PTS-STARTPTS[v{i}]",
                            f"{audio},atrim=duration={seconds},asetpts=PTS-STARTPTS[a{i}]"])
            pieces.append(f"[v{i}][a{i}]")
        filters.append("".join(pieces)+f"concat=n={len(pieces)}:v=1:a=1[v][original]")
        mix = ["[original]"]
        for key,gain in [("music",.16),("voice",1)]:
            if p.get(key):
                gain = float(p.get(key+"Gain",gain))
                if not 0 <= gain <= 4:
                    raise ValueError("Audio gain must be 0..4")
                args.extend(["-i",folder/p[key]])
                filters.append(f"[{inputs}:a]volume={gain}[{key}]")
                inputs+=1
                mix.append(f"[{key}]")
        filters.append("".join(mix)+f"amix=inputs={len(mix)}:duration=first:normalize=0,alimiter=limit=0.94:latency=1[a]")
        output = Path(tmp)/"cut.mp4"
        run(*args,"-filter_complex",";".join(filters),"-map","[v]","-map","[a]",
            "-c:v","libx264","-preset","veryfast","-crf","18","-r","30","-c:a","aac",
            "-movflags","+faststart",output)
        verify(output,size,total)
        run("-ss","0.3","-i",output,"-frames:v","1","-vf","scale=480:-2",board/(name+".jpg"))
        shutil.copyfile(output,board/(name+".mp4"))
        write(board/(name+".json"),dict(id=name,brand=p["brand"],recipe=p["recipe"],
            ratio=p["ratio"],draft=draft,seconds=total/30,cues=cues))
        print("PASS", name, total, "frames",flush=True)


def main():
    cli = argparse.ArgumentParser()
    cmds = cli.add_subparsers(required=True,dest="cmd")
    cmds.add_parser("catalog")
    init = cmds.add_parser("init")
    init.add_argument("app",choices=APPS)
    init.add_argument("recipe",help="recipe ID or all")
    init.add_argument("folder",type=Path)
    init.add_argument("--ratio",choices=SIZES,default="9:16")
    batch = cmds.add_parser("render")
    batch.add_argument("folder",type=Path)
    batch.add_argument("--draft",action="store_true")
    batch.add_argument("--board",type=Path,default=ROOT/"dist/video-board")
    args = cli.parse_args()
    if args.cmd=="catalog":
        print(json.dumps([dict(**app,plans=[plan(app["id"],key,"9:16")
            for key,r in RECIPES.items() if r["category"]==app["category"]])
            for app in APPS.values()]))
    elif args.cmd=="init":
        for key,r in RECIPES.items():
            if args.recipe==key or (args.recipe=="all" and r["category"]==APPS[args.app]["category"]):
                write(args.folder/(key+".json"),plan(args.app,key,args.ratio))
        if args.recipe!="all" and args.recipe not in RECIPES:
            cli.error("Unknown recipe")
    else:
        paths = [args.folder] if args.folder.is_file() else sorted(args.folder.glob("*.json"))
        if not paths:
            cli.error("No plans found")
        for path in paths:
            render(path,args.board,args.draft)


if __name__=="__main__":
    main()
