import { createAdapter } from './ad/adapter.ts';
import tsrc from './thumbs.js';
import cfg from './assets/config.json';
import bgSrc from './assets/bg.webp';
import phoneSrc from './assets/phone.webp';
import cardSrc from './assets/card.webp';
import btnSrc from './assets/btn.webp';
import iconSrc from './assets/icon.webp';
import musicSrc from './assets/music.mp3';
import gplaySrc from './assets/gplay.webp';
import c0 from './assets/c0.webp';
import c1 from './assets/c1.webp';
import c2 from './assets/c2.webp';

// Same pendulum as video-ads swing.py: analytic rope angle + damped follower for the body.
const PERIOD = 1.85, CENTER = -26, AMP = 24, ROPE = 80, ALIGN = 0.7, ZETA = 0.33, WN = (2 * Math.PI / PERIOD) * 1.9;
const TETHER = 30, ZOOM_S = 11.1, ZOOM_MAX = 0.14, W = 720, H = 1280;
const $ = (id) => document.getElementById(id);
const rope = (t) => (CENTER - AMP * Math.cos((2 * Math.PI * t) / PERIOD)) * Math.PI / 180;

$('bg').src = bgSrc; $('phone').src = phoneSrc;
$('eimg').src = iconSrc; $('egp').firstChild.src = gplaySrc; $('endbg').style.backgroundImage = 'url(' + bgSrc + ')';
$('e1').textContent = cfg.endTitle || 'GET MOOSHI!'; $('c1').textContent = cfg.caption[0]; $('c2').textContent = 'PICK YOUR SHIMEJI'; $('card').src = cardSrc; $('btnimg').src = btnSrc;
const ax = cfg.icon[0], ay = cfg.icon[1] + TETHER;
const srcs = [c0, c1, c2], chars = [], thumbs = [];
cfg.sprites.forEach((s, i) => {
  const g = document.createElement('div'); g.className = 'ch';
  const im = new Image(); im.src = srcs[i]; im.width = s.w; im.height = s.h; im.style.left = -s.fist[0] + 'px'; im.style.top = -s.fist[1] + 'px';
  g.appendChild(im); $('chars').appendChild(g); chars.push({ g, beta: s.beta });
  const b = document.createElement('button'); b.type = 'button'; b.className = 'th'; const ti = new Image(); ti.src = tsrc[s.thumb] || srcs[i]; b.appendChild(ti);
  b.addEventListener('pointerdown', (e) => { e.stopPropagation(); pick(i); }); $('tray').appendChild(b); thumbs.push(b);
});
const snow = $('snow');
for (let j = 0; j < 40; j++) { const d = document.createElement('i'), r = 1 + (j % 4); d.style.width = d.style.height = 2 * r + 'px'; d.style.opacity = (0.45 + (j % 3) * 0.14).toFixed(2); snow.appendChild(d); }

function fit() {
  const s = innerHeight / H; // one continuous frame: fit height, narrow phones crop a little off the sides, never bars
  $('stage').style.transform = 'scale(' + s + ')';
  // Full-bleed backdrop outside the 9:16 stage, so wide screens are not flat bars.
  if (!$('fill')) { const f = document.createElement('div'); f.id = 'fill'; f.style.cssText = 'position:fixed;inset:-6%;z-index:-1;background:url(' + bgSrc + ') center/cover;filter:blur(18px) brightness(.55) saturate(1.1)'; document.body.prepend(f); }
}
addEventListener('resize', fit); fit();

