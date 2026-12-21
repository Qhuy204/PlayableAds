"""Translate each spoken video to English (whisper-1 translations, timestamped) and re-voice it with OpenAI TTS."""
import json, os, subprocess, sys, tempfile
import urllib.request
sys.stdout.reconfigure(encoding="utf-8")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import envload
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '.'))  # always run relative to kit/
env = envload.load()
KEY, BASE = env["OPENAI_API_KEY"], env.get("OPENAI_BASE_URL", "https://api.openai.com/v1")
VOICE = "nova"

def post_multipart(path, fields, fname, data):
    b = "----b" + os.urandom(8).hex(); parts = []
    for k, v in fields.items():
        parts.append(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    parts.append(f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="{fname}"\r\nContent-Type: audio/mpeg\r\n\r\n'.encode() + data + b"\r\n")
    parts.append(f"--{b}--\r\n".encode())
    req = urllib.request.Request(BASE + path, b"".join(parts), {"Authorization": "Bearer " + KEY, "Content-Type": "multipart/form-data; boundary=" + b})
    return json.load(urllib.request.urlopen(req, timeout=300))

def tts(text, out):
    for model in ("gpt-4o-mini-tts", "tts-1"):
        body = {"model": model, "voice": VOICE, "input": text, "response_format": "mp3"}
        if model == "gpt-4o-mini-tts":
            body["instructions"] = "Friendly, upbeat, warm voice of a young creator showing a cute phone app. Natural pace."
        req = urllib.request.Request(BASE + "/audio/speech", json.dumps(body).encode(), {"Authorization": "Bearer " + KEY, "Content-Type": "application/json"})
        try:
            open(out, "wb").write(urllib.request.urlopen(req, timeout=120).read()); return
        except Exception as e:
            err = str(e)
    raise RuntimeError(err)

def dur(f):
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).decode().strip())

def dub(src, dst):
    tmp = (os.makedirs("src-zip/_stt", exist_ok=True), tempfile.mkdtemp(dir="src-zip/_stt"))[1]
    a = os.path.join(tmp, "a.mp3")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "48k", a], check=True)
    r = post_multipart("/audio/translations", {"model": "whisper-1", "response_format": "verbose_json"}, "a.mp3", open(a, "rb").read())
    segs = [(s["start"], s["end"], s["text"].strip()) for s in r["segments"] if s["text"].strip()]
    # merge very short neighbours into sentences-ish chunks
    merged = []
    for s in segs:
        if merged and s[0] - merged[-1][1] < 0.35 and (merged[-1][1] - merged[-1][0]) < 2.5:
            merged[-1] = (merged[-1][0], s[1], merged[-1][2] + " " + s[2])
        else:
            merged.append(s)
    total = dur(src)
    inputs, filt, mix, duck = ["-i", src], [], ["[bg]"], []
    for i, (s, e, text) in enumerate(merged):
        p = os.path.join(tmp, f"s{i}.mp3"); tts(text, p)
        d = dur(p); slot = max(0.6, (merged[i + 1][0] if i + 1 < len(merged) else total) - s - 0.05)
        tempo = min(1.5, max(1.0, d / slot))
        inputs += ["-i", p]
        filt.append(f"[{i+1}:a]atempo={tempo:.3f},adelay={int(s*1000)}|{int(s*1000)},volume=1.6[v{i}]")
        mix.append(f"[v{i}]")
        duck.append(f"between(t,{max(0,s-0.05):.2f},{e+0.1:.2f})")
    bg = "volume=0.5" if not duck else "volume='if(" + "+".join(duck) + ",0.07,0.55)':eval=frame"
    fc = f"[0:a]{bg}[bg];" + ";".join(filt) + (";" if filt else "") + "".join(mix) + f"amix=inputs={len(mix)}:duration=first:normalize=0,alimiter=limit=0.95[a]"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *inputs, "-filter_complex", fc, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", dst], check=True)
    return [m[2] for m in merged]

if __name__ == "__main__":
    names = sys.argv[1:]
    log = {}
    for n in names:
        dst = "dist/dubbed/" + os.path.splitext(n)[0][:60] + "_EN.mp4"
        try:
            log[n] = dub("src-zip/" + n, dst); print("OK", n[:50], "|", " / ".join(log[n])[:150], flush=True)
        except Exception as e:
            print("FAIL", n[:50], str(e)[:200], flush=True)
    json.dump(log, open("dist/dubbed/_scripts.json", "a" if False else "w", encoding="utf-8"), ensure_ascii=False, indent=1)
