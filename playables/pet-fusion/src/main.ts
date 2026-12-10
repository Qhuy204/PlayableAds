/** Pet Fusion playable: scene building, input, render loop. All network calls via the adapter. */
import { createAdapter } from './ad/adapter.ts';
import { createSim, type Sim } from './sim.ts';
import { spec, ROSTER, PETS } from './spec.ts';
import { createFX } from './fx.ts';
import { createAudio } from './audio.ts';
import { PET_IMAGES, ICON_IMAGE } from './petimages.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const adapter = createAdapter({
  store: { ios: spec.iosUrl || spec.playUrl, android: spec.playUrl },
  onPause() { paused = true; audio.setMuted(true); },
  onResume() { paused = false; audio.setMuted(mutedByUser); },
  log(event, detail) { qaLog.push({ event, detail }); },
});
const qaLog: Array<{ event: string; detail?: unknown }> = [];
let paused = false;
let mutedByUser = false;

const images: Record<string, HTMLImageElement> = {};
function loadImages(done: () => void) {
  const entries = Object.entries(PET_IMAGES);
  let left = entries.length;
  for (const [name, url] of entries) {
    const img = new Image();
    img.onload = () => { images[name] = img; if (--left === 0) done(); };
    img.onerror = () => { if (--left === 0) done(); };
    img.src = url;
  }
  if (entries.length === 0) done();
}

// ---------- static scene ----------
const ICON_COLORS = ['#ff9d5c', '#6bcbff', '#95e67a', '#ffd93d', '#c58bff', '#ff6b9d', '#5ce1e6', '#f9f871'];
{
  const grid = $('iconGrid');
  for (let i = 0; i < 8; i++) {
    const d = document.createElement('div');
    d.className = 'appicon';
    d.style.background = `linear-gradient(135deg, ${ICON_COLORS[i]}, ${ICON_COLORS[(i + 3) % 8]})`;
    grid.appendChild(d);
  }
}
{
  const roster = $('roster');
  for (const id of ROSTER) {
    const card = document.createElement('button');
    card.className = 'card';
    card.id = `card-${id}`;
    card.type = 'button';
    const pic = document.createElement('div');
    pic.className = 'pic';
    pic.style.backgroundImage = `url(${PET_IMAGES[id]})`;
    const nm = document.createElement('div');
    nm.className = 'nm';
    nm.textContent = PETS[id].label;
    card.append(pic, nm);
    roster.appendChild(card);
  }
}
$('ec-icon').style.backgroundImage = `url(${ICON_IMAGE})`;

// ---------- runtime ----------
const fx = createFX($('fx') as unknown as HTMLCanvasElement);
const audio = createAudio();
let sim: Sim;
let slotImgs: [string | null, string | null] = [null, null];
let eggRect = { cx: 0, cy: 0, r: 60 };
let homePets: Array<{ el: HTMLElement; x: number; dir: number; speed: number; bob: number }> = [];
let lastTs = 0;
let endcardShown = false;
let eggSquish = 0;

function stageW() { return document.getElementById('stage')!.clientWidth; }
function stageH() { return document.getElementById('stage')!.clientHeight; }

function fusionCenter() {
  const bolt = $('bolt').getBoundingClientRect();
  const stage = $('stage').getBoundingClientRect();
  return { x: bolt.left + bolt.width / 2 - stage.left, y: bolt.top + bolt.height / 2 - stage.top };
}

function placeEggHit(show: boolean) {
  const hit = $('egghit');
  const c = fusionCenter();
  const r = Math.min(stageW(), stageH()) * 0.16;
  eggRect = { cx: c.x, cy: c.y, r };
  hit.style.display = show ? 'block' : 'none';
  hit.style.left = `${c.x - r}px`;
  hit.style.top = `${c.y - r}px`;
  hit.style.width = hit.style.height = `${r * 2}px`;
}

function spawnHomePet(pet: string, xFrac: number) {
  const el = document.createElement('div');
  el.className = 'homepet';
  el.style.backgroundImage = `url(${PET_IMAGES[pet]})`;
  $('homepets').appendChild(el);
  homePets.push({ el, x: xFrac, dir: Math.random() > 0.5 ? 1 : -1, speed: 0.03 + Math.random() * 0.02, bob: Math.random() * 6.3 });
}

function moveHint(x: number, y: number, show: boolean) {
  const hint = $('hint');
  hint.style.display = show ? 'block' : 'none';
  hint.style.left = `${x - 8}px`;
  hint.style.top = `${y - 4}px`;
}

