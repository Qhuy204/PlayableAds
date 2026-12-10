/** Canvas-2D effects layer: fusion swirl, magic ring, egg + cracks, reveal burst, confetti.
 *  Pets/ring/flash/egg render statelessly from sim time; sparkles/confetti are a stateful list. */
export interface FXImages { [pet: string]: HTMLImageElement }

interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; maxLife: number; size: number;
  color: string; kind: 'sparkle' | 'dust' | 'confetti' | 'shard';
  rot: number; vr: number;
}

const CONFETTI_COLORS = ['#ff6b9d', '#ffd93d', '#6bcbff', '#95e67a', '#c58bff', '#ff9d5c'];

function mulberry(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createFX(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!;
  const particles: Particle[] = [];
  let dpr = 1;
  let w = 0, h = 0;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  resize();

  function spawn(p: Partial<Particle> & { x: number; y: number }) {
    particles.push({
      vx: 0, vy: 0, life: 0, maxLife: 1, size: 4, color: '#fff', kind: 'sparkle', rot: 0, vr: 0, ...p,
    } as Particle);
  }

  function burst(x: number, y: number, kind: Particle['kind'], n: number, speed: number, colors = ['#fff']) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      spawn({
        x, y, kind,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s - (kind === 'confetti' ? speed * 0.5 : 0),
        maxLife: kind === 'confetti' ? 1.6 + Math.random() : 0.5 + Math.random() * 0.5,
        size: kind === 'confetti' ? 3 + Math.random() * 4 : 2 + Math.random() * 4,
        color: colors[i % colors.length],
        rot: Math.random() * 6.3, vr: (Math.random() - 0.5) * 12,
      });
    }
  }

  /** Crack paths for the egg: deterministic jagged lines, one more visible per crack count. */
  function eggCracks(cx: number, cy: number, r: number, count: number) {
    const rnd = mulberry(7);
    ctx.strokeStyle = 'rgba(90,60,40,0.85)';
    ctx.lineWidth = Math.max(1.5, r * 0.035);
    ctx.lineCap = 'round';
    for (let c = 0; c < count; c++) {
      const a0 = -Math.PI / 2 + (rnd() - 0.5) * 2.2;
      let x = cx + Math.cos(a0) * r * 0.95;
      let y = cy + Math.sin(a0) * r * 0.95;
      ctx.beginPath();
      ctx.moveTo(x, y);
      const segs = 4 + Math.floor(rnd() * 3);
      let ang = a0 + Math.PI / 2 + (rnd() - 0.5);
      for (let sgm = 0; sgm < segs; sgm++) {
        ang += (rnd() - 0.5) * 1.4;
        const len = r * (0.14 + rnd() * 0.12);
        x += Math.cos(ang) * len;
        y += Math.sin(ang) * len;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  function drawPet(img: HTMLImageElement | undefined, x: number, y: number, size: number, rot = 0, alpha = 1, squash = 1) {
    if (!img) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(1 / squash, squash);
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, -size / 2, -size / 2, size, size);
    ctx.restore();
  }

  let shakeMag = 0;
  const fx = {
    shake(mag: number) { shakeMag = Math.max(shakeMag, mag); },
    /** Decays each frame; main applies it as a random offset on the stage. */
    shakeOffset(dt: number) {
      shakeMag = Math.max(0, shakeMag - dt * 26);
      return shakeMag > 0.2 ? { x: (Math.random() - 0.5) * shakeMag, y: (Math.random() - 0.5) * shakeMag } : { x: 0, y: 0 };
    },
    resize,
    clear() { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h); },
    burst,
    spawn,
    ctx,
    get width() { return w; },
    get height() { return h; },

    /** Fusion swirl. p in [0,1] across the whole fuse phase. Returns nothing; pure draw. */
    drawFusion(p: number, imgA: HTMLImageElement, imgB: HTMLImageElement, cx: number, cy: number, tNow: number) {
      const converge = Math.min(1, p / 0.62); // pets spiral in for the first 62%
      const flashP = Math.min(1, Math.max(0, (p - 0.62) / 0.14)); // flash 62-76%
      const eggP = Math.min(1, Math.max(0, (p - 0.72) / 0.28)); // egg drop 72-100%
      const size = Math.min(w, h) * 0.21;

      // magic ring, growing then collapsing into the flash
      const ringR = (1 - converge * 0.55) * size * 1.5 + size * 0.3;
      const ringA = p < 0.72 ? 0.55 + 0.45 * converge : Math.max(0, 1 - eggP * 2);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let k = 0; k < 3; k++) {
        ctx.strokeStyle = `hsla(${265 + k * 30}, 95%, ${68 + k * 8}%, ${ringA * (0.5 - k * 0.12)})`;
        ctx.lineWidth = 3.5 - k;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR + k * 5, tNow * (2 + k * 0.7), tNow * (2 + k * 0.7) + Math.PI * 1.5);
        ctx.stroke();
      }
      // rune sparks riding the ring
      for (let k = 0; k < 8; k++) {
        const a = tNow * 1.6 + (k / 8) * Math.PI * 2;
        const rx = cx + Math.cos(a) * ringR;
        const ry = cy + Math.sin(a) * ringR;
        ctx.fillStyle = `hsla(${280 + k * 12}, 100%, 80%, ${ringA * 0.9})`;
        ctx.beginPath();
        ctx.arc(rx, ry, 2.5 + Math.sin(tNow * 6 + k) * 1.2, 0, 6.3);
        ctx.fill();
      }
      ctx.restore();

      // speed lines converging as the pets close in
      if (converge > 0.55 && flashP === 0) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const n = 14;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + tNow * 0.4;
          const r0 = size * 2.4;
          const r1 = ringR * 0.9;
          const alpha = (converge - 0.55) * 1.6 * (0.4 + 0.6 * Math.sin(tNow * 9 + i * 2.7));
          if (alpha <= 0) continue;
          const grd = ctx.createLinearGradient(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0, cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
          grd.addColorStop(0, 'rgba(190,150,255,0)');
          grd.addColorStop(1, `rgba(220,190,255,${Math.min(0.7, alpha)})`);
          ctx.strokeStyle = grd;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
          ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
          ctx.stroke();
        }
        ctx.restore();
      }

      // orbiting pets
      if (converge < 1) {
        const orbR = ringR * (1 - converge * 0.85);
        const spin = tNow * (3 + converge * 7);
        const fade = flashP > 0 ? 1 - flashP : 1;
        drawPet(imgA, cx + Math.cos(spin) * orbR, cy + Math.sin(spin) * orbR * 0.85, size, spin * 0.1, fade);
        drawPet(imgB, cx - Math.cos(spin) * orbR, cy - Math.sin(spin) * orbR * 0.85, size, -spin * 0.1, fade);
        if (Math.random() < 0.5) {
          const a = Math.random() * 6.3;
          spawn({
            x: cx + Math.cos(a) * orbR, y: cy + Math.sin(a) * orbR * 0.85,
            vx: (Math.random() - 0.5) * 30, vy: -20 - Math.random() * 30,
            maxLife: 0.7, size: 2 + Math.random() * 3, color: `hsl(${260 + Math.random() * 60},95%,75%)`,
          });
        }
      }

      // flash bloom
      if (flashP > 0 && flashP < 1) {
        const fr = size * 2.6 * flashP;
        const fa = flashP < 0.5 ? flashP * 2 : (1 - flashP) * 2;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, fr);
        g.addColorStop(0, `rgba(255,255,255,${0.95 * fa})`);
        g.addColorStop(0.4, `rgba(200,170,255,${0.55 * fa})`);
        g.addColorStop(1, 'rgba(150,120,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - fr, cy - fr, fr * 2, fr * 2);
        if (flashP > 0.35 && flashP < 0.75) {
          const veil = flashP < 0.55 ? (flashP - 0.35) * 5 : (0.75 - flashP) * 5;
          ctx.fillStyle = `rgba(255,255,255,${Math.min(0.85, veil)})`;
          ctx.fillRect(0, 0, w, h);
        }
      }
      return eggP;
    },

    /** Egg drop + idle wobble. eggP in [0,1] for the drop; after that call drawEggIdle. */
    drawEgg(img: HTMLImageElement, cx: number, dropY: number, restY: number, p: number, _tNow: number) {
      const size = Math.min(w, h) * 0.24;
      const y = dropY + (restY - dropY) * Math.min(1, p * 1.15);
      const bounce = p >= 0.87 ? Math.abs(Math.sin((p - 0.87) * 30)) * (1 - p) * size * 0.5 : 0;
      const squash = p > 0.86 && p < 0.97 ? 1 - Math.sin((p - 0.86) * 28) * 0.18 : 1;
      drawPet(img, cx, y - bounce, size, 0, 1, squash);
    },

    /** Idle egg with cracks + glow leak; wobbles more as cracks grow. */
    drawEggCracking(img: HTMLImageElement, cx: number, cy: number, cracks: number, total: number, _tNow: number, squish: number) {
      const size = Math.min(w, h) * 0.24;
      const wob = Math.sin(_tNow * (2 + cracks * 1.5)) * (0.02 + cracks * 0.014);
      const glow = cracks / total;
      if (glow > 0) {
        const g = ctx.createRadialGradient(cx, cy, size * 0.2, cx, cy, size * 1.2);
        g.addColorStop(0, `rgba(255,230,150,${0.5 * glow})`);
        g.addColorStop(1, 'rgba(255,220,120,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - size * 1.2, cy - size * 1.2, size * 2.4, size * 2.4);
      }
      drawPet(img, cx, cy, size, wob, 1, 1 - squish * 0.2);
      eggCracks(cx, cy, size * 0.42, cracks, );
    },

    /** Reveal spectacle: beams + revealed pet scaling in. p in [0,1]. */
    drawReveal(img: HTMLImageElement, cx: number, cy: number, p: number, tNow: number) {
      const size = Math.min(w, h) * 0.30;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const beams = 10;
      const ba = Math.max(0, 1 - p * 1.4);
      for (let i = 0; i < beams; i++) {
        const a = (i / beams) * Math.PI * 2 + tNow * 1.2;
        const len = size * 3.2 * Math.min(1, p * 3);
        const grd = ctx.createLinearGradient(cx, cy, cx + Math.cos(a) * len, cy + Math.sin(a) * len);
        grd.addColorStop(0, `rgba(255,240,180,${0.5 * ba})`);
        grd.addColorStop(1, 'rgba(255,240,180,0)');
        ctx.strokeStyle = grd;
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
        ctx.stroke();
      }
      ctx.restore();
      // expanding halo rings
      if (p < 0.8) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 2; k++) {
          const hp = Math.min(1, Math.max(0, p * 1.5 - k * 0.25));
          if (hp <= 0 || hp >= 1) continue;
          ctx.strokeStyle = `rgba(255,235,160,${(1 - hp) * 0.7})`;
          ctx.lineWidth = 4 - k * 1.5;
          ctx.beginPath();
          ctx.arc(cx, cy, size * (0.4 + hp * 2.2), 0, 6.3);
          ctx.stroke();
        }
        ctx.restore();
      }
      // rotating star burst behind the pet
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tNow * 0.7);
      ctx.globalAlpha = Math.min(1, p * 2) * 0.5;
      ctx.fillStyle = '#ffe95c';
      ctx.beginPath();
      const spikes = 12;
      for (let i = 0; i < spikes * 2; i++) {
        const r = i % 2 === 0 ? size * 1.05 : size * 0.62;
        const a = (i / (spikes * 2)) * Math.PI * 2;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // pet bounces in: overshoot ease
      const s = p < 0.35 ? p / 0.35 : 1;
      const over = 1 + Math.sin(Math.min(1, p / 0.6) * Math.PI) * 0.22;
      drawPet(img, cx, cy, size * s * over, 0, Math.min(1, p * 3));
    },

    update(dt: number) {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) { particles.splice(i, 1); continue; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.kind === 'confetti' || p.kind === 'shard') p.vy += 240 * dt;
        if (p.kind === 'dust') { p.vx *= 0.9; p.vy *= 0.9; }
        p.rot += p.vr * dt;
      }
    },

    drawParticles() {
      for (const p of particles) {
        const q = 1 - p.life / p.maxLife;
        ctx.save();
        ctx.globalAlpha = q;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.kind === 'confetti' || p.kind === 'shard') {
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        } else {
          ctx.globalCompositeOperation = 'lighter';
          ctx.beginPath();
          ctx.arc(0, 0, p.size * q, 0, 6.3);
          ctx.fill();
        }
        ctx.restore();
      }
    },
    confettiColors: CONFETTI_COLORS,
  };
  return fx;
}

export type FX = ReturnType<typeof createFX>;
