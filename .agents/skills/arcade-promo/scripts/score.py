import numpy as np
from scipy import signal
from scipy.io import wavfile
sr=48000
R=np.random.default_rng(787)
mix=np.zeros((24*sr,2))
tau=2*np.pi
def add(at,x,g=1,p=0):
    a=round(at*sr); b=min(a+len(x),len(mix))
    mix[a:b]+=g*x[:b-a,None]*np.sqrt([1-p,1+p])
def tone(n):return 440*2**((n-69)/12)
def clock(l):return np.arange(round(l*sr))/sr
def filt(x,f,mode='lowpass'):
    return signal.sosfilt(signal.butter(2,f,mode,fs=sr,output='sos'),x)
def noise(t,lo,hi):
    x=filt(R.normal(0,1,len(t)),[lo,hi],'bandpass')
    return x/np.std(x)
def env(t,att=.003,rel=.03):
    return np.minimum(1,t/att)*np.minimum(1,(t[-1]-t)/rel)
def kick(at,g=1):
    t=clock(.34)
    body=np.sin(tau*(49*t+1.85*(1-np.exp(-t*58))))*np.exp(-t*13)
    add(at,np.tanh(1.9*body+.29*noise(t,750,5000)*np.exp(-t*270))*env(t,.0004),.47*g)
def snare(at,g=1):
    t=clock(.29)
    shell=np.sin(tau*(185*t+.91*(1-np.exp(-t*47))))*.76*np.exp(-t*25)
    x=noise(t,830,9500)*np.exp(-t*15)
    add(at,np.tanh((shell+.60*x)*1.4)*env(t,.0005),g*.272)
    add(at+.025,x,.036*g,.7)
def hat(at,g=1,open=False):
    t=clock(.28 if open else .077)
    x=noise(t,6000,14500)*np.exp(-t*(14 if open else 48))
    add(at,x*env(t,.001,.01),.054*g,.28 if int(at*5)%2 else -.25)
def crash(at,g=1):
    t=clock(1.4)
    for p in [-.8,.8]:
        add(at,noise(t,5200,12900)*env(t,.004)*np.exp(-t*3.5),g*.054,p)
def boom(at,g=1):
    t=clock(1.4)
    s=np.sin(tau*(39*t+3*(1-np.exp(-t*17))))*np.exp(-4*t)
    add(at,s*env(t),.36*g)
    for p in (-.65,.65):
        s=noise(t,80,1300)*np.exp(-5*t)+.26*noise(t,1800,8500)*np.exp(-9*t)
        add(at,np.tanh(s)*env(t,.001),.19*g,p)
def guitar(at,n,d,g=1):
    t=clock(d); f=tone(n)
    for p in (-.75,.75):
        a=t*f*(1+.0031*p)+.065*(1-np.exp(-63*t))
        x=sum(np.sin(tau*a*k)*s for k,s in [(1,1),(1.5,.74),(2,.42),(3,.24),(4,.15)])
        x+=.33*noise(t,600,3300)*np.exp(-65*t)
        y=filt(np.tanh(x*3.5),[135,3400],'bandpass')
        add(at,y*env(t,.001,.026)*np.exp(-t*(3 if d<.25 else 1.2)),.12*g,p)
    x=np.sin(np.pi*f*t)+.22*np.sin(tau*f*t)
    add(at,np.tanh(x*1.7)*env(t,.004,.025),.24*g)
def blip(at,n,g=1,d=.13,p=0):
    t=clock(d); a=tone(n)*t
    x=filt(np.tanh(3*(np.sin(tau*a)+.4*np.sin(2*tau*a))),3700)*env(t,.003,.04)*np.exp(-t*5)
    add(at,x,g*.112,p)
    add(at+.2,x,g*.029,-p)
def lift(end,d,g=1):
    t=clock(d)
    add(end-d,noise(t,800,6000)*(t/d)**3*env(t,.08,.015),g*.094)
def melody(at,n,d,g=1,p=0):
    t=clock(d);f=tone(n)
    x=np.sin(tau*f*t)+.24*np.sin(tau*2*f*t)+.09*np.sin(tau*3*f*t)
    add(at,x*env(t,.008,.09)*np.exp(-t*2.2),.13*g,p)

def bass(at,n,d,g=1):
    t=clock(d);f=tone(n)
    x=np.sin(tau*f*t)+.28*np.sin(tau*2*f*t)
    add(at,x*env(t,.008,.05)*np.exp(-t*2),.19*g)