function updateHint() {
  const st = sim.state;
  if (endcardShown) { moveHint(0, 0, false); return; }
  if (st.phase === 'wait' || (st.phase === 'pick' && st.picks.length < 2)) {
    const target = ROSTER.find((r) => !st.picks.includes(r));
    const card = $(`card-${target}`).getBoundingClientRect();
    const stage = $('stage').getBoundingClientRect();
    moveHint(card.left + card.width * 0.55 - stage.left, card.top + card.height * 0.55 - stage.top, true);
  } else if (st.phase === 'pick' && st.picks.length === 2) {
    const b = $('fuseBtn').getBoundingClientRect();
    const stage = $('stage').getBoundingClientRect();
    moveHint(b.left + b.width / 2 - stage.left, b.top - stage.top, true);
  } else if (st.phase === 'hatch') {
    moveHint(eggRect.cx + eggRect.r * 0.3, eggRect.cy + eggRect.r * 0.3, true);
  } else moveHint(0, 0, false);
}

function syncSlots() {
  const st = sim.state;
  for (let i = 0; i < 2; i++) {
    const el = $(`slot${i}`);
    const pet = st.picks[i];
    if (pet) {
      el.classList.add('filled');
      el.style.backgroundImage = `url(${PET_IMAGES[pet]})`;
      slotImgs[i] = pet;
    } else {
      el.classList.remove('filled');
      el.style.backgroundImage = '';
      slotImgs[i] = null;
    }
  }
  $('fuseBtn').classList.toggle('ready', st.picks.length === 2);
  ($('fuseBtn') as HTMLButtonElement).disabled = st.picks.length !== 2 || st.phase !== 'pick';
  for (const r of ROSTER) $(`card-${r}`).classList.toggle('picked', st.picks.includes(r));
  const glowTarget = ROSTER.find((r) => !st.picks.includes(r));
  for (const r of ROSTER) $(`card-${r}`).classList.toggle('glow', st.phase === 'wait' && r === glowTarget && r === 'fox');
}

function showEndcard() {
  if (endcardShown) return;
  endcardShown = true;
  const st = sim.state;
  const pet = st.result;
  if (pet && PET_IMAGES[pet]) {
    $('ec-pet').style.backgroundImage = `url(${PET_IMAGES[pet]})`;
    $('ec-new').textContent = `✨ NEW PET: ${PETS[pet].label.toUpperCase()}! ✨`;
  } else {
    $('ec-pet').style.backgroundImage = `url(${PET_IMAGES.fox})`;
    $('ec-new').textContent = '✨ FUSE NEW PETS! ✨';
  }
  $('endcard').classList.add('show');
  adapter.finish();
}

function resetAll() {
  endcardShown = false;
  $('endcard').classList.remove('show');
  $('homepets').innerHTML = '';
  homePets = [];
  $('banner').classList.remove('show');
  sim = createSim();
  syncSlots();
  spawnHomePet('cat', 0.3);
  placeEggHit(false);
  adapter.retry();
}

function handleEvents() {
  for (const ev of sim.drainEvents()) {
    const c = fusionCenter();
    switch (ev.kind) {
      case 'pet-picked':
        audio.pick();
        fx.burst(c.x + (ev.data?.slot === 0 ? -40 : 40), c.y, 'sparkle', 8, 90, ['#c58bff', '#fff']);
        break;
      case 'pet-deselected': audio.deselect(); break;
      case 'fuse-ready': audio.fuseReady(); break;
      case 'fuse-start': {
        audio.fuseStart();
        audio.shimmer();
        // pets leave their slots into the swirl
        for (let i = 0; i < 2; i++) { $(`slot${i}`).classList.remove('filled'); $(`slot${i}`).style.backgroundImage = ''; }
        break;
      }
      case 'egg-ready':
        audio.eggLand();
        fx.shake(7);
        fx.burst(c.x, c.y + eggRect.r * 0.7, 'dust', 10, 60, ['#e8d8ff', '#fff']);
        placeEggHit(true);
        break;
      case 'egg-crack': {
        const n = (ev.data?.cracks as number) ?? 1;
        eggSquish = 1;
        if (n >= spec.hatchTaps) { audio.crack(); placeEggHit(false); }
        else {
          audio.knock(n);
          fx.burst(c.x + (Math.random() - 0.5) * 40, c.y - 20, 'sparkle', 5, 70, ['#ffe95c', '#fff']);
        }
        break;
      }
      case 'reveal-start': {
        audio.reveal();
        fx.shake(10);
        const pet = sim.state.result!;
        const colors = fx.confettiColors;
        fx.burst(c.x, c.y, 'confetti', 46, 240, colors);
        fx.burst(c.x, c.y, 'shard', 10, 150, ['#fff2d9', '#f0e0c0']);
        $('banner').textContent = `It's ${PETS[pet].label}!`;
        $('banner').classList.add('show');
        setTimeout(() => $('banner').classList.remove('show'), spec.revealSec * 1000 + 900);
        break;
      }
      case 'roam-start':
        audio.celebrate();
        spawnHomePet(sim.state.result!, 0.5);
        break;
      case 'endcard': showEndcard(); break;
    }
  }
}