let lastHx = 400, lastHy = 600, cur = 0, phi = rope(0), vel = 0, last = 0, burst = -9;
function show(i) { cur = i; chars.forEach((c, k) => (c.g.style.opacity = k === cur ? 1 : 0)); thumbs.forEach((t, k) => t.classList.toggle('on', k === cur)); }
const COL = ['#ff4d5e', '#ffd84a', '#5ee38a', '#6ec6ff', '#fff'];
function confetti(x, y) { const w = $('world'); for (let k = 0; k < 22; k++) { const d = document.createElement('i'); d.className = 'cf'; const a = Math.random() * 6.28, r = 90 + Math.random() * 170; d.style.cssText = `background:${COL[k % 5]};left:${x}px;top:${y}px;--dx:${Math.cos(a) * r}px;--dy:${Math.sin(a) * r - 60}px;--r:${Math.random() * 720 - 360}deg`; w.appendChild(d); setTimeout(() => d.remove(), 950); } }
for (let k = 0; k < 9; k++) { const s = document.createElement('b'); s.style.left = (40 + ((k * 197) % 620)) + 'px'; s.style.top = (330 + ((k * 331) % 520)) + 'px'; s.style.animationDelay = (k * 0.37) + 's'; $('stars').appendChild(s); }
function placeFinger() { const t = thumbs[1].getBoundingClientRect(), st = $('stage').getBoundingClientRect(), k = st.width / W; $('finger').style.setProperty('--fx', ((t.left - st.left) / k + 40) + 'px'); $('finger').style.setProperty('--fy', ((t.top - st.top) / k + 70) + 'px'); }
placeFinger();
function pick(i) { if (i === cur) return; $('finger').style.opacity = 0; confetti(lastHx, lastHy); show(i); burst = performance.now() / 1000; $('hint').style.opacity = 0; const sp = $('spark'); sp.classList.remove('go'); void sp.offsetWidth; sp.classList.add('go'); }
show(0);
// The store URL ships only in preview and MRAID bundles (esbuild folds the define; other networks use the campaign destination).
const STORE = (typeof __PLAYABLE_BUILD__ !== 'string' || __PLAYABLE_BUILD__ === 'preview' || __PLAYABLE_BUILD__ === 'applovin' || __PLAYABLE_BUILD__ === 'unity' || __PLAYABLE_BUILD__ === 'mraid')
  ? { ios: 'https://play.google.com/store/apps/details?id=com.androidapp.mooshi.ah_shimeji.my_screen_pet', android: 'https://play.google.com/store/apps/details?id=com.androidapp.mooshi.ah_shimeji.my_screen_pet' }
  : { ios: '', android: '' };
let ready = false, paused = false, ended = false, played = 0, last0 = 0;
const LIMIT = 20; // seconds of play before the Get it on Google Play end screen
const end = $('end');
const music = new Audio(musicSrc); music.loop = true; music.volume = 0.8; music.preload = 'auto'; let started = false;
const GEST = ['pointerdown', 'touchstart', 'mousedown', 'click', 'keydown'];
function startMusic() {
  if (started) return;
  const p = music.play();
  if (p && p.then) p.then(() => { started = true; GEST.forEach((g) => window.removeEventListener(g, startMusic, true)); }).catch(() => {});
}
GEST.forEach((g) => window.addEventListener(g, startMusic, true));
startMusic();
for (let j = 0; j < 36; j++) { const d = document.createElement('i'); const r = 2 + (j % 4); d.style.cssText = `left:${(j * 53) % 100}%;width:${r * 2}px;height:${r * 2}px;animation-duration:${5 + (j % 5)}s;animation-delay:${-(j % 7)}s`; end.appendChild(d); }
function showEnd() { ended = true; closePop(); $('finger').style.opacity = 0; end.classList.add('on'); }
$('egp').addEventListener('click', (e) => { e.stopPropagation(); adapter.install(); });
end.addEventListener('click', () => adapter.install());
const adapter = createAdapter({ store: STORE, onPause: () => { paused = true; music.pause(); }, onResume: () => { paused = false; if (started) music.play().catch(() => {}); last = 0; last0 = 0; } });
$('cta').addEventListener('click', (e) => { e.stopPropagation(); adapter.install(); });
// Every tap outside the picker / Install button pops a small Install button out of the touch point. It has an X:
// the X closes it, any other press on it opens the store. On a random 3rd-5th tap the store opens straight away.
let taps = 0, nextAt = 3 + Math.floor(Math.random() * 3), popEl = null, popT = 0;
function closePop() { if (popEl) { popEl.remove(); popEl = null; } clearTimeout(popT); }
function showPop(x, y) {
  closePop(); const b = document.createElement('div'); b.className = 'pop'; b.setAttribute('role', 'button');
  const im = document.createElement('img'); im.alt = 'Install free'; im.src = $('btnimg').src; b.appendChild(im);
  const xb = document.createElement('button'); xb.type = 'button'; xb.className = 'popx'; xb.textContent = '\u00d7'; xb.setAttribute('aria-label', 'Close'); b.appendChild(xb);
  const W2 = 230; b.style.left = Math.max(W2 / 2 + 8, Math.min(W - W2 / 2 - 8, x)) + 'px'; b.style.top = Math.max(60, Math.min(H - 330, y)) + 'px';
  xb.addEventListener('click', (e) => { e.stopPropagation(); closePop(); });
  b.addEventListener('click', (e) => { e.stopPropagation(); closePop(); adapter.install(); });
  $('stage').appendChild(b); popEl = b;
}
$('stage').addEventListener('click', (e) => {
  if (ended) return;
  if (e.target.closest('#tray') || e.target.closest('#cta') || e.target.closest('.pop')) return;
  closePop();
  if (++taps >= nextAt) { taps = 0; nextAt = 3 + Math.floor(Math.random() * 3); adapter.install(); return; }
  const r = $('stage').getBoundingClientRect(), k = r.width / W; showPop((e.clientX - r.left) / k, (e.clientY - r.top) / k);
});
$('stage').addEventListener('pointerdown', () => { adapter.interaction(); });

