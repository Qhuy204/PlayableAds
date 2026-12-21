import json, os, subprocess, sys
INTRO, OUTRO = 11.1, 10.2
mid = json.load(open('gen/v/mid.json')); V = list(json.load(open('gen/v/variants.json')))
def ff(*a): subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', *a], check=True)
for k in [x for x in V if x not in sys.argv[1:]]:
    f = f'dist/mooshi-ad-{k}.mp4'; m = mid[k]
    if not os.path.exists(f): print('skip', k); continue
    total = INTRO + m['len'] + OUTRO; tmp = f'dist/_a-{k}.m4a'; out = f'dist/_r-{k}.mp4'
    ff('-i', 'dist/dubbed/base_EN.mp4', '-vn', '-t', str(total), '-c:a', 'aac', '-b:a', '128k', tmp)
    audio = tmp
    if m['dub']:
        d0, d1 = INTRO, INTRO + m['len']; mixed = f'dist/_m-{k}.m4a'
        ff('-i', tmp, '-ss', str(m['start']), '-t', str(m['len']), '-i', m['src'], '-filter_complex',
           f"[0:a]volume='if(between(t,{d0},{d1}),0.12,1)':eval=frame[m];[1:a]aresample=44100,volume=1.2,adelay={int(d0*1000)}|{int(d0*1000)}[v];[m][v]amix=inputs=2:duration=first:normalize=0[a]", '-map', '[a]', '-c:a', 'aac', '-b:a', '128k', mixed)
        audio = mixed
    ff('-i', f, '-i', audio, '-filter_complex', f"[1:a]atrim=0:{total},asetpts=PTS-STARTPTS,afade=t=in:d=0.15,afade=t=out:st={total-0.25}:d=0.25[a]", '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out)
    os.replace(out, f)
    for t in (tmp, f'dist/_m-{k}.m4a'):
        if os.path.exists(t): os.remove(t)
    print('ok', k, flush=True)
