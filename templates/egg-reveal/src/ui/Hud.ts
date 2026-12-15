/**
 * The HUD layer (DOM over the canvas): headline, instruction bubble, tutorial glove, progress bar, result banners, CTA buttons, mute. Pure presentation: gameplay
 * (M4) decides what to show and calls these methods.
 */
import { COPY, richText } from '../config/copy.ts';
import { PET_FRAMES } from '../assets/pets/index.ts';
import { TRENDING_FRAMES } from '../assets/trending/index.ts';

export type Gesture = 'point' | 'tap' | 'swipe-down' | 'swipe-side' | 'drag' | 'hold';

/** Original cartoon glove, pointing up. Outline pass then fill pass gives one clean silhouette. */
const GLOVE_SVG = `<svg viewBox="0 0 120 150" aria-hidden="true">
<defs><linearGradient id="gf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#e4dcfa"/></linearGradient>
<linearGradient id="gc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe48a"/><stop offset="1" stop-color="#f0a52a"/></linearGradient></defs>
<g class="g-shapes" stroke="#5a2db0" stroke-width="10" stroke-linejoin="round" fill="#5a2db0">
<rect x="39" y="8" width="23" height="70" rx="11.5"/><ellipse cx="30" cy="84" rx="11" ry="19" transform="rotate(-32 30 84)"/>
<rect x="30" y="56" width="64" height="58" rx="24"/><circle cx="70" cy="62" r="12"/><circle cx="83" cy="68" r="11"/><circle cx="91" cy="80" r="9.5"/>
<rect x="36" y="108" width="52" height="30" rx="9"/></g>
<g class="g-fill" fill="url(#gf)">
<rect x="39" y="8" width="23" height="70" rx="11.5"/><ellipse cx="30" cy="84" rx="11" ry="19" transform="rotate(-32 30 84)"/>
<rect x="30" y="56" width="64" height="58" rx="24"/><circle cx="70" cy="62" r="12"/><circle cx="83" cy="68" r="11"/><circle cx="91" cy="80" r="9.5"/>
<rect x="36" y="108" width="52" height="30" rx="9" fill="url(#gc)"/></g>
<g fill="none" stroke="#8d6ad8" stroke-width="3" stroke-linecap="round"><path d="M64 70 q6 4 12 2"/><path d="M78 76 q6 4 11 2"/><path d="M40 118 h44" stroke="#c98418"/></g>
<ellipse cx="46" cy="22" rx="4" ry="8" fill="#fff" opacity=".9"/>
</svg>`;

const SPEAKER_ON = '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="#fff"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';
const SPEAKER_OFF = '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4z" fill="#fff"/><path d="M16.5 9.5l5 5m0-5l-5 5" stroke="#fff" stroke-width="2" stroke-linecap="round"/></svg>';

/** A shaded gold star: lit fill, darker rim, an inner bevel line and a highlight, like the egg's emblem. */
const STAR_SVG = `<svg viewBox="0 0 100 100" aria-hidden="true"><defs>
<radialGradient id="sg" cx="40%" cy="30%" r="75%"><stop offset="0" stop-color="#fffbe0"/><stop offset=".45" stop-color="#ffd84a"/><stop offset="1" stop-color="#f09a1c"/></radialGradient></defs>
<path d="M50 6 L62 37 L95 38 L69 58 L79 91 L50 72 L21 91 L31 58 L5 38 L38 37 Z" fill="url(#sg)" stroke="#a85c0e" stroke-width="6" stroke-linejoin="round"/>
<path d="M50 20 L58 41 L80 42 L63 55 L69 77 L50 64 L31 77 L37 55 L20 42 L42 41 Z" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2.5" stroke-linejoin="round"/>
<ellipse cx="42" cy="34" rx="7" ry="4.5" fill="#fff" opacity=".85" transform="rotate(-25 42 34)"/></svg>`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement, html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (html) e.innerHTML = html;
  parent.appendChild(e);
  return e;
}