def melodic_score(style):
    # Each arrangement shares the edit grid, with its own harmony and rhythm.
    roots=([48,55,57,53] if style=='adventure' else
           [52,52,55,57] if style=='chiptune' else [48,53,55,53])
    for bar in range(12):
        z=bar*1.6;root=roots[bar%4]
        if style=='sport':
            for k in [0,2,4,6]:kick(z+k*.2,.72)
            for k in [2,6]:snare(z+k*.2,.7)
            steps=[0,3,4,6];notes=[12,14,19,16]
        elif style=='chiptune':
            for k in [0,4]:kick(z+k*.2,.65)
            snare(z+.8,.58)
            steps=list(range(8));notes=[12,19,24,19,15,19,22,19]
        else:
            kick(z,.55);snare(z+.8,.32)
            steps=[0,2,3,4,6];notes=([12,16,19,21,19] if bar%2==0 else [19,16,14,12,14])
        for k in range(0,8,2):hat(z+k*.2,.35)
        for k in [0,4]:bass(z+k*.2,root,.65,.85)
        for k,n in zip(steps,notes):
            if style=='chiptune':blip(z+k*.2,root+n,.75,.15,.18*(-1)**k)
            else:melody(z+k*.2,root+n,.3 if style=='sport' else .38,.82,.2*(-1)**k)

def score(plan,live,path):
    mix.fill(0)
    global R
    R=np.random.default_rng(787)
    for j,x in enumerate(live):
        data=filt(x,110,'highpass')
        add(sum(c['beats'] for c in plan['cuts'][:j])*.4,data*env(clock(len(x)/sr),.007,.018),plan['audio_gain'])
    for k in range(len(plan['combo'])):
        tt=clock(.065)
        add(1.6+.8*k,np.sin(tau*820*tt)*np.exp(-120*tt),.09)
    if plan.get('music','adventure')=='action':
        # Galloping power chords, two four-bar phrases, then a double-time boss run.
        for bar,root in enumerate([40,40,43,45,40,40,48,47,40,43,45]):
            z=bar*1.6
            if bar in (0,4,8,10):crash(z)
            if bar==0:
                guitar(0,40,.7);kick(0);boom(0,.7);snare(.8);kick(1.2)
                guitar(.8,41,.18);guitar(1.2,43,.3);continue
            for k in ([0,3,4,6] if bar>=8 else [0,3,5]):
                kick(z+k*.2,.88 if k else 1)
            for k in [2,6]:snare(z+.2*k)
            for k in range(8):hat(z+k*.2,1 if k%2 else .65,k==7)
            # Alternate palm mutes and sustained chords. The second phrase answers the first.
            riff=[(0,0,.35),(2,0,.14),(3,0,.15),(4,7,.32),(6,3,.16),(7,2,.15)]
            if bar%2==0:riff=[(0,0,.52),(3,0,.16),(4,0,.16),(5,0,.14),(6,2,.34)]
            if bar>=8:riff=[(0,0,.31),(2,0,.13),(3,0,.12),(4,3,.17),(5,0,.15),(6,5,.16),(7,7,.14)]
            for step,semi,d in riff:guitar(z+step*.2,root+semi,d,.95)
            if bar in [3,7,10]:
                for k in [0,1,2]:snare(z+1.30+k*.1,.48+.14*k)
    else:
        melodic_score(plan.get('music','adventure'))
    for k,n in enumerate([76,76,71,71,67,69,67,69,71,76][:len(plan["combo"])]):
        blip(1.6+.8*k,n,1,.116,.21*(-1)**k)
    for f in plan['hits']:boom(f/30,.65 if f<480 else 1)
    for at,d,g in [(1.6,.32,.56),(6.4,.45,.65),(12.8,.9,.9),(16,.36,.58),(19.04,1.28,.95)]:lift(at,d,g)
    # Drop out under the last incoming shot, then resolve on the explosion and logo.
    if plan.get('music','adventure')=='action':
        guitar(17.6,41,.64);kick(17.6)
        for j in range(3):kick(18+j*.2,.6-.13*j)
        crash(19.2);guitar(19.2,40,.7);kick(19.2)
        for at,n,d in [(20,40,.72),(20.8,43,.32),(21.2,45,.3),(21.6,40,1.95)]:
            guitar(at,n,d,.84);kick(at,.8)
        for i,n in enumerate([64,71,76,79,78,74,71,74,76]):
            blip(20+i*.2,n,.92 if i<8 else 1.24,.19 if i<8 else .86,.15*(-1)**i)
        crash(21.6,.8)
    else:
        kick(19.2,.8);boom(19.2,.7)
        for at,n in [(19.2,64),(20,67),(20.8,71),(21.6,76)]:
            melody(at,n,.45 if at<21.6 else 1.2,1)
    # Short stereo room and smooth peak control.
    dry=mix.copy()
    for delay,g in [(.051,.05),(.079,.046),(.115,.036),(.192,.026),(.254,.02)]:
        m=round(delay*sr)
        mix[m:]+=g*dry[:-m,::-1]
    mix[:]*=np.minimum(1,np.arange(len(mix))[::-1]/(sr*.42))[:,None]
    master=.85*np.tanh(1.14*mix)
    wavfile.write(path,sr,(master*.89*32767).astype("<i2"))