function frame(ts: number) {
  requestAnimationFrame(frame);
  if (paused) { lastTs = ts; return; }
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0);
  lastTs = ts;
  const t = ts / 1000;

  sim.step(dt);
  handleEvents();
  updateHint();

  const shk = fx.shakeOffset(dt);
  const stage = $('stage');
  stage.style.transform = shk.x || shk.y ? `translate(${shk.x.toFixed(1)}px, ${shk.y.toFixed(1)}px)` : '';

  // fx canvas render by phase
  fx.clear();
  fx.update(dt);
  const st = sim.state;
  const c = fusionCenter();
  if (st.phase === 'fuse') {
    const p = Math.min(1, st.fuseT / spec.fuseSec);
    const a = images[st.picks[0]];
    const b = images[st.picks[1]];
    if (a && b) fx.drawFusion(p, a, b, c.x, c.y, t);
    if (p > 0.72 && images.egg) {
      const ep = Math.min(1, (p - 0.72) / 0.28);
      fx.drawEgg(images.egg, c.x, c.y - stageH() * 0.3, c.y, ep, t);
    }
  } else if (st.phase === 'hatch') {
    eggSquish = Math.max(0, eggSquish - dt * 5);
    if (images.egg) fx.drawEggCracking(images.egg, c.x, c.y, st.cracks, spec.hatchTaps, t, eggSquish);
    if (Math.random() < 0.06 * st.cracks) {
      fx.spawn({ x: c.x + (Math.random() - 0.5) * eggRect.r, y: c.y, vy: -30, maxLife: 0.8, size: 2.5, color: '#ffe95c' });
    }
  } else if (st.phase === 'reveal') {
    const p = Math.min(1, st.revealT / spec.revealSec);
    const img = images[st.result ?? ''];
    if (img) fx.drawReveal(img, c.x, c.y, p, t);
  }
  fx.drawParticles();

  // home pets wander
  const home = $('home');
  const hw = home.clientWidth;
  for (const hp of homePets) {
    hp.x += hp.dir * hp.speed * dt;
    if (hp.x > 0.86) { hp.x = 0.86; hp.dir = -1; }
    if (hp.x < 0.02) { hp.x = 0.02; hp.dir = 1; }
    hp.bob += dt * 9;
    const hop = Math.abs(Math.sin(hp.bob)) * 7;
    hp.el.style.left = `${hp.x * hw}px`;
    hp.el.style.bottom = `${16 + hop}px`;
    hp.el.style.transform = `scaleX(${hp.dir})`;
  }
}

// ---------- input ----------
function bind() {
  for (const id of ROSTER) {
    $(`card-${id}`).addEventListener('pointerdown', (e) => {
      e.preventDefault();
      audio.unlock();
      if (sim.state.phase === 'wait' || sim.state.phase === 'pick') {
        adapter.interaction();
        sim.input({ type: 'pick', pet: id });
        syncSlots();
      }
    });
  }
  $('fuseBtn').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    if (sim.state.phase === 'pick' && sim.state.picks.length === 2) {
      adapter.interaction();
      sim.input({ type: 'fuse' });
      ($('fuseBtn') as HTMLButtonElement).disabled = true;
    }
  });
  $('egghit').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    if (sim.state.phase === 'hatch') {
      adapter.interaction();
      sim.input({ type: 'tapEgg' });
    }
  });
  $('mute').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    mutedByUser = !mutedByUser;
    audio.setMuted(mutedByUser);
    $('mute').textContent = mutedByUser ? '🔇' : '🔊';
  });
  const install = (e: Event) => { e.preventDefault(); adapter.install(); };
  $('ec-install').addEventListener('pointerdown', install);
  $('pill').addEventListener('pointerdown', install);
  $('ec-replay').addEventListener('pointerdown', (e) => { e.preventDefault(); resetAll(); });
  window.addEventListener('resize', () => { fx.resize(); placeEggHit(sim.state.phase === 'hatch'); });
}

// ---------- boot ----------
loadImages(() => {
  sim = createSim();
  syncSlots();
  spawnHomePet('cat', 0.3);
  bind();
  adapter.whenReady(() => {
    requestAnimationFrame((ts) => { lastTs = ts; requestAnimationFrame(frame); });
  });
  // QA hooks: the fake containers and qa/run.mjs drive the ad through these.
  (window as unknown as { __qa: unknown }).__qa = {
    state: () => ({ ...sim.state }),
    pick: (pet: string) => { sim.input({ type: 'pick', pet }); syncSlots(); },
    fuse: () => sim.input({ type: 'fuse' }),
    tapEgg: () => sim.input({ type: 'tapEgg' }),
    reset: resetAll,
    adapterLog: qaLog,
    interactions: () => sim.state.interactions,
  };
});