export class Hud {
  readonly root: HTMLElement;
  readonly headline: HTMLElement;
  readonly bubble: HTMLElement;
  readonly hand: HTMLElement;
  readonly progress: HTMLElement;
  readonly banner: HTMLElement;
  readonly burst: HTMLElement;
  readonly mute: HTMLButtonElement;
  readonly ctaBox: HTMLElement;
  readonly cta: HTMLButtonElement;
  readonly cta2: HTMLButtonElement;
  readonly dim: HTMLElement;
  readonly mystery: HTMLElement;
  readonly failSub: HTMLElement;
  /** Idle attract mode over the egg: a warm glow from inside, then a silhouette behind the shell. */
  private lureGlow: HTMLElement;
  private lurePeek: HTMLElement;
  private lureLevel = 0;
  private peekTimer = 0;
  private mysImgs: HTMLImageElement[] = [];
  private mysTimer = 0;
  private teaseTimer = 0;
  private mysIdx = 0;
  private ctaTease: HTMLElement;
  private progressFill: HTMLElement;
  private muted = false;
  onMute: (muted: boolean) => void = () => {};

  constructor(root: HTMLElement) {
    this.root = root;
    this.headline = root.querySelector('#headline')!;
    this.bubble = el('div', 'bubble', root);
    this.lureGlow = el('div', 'lure-glow', root);
    this.lurePeek = el('div', 'lure-peek', root);
    this.hand = el('div', 'hand', root, GLOVE_SVG);
    this.progress = el('div', 'progress', root, '<div class="progress-fill"><i></i></div>');
    this.progressFill = this.progress.querySelector('.progress-fill')!;
    this.banner = el('div', 'banner', root);
    this.burst = el('div', 'burst', root);
    this.ctaBox = el('div', 'cta-box', root);
    this.cta = el('button', 'cta', this.ctaBox);
    this.cta.type = 'button';
    this.cta2 = el('button', 'cta2', this.ctaBox);
    this.cta2.type = 'button';
    this.dim = el('div', 'endcard-dim', root);
    root.insertBefore(this.dim, root.firstChild);
    this.mystery = el('div', 'mystery', root);
    this.failSub = el('div', 'fail-sub', root);
    this.ctaTease = el('div', 'cta-tease', this.ctaBox);
    this.ctaBox.insertBefore(this.ctaTease, this.cta);
    this.mute = el('button', 'mute', root, SPEAKER_ON);
    this.mute.type = 'button';
    this.mute.setAttribute('aria-label', 'Sound');
    this.mute.addEventListener('click', (e) => {
      e.stopPropagation();
      this.muted = !this.muted;
      this.mute.innerHTML = this.muted ? SPEAKER_OFF : SPEAKER_ON;
      this.onMute(this.muted);
    });
    this.hideAll();
  }

  hideAll(): void {
    for (const e of [this.bubble, this.hand, this.progress, this.banner, this.burst, this.ctaBox, this.dim, this.mystery, this.failSub]) e.classList.remove('show');
    this.banner.classList.remove('reveal-pop');
    this.ctaTease.classList.remove('show');
    this.showLure(0, [], 0, 0, 0, 0);
    if (this.mysTimer) { clearInterval(this.mysTimer); this.mysTimer = 0; }
    if (this.teaseTimer) { clearInterval(this.teaseTimer); this.teaseTimer = 0; }
  }

  showHeadline(on: boolean): void { this.headline.classList.toggle('gone', !on); }

  /** Instruction bubble. 'low' floats above the tray (choose-a-tool), 'mid' sits right above the
   *  hold progress bar, 'top' hangs under the headline for the tap/swipe/drag tool instructions. */
  showBubble(text: string, pos: 'top' | 'mid' | 'low' = 'low'): void {
    this.bubble.innerHTML = richText(text);
    this.bubble.classList.remove('idle');
    this.bubble.classList.toggle('top', pos === 'top');
    this.bubble.classList.toggle('mid', pos === 'mid');
    this.bubble.classList.add('show');
  }

