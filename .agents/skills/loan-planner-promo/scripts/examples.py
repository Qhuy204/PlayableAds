import json
import sys
import wave
from pathlib import Path

EXAMPLES = [
    (300,3,18),(400,4,15),(500,6,29),(600,5,12),(700,7,20),
    (800,8,14),(900,9,17),(1000,12,10),(1200,10,16),(1500,15,19),
    (1800,18,11),(2000,20,13),(2500,24,8),(3000,30,9),(3500,36,7),
    (4000,42,21),(5000,48,6),(6000,54,22),(8000,60,5),(10000,72,4)
]
HOOKS = [
    "What would this loan cost you each month?",
    "A smaller monthly payment sounds great. But what's the catch?",
    "How much of your money goes to interest?",
    "Which loan term would you pick?",
]
TAIL = [
    "Loan Planner shows your monthly payment, and how much you'll pay in total.",
    "Now try a shorter term. The monthly payment goes up.",
    "Stretch it out, and you pay less each month, but more in interest.",
    "Compare both numbers before you decide.",
    "Find Loan Planner on Google Play."
]

def words(n):
    under20='zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
    if n<20:
        return under20[n]
    if n<100:
        prefix='zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split()[n//10]
        rest=n%10
    else:
        unit=1000 if n>=1000 else 100
        prefix=words(n//unit)+(' thousand' if unit==1000 else ' hundred')
        rest=n%unit
    return prefix+(' '+words(rest) if rest else '')

def narrate(root,models):
    sys.path.insert(0,str(models/'.tts'))
    import numpy as np
    from kokoro_onnx import Kokoro
    model=Kokoro(str(models/'kokoro.onnx'),str(models/'voices.bin'))
    cache={}
    root.mkdir(parents=True,exist_ok=True)
    for i,(amount,term,apr) in enumerate(EXAMPLES):
        stem=f'{i+1:02d}-{amount}usd-{term}mo-{apr}apr'
        example=f"Let's try {words(amount)} dollars over {words(term)} months, at {words(apr)} percent A P R."
        lines=[HOOKS[i%4],example,*TAIL]
        frames=[]
        with wave.open(str(root/(stem+'.wav')),'wb') as out:
            out.setparams((1,2,24000,0,'NONE','NONE'))
            for line in lines:
                if line not in cache:
                    signal,rate=model.create(line,voice='af_heart',speed=1.02,lang='en-us')
                    assert rate==24000
                    cache[line]=(np.clip(signal,-1,1)*30000).astype('<i2').tobytes()
                frames.append(round(out.tell()/800))
                out.writeframes(cache[line])
                out.writeframes(bytes(9600))
            out.writeframes(bytes(28800))
            frames.append(round(out.tell()/800))
        info=dict(amount=amount,term=term,apr=apr,frames=frames,lines=lines,hook=i%4)
        (root/(stem+'.json')).write_text(json.dumps(info,indent=2))
        print(stem,frames,flush=True)

if __name__=='__main__':
    narrate(Path(sys.argv[1]),Path(sys.argv[2]).resolve())
