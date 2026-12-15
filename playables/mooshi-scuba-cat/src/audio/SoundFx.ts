/** Procedural game SFX and a small original loop; audio starts only after a real user gesture. */
export class SoundFx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private muted = false;
  private unlocked = false;
  private noise: AudioBuffer | null = null;
  private scheduled = 0;
  private musicTimer = 0;
  private nextMusicAt = 0;
  private musicStep = 0;
  private musicNotes = 0;

  private context(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext;
      if (!Ctx) return null;
      try {
        this.ctx = new Ctx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.9;
        this.master.connect(this.ctx.destination);
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0;
        this.musicGain.connect(this.master);
      } catch { return null; }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  unlock(): void {
    this.unlocked = true;
    if (this.context()) this.startMusic();
  }

  preview(): void {
    this.tone(660, 0.18, 'triangle', 0.34);
    this.tone(880, 0.18, 'sine', 0.28, 0.08);
  }

  debug(): { state: string; muted: boolean; scheduled: number; musicNotes: number; musicRunning: boolean } {
    return { state: this.ctx?.state ?? 'not-created', muted: this.muted, scheduled: this.scheduled, musicNotes: this.musicNotes, musicRunning: !!this.musicTimer };
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.025);
    if (muted) this.stopMusic();
    else if (this.unlocked) { this.context(); this.startMusic(); }
  }

  duckMusic(ducked: boolean): void {
    if (this.musicGain && this.ctx) this.musicGain.gain.setTargetAtTime(ducked ? 0.07 : 0.36, this.ctx.currentTime, 0.25);
  }

  suspend(): void {
    this.stopMusic();
    if (this.ctx?.state === 'running') void this.ctx.suspend().catch(() => {});
  }
  resume(): void {
    if (!this.muted && this.ctx?.state === 'suspended') {
      void this.ctx.resume().then(() => this.startMusic()).catch(() => {});
    }
  }

  private startMusic(): void {
    const ctx = this.ctx, music = this.musicGain;
    if (!this.unlocked || this.muted || !ctx || !music || this.musicTimer) return;
    music.gain.setTargetAtTime(0.36, ctx.currentTime, 0.65);
    this.nextMusicAt = ctx.currentTime + 0.06;
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const until = this.ctx.currentTime + 0.18;
      while (this.nextMusicAt < until) {
        this.musicBeat(this.nextMusicAt, this.musicStep++);
        this.nextMusicAt += 0.62;
      }
    }, 80);
  }

  private stopMusic(): void {
    if (this.musicTimer) window.clearInterval(this.musicTimer);
    this.musicTimer = 0;
    if (this.musicGain && this.ctx) this.musicGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
  }

  private musicBeat(at: number, step: number): void {
    const roots = [130.81, 110, 87.31, 98]; // C, A minor, F, G
    const melody = [523.25, 659.25, 783.99, 659.25, 587.33, 783.99, 659.25, 523.25,
      493.88, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 493.88];
    const bar = Math.floor(step / 4) % roots.length;
    const beat = step % 4;
    const root = roots[bar];
    this.musicTone(root * (beat === 0 ? 1 : 2), at, beat === 0 ? 0.52 : 0.28, beat === 0 ? 0.18 : 0.11);
    if (beat !== 3) this.musicTone(melody[step % melody.length], at + 0.035, 0.24, 0.1, 'sine');
    this.musicNotes++;
  }

  private musicTone(freq: number, at: number, duration: number, volume: number, type: OscillatorType = 'triangle'): void {
    const ctx = this.ctx, bus = this.musicGain;
    if (!ctx || !bus) return;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.035);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain).connect(bus);
    osc.start(at); osc.stop(at + duration + 0.02);
  }

  select(tool: string): void {
    const notes: Record<string, number> = { hammer: 392, axe: 330, bomb: 220, wand: 660, feather: 587, ice: 740 };
    const f = notes[tool] ?? 440;
    this.tone(f, 0.17, 'triangle', 0.3);
    this.tone(f * 1.25, 0.16, 'sine', 0.24, 0.075);
  }

  tap(step: number): void {
    this.tone(180 + step * 30, 0.13, 'triangle', 0.34);
    this.noiseBurst(0.08, 0.065);
  }

  success(secret: boolean): void {
    const notes = secret ? [587, 784, 988, 1175] : [523, 659, 784];
    notes.forEach((f, i) => this.tone(f, 0.21, 'sine', 0.25, i * 0.095));
  }

  fail(): void {
    this.tone(260, 0.18, 'triangle', 0.28);
    this.tone(174, 0.26, 'sine', 0.24, 0.12);
    this.noiseBurst(0.14, 0.075);
  }

  private tone(freq: number, duration: number, type: OscillatorType, volume: number, delay = 0): void {
    const ctx = this.context(), master = this.master;
    if (!ctx || !master) return;
    const start = ctx.currentTime + delay;
    this.scheduled++;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(master);
    osc.start(start); osc.stop(start + duration + 0.02);
  }

  private noiseBurst(duration: number, volume: number): void {
    const ctx = this.context(), master = this.master;
    if (!ctx || !master) return;
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.16), ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = this.noise; filter.type = 'lowpass'; filter.frequency.value = 1100;
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    src.connect(filter).connect(gain).connect(master);
    src.start(); src.stop(ctx.currentTime + duration);
  }
}