  showIdlePrompt(tease: boolean, trayBottomInset: number): void {
    this.bubble.innerHTML = `${tease ? `<span>${richText(COPY.idleTease)}</span>` : ''}<span class="idle-action">${richText(COPY.idleNudge)}</span>`;
    this.bubble.style.setProperty('--tray-top-inset', `${trayBottomInset}px`);
    this.bubble.classList.remove('top', 'mid');
    this.bubble.classList.add('idle', 'show');
  }

  /** The glove demonstrates `g` at screen point (x, y) in CSS px; (dx, dy) is the travel for drags and swipes. */
  showHand(g: Gesture, x: number, y: number, dx = 0, dy = 0): void {
    const h = this.hand;
    h.style.setProperty('--x', `${x}px`);
    h.style.setProperty('--y', `${y}px`);
    h.style.setProperty('--dx', `${dx}px`);
    h.style.setProperty('--dy', `${dy}px`);
    h.dataset.g = g;
    h.classList.add('show');
  }
  hideHand(): void { this.hand.classList.remove('show'); }

  setProgress(k: number | null): void {
    this.progress.classList.toggle('show', k !== null);
    if (k !== null) this.progressFill.style.width = `${Math.max(4, Math.min(100, k * 100))}%`;
  }

  /** Big pill (successes) or comic burst (failures). `sub` adds a second line inside the plaque. */
  showBanner(text: string, kind: 'pill' | 'title' = 'pill', sub = '', pop = false): void {
    this.banner.innerHTML = `<span class="star l">${STAR_SVG}</span><span class="face"><span class="txt">${richText(text)}</span>${sub ? `<span class="sub">${sub}</span>` : ''}</span><span class="star r">${STAR_SVG}</span>`;
    this.banner.dataset.kind = kind;
    // The fail-sub line lives inside the banner so it anchors to the ribbon's bottom edge
    // (top: 100%) instead of a fixed viewport height that the tall failure ribbon overruns.
    this.banner.appendChild(this.failSub);
    this.banner.classList.toggle('reveal-pop', pop);
    this.banner.classList.add('show');
  }

  /** A small line under the title ribbon (first failure: what to do next). */
  showFailSub(text: string): void {
    this.failSub.innerHTML = richText(text);
    this.failSub.classList.add('show');
  }

  /** The final-card tease: undiscovered characters as black silhouettes inside a glowing egg-shaped
   *  portal, crossfading, with a gold question mark. The scene dims behind it. */
  showMystery(frames: string[], sub: string, line: string): void {
    const egg = `<div class="mys-egg"><div class="mys-clip">${frames.map((f, i) => `<img class="mys-img${i === 0 ? ' on' : ''}" data-i="${i}" src="${f}" alt=""/>`).join('')}</div>
      <div class="mys-q">?</div><i class="sp1"></i><i class="sp2"></i><i class="sp3"></i></div>
      <div class="mys-sub">${richText(sub)}</div><div class="mys-line">${richText(line)}</div>`;
    this.mystery.innerHTML = egg;
    this.mysImgs = [...this.mystery.querySelectorAll<HTMLImageElement>('.mys-img')];
    this.mysIdx = 0;
    if (this.mysTimer) clearInterval(this.mysTimer);
    if (this.mysImgs.length > 1) {
      this.mysTimer = window.setInterval(() => {
        this.mysImgs[this.mysIdx].classList.remove('on');
        this.mysIdx = (this.mysIdx + 1) % this.mysImgs.length;
        this.mysImgs[this.mysIdx].classList.add('on');
      }, 2300);
    }
    this.dim.classList.add('show');
    this.mystery.classList.add('show');
  }

