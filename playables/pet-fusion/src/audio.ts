/** Synthesized audio - no audio files. Unlock on first gesture, respect the mute toggle. */
export function createAudio() {
  let ctx: AudioContext | null = null;
  let muted = false;
  let master: GainNode | null = null;

  function ensure(): AudioContext | null {
    if (muted) return null;
    if (!ctx) {
      try {
        ctx = new AudioContext();
        master = ctx.createGain();
        master.gain.value = 0.5;
        master.connect(ctx.destination);
      } catch { return null; }
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  }

  function tone(freq: number, dur: number, type: OscillatorType, vol: number, slide = 0, delay = 0) {
    const c = ensure();
    if (!c || !master) return;
    const t0 = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g).connect(master);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  function noise(dur: number, freq: number, vol: number, delay = 0, sweep = 0) {
    const c = ensure();
    if (!c || !master) return;
    const t0 = c.currentTime + delay;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(freq, t0);
    if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(100, freq + sweep), t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t0);
  }

  return {
    unlock() { ensure(); },
    setMuted(m: boolean) {
      muted = m;
      if (master && ctx) master.gain.value = m ? 0 : 0.5;
    },
    isMuted() { return muted; },
    pick() { tone(520, 0.12, 'triangle', 0.35, 260); },
    deselect() { tone(380, 0.1, 'triangle', 0.25, -120); },
    fuseReady() { tone(660, 0.1, 'sine', 0.25); tone(880, 0.14, 'sine', 0.25, 0, 0.08); },
    fuseStart() {
      noise(1.6, 400, 0.22, 0, 2400); // rising whoosh
      tone(220, 1.7, 'sine', 0.16, 660);
    },
    shimmer() { tone(1320, 0.3, 'sine', 0.1); tone(1760, 0.34, 'sine', 0.08, 0, 0.1); },
    eggLand() { tone(340, 0.18, 'triangle', 0.4, -140); noise(0.1, 900, 0.15); },
    knock(n: number) {
      tone(240 + n * 60, 0.09, 'triangle', 0.42, -80);
      noise(0.06, 1200 + n * 200, 0.12);
    },
    crack() { noise(0.3, 2000, 0.3, 0, -1400); tone(180, 0.25, 'sawtooth', 0.14, -100); },
    reveal() {
      noise(0.5, 3000, 0.25, 0, -2000); // burst
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.28, 0, i * 0.07));
    },
    celebrate() { [784, 988, 1175].forEach((f, i) => tone(f, 0.18, 'sine', 0.2, 0, i * 0.09)); },
    ui() { tone(700, 0.07, 'sine', 0.2); },
  };
}

export type Audio = ReturnType<typeof createAudio>;