function frame(ts) {
  if (paused) { last = 0; requestAnimationFrame(frame); return; }
  const t = ts / 1000, dt = Math.min(last ? t - last : 1 / 60, 1 / 30); const rdt = last0 ? Math.min(t - last0, 0.25) : 0; last0 = t; last = t; if (ready) played += rdt; if (!ended && played >= LIMIT) showEnd();
  const n = 8, h = dt / n;
  for (let i = 0; i < n; i++) { const tt = t - dt + (i + 1) * h; vel += (-2 * ZETA * WN * vel - WN * WN * (phi - rope(tt))) * h; phi += vel * h; }
  const th = rope(t);
  const hx = ax + ROPE * Math.sin(th), hy = ay + ROPE * Math.cos(th);
  const acc = -(AMP * Math.pow(2 * Math.PI / PERIOD, 2) * Math.cos((2 * Math.PI * t) / PERIOD)) / 400;
  const bow = Math.max(-6, Math.min(6, acc * 2));
  const cx = (ax + hx) / 2 + Math.cos(th) * bow, cy = (ay + hy) / 2 - Math.sin(th) * bow;
  const d = `M${ax} ${ay}Q${cx} ${cy} ${hx} ${hy}`;
  $('ropeShadow').setAttribute('d', `M${ax + 2} ${ay + 2.2}Q${cx + 2} ${cy + 2.2} ${hx + 2} ${hy + 2.2}`);
  $('ropeLine').setAttribute('d', d); $('ropeTint').setAttribute('d', d);
  $('pin').setAttribute('cx', ax); $('pin').setAttribute('cy', ay);
  const L = Math.hypot(hx - ax, hy - ay), ux = (hx - ax) / L, uy = (hy - ay) / L;
  $('grip').setAttribute('d', `M${hx - ux * 5} ${hy - uy * 5}L${hx - ux * 0.6} ${hy - uy * 0.6}`);
  lastHx = hx; lastHy = hy; $('halo').style.transform = `translate(${hx}px,${hy + 40}px)`;
  $('spark').style.transform = `translate(${hx + 4}px,${hy + 30}px)`;
  chars.forEach((q) => { q.g.style.transform = `translate(${hx}px,${hy}px) rotate(${-(phi - ALIGN * q.beta)}rad)`; });
  const z = 1 + ZOOM_MAX * Math.min(t / ZOOM_S, 1);
  $('world').style.transformOrigin = `${cfg.icon[0]}px ${cfg.icon[1]}px`; $('world').style.transform = `scale(${z})`;
  const kids = snow.children;
  for (let j = 0; j < kids.length; j++) { kids[j].style.transform = `translate(${(j * 113 + t * 30 * (1 + (j % 3))) % W}px,${(j * 197 + t * 60 * (1 + (j % 2))) % H}px)`; }
  requestAnimationFrame(frame);
}
adapter.whenReady(() => requestAnimationFrame(frame));
{
  const imgs = [...document.images].filter((i) => i.src);
  const dec = Promise.all(imgs.map((i) => (i.decode ? i.decode().catch(() => {}) : Promise.resolve())));
  const cap = new Promise((r) => setTimeout(r, 6000));
  Promise.race([dec, cap]).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).then(() => { ready = true; last0 = 0; $('load').classList.add('off'); setTimeout(() => $('load').remove(), 500); });
}