  /** Success card extra inside the CTA column: the characters still waiting to be discovered. */
  showCtaTease(chars: string[]): void {
    this.ctaTease.innerHTML = `${chars.map((c) => `<img src="${PET_FRAMES[c][1]}" alt=""/>`).join('')}<span>${richText(COPY.discoverMore)}</span>`;
    this.ctaTease.classList.add('show');
  }

  /** Compact mystery egg tease on the success card, rotating through trending app characters. */
  showTrendingTease(line: string): void {
    this.ctaTease.innerHTML = `<span class="tease-egg"><span class="tease-egg-clip">${TRENDING_FRAMES.map((src, i) =>
      `<img class="tease-egg-img${i === 0 ? ' on' : ''}" src="${src}" alt=""/>`).join('')}</span><b>?</b></span><span>${richText(line)}</span>`;
    this.ctaTease.classList.add('show');
    let i = 0;
    if (this.teaseTimer) clearInterval(this.teaseTimer);
    this.teaseTimer = window.setInterval(() => {
      const imgs = this.ctaTease.querySelectorAll<HTMLImageElement>('.tease-egg-img');
      imgs[i]?.classList.remove('on');
      i = (i + 1) % imgs.length;
      imgs[i]?.classList.add('on');
    }, 1700);
  }
  showBurst(text: string): void {
    this.burst.innerHTML = `<svg class="burst-bg" viewBox="0 0 400 220" preserveAspectRatio="none" aria-hidden="true">
      <path d="${burstPath()}" fill="#fff6e8" stroke="#ff7a2a" stroke-width="9" stroke-linejoin="round"/></svg>
      <span class="txt">${richText(text)}</span>`;
    this.burst.classList.add('show');
  }

  /** `retry`: a small TRY AGAIN under the store button, which replays (it never opens the store:
   *  a replay label that redirects is a deceptive-redirect rejection on Unity and AppLovin). */
  showCta(label: string, kind: 'install' | 'retry' | 'continue' | 'postinstall', retry = false): void {
    this.cta.textContent = label;
    this.cta.dataset.kind = kind;
    this.cta2.textContent = COPY.fail1.cta;
    this.cta2.hidden = !retry || kind === 'retry' || kind === 'postinstall';
    this.ctaBox.classList.add('show');
  }

  /** Idle attract mode on the egg rect (CSS px): level 1 a pulsing glow from inside the shell,
   *  level 2 adds the hidden characters' silhouettes taking turns behind it. 0 hides both. */
  showLure(level: 0 | 1 | 2, chars: string[], x: number, y: number, w: number, h: number): void {
    if (level === this.lureLevel) return;
    this.lureLevel = level;
    for (const e of [this.lureGlow, this.lurePeek]) {
      e.style.left = `${x + w / 2}px`;
      e.style.top = `${y + h / 2}px`;
      e.style.width = `${w}px`;
      e.style.height = `${h}px`;
    }
    this.lureGlow.classList.toggle('show', level >= 1);
    if (this.peekTimer) { clearInterval(this.peekTimer); this.peekTimer = 0; }
    if (level < 2) { this.lurePeek.classList.remove('show'); return; }
    this.lurePeek.innerHTML = chars.map((c, i) => `<img class="${i === 0 ? 'on' : ''}" src="${PET_FRAMES[c][1]}" alt=""/>`).join('');
    const imgs = [...this.lurePeek.querySelectorAll('img')];
    let i = 0;
    if (imgs.length > 1) this.peekTimer = window.setInterval(() => { imgs[i].classList.remove('on'); i = (i + 1) % imgs.length; imgs[i].classList.add('on'); }, 2300);
    this.lurePeek.classList.add('show');
  }
}

/** A spiky comic starburst outline in a 400x220 box. */
function burstPath(): string {
  const pts: string[] = [];
  const n = 22;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = i % 2 === 0 ? 1 : 0.84;
    pts.push(`${(200 + Math.cos(a) * 188 * r).toFixed(1)},${(110 + Math.sin(a) * 100 * r).toFixed(1)}`);
  }
  return `M${pts.join('L')}Z`;
}

export { COPY };
