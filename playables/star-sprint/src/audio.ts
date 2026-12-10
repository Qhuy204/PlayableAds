/**
 * Sound, synthesized with Web Audio: no audio files ship in the ad.
 * The AudioContext is created by unlock(), which main.ts calls from the first gameplay touch.
 */
export type Sfx = 'whoosh' | 'ding' | 'thud' | 'chord' | 'endcard' | 'start';

/** One voice: frequency sweep f0 -> f1 over `dur` seconds, starting `at` seconds from now. */
type Note = { f0: number; f1: number; dur: number; at: number; gain: number; type: OscillatorType };

const n = (f0: number, f1: number, dur: number, at = 0, gain = 0.5, type: OscillatorType = 'sine'): Note => ({ f0, f1, dur, at, gain, type });

const BANK: Record<Sfx, Note[]> = {
  start: [n(340, 690, 0.16, 0, 0.4, 'triangle'), n(680, 1030, 0.12, 0.09, 0.3, 'triangle')],
  whoosh: [n(900, 300, 0.1, 0, 0.16, 'sawtooth')],
  ding: [n(1047, 1568, 0.1, 0, 0.4, 'triangle'), n(2093, 2093, 0.06, 0.02, 0.16)],
  thud: [n(160, 55, 0.2, 0, 0.6, 'triangle'), n(90, 45, 0.16, 0.01, 0.4)],
  chord: [n(523, 523, 0.12, 0, 0.4, 'triangle'), n(659, 659, 0.12, 0.1, 0.4, 'triangle'), n(784, 784, 0.12, 0.2, 0.4, 'triangle'), n(1047, 1047, 0.35, 0.3, 0.45, 'triangle')],
  endcard: [n(659, 659, 0.3, 0, 0.3), n(988, 988, 0.4, 0.05, 0.22)],
};

/** No sound repeats faster than about three times a second. */
const MIN_GAP = 0.3;

export class Sound {
  ctx: AudioContext | null = null;
  muted = false;
  private master: GainNode | null = null;
  private last: Partial<Record<Sfx, number>> = {};
  private noiseBuf: AudioBuffer | null = null;
  private readonly volume: number;

  constructor(volume: number) {
    this.volume = volume;
  }

  /** Call from inside a user gesture. Safe to call again. */
  unlock(): void {
    if (this.ctx) return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.5);
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null;
    }
  }

  get state(): string | null {
    return this.ctx ? this.ctx.state : null;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : this.volume;
  }

  suspend(): void {
    void this.ctx?.suspend().catch(() => {});
  }

  resume(): void {
    void this.ctx?.resume().catch(() => {});
  }

  /** Filtered noise sweep, layered under the tonal bank for movement sounds. */
  private noise(dur: number, f0: number, f1: number, gainValue: number, at = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    const now = ctx.currentTime;
    const t0 = now + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(f0, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, f1), t0 + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(gainValue, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  play(name: Sfx, scale = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const last = this.last[name];
    if (last !== undefined && now - last < MIN_GAP) return;
    this.last[name] = now;
    if (name === 'whoosh') this.noise(0.14, 1400, 300, 0.3);
    if (name === 'start') this.noise(0.4, 500, 2400, 0.2);
    if (name === 'thud') this.noise(0.16, 300, 90, 0.4);
    if (name === 'chord') this.noise(0.5, 900, 3500, 0.12, 0.25);
    for (const note of BANK[name]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = now + note.at;
      osc.type = note.type;
      osc.frequency.setValueAtTime(note.f0, t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, note.f1), t0 + note.dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(note.gain * scale, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + note.dur);
      osc.connect(gain).connect(this.master);
      osc.start(t0);
      osc.stop(t0 + note.dur + 0.02);
    }
  }
}
