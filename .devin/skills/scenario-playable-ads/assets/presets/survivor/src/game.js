/* Survivor shooter preset: the hero walks a fenced arena, weapons fire on their own, gems level it up, the player
 * picks one card per level, a screen-clearing payoff, then the ending (a boss, or surviving a timer).
 * A level is data: config.json (window.PRESET_CONFIG, merged over DEFAULTS below: objects merge, arrays replace).
 * Never autoplay: before the first touch the clock is held, the swarm wiggles in place and the hand taps the most
 * open floor spot. Nothing moves the hero, picks a card or fires the payoff for the player. Three endings: the goal
 * (the part named in parts.win), rules.timeCap after the first touch, 10 s without input (straight to the end card
 * when untouched).
 *
 * Replaceable parts (config.parts names one of each; a project adds its own in src/parts.js as
 * window.PRESET_PARTS = {move: {orbitHero: function (e, dt, api) {...}}}):
 *   input   tapToMove     {down(x, y, api), move(x, y, api), up(api), steer(api) -> {x, y}, hint(api) -> {at} | {from, to}}
 *           dragToSteer   the same contract: a virtual stick from where the finger went down
 *   move    chase         (enemy, dt, api): one enemy's step; set e.vx, e.vy (ranged types hold at their range)
 *   spawn   waves         {init(api), update(dt, api)}: preplaced swarm, bursts and streams from the arena edge
 *   payoff  nova          {xp, start(api), update(dt, api), drawWorld(c, api), drawUi(c, api), target(api)}: the
 *                         full XP bar becomes "TAP TO UNLEASH!", a ring wipes the screen, then api.startEnding()
 *           none          no screen clear: the ending starts at config.endingAt
 *   win     boss          {start(api), check(api) -> null | {result, why}, margin(kind, why), sub(kind, why)}
 *           survive       survive config.survive.seconds of the final swarm
 * Sprites: everything is a still (PA.actor procedural motion through a one-cell sheet built here). The hero alone
 * may name a prep_assets "sheets" walk ({sheet: "hero"}, rows dr and ur, mirrored for the left side).
 * Runs on runtime/runtime.js (window.PA).
 */
(function () {
  "use strict";
  const D = PA.draw;

  // ---------- config: every tunable, overridden by config.json ----------
  const DEFAULTS = {
    seed: 11, // the level's random offsets come from this seed, so tuning and QA runs repeat
    // world units: the plate is drawn at w x h and the camera follows the hero over it; ellipse = ground ratio
    world: { w: 1080, h: 1920, plate: "bg", ellipse: 0.62, camY: 0.55 },
    // the walkable floor traced on the plate (world units); every actor is clamped to it, shrunk by its pad
    arena: { points: [[60, 500], [1020, 500], [1020, 1400], [60, 1400]], center: null, pad: { hero: 34, enemy: 20, boss: 90 } },
    rules: {
      timeCap: 44, // seconds of play after the first touch
      endHold: 2.3, // seconds the result shows before the end card
      hpFloor: 40, // the hero's HP never drops below this before the ending starts
      maxEnemies: 240,
      magnet: 210, // gems closer than this fly to the hero
      vacuum: 3, // XP per second the game adds after a stage's helpT (a slow player catches up)
      stageSpeed: 12, // enemy speed added per level reached
      dmgShow: 9, // damage numbers show dmg x this (the genre's big numbers)
      hintRadius: 200, // the hint's open spots sit this far from the hero
      goodTap: 90, // a tap this close to the open spot, and at least 100 from the hero, counts as a good move
    },
    hero: {
      hp: 100,
      speed: 310,
      size: 112,
      start: [540, 1020],
      weapons: ["blaster"], // owned from the start
      sprite: { image: "hero", faces: "r", motion: { step: 26, bob: 2 } },
      ring: "#3ee8e0",
    },
    // the ending's strength x good for a player with >= goodMoves good moves (taps on the open spot, best cards),
    // else x careless (boss HP for the boss ending, the final swarm's damage for survive). tune.py writes both
    difficulty: { enemyHp: 1, speed: 1, good: 1.0, careless: 1.3, goodMoves: 5 },
    parts: { input: "tapToMove", move: "chase", spawn: "waves", payoff: "nova", win: "boss" },
    // weapons: id -> {type: single | orbit | nova | chain | cone, icon, sound, ...}; single: rate, dmg, count, spread,
    //   speed, range, life, splash (> 0: a lobbed rocket), arc, flight, image, color; orbit: count, radius, spin, dmg,
    //   hitGap, bossGap, size; nova: every, radius, dmg; chain: rate, dmg, range, jumps, jumpRange, falloff;
    //   cone: rate, dmg, range, angle. Every type: bossRange (the boss is always the first target inside it)
    weapons: {
      blaster: { type: "single", icon: "iconBlaster", rate: 3.1, dmg: 10, count: 1, spread: 0.2, speed: 980, range: 560, life: 0.7 },
    },
    // cards: id -> {name, desc: [line, line], icon, weapon: id} (a new weapon) or {..., stat: {of, key, add | mul | set}}
    //   (of: a weapon id, "all" weapons, or "hero" with speed, maxHp, magnet, damage)
    cards: {},
    levels: [], // [{xp, minT, helpT, offer: [card ids], untaken, show, best}]: one card pick per level
    // enemies: id -> {hp, speed, vary, size, damage, hitGap, gems, ranged: {range, rate, dmg, speed, size, color, image},
    //   splits: {into, count}, boss, touch, touchGap, charge: {every, windup, speed, dur, recover, dmg}, sprite}
    enemies: {},
    preplaced: null, // {enemy | mix, count, r: [min, max]}: around the hero at frame 0
    waves: [], // [{at, enemy | mix, count, gap}] bursts and [{at, to, rate: n | [a, b], enemy | mix}] streams
    // pickups: gem (dropped per kill), heal and magnet (dropped with chance, at most max on the floor)
    pickups: { gem: { image: "gem", size: 40, xp: 1 }, heal: null, magnet: null },
    nova: { xp: 30, minT: 21, helpT: 22.5, radius: 1250, chain: 16, heal: true, delay: 0.8, color: "#3ee8e0" },
    endingAt: 24, // payoff "none": the ending starts at this game second
    boss: { enemy: "boss", seconds: 5, minHp: 120, timeout: 14, warn: 1.3, waves: [] },
    survive: { seconds: 12, waves: [] },
    text: {
      hook: "SURVIVE THE SWARM!",
      tapToMove: "TAP TO MOVE",
      dragToMove: "DRAG TO MOVE",
      levelUp: "LEVEL UP!",
      pick: "Pick a power",
      unleash: "TAP TO UNLEASH!",
      bossWarn: "BOSS INCOMING!",
      bossName: "BOSS",
      survive: "SURVIVE!",
      win: "WAVE CLEARED!",
      winSurvive: "SURVIVED!",
      close: "SO CLOSE!",
      timeUp: "TIME'S UP!",
      timeout: "TIME OUT!",
      idleTitle: "CAN YOU SURVIVE?",
      heal: "+HP",
      kills: "KILLS",
      toGo: "S TO GO",
      lv: "LV",
      statKills: "KILLS",
      statTime: "TIME",
      statLevel: "LEVEL",
    },
    colors: {
      burst: ["#ff4fb8", "#ff8ad6", "#ffffff", "#ffd23a", "#c06bff"],
      bolt: "#3ee8e0",
      hook: ["#3ee8e0", "#1e7bff"],
      xp: ["#7fe3ff", "#1e90ff"],
      enemyShot: "#ff5ad0",
      card: ["#ffffff", "#cdeeff"],
    },
    hud: { kills: true },
    endcard: { logo: "logo", hero: "hero" },
    sounds: {}, // name -> token; the engine plays pop, gem, levelup, nova, roar, hit, win, close (+ weapon sounds)
    images: {}, // name -> token
  };
  function merge(a, b) {
    if (b === undefined) return a;
    if (!a || typeof a !== "object" || Array.isArray(a) || !b || typeof b !== "object" || Array.isArray(b)) return b;
    const o = Object.assign({}, a);
    Object.keys(b).forEach(function (k) {
      o[k] = merge(a[k], b[k]);
    });
    return o;
  }
  const CFG = merge(DEFAULTS, window.PRESET_CONFIG || {});
  const R = CFG.rules,
    T = CFG.text,
    DIFF = CFG.difficulty,
    COL = CFG.colors,
    ELL = CFG.world.ellipse,
    INK = "#13244d";
  let rand = Math.random;
  function seed(s) {
    rand = function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- the arena polygon ----------
  const ARENA = CFG.arena.points;
  const CENTER = CFG.arena.center
    ? { x: CFG.arena.center[0], y: CFG.arena.center[1] }
    : {
        x: ARENA.reduce(function (s, p) { return s + p[0]; }, 0) / ARENA.length,
        y: ARENA.reduce(function (s, p) { return s + p[1]; }, 0) / ARENA.length,
      };
  function shrink(m) {
    return ARENA.map(function (p) {
      const dx = p[0] - CENTER.x,
        dy = p[1] - CENTER.y,
        d = Math.hypot(dx, dy) || 1;
      return [p[0] - (dx / d) * m, p[1] - (dy / d) * m];
    });
  }
  const POLY = { hero: shrink(CFG.arena.pad.hero), enemy: shrink(CFG.arena.pad.enemy), boss: shrink(CFG.arena.pad.boss) };
  function inside(poly, x, y) {
    let inn = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i],
        b = poly[j];
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inn = !inn;
    }
    return inn;
  }
  // pushes o back onto the polygon; true when it had left it
  function clampTo(poly, o) {
    if (inside(poly, o.x, o.y)) return false;
    let bx = o.x,
      by = o.y,
      bd = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[j],
        b = poly[i],
        ex = b[0] - a[0],
        ey = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((o.x - a[0]) * ex + (o.y - a[1]) * ey) / (ex * ex + ey * ey)));
      const px = a[0] + ex * t,
        py = a[1] + ey * t,
        d = (px - o.x) ** 2 + (py - o.y) ** 2;
      if (d < bd) {
        bd = d;
        bx = px;
        by = py;
      }
    }
    o.x = bx;
    o.y = by;
    return true;
  }
  function edgePoint(poly) {
    const i = (rand() * poly.length) | 0,
      a = poly[i],
      b = poly[(i + 1) % poly.length],
      t = rand();
    return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t };
  }

  // ---------- camera: follows the hero over the plate ----------
  const cam = { x: 0, y: 0 };
  function followCam() {
    const v = PA.view,
      W = CFG.world,
      h = G.hero;
    cam.x = Math.max(0, Math.min(Math.max(0, W.w - v.w), h.x - v.w / 2));
    cam.y = Math.max(0, Math.min(Math.max(0, W.h - v.h), h.y - v.h * W.camY));
  }
  function toView(x, y) {
    return { x: x - cam.x, y: y - cam.y };
  }
  function toWorld(x, y) {
    return { x: x + cam.x, y: y + cam.y };
  }
  function toClient(x, y) {
    return PA.toClient(x - cam.x, y - cam.y);
  }

  // ---------- bodies: a still, two stills, or a sheet, all through PA.actor ----------
  window.PA_SHEETS = window.PA_SHEETS || {};
  const tinted = {};
  function tintImg(name, tint) {
    const key = name + "~" + tint;
    if (tinted[key]) return key;
    const im = PA.img[name],
      cv = document.createElement("canvas");
    cv.width = im.width || 1;
    cv.height = im.height || 1;
    const c = cv.getContext("2d");
    if (im.width) c.drawImage(im, 0, 0);
    c.globalCompositeOperation = "source-atop"; // an isolated canvas: only the sprite's own pixels take the tint
    c.globalAlpha = 0.5;
    c.fillStyle = tint;
    c.fillRect(0, 0, cv.width, cv.height);
    PA.img[key] = tinted[key] = cv;
    return key;
  }
  function imgName(name, tint) {
    return tint ? tintImg(name, tint) : name;
  }
  // one atlas row from stills, anchored like prep_assets does (base: bottom centre; center: middle)
  function stillSheet(names, faces, anchor, fps) {
    const key = "__" + names.join("+") + ":" + faces + ":" + anchor;
    if (window.PA_SHEETS[key]) return key;
    const ims = names.map(function (n) {
      return PA.img[n];
    });
    const w = Math.max.apply(null, ims.map(function (i) { return i.width || 1; })),
      h = Math.max.apply(null, ims.map(function (i) { return i.height || 1; }));
    const cv = document.createElement("canvas");
    cv.width = w * ims.length;
    cv.height = h;
    const c = cv.getContext("2d");
    ims.forEach(function (im, i) {
      if (im.width) c.drawImage(im, i * w + (w - im.width) / 2, anchor === "center" ? (h - im.height) / 2 : h - im.height);
    });
    PA.img[key] = cv;
    const views = {};
    views[faces] = 0;
    window.PA_SHEETS[key] = { w: w, h: h, ax: w / 2, ay: anchor === "center" ? h / 2 : h, anchor: anchor,
      anims: { move: { views: views, frames: ims.length, fps: fps } } };
    return key;
  }
  function makeBody(sp, size, phase) {
    sp = sp || {};
    const m = Object.assign({ size: size, phase: phase || 0 }, sp.motion || {});
    if (sp.sheet && window.PA_SHEETS[sp.sheet]) return PA.actor(sp.sheet, m); // an optional sheet; else the stills
    const names = (sp.images || [sp.image]).map(function (n) {
      return imgName(n, sp.tint);
    });
    return PA.actor(stillSheet(names, sp.faces || "r", sp.anchor || "base", (sp.motion || {}).fps), m);
  }
  function still(c, name, x, y, h, o) {
    o = o || {};
    const im = PA.img[name];
    if (!im || !im.width) return;
    const w = (h * im.width) / im.height;
    c.save();
    c.translate(x, y);
    if (o.rot) c.rotate(o.rot);
    if (o.alpha != null) c.globalAlpha = o.alpha;
    c.drawImage(im, -w / 2, o.center ? -h / 2 : -h, w, h);
    c.restore();
  }

  let G;
  const wfx = PA.makeFx(),
    ufx = PA.makeFx();
  const PARTS = { input: {}, move: {}, spawn: {}, payoff: {}, win: {} };
  let P = {}; // the chosen parts
  const LEVELS = CFG.levels;

  function playing() {
    return G.phase === "play" || G.phase === "novaReady" || G.phase === "nova" || G.phase === "pre" || G.phase === "ending";
  }

  // ---------- enemies ----------
  function pickType(w) {
    if (w.enemy) return w.enemy;
    const keys = Object.keys(w.mix);
    let total = 0;
    keys.forEach(function (k) { total += w.mix[k]; });
    let r = rand() * total;
    for (const k of keys) {
      r -= w.mix[k];
      if (r <= 0) return k;
    }
    return keys[keys.length - 1];
  }
  function addEnemy(type, x, y) {
    const E = CFG.enemies[type];
    if (!E) throw new Error("no enemy type " + type);
    const o = { x: x, y: y };
    clampTo(POLY.enemy, o);
    const hp = E.hp * DIFF.enemyHp;
    const e = { type: type, E: E, x: o.x, y: o.y, vx: 0, vy: 0, hp: hp, max: hp, size: E.size || 54, pop: 0, hitT: 0, cd: 0,
      fire: 0.5 + rand(), wob: rand() * 6, dead: false,
      sp: E.speed * (1 + rand() * (E.vary == null ? 0.5 : E.vary)) * DIFF.speed + G.stage * R.stageSpeed };
    e.body = makeBody(E.sprite, e.size, rand() * 4);
    G.enemies.push(e);
    return e;
  }
  // crawl in from the arena edge: off screen when the edge allows, else far from the hero
  function spawnEdge(type) {
    if (G.enemies.length >= R.maxEnemies) return null;
    const v = PA.view;
    let p = null;
    for (let k = 0; k < 14 && !p; k++) {
      const q = edgePoint(POLY.enemy);
      if (q.x < cam.x - 30 || q.x > cam.x + v.w + 30 || q.y < cam.y + 150 || q.y > cam.y + v.h + 30) p = q;
    }
    for (let k = 0; k < 14 && !p; k++) {
      const q = edgePoint(POLY.enemy);
      if (Math.hypot(q.x - G.hero.x, q.y - G.hero.y) > 420) p = q;
    }
    p = p || edgePoint(POLY.enemy);
    return addEnemy(type, p.x, p.y);
  }
  function spawnNear(type, r0, r1) {
    const a = rand() * Math.PI * 2,
      r = r0 + rand() * (r1 - r0);
    return addEnemy(type, G.hero.x + Math.cos(a) * r, G.hero.y + Math.sin(a) * r * ELL);
  }
  function dmgNumber(x, y, dmg, big) {
    const crit = rand() < 0.15;
    const n = Math.round(dmg * R.dmgShow * (big ? 3 + rand() * 4 : 1 + rand() * 0.5) + (crit ? dmg * R.dmgShow * 0.6 : 0));
    wfx.text(x, y - 40, String(n), { size: big ? 40 : crit ? 36 : 28, color: crit || big ? "#ffe14d" : "#fff", life: 0.75 });
  }
  function dropPickups(x, y) {
    ["heal", "magnet"].forEach(function (k) {
      const Pk = CFG.pickups[k];
      if (!Pk || !Pk.chance || G.ending) return;
      const on = G.items.filter(function (i) { return i.kind === k; }).length;
      if (on < (Pk.max || 1) && rand() < Pk.chance) G.items.push({ kind: k, x: x, y: y, bob: rand() * 6, pop: 0 });
    });
  }
  function killEnemy(e, big) {
    if (e.dead) return;
    e.dead = true;
    G.kills++;
    wfx.burst(e.x, e.y - e.size * 0.4, { n: big ? 8 : 12, colors: COL.burst, speed: 320, life: 0.6, size: 11 });
    wfx.burst(e.x, e.y - e.size * 0.4, { n: 4, colors: ["#fff"], speed: 160, life: 0.35, size: 12, shape: "spark", additive: true });
    if (!big || (G.novaNums < 12 && rand() < 0.3)) {
      dmgNumber(e.x, e.y - e.size * 0.3, e.max, big);
      if (big) G.novaNums++;
    }
    const n = e.E.gems == null ? 1 : e.E.gems;
    for (let i = 0; i < n; i++) G.gems.push({ x: e.x + (rand() - 0.5) * 16 * n, y: e.y - 6, vx: 0, vy: 0, fly: false, bob: rand() * 6, pop: 0 });
    if (!big) dropPickups(e.x, e.y);
    PA.audio.play("pop", 0.55, 0.9 + rand() * 0.35);
    PA.emit("kill", { type: e.type });
    if (e.E.splits && !big)
      for (let i = 0; i < e.E.splits.count; i++) {
        const k = addEnemy(e.E.splits.into, e.x + (i - (e.E.splits.count - 1) / 2) * 30, e.y + (rand() - 0.5) * 20);
        k.pop = 0.6;
      }
  }
  function hitEnemy(e, dmg) {
    if (e.dead) return;
    e.hp -= dmg * G.dmgMul;
    e.hitT = 0.1;
    if (e.hp <= 0) killEnemy(e);
  }
  function hurtHero(dmg) {
    const h = G.hero;
    if (h.dead || G.phase === "nova" || G.phase === "result") return;
    h.hp -= dmg * (G.ending ? G.dmgK : 1);
    if (!G.ending) h.hp = Math.max(Math.min(R.hpFloor, h.max), h.hp); // no death before the ending
    h.hurt = 0.15;
    if (h.hp <= 0) heroDown();
  }
  function heroDown() {
    const h = G.hero;
    if (h.dead) return;
    h.hp = 0;
    h.dead = true;
    PA.tween(h, { fall: 1 }, 0.6, { ease: "outQuad" });
    wfx.burst(h.x, h.y - 50, { n: 24, colors: ["#ff8a1f", "#fff", COL.bolt], speed: 300, life: 0.7, size: 12 });
    finish("close", "hero");
  }

  // ---------- the boss ----------
  function bossAlive() {
    const b = G.boss;
    return b && !b.dead && b.state !== "enter";
  }
  function hitBoss(dmg) {
    const b = G.boss;
    if (!bossAlive() || G.phase !== "ending") return;
    b.hp -= dmg * G.dmgMul;
    b.hitT = 0.08;
    if (rand() < 0.5) wfx.text(b.x + (rand() - 0.5) * 80, b.y - b.size * 0.45, String(Math.round(dmg * R.dmgShow + rand() * 9)), { size: 32, color: "#fff" });
    if (b.hp <= 0) bossDown();
  }
  function bossDown() {
    const b = G.boss;
    b.dead = true;
    b.hp = 0;
    PA.emit("bossDown", { fight: Math.round((G.t - b.born) * 10) / 10 });
    PA.audio.play("nova", 0.7, 1.3);
    PA.shake(16, 0.6);
    PA.flash("#ffffff", 0.6, 0.4);
    wfx.burst(b.x, b.y - b.size * 0.35, { n: 70, colors: COL.burst, speed: 620, life: 1, size: 16 });
    wfx.burst(b.x, b.y - b.size * 0.35, { n: 20, colors: ["#fff", "#ffe14d"], speed: 380, life: 0.8, size: 20, shape: "spark", additive: true });
    wfx.text(b.x, b.y - b.size * 0.8, String(Math.round(b.max * R.dmgShow)), { size: 56, color: "#ffe14d", life: 1.1 });
    for (let i = 0; i < 12; i++) G.gems.push({ x: b.x + (rand() - 0.5) * 160, y: b.y + (rand() - 0.5) * 80, vx: 0, vy: 0, fly: false, bob: rand() * 6, pop: 0 });
    G.kills++;
    wipe();
  }
  function wipe() {
    for (const e of G.enemies) if (!e.dead) killEnemy(e, true);
  }
  // the boss's damage per second from what the player owns now (the boss's HP is that x boss.seconds)
  function weaponDps(W, crowd) {
    const n = W.count || 1;
    switch (W.type) {
      case "single":
        return W.dmg * W.rate * (crowd ? n * (W.splash ? 3 : 1) : n === 1 ? 1 : Math.min(n, 1 + (n - 1) * 0.7));
      case "orbit":
        return crowd ? (n * W.dmg) / (W.hitGap || 0.12) * 0.3 : ((n * W.dmg) / (W.bossGap || 0.6)) * 0.5;
      case "nova":
        return (W.dmg / W.every) * (crowd ? 6 : 0.5);
      case "chain":
        return W.dmg * W.rate * (crowd ? 1 + (W.jumps || 3) * (W.falloff == null ? 0.8 : W.falloff) : 1);
      case "cone":
        return W.dmg * W.rate * (crowd ? 4 : 0.8);
    }
    return 0;
  }
  function estDps(list, crowd) {
    return (list || G.weapons).reduce(function (s, w) { return s + weaponDps(w.def, crowd); }, 0) * G.dmgMul;
  }
  function factor() {
    return G.goodMoves >= DIFF.goodMoves ? DIFF.good : DIFF.careless;
  }
  function bossReach(b) {
    return b.size * 0.46;
  }
  function spawnBoss() {
    const B = CFG.boss,
      E = CFG.enemies[B.enemy],
      v = PA.view,
      h = G.hero;
    G.warn = null;
    const dps = estDps(null, false),
      f = factor();
    // the floor comes before the multiplier, so tune.py's knob still moves a weak build's boss
    const hp = Math.round(Math.max(B.minHp, dps * B.seconds) * f);
    const spot = { x: Math.max(cam.x + 170, Math.min(cam.x + v.w - 170, h.x)), y: Math.max(cam.y + 500, h.y - 380) };
    clampTo(POLY.boss, spot);
    const size = E.size || 230;
    G.boss = { E: E, x: spot.x, y: spot.y, drop: 1, hp: hp, max: hp, size: size, state: "enter", st: 0, dx: 0, dy: 1,
      hitT: 0, cd: 0, born: G.t, dead: false, vx: 0, vy: 0 };
    G.boss.body = makeBody(E.sprite, size, 0);
    PA.tween(G.boss, { drop: 0 }, 0.65, { ease: "inQuad", done: function () {
      const b = G.boss;
      if (!b || b.dead) return;
      b.state = "walk";
      b.st = 0;
      b.born = G.t;
      PA.shake(16, 0.5);
      wfx.burst(b.x, b.y - 10, { n: 26, colors: ["#e9c88f", "#fff6dc", "#c9a66b"], speed: 380, life: 0.6, size: 14, shape: "circle" });
    } });
    G.phase = "ending";
    PA.emit("boss", { hp: hp, dps: Math.round(dps), f: f, goodMoves: G.goodMoves });
  }
  function updateBoss(dt) {
    const b = G.boss,
      h = G.hero,
      E = b.E,
      C = E.charge || {};
    b.st += dt;
    b.hitT = Math.max(0, b.hitT - dt);
    b.cd = Math.max(0, b.cd - dt);
    const dx = h.x - b.x,
      dy = h.y - b.y,
      d = Math.hypot(dx, dy) || 1;
    b.vx = b.vy = 0;
    if (b.state === "walk") {
      b.vx = (dx / d) * E.speed;
      b.vy = (dy / d) * E.speed;
      if (C.every && b.st > C.every) {
        b.state = "windup";
        b.st = 0;
        b.dx = dx / d;
        b.dy = dy / d;
      }
    } else if (b.state === "windup") {
      if (b.st > (C.windup || 0.8)) {
        b.state = "charge";
        b.st = 0;
        PA.audio.play("roar", 0.6, 1.3);
      }
    } else if (b.state === "charge") {
      b.vx = b.dx * (C.speed || 900);
      b.vy = b.dy * (C.speed || 900);
      PA.shake(4, 0.1);
    } else if (b.state === "recover") {
      if (b.st > (C.recover || 0.75)) {
        b.state = "walk";
        b.st = 0;
      }
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const out = clampTo(POLY.boss, b);
    if (b.state === "charge" && (b.st > (C.dur || 0.6) || out)) {
      b.state = "recover"; // a charge stops at the floor's edge
      b.st = 0;
    }
    if (b.state !== "enter") b.body.update(dt, b.vx, b.vy);
    if (b.state !== "enter" && d < bossReach(b) && h.inv <= 0 && !h.dead) {
      const charging = b.state === "charge";
      if (charging || b.cd <= 0) {
        hurtHero(charging ? C.dmg || 50 : E.touch || 20);
        h.inv = charging ? 1 : 0.4;
        b.cd = E.touchGap || 0.8;
        h.kb = { x: (dx / d) * (charging ? 900 : 400), y: (dy / d) * (charging ? 900 : 400) };
        PA.shake(charging ? 16 : 6, 0.4);
        PA.flash("#ff3b6b", 0.35, 0.3);
        PA.audio.play("hit", 0.9, 0.8);
      }
    }
  }

  // ---------- weapons ----------
  function addWeapon(id) {
    const W = CFG.weapons[id];
    if (!W) throw new Error("no weapon " + id);
    G.weapons.push({ id: id, def: Object.assign({}, W), cd: 0.2 + G.weapons.length * 0.1, lv: 1, a: 0, dcd: [] });
  }
  function weapon(id) {
    return G.weapons.find(function (w) { return w.id === id; });
  }
  // the boss when it is inside bossRange, else the nearest enemy inside range
  function target(W, from) {
    const h = from || G.hero;
    const b = G.boss;
    if (bossAlive() && G.phase === "ending" && (b.x - h.x) ** 2 + (b.y - b.size * 0.3 - h.y) ** 2 < (W.bossRange || 950) ** 2)
      return { x: b.x, y: b.y - b.size * 0.3, boss: true };
    let best = null,
      bd = W.range * W.range;
    for (const e of G.enemies) {
      if (e.dead) continue;
      const d = (e.x - h.x) ** 2 + (e.y - h.y) ** 2;
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best && { x: best.x, y: best.y - best.size * 0.4, e: best };
  }
  function muzzle() {
    const h = G.hero;
    return { x: h.x + Math.cos(h.aim) * 40, y: h.y - CFG.hero.size * 0.5 };
  }
  function enemiesNear(x, y, r, ell) {
    return G.enemies.filter(function (e) {
      return !e.dead && (e.x - x) ** 2 + ((e.y - y) / (ell || 1)) ** 2 < r * r;
    });
  }
  function fireWeapon(w) {
    const W = w.def,
      h = G.hero;
    if (W.type === "nova") {
      const hits = enemiesNear(h.x, h.y, W.radius, ELL);
      const b = G.boss,
        bossIn = bossAlive() && (b.x - h.x) ** 2 + ((b.y - h.y) / ELL) ** 2 < (W.radius + b.size * 0.4) ** 2;
      if (!hits.length && !bossIn) return false;
      hits.forEach(function (e) { hitEnemy(e, W.dmg); });
      if (bossIn) hitBoss(W.dmg);
      G.pulses.push({ r: W.radius, t: 0, color: W.color || "#bffcff" });
      if (W.sound) PA.audio.play(W.sound, 0.4);
      return true;
    }
    const tg = target(W);
    if (!tg) return false;
    h.aim = Math.atan2(tg.y - h.y + CFG.hero.size * 0.5, tg.x - h.x);
    const m = muzzle(),
      a = Math.atan2(tg.y - m.y, tg.x - m.x);
    if (W.type === "single") {
      const n = W.count || 1;
      if (W.splash) {
        const list = [tg];
        if (!tg.boss)
          G.enemies
            .filter(function (e) { return !e.dead && e !== tg.e && (e.x - h.x) ** 2 + (e.y - h.y) ** 2 < W.range * W.range; })
            .slice(0, n - 1)
            .forEach(function (e) { list.push({ x: e.x, y: e.y - e.size * 0.4 }); });
        for (let i = 0; i < n; i++) {
          const q = list[i % list.length];
          G.rockets.push({ sx: m.x, sy: m.y, tx: q.x + (rand() - 0.5) * 60, ty: q.y + (rand() - 0.5) * 40, t: 0, W: W });
        }
      } else
        for (let i = 0; i < n; i++) {
          const aa = a + (i - (n - 1) / 2) * (W.spread || 0.2);
          G.bolts.push({ x: m.x, y: m.y, vx: Math.cos(aa) * (W.speed || 980), vy: Math.sin(aa) * (W.speed || 980),
            life: G.boss ? Math.max(W.life || 0.7, 1) : W.life || 0.7, W: W });
        }
    } else if (W.type === "chain") {
      let from = m,
        dmg = W.dmg;
      const pts = [[m.x, m.y]],
        hit = [];
      let cur = tg;
      for (let j = 0; j <= (W.jumps || 3) && cur; j++) {
        pts.push([cur.x, cur.y]);
        if (cur.boss) hitBoss(dmg);
        else {
          hit.push(cur.e);
          hitEnemy(cur.e, dmg);
        }
        dmg *= W.falloff == null ? 0.8 : W.falloff;
        from = cur;
        const f0 = from;
        const nx = G.enemies
          .filter(function (e) { return !e.dead && hit.indexOf(e) < 0 && Math.hypot(e.x - f0.x, e.y - f0.y) < (W.jumpRange || 160); })
          .sort(function (p, q) { return Math.hypot(p.x - f0.x, p.y - f0.y) - Math.hypot(q.x - f0.x, q.y - f0.y); })[0];
        cur = nx && { x: nx.x, y: nx.y - nx.size * 0.4, e: nx };
      }
      G.zaps.push({ pts: pts, t: 0.2, color: W.color || "#bfe9ff", seed: rand() * 1000 });
    } else if (W.type === "cone") {
      const half = W.angle || 0.6;
      G.enemies.forEach(function (e) {
        if (e.dead) return;
        const dx = e.x - m.x,
          dy = e.y - e.size * 0.4 - m.y,
          d = Math.hypot(dx, dy);
        let da = Math.abs(Math.atan2(dy, dx) - a);
        if (da > Math.PI) da = Math.PI * 2 - da;
        if (d < W.range && da < half) hitEnemy(e, W.dmg);
      });
      if (tg.boss && Math.hypot(tg.x - m.x, tg.y - m.y) < W.range + G.boss.size * 0.3) hitBoss(W.dmg);
      G.flames.push({ x: m.x, y: m.y, a: a, range: W.range, half: half, t: 0.22, color: W.color || "#ffb02e" });
    }
    if (W.sound) PA.audio.play(W.sound, W.vol || 0.25, W.pitch || 1);
    return true;
  }
  function updateWeapons(dt) {
    for (const w of G.weapons) {
      const W = w.def;
      if (W.type === "orbit") {
        w.a += dt * (W.spin || 4);
        const n = W.count || 2;
        for (let k = 0; k < n; k++) {
          w.dcd[k] = (w.dcd[k] || 0) - dt;
          if (w.dcd[k] > 0) continue;
          const p = orbitPos(w, k);
          const e = G.enemies.find(function (o) {
            return !o.dead && (o.x - p.x) ** 2 + (o.y - o.size * 0.35 - p.y) ** 2 < (W.size || 24) ** 2 + (o.size * 0.4) ** 2;
          });
          if (e) {
            hitEnemy(e, W.dmg);
            w.dcd[k] = W.hitGap || 0.12;
            continue;
          }
          const b = G.boss;
          // slow on the boss, so hugging it is never the best move
          if (bossAlive() && (b.x - p.x) ** 2 + (b.y - b.size * 0.3 - p.y) ** 2 < (b.size * 0.48) ** 2) {
            hitBoss(W.dmg);
            w.dcd[k] = W.bossGap || 0.6;
          }
        }
        continue;
      }
      w.cd -= dt;
      if (w.cd > 0) continue;
      w.cd = fireWeapon(w) ? (W.type === "nova" ? W.every : 1 / W.rate) : 0.1;
    }
    for (let i = G.bolts.length - 1; i >= 0; i--) {
      const s = G.bolts[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      let hit = false;
      const b = G.boss;
      if (bossAlive() && (s.x - b.x) ** 2 + ((s.y - b.y + b.size * 0.3) / 0.8) ** 2 < (b.size * 0.43) ** 2) {
        hitBoss(s.W.dmg);
        hit = true;
      }
      if (!hit)
        for (const e of G.enemies) {
          if (e.dead) continue;
          if ((s.x - e.x) ** 2 + (s.y - e.y + e.size * 0.4) ** 2 < (e.size * 0.62) ** 2) {
            hitEnemy(e, s.W.dmg);
            hit = true;
            break;
          }
        }
      if (hit) wfx.burst(s.x, s.y, { n: 3, colors: ["#bffcff", s.W.color || COL.bolt], speed: 160, life: 0.25, size: 7, shape: "circle", additive: true });
      if (hit || s.life <= 0) G.bolts.splice(i, 1);
    }
    for (let i = G.rockets.length - 1; i >= 0; i--) {
      const r = G.rockets[i];
      r.t += dt / (r.W.flight || 0.55);
      if (r.t < 1) continue;
      G.rockets.splice(i, 1);
      wfx.burst(r.tx, r.ty, { n: 18, colors: ["#ffd23a", "#ff8a1f", "#fff"], speed: 380, life: 0.5, size: 14, shape: "circle", additive: true });
      PA.shake(5, 0.2);
      PA.audio.play(r.W.boom || "pop", 0.6, 0.6);
      enemiesNear(r.tx, r.ty, r.W.splash, ELL).forEach(function (e) { hitEnemy(e, r.W.dmg); });
      const b = G.boss;
      if (bossAlive() && (b.x - r.tx) ** 2 + (b.y - b.size * 0.2 - r.ty) ** 2 < (r.W.splash + b.size * 0.15) ** 2) hitBoss(r.W.dmg);
    }
    for (const p of G.pulses) p.t += dt;
    G.pulses = G.pulses.filter(function (p) { return p.t < 0.4; });
    for (const z of G.zaps) z.t -= dt;
    G.zaps = G.zaps.filter(function (z) { return z.t > 0; });
    for (const f of G.flames) f.t -= dt;
    G.flames = G.flames.filter(function (f) { return f.t > 0; });
  }
  function orbitPos(w, k) {
    const W = w.def,
      h = G.hero,
      n = W.count || 2,
      a = w.a + (k * Math.PI * 2) / n;
    return { x: h.x + Math.cos(a) * (W.radius || 100), y: h.y - 30 + Math.sin(a) * (W.radius || 100) * ELL };
  }

  // ---------- cards ----------
  function applyCard(id, weapons, hero) {
    const C = CFG.cards[id];
    if (C.weapon) {
      if (weapons === G.weapons) addWeapon(C.weapon);
      else weapons.push({ id: C.weapon, def: Object.assign({}, CFG.weapons[C.weapon]) });
    }
    [].concat(C.stat || []).forEach(function (s) {
      const apply = function (o) {
        if (s.set != null) o[s.key] = s.set;
        else if (s.mul != null) o[s.key] = (o[s.key] || 0) * s.mul;
        else o[s.key] = (o[s.key] || 0) + (s.add || 0);
      };
      if (s.of === "hero") {
        const before = hero.max;
        apply(hero);
        if (s.key === "max" && hero.hp != null) hero.hp += hero.max - before;
      } else
        weapons.forEach(function (w) {
          if (s.of === "all" || w.id === s.of) {
            apply(w.def);
            w.lv = (w.lv || 1) + 1;
          }
        });
    });
  }
  // how much a card adds: crowd DPS + boss DPS; hero cards a little, by kind
  function cardScore(id) {
    const C = CFG.cards[id];
    if (C.score != null) return C.score;
    const copy = G.weapons.map(function (w) { return { id: w.id, def: Object.assign({}, w.def), lv: w.lv }; });
    const hero = { speed: G.hero.speed, max: G.hero.max, magnet: G.hero.magnet, damage: 1 };
    const before = estDps(copy, true) + estDps(copy, false) * 2;
    applyCard(id, copy, hero);
    return estDps(copy, true) * hero.damage + estDps(copy, false) * 2 * hero.damage - before
      + (hero.speed - G.hero.speed) * 0.2 + (hero.max - G.hero.max) * 0.3 + (hero.magnet - G.hero.magnet) * 0.05;
  }
  function openCards() {
    const L = LEVELS[G.stage];
    let keys = L.offer.slice();
    if (L.untaken)
      keys = keys.filter(function (k) {
        return G.picks.indexOf(k) < 0 && !(CFG.cards[k].weapon && weapon(CFG.cards[k].weapon));
      });
    keys = keys.slice(0, L.show || 3);
    let best = 0;
    if (L.best != null) best = Math.max(0, keys.indexOf(L.best));
    else {
      let bs = -1e9;
      keys.forEach(function (k, i) {
        const s = cardScore(k);
        if (s > bs) {
          bs = s;
          best = i;
        }
      });
    }
    G.phase = "cards";
    G.cards = { keys: keys, best: best, t: 0, a: 0, picked: -1, items: keys.map(function () { return { s: 0 }; }) };
    wfx.texts.length = 0;
    G.banner = null;
    G.cards.items.forEach(function (it, i) {
      PA.tween(it, { s: 1 }, 0.45, { delay: 0.15 + i * 0.1, ease: "outBack", real: true });
    });
    PA.tween(G.cards, { a: 1 }, 0.25, { real: true });
    PA.setTimeScale(0, 0.25);
    PA.input.id = null;
    PA.input.down = false;
    G.goal = null;
    PA.audio.play("levelup", 0.8);
    PA.audio.duck(0.2, 1.2);
    PA.emit("levelup", { level: G.level + 1, cards: keys, best: best });
  }
  function pickCard(i) {
    const C = G.cards;
    if (!C || C.picked >= 0 || G.phase !== "cards") return;
    C.picked = i;
    const key = C.keys[i],
      card = CFG.cards[key];
    if (i === C.best) G.goodMoves++;
    applyCard(key, G.weapons, G.hero);
    if (G.hero.damage) G.dmgMul = G.hero.damage;
    G.picks.push(key);
    G.level++;
    G.stage++;
    G.xp = 0;
    PA.emit("pick", { card: key, level: G.level, best: i === C.best });
    PA.audio.play("gem", 0.8, 1.4);
    PA.tween(C.items[i], { s: 1.15 }, 0.15, { real: true, ease: "outQuad" });
    PA.tween(C, { a: 0 }, 0.3, { delay: 0.35, real: true, done: function () { if (G.cards === C) G.cards = null; } });
    PA.after(0.35, function () {
      if (G.phase !== "cards") return;
      G.phase = "play";
      PA.setTimeScale(1, 0.3);
      wfx.burst(G.hero.x, G.hero.y - 50, { n: 30, colors: [COL.bolt, "#ffffff", "#ffd23a"], speed: 420, life: 0.6, shape: "spark", additive: true });
      showBanner(card.name.toUpperCase() + "!", "#7ff3ff");
    }, true);
  }

  // ---------- the ending ----------
  function addWaves(list, t0) {
    (list || []).forEach(function (w) {
      if (w.rate != null) G.streams.push(Object.assign({ acc: 0 }, w, { at: t0 + (w.at || 0), to: w.to == null ? 1e9 : t0 + w.to }));
      else for (let k = 0; k < (w.count || 1); k++) G.spawns.push({ t: t0 + (w.at || 0) + k * (w.gap || 0.3), w: w });
    });
    G.spawns.sort(function (a, b) { return a.t - b.t; });
  }
  function startEnding() {
    if (G.ending || G.over) return;
    G.ending = true;
    G.phase = "pre";
    G.spawns = [];
    G.streams = [];
    PA.emit("ending", { win: CFG.parts.win, goodMoves: G.goodMoves });
    P.win.start(api);
  }

  // ---------- results ----------
  function finish(kind, why) {
    if (G.over) return;
    G.over = true;
    G.phase = "result";
    G.result = kind;
    G.cards = null;
    G.goal = null;
    PA.input.id = null;
    PA.input.down = false;
    const won = kind === "win";
    G.banner = { text: won ? (CFG.parts.win === "survive" ? T.winSurvive : T.win) : T.close, color: won ? "#ffd23a" : "#ff6fb5", s: 0, big: true };
    G.sub = P.win.sub(kind, why, api);
    PA.tween(G.banner, { s: 1 }, 0.5, { ease: "outBack", real: true });
    PA.setTimeScale(0.35, 0.2);
    PA.after(0.9, function () { PA.setTimeScale(1, 0.3); }, true);
    PA.audio.duck(0.15, R.endHold);
    PA.audio.play(won ? "win" : "close", 1);
    PA.emit("result", { result: kind, why: why, kills: G.kills, level: G.level, hp: Math.round(G.hero.hp),
      margin: P.win.margin(kind, why, api), goodMoves: G.goodMoves, time: Math.round(G.t * 10) / 10 });
    PA.after(R.endHold, endCard, true);
  }
  function stopLine(text, sub, why) {
    G.over = true;
    G.phase = "result";
    G.result = "close";
    G.cards = null;
    G.goal = null;
    PA.setTimeScale(1);
    G.banner = { text: text, color: "#ffe14d", s: 0, big: true };
    G.sub = sub;
    PA.tween(G.banner, { s: 1 }, 0.3, { ease: "outBack", real: true });
    PA.emit("result", { result: "close", why: why, kills: G.kills, level: G.level, margin: P.win.margin("close", why, api), goodMoves: G.goodMoves });
    PA.after(why === "idle" ? 1.4 : 2.0, endCard, true);
  }
  function endCard() {
    G.phase = "end";
    G.banner = null;
    PA.setTimeScale(1);
    PA.audio.musicTo(0.25, 0.6);
    PA.emit("endcard", { result: G.result });
  }
  function showBanner(text, color) {
    G.banner = { text: text, color: color, s: 0 };
    PA.tween(G.banner, { s: 1 }, 0.35, { ease: "outBack", real: true });
    const bn = G.banner;
    PA.after(1.2, function () { if (G.banner === bn) G.banner = null; }, true);
  }
  function pct(b) {
    return Math.max(1, Math.ceil((Math.max(0, b.hp) / b.max) * 100));
  }

  // a good place to walk: of 12 spots around the hero, the open floor farthest from any enemy and clear of the
  // boss and its charge lane; on screen, clear of the HUD and the pill. The hint's spot and the good bot's
  function openSpot() {
    const h = G.hero,
      v = PA.view,
      b = bossAlive() ? G.boss : null;
    let best = null,
      bestS = -1e9;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2,
        p = { x: h.x + Math.cos(a) * R.hintRadius, y: h.y + Math.sin(a) * R.hintRadius * ELL };
      if (clampTo(POLY.hero, p) || p.y - cam.y < 330 || p.y - cam.y > v.h - 230 || p.x - cam.x < 70 || p.x - cam.x > v.w - 70) continue;
      let s = 600;
      for (const e of G.enemies) if (!e.dead) s = Math.min(s, Math.hypot(e.x - p.x, e.y - p.y));
      for (const q of G.eshots) s = Math.min(s, Math.hypot(q.x - p.x, q.y - p.y) + 60);
      if (b) {
        s = Math.min(s, Math.hypot(b.x - p.x, b.y - p.y) - bossReach(b) - 150);
        if (b.state === "windup" || b.state === "charge") {
          const t = Math.max(0, (p.x - b.x) * b.dx + (p.y - b.y) * b.dy),
            lx = b.x + b.dx * t,
            ly = b.y + b.dy * t;
          if (Math.hypot(p.x - lx, p.y - ly) < bossReach(b) + 60) s -= 500;
        }
      }
      s -= Math.hypot(p.x - CENTER.x, p.y - CENTER.y) * 0.05; // a little pull to the middle, away from corners
      if (s > bestS) {
        bestS = s;
        best = p;
      }
    }
    if (!best) {
      const dx = CENTER.x - h.x,
        dy = CENTER.y - h.y,
        d = Math.hypot(dx, dy) || 1;
      best = { x: h.x + (dx / d) * 150, y: h.y + (dy / d) * 150 };
      clampTo(POLY.hero, best);
    }
    return best;
  }

  // ---------- the default parts ----------
  // input: tap the floor and the hero walks there; hold and slide to keep steering. The goal is set on pointerdown
  // (a quick tap can press and release between two frames)
  PARTS.input.tapToMove = {
    down: function (x, y) {
      const w = toWorld(x, y),
        o = openSpot();
      if (Math.hypot(w.x - o.x, w.y - o.y) < R.goodTap && Math.hypot(w.x - G.hero.x, w.y - G.hero.y) > 100) G.goodMoves++;
      G.goal = w;
      clampTo(POLY.hero, G.goal);
    },
    move: function (x, y) {
      if (PA.input.down) {
        G.goal = toWorld(x, y);
        clampTo(POLY.hero, G.goal);
      }
    },
    up: function () {},
    steer: function () {
      const h = G.hero,
        inp = PA.input;
      if (inp.down && G.goal) {
        G.goal = toWorld(inp.x, inp.y); // the camera moves under a held finger
        clampTo(POLY.hero, G.goal);
      }
      if (!G.goal) return { x: 0, y: 0 };
      const dx = G.goal.x - h.x,
        dy = G.goal.y - h.y,
        d = Math.hypot(dx, dy);
      if (d < 14) {
        if (!inp.down) G.goal = null;
        return { x: 0, y: 0 };
      }
      const m = Math.min(1, d / 60);
      return { x: (dx / d) * m, y: (dy / d) * m };
    },
    hint: function () {
      return G.hintPt && { at: toView(G.hintPt.x, G.hintPt.y) };
    },
    label: function () { return T.tapToMove; },
  };
  // input: a virtual stick: press anywhere, drag to steer, release to stop
  PARTS.input.dragToSteer = {
    down: function (x, y) {
      G.stick = { x: x, y: y, cx: x, cy: y, counted: false };
    },
    move: function (x, y) {
      const s = G.stick;
      if (!s) return;
      s.cx = x;
      s.cy = y;
      const dx = x - s.x,
        dy = y - s.y,
        d = Math.hypot(dx, dy);
      if (!s.counted && d > 30) {
        s.counted = true;
        const o = openSpot(),
          ox = o.x - G.hero.x,
          oy = o.y - G.hero.y,
          od = Math.hypot(ox, oy) || 1;
        if ((dx * ox + dy * oy) / (d * od) > 0.7) G.goodMoves++;
      }
    },
    up: function () {
      G.stick = null;
    },
    steer: function () {
      const s = G.stick;
      if (!s || !PA.input.down) return { x: 0, y: 0 };
      const dx = s.cx - s.x,
        dy = s.cy - s.y,
        d = Math.hypot(dx, dy);
      if (d < 8) return { x: 0, y: 0 };
      const m = Math.min(1, d / 60);
      return { x: (dx / d) * m, y: (dy / d) * m };
    },
    hint: function () {
      if (!G.hintPt) return null;
      const v = PA.view,
        from = { x: v.w / 2, y: v.h * 0.72 },
        dx = G.hintPt.x - G.hero.x,
        dy = G.hintPt.y - G.hero.y,
        d = Math.hypot(dx, dy) || 1;
      return { from: from, to: { x: from.x + (dx / d) * 110, y: from.y + (dy / d) * 110 } };
    },
    label: function () { return T.dragToMove; },
  };
  // move: straight at the hero; ranged types hold at their range and shoot
  PARTS.move.chase = function (e, dt) {
    const h = G.hero,
      dx = h.x - e.x,
      dy = h.y - e.y,
      d = Math.hypot(dx, dy) || 1;
    let k = 0;
    const Rg = e.E.ranged;
    if (Rg) k = d > Rg.range * 0.85 ? 1 : d < Rg.range * 0.5 ? -0.6 : 0;
    else if (d > e.size * 0.45 + 18) k = 1;
    e.vx = (dx / d) * e.sp * k;
    e.vy = (dy / d) * e.sp * k * 0.9;
    e.x += e.vx * dt;
    e.y += e.vy * dt;
  };
  // spawn: the preplaced swarm, then bursts ({at, count, gap}) and streams ({at, to, rate}) from the arena edge
  PARTS.spawn.waves = {
    init: function () {
      const pp = CFG.preplaced;
      if (pp) for (let i = 0; i < pp.count; i++) spawnNear(pickType(pp), (pp.r || [300, 440])[0], (pp.r || [300, 440])[1]);
      addWaves(CFG.waves, 0);
    },
    update: function (dt) {
      while (G.spawns.length && G.spawns[0].t <= G.t) {
        const s = G.spawns.shift();
        if (s.w.near) spawnNear(pickType(s.w), 300, 440);
        else spawnEdge(pickType(s.w));
      }
      for (const s of G.streams) {
        if (G.t < s.at || G.t >= s.to) continue;
        const r = Array.isArray(s.rate)
          ? s.rate[0] + (s.rate[1] - s.rate[0]) * Math.min(1, (G.t - s.at) / Math.max(1, Math.min(s.to, G.t + 30) - s.at))
          : s.rate;
        s.acc += dt * r;
        while (s.acc >= 1) {
          s.acc -= 1;
          spawnEdge(pickType(s));
        }
      }
    },
  };
  // payoff: the full XP bar waits as "TAP TO UNLEASH!" in slow motion; the tap sends a ring that wipes the floor,
  // chain lightning, HP back to full; then the ending
  PARTS.payoff.nova = {
    xp: true,
    start: function () {
      G.phase = "novaReady";
      G.novaT = 0;
      PA.setTimeScale(0.4, 0.3);
      PA.emit("novaReady");
    },
    fire: function () {
      if (G.phase !== "novaReady") return;
      const N = CFG.nova,
        h = G.hero;
      G.phase = "nova";
      PA.setTimeScale(1);
      const alive = G.enemies
        .filter(function (e) { return !e.dead; })
        .sort(function (a, b) { return (a.x - h.x) ** 2 + (a.y - h.y) ** 2 - (b.x - h.x) ** 2 - (b.y - h.y) ** 2; });
      G.nova = { t: 0, r: 0, chain: alive.slice(0, N.chain), jag: 0, seed: 0 };
      PA.tween(G.nova, { r: N.radius }, 0.75, { ease: "outCubic" });
      PA.audio.play("nova", 1);
      PA.audio.duck(0.15, 1.6);
      PA.flash("#bffcff", 0.45, 0.4);
      PA.shake(18, 0.7);
      G.novaNums = 0;
      G.xp = 0;
      if (N.heal) {
        h.hp = h.max; // the burst refills HP so the ending starts fair
        wfx.text(h.x, h.y - 150, T.heal, { size: 40, color: "#7dff5a", life: 1.1, rise: 90 });
      }
      PA.emit("nova", { onScreen: alive.length });
      PA.after(0.9, function () {
        G.nova = null;
        if (G.phase === "nova") G.phase = "play";
        PA.after(N.delay, startEnding);
      });
    },
    update: function (dt) {
      if (G.phase === "novaReady") G.novaT += PA.timeScale > 0 ? dt / PA.timeScale : 0;
      const n = G.nova;
      if (!n) return;
      n.t += dt;
      n.jag -= dt;
      const h = G.hero;
      for (const e of G.enemies) if (!e.dead && (e.x - h.x) ** 2 + ((e.y - h.y) / ELL) ** 2 < n.r * n.r) killEnemy(e, true);
      if (n.jag <= 0) {
        n.jag = 0.05;
        n.seed = rand() * 1000;
      }
    },
    drawWorld: function (c) {
      const n = G.nova,
        h = G.hero;
      if (!n) return;
      const Rr = n.r,
        fade = Math.max(0, 1 - n.t / 0.9),
        col = CFG.nova.color;
      c.save();
      c.globalCompositeOperation = "lighter";
      c.translate(h.x, h.y);
      c.scale(1, ELL);
      c.translate(-h.x, -h.y);
      c.globalAlpha = fade;
      const g = c.createRadialGradient(h.x, h.y, Rr * 0.6, h.x, h.y, Math.max(1, Rr));
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(0.97, col);
      g.addColorStop(1, "#ffffff");
      c.globalAlpha = 0.35 * fade;
      c.fillStyle = g;
      c.beginPath();
      c.arc(h.x, h.y, Math.max(1, Rr), 0, 7);
      c.fill();
      c.globalAlpha = fade;
      c.strokeStyle = col;
      c.lineWidth = 18;
      c.stroke();
      c.strokeStyle = "#ffffff";
      c.lineWidth = 5;
      c.stroke();
      c.restore();
      if (n.t < 0.6) {
        c.save();
        c.globalCompositeOperation = "lighter";
        let px = h.x,
          py = h.y - 50;
        n.chain.forEach(function (e, i) {
          lightning(c, px, py, e.x, e.y - 20, n.seed + i * 17, col);
          if (i % 3 === 2) {
            px = h.x;
            py = h.y - 50;
          } else {
            px = e.x;
            py = e.y - 20;
          }
        });
        c.restore();
      }
    },
    drawUi: function (c) {
      if (G.phase !== "novaReady") return;
      const v = PA.view,
        bw = 460,
        bh = 120,
        x = v.w / 2 - bw / 2,
        y = v.h * 0.66;
      const s = 1 + Math.sin(PA.realTime * 10) * 0.06;
      c.save();
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = 0.5;
      c.fillStyle = CFG.nova.color;
      c.beginPath();
      c.ellipse(v.w / 2, y + bh / 2, bw * 0.62 * s, bh * 0.85 * s, 0, 0, 7);
      c.fill();
      c.restore();
      D.button(c, x, y, bw, bh, T.unleash, PARTS.payoff.nova.fire, { scale: s, top: "#bffcff", bot: "#1fb8d8", size: 46 });
      if (G.novaT > 0.5) D.hintHand(c, { x: v.w / 2 + 120, y: y + bh * 0.62 });
      G.novaRect = { x: x, y: y, w: bw, h: bh };
    },
    target: function () {
      return G.phase === "novaReady" && G.novaRect;
    },
  };
  // payoff: none: no screen clear; the ending starts at config.endingAt
  PARTS.payoff.none = {
    xp: false,
    start: function () {},
    update: function () {
      if (G.phase === "play" && G.stage >= LEVELS.length && G.t >= CFG.endingAt) startEnding();
    },
    drawWorld: function () {},
    drawUi: function () {},
    target: function () { return null; },
  };
  // win: a boss drops in after a warning; it falls (win), or the hero falls or the boss outlasts boss.timeout (close)
  PARTS.win.boss = {
    start: function () {
      G.warn = { t: 0 };
      PA.audio.play("roar", 0.9);
      PA.audio.duck(0.2, 1.2);
      PA.shake(10, 0.6);
      PA.emit("bossWarn");
      PA.after(CFG.boss.warn, function () {
        if (G.over) return;
        spawnBoss();
        addWaves(CFG.boss.waves, G.t);
      });
    },
    check: function () {
      const b = G.boss;
      if (b && b.dead) return { result: "win", why: "boss" };
      if (b && b.state !== "enter" && G.t - b.born > CFG.boss.timeout) return { result: "close", why: "boss" };
      return null;
    },
    // > 0 a win (the share of the boss's time left), < 0 a loss (the share of boss HP left)
    margin: function (kind) {
      const b = G.boss;
      if (kind === "win") return b ? Math.round((1 - (G.t - b.born) / CFG.boss.timeout) * 1000) / 1000 : 0;
      return b ? -Math.round((Math.max(0, b.hp) / b.max) * 1000) / 1000 : -1;
    },
    sub: function (kind) {
      const b = G.boss;
      if (kind === "win") return G.kills.toLocaleString("en-US") + " " + T.kills;
      return b ? T.bossName + " AT " + pct(b) + "% HP" : T.lv + " " + G.level + ", " + G.kills + " " + T.kills;
    },
  };
  // win: the final swarm for survive.seconds (its damage x good | careless); the hero standing at the end wins
  PARTS.win.survive = {
    start: function () {
      G.phase = "ending";
      G.endT0 = G.t;
      G.dmgK = factor();
      // the factor sizes the final swarm too, so the ending stays tunable whichever enemy types the level kept
      const f = G.dmgK;
      addWaves((CFG.survive.waves || []).map(function (w) {
        const o = Object.assign({}, w);
        if (o.rate != null) o.rate = Array.isArray(o.rate) ? o.rate.map(function (r) { return r * f; }) : o.rate * f;
        if (o.count != null) o.count = Math.max(1, Math.round(o.count * f));
        return o;
      }), G.t);
      showBanner(T.survive, "#ffe14d");
      PA.emit("survive", { seconds: CFG.survive.seconds, f: G.dmgK, goodMoves: G.goodMoves });
    },
    check: function () {
      if (G.endT0 != null && G.t - G.endT0 >= CFG.survive.seconds) {
        wipe();
        PA.flash("#ffffff", 0.5, 0.4);
        return { result: "win", why: "timer" };
      }
      return null;
    },
    left: function () {
      return G.endT0 == null ? CFG.survive.seconds : Math.max(0, CFG.survive.seconds - (G.t - G.endT0));
    },
    // > 0 a win (the share of HP left), < 0 a loss (the share of the timer left)
    margin: function (kind) {
      if (kind === "win") return Math.round((G.hero.hp / G.hero.max) * 1000) / 1000;
      return -Math.round((PARTS.win.survive.left() / CFG.survive.seconds) * 1000) / 1000;
    },
    sub: function (kind) {
      if (kind === "win") return G.kills.toLocaleString("en-US") + " " + T.kills;
      return G.endT0 == null ? T.lv + " " + G.level + ", " + G.kills + " " + T.kills : Math.ceil(PARTS.win.survive.left()) + " " + T.toGo;
    },
  };

  // what a part may use
  const api = {
    get G() { return G; },
    CFG: CFG, POLY: POLY, CENTER: CENTER, rand: function () { return rand(); },
    clampTo: clampTo, inside: inside, toView: toView, toWorld: toWorld, addEnemy: addEnemy, spawnEdge: spawnEdge,
    spawnNear: spawnNear, pickType: pickType, killEnemy: killEnemy, hitEnemy: hitEnemy, hitBoss: hitBoss, hurtHero: hurtHero,
    addWeapon: addWeapon, addWaves: addWaves, startEnding: startEnding, spawnBoss: spawnBoss, estDps: estDps,
    factor: factor, finish: finish, openSpot: openSpot, banner: showBanner, wipe: wipe, fx: wfx, ufx: ufx,
  };

  // ---------- reset, start ----------
  function reset() {
    seed(CFG.seed);
    const H = CFG.hero;
    G = {
      t: 0, phase: "play", stage: 0, level: 1, xp: 0, kills: 0, goodMoves: 0, picks: [], dmgMul: 1, dmgK: 1,
      hero: { x: H.start[0], y: H.start[1], vx: 0, vy: 0, hp: H.hp, max: H.hp, speed: H.speed, magnet: R.magnet, damage: 1,
        aim: 0, inv: 0, hurt: 0, dead: false, fall: 0, kb: null },
      weapons: [], enemies: [], gems: [], items: [], bolts: [], rockets: [], eshots: [], pulses: [], zaps: [], flames: [],
      spawns: [], streams: [], boss: null, cards: null, nova: null, novaT: 0, novaNums: 0, banner: null, sub: null, warn: null,
      goal: null, stick: null, hintPt: null, hintT: 0, hookA: 1, hookS: 0, hudA: 0, result: null, started: false, over: false,
      ending: false, endT0: null, gemCombo: 0, gemComboT: 0,
    };
    G.hero.body = makeBody(H.sprite, H.size, 0);
    H.weapons.forEach(addWeapon);
    wfx.parts.length = wfx.texts.length = 0;
    ufx.parts.length = ufx.texts.length = 0;
    PA.setTimeScale(1);
    followCam();
    P.spawn.init(api);
    G.hintPt = openSpot();
    PA.tween(G, { hookS: 1 }, 0.6, { ease: "outBack", real: true }); // the logo and the promise pop in: frame 0 moves
    PA.resetEndCard();
  }
  function start() {
    G.started = true;
    PA.tween(G, { hookA: 0 }, 0.4, { delay: 0.2, real: true });
    PA.tween(G, { hudA: 1 }, 0.4, { real: true });
    PA.emit("play");
  }
  function needXp() {
    if (G.stage < LEVELS.length) return LEVELS[G.stage];
    if (G.stage === LEVELS.length && P.payoff.xp) return CFG.nova;
    return null;
  }

  // ---------- update ----------
  function update(dt, rdt) {
    ufx.update(rdt);
    if (G.phase === "end") {
      wfx.update(dt);
      return;
    }
    if (PA.idle().timeout && G.phase !== "result") {
      // untouched: straight to the end card; after a start, one honest line first
      if (!G.started) {
        G.result = null;
        endCard();
      } else stopLine(T.timeout, P.win.sub("close", "idle", api), "idle");
      return;
    }
    const h = G.hero;
    if (!G.started) {
      // waiting, alive: the clock is held, the swarm wiggles in place, the hand taps the open floor
      followCam();
      for (const e of G.enemies) {
        e.pop = Math.min(1, e.pop + rdt * 4);
        const dx = h.x - e.x;
        e.body.update(rdt, Math.sin(PA.realTime * 7 + e.wob) * 30 + Math.sign(dx) * 4, 0);
      }
      h.body.heading = 90;
      h.body.update(rdt, 0, 0);
      wfx.update(rdt);
      return;
    }
    if (G.phase !== "result" && G.phase !== "cards") {
      if (G.t >= R.timeCap && playing()) {
        stopLine(T.timeUp, P.win.sub("close", "time", api), "time");
        return;
      }
      G.t += dt;
    }
    const live = playing() && !h.dead;

    // the hero: the input part steers, knockback on top, clamped to the floor
    const st = live && G.phase !== "nova" ? P.input.steer(api) : { x: 0, y: 0 };
    h.vx = st.x * h.speed;
    h.vy = st.y * h.speed;
    if (h.kb) {
      h.vx += h.kb.x;
      h.vy += h.kb.y;
      h.kb.x *= Math.exp(-6 * dt);
      h.kb.y *= Math.exp(-6 * dt);
    }
    h.x += h.vx * dt;
    h.y += h.vy * dt;
    clampTo(POLY.hero, h);
    h.inv = Math.max(0, h.inv - dt);
    h.hurt = Math.max(0, h.hurt - dt);
    if (Math.hypot(st.x, st.y) < 0.1) h.body.heading = ((h.aim * 180) / Math.PI + 360) % 360; // standing: face the target
    h.body.update(dt, st.x * h.speed, st.y * h.speed);
    followCam();

    if (live && G.phase !== "nova" && G.phase !== "cards") P.spawn.update(dt, api);
    if (live && G.phase !== "nova" && G.phase !== "cards") updateWeapons(dt);

    // enemies
    const C = G.enemies;
    for (let i = 0; i < C.length; i++) {
      const e = C[i];
      if (e.dead) continue;
      e.hitT = Math.max(0, e.hitT - dt);
      e.cd = Math.max(0, e.cd - dt);
      e.pop = Math.min(1, e.pop + dt * 4);
      if (playing()) P.move(e, dt, api);
      e.body.update(dt, e.vx, e.vy);
      for (let j = i + 1; j < C.length; j++) {
        const o = C[j];
        if (o.dead) continue;
        const gap = (e.size + o.size) * 0.38,
          ex = e.x - o.x,
          ey = e.y - o.y,
          e2 = ex * ex + ey * ey;
        if (e2 < gap * gap && e2 > 0.01) {
          const d = Math.sqrt(e2),
            push = (gap - d) * 0.5;
          e.x += (ex / d) * push;
          e.y += (ey / d) * push;
          o.x -= (ex / d) * push;
          o.y -= (ey / d) * push;
        }
      }
      const dx = h.x - e.x,
        dy = h.y - e.y,
        d = Math.hypot(dx, dy);
      if (live && G.phase !== "nova") {
        if (d < e.size * 0.45 + 24 && e.cd <= 0) {
          e.cd = e.E.hitGap || 0.6;
          hurtHero(e.E.damage == null ? 3 : e.E.damage);
        }
        const Rg = e.E.ranged;
        if (Rg && d < Rg.range) {
          e.fire -= dt;
          if (e.fire <= 0) {
            e.fire = 1 / Rg.rate;
            const sy = e.y - e.size * 0.5,
              a = Math.atan2(h.y - 40 - sy, h.x - e.x);
            G.eshots.push({ x: e.x, y: sy, vx: Math.cos(a) * (Rg.speed || 380), vy: Math.sin(a) * (Rg.speed || 380),
              life: (Rg.range / (Rg.speed || 380)) * 1.4, R: Rg });
          }
        }
      }
    }
    for (const e of C) if (!e.dead) clampTo(POLY.enemy, e);
    G.enemies = C.filter(function (e) { return !e.dead; });
    for (let i = G.eshots.length - 1; i >= 0; i--) {
      const s = G.eshots[i];
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= dt;
      let hit = false;
      if (live && G.phase !== "nova" && Math.hypot(s.x - h.x, s.y - (h.y - 40)) < (s.R.size || 16) + 28) {
        hurtHero(s.R.dmg || 5);
        hit = true;
        wfx.burst(s.x, s.y, { n: 6, colors: [s.R.color || COL.enemyShot, "#fff"], speed: 200, life: 0.3, size: 8, shape: "circle" });
      }
      if (hit || s.life <= 0 || G.phase === "nova" || G.over) G.eshots.splice(i, 1);
    }
    if (G.boss && !G.boss.dead && G.phase === "ending") updateBoss(dt);

    // gems, pickups and XP
    const need = needXp();
    const vacuum = G.phase === "play" && need && G.t > need.helpT;
    if (vacuum) G.xp += dt * R.vacuum;
    G.gemComboT -= dt;
    if (G.gemComboT <= 0) G.gemCombo = 0;
    const pullAll = vacuum || G.ending || G.phase === "result" || G.magnetT > 0; // after the payoff, gems only tidy up
    G.magnetT = Math.max(0, (G.magnetT || 0) - dt);
    for (let i = G.gems.length - 1; i >= 0; i--) {
      const g = G.gems[i];
      g.bob += dt * 4;
      g.pop = Math.min(1, g.pop + dt * 5);
      const dx = h.x - g.x,
        dy = h.y - 40 - g.y,
        d = Math.hypot(dx, dy) || 1;
      if (!g.fly && (d < h.magnet || pullAll)) g.fly = true;
      if (!g.fly) continue;
      g.vx += (dx / d) * 2600 * dt;
      g.vy += (dy / d) * 2600 * dt;
      const sp = Math.hypot(g.vx, g.vy);
      if (sp > 1100) {
        g.vx *= 1100 / sp;
        g.vy *= 1100 / sp;
      }
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      if (d < 34) {
        G.gems.splice(i, 1);
        if (G.phase === "play" && need) G.xp += CFG.pickups.gem.xp || 1;
        G.gemCombo++;
        G.gemComboT = 0.5;
        PA.audio.play("gem", 0.4, 1 + Math.min(0.6, G.gemCombo * 0.03));
      }
    }
    for (let i = G.items.length - 1; i >= 0; i--) {
      const it = G.items[i];
      it.bob += dt * 4;
      it.pop = Math.min(1, it.pop + dt * 4);
      if (live && Math.hypot(h.x - it.x, h.y - it.y) < 56) {
        G.items.splice(i, 1);
        const Pk = CFG.pickups[it.kind];
        if (it.kind === "heal") {
          h.hp = Math.min(h.max, h.hp + (Pk.amount || 30));
          wfx.text(h.x, h.y - 150, T.heal, { size: 36, color: "#7dff5a", life: 0.9 });
        } else if (it.kind === "magnet") G.magnetT = Pk.time || 1.5;
        PA.audio.play("gem", 0.7, 0.8);
        PA.emit("pickup", { kind: it.kind });
      }
    }
    if (G.phase === "play" && need) {
      G.xp = Math.min(G.xp, need.xp);
      if (G.xp >= need.xp && G.t >= need.minT) {
        if (G.stage < LEVELS.length) openCards();
        else {
          G.stage++;
          P.payoff.start(api);
        }
      }
    }
    if (G.cards) G.cards.t += rdt;
    P.payoff.update(dt, api);
    if (G.phase === "ending" && !G.over) {
      const w = P.win.check(api);
      if (w) finish(w.result, w.why);
    }
    if (G.warn) G.warn.t += rdt;
    // the hint's spot: refreshed while the hand shows
    if (PA.idle().hint && !G.over) {
      G.hintT -= rdt;
      if (G.hintT <= 0) {
        G.hintPt = openSpot();
        G.hintT = 1.6;
      }
    } else G.hintT = 0;
    wfx.update(dt);
  }

  // ---------- draw ----------
  function shadow(c, x, y, r) {
    c.fillStyle = "rgba(40,30,20,0.22)";
    c.beginPath();
    c.ellipse(x, y, r, r * 0.38, 0, 0, 7);
    c.fill();
  }
  function lightning(c, x1, y1, x2, y2, sd, col) {
    let s = sd;
    const rnd = function () {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280 - 0.5;
    };
    const n = 7,
      nx = -(y2 - y1),
      ny = x2 - x1,
      nl = Math.hypot(nx, ny) || 1;
    c.beginPath();
    c.moveTo(x1, y1);
    for (let i = 1; i < n; i++) {
      const t = i / n,
        j = rnd() * 46;
      c.lineTo(x1 + (x2 - x1) * t + (nx / nl) * j, y1 + (y2 - y1) * t + (ny / nl) * j);
    }
    c.lineTo(x2, y2);
    c.globalAlpha = 0.6;
    c.strokeStyle = col;
    c.lineWidth = 10;
    c.stroke();
    c.globalAlpha = 1;
    c.strokeStyle = "#ffffff";
    c.lineWidth = 3;
    c.stroke();
  }
  function drawEnemy(c, e) {
    const s = PA.ease.outBack(Math.min(1, e.pop));
    if (s <= 0.01) return;
    shadow(c, e.x, e.y, e.size * 0.45);
    e.body.draw(c, e.x, e.y + 2, { scale: s });
    if (e.hitT > 0) {
      c.save();
      c.globalCompositeOperation = "lighter";
      e.body.draw(c, e.x, e.y + 2, { alpha: 0.55, scale: s });
      c.restore();
    }
    if (e.E.ranged && e.fire < 0.35 && G.started) {
      c.globalAlpha = 0.7;
      c.fillStyle = e.E.ranged.color || COL.enemyShot;
      c.beginPath();
      c.arc(e.x, e.y - e.size * 0.5, 8 + (0.35 - e.fire) * 30, 0, 7);
      c.fill();
      c.globalAlpha = 1;
    }
  }
  function drawHero(c) {
    const h = G.hero,
      H = CFG.hero;
    shadow(c, h.x, h.y, H.size * 0.3);
    const blink = (h.inv > 0 && ((h.inv * 20) | 0) % 2 === 0) || h.hurt > 0.08;
    c.save();
    if (h.fall) {
      c.translate(h.x, h.y);
      c.rotate(h.fall * 1.3 * (Math.cos(h.aim) < 0 ? -1 : 1));
      c.globalAlpha = 1 - h.fall * 0.3;
      c.translate(-h.x, -h.y);
    }
    h.body.draw(c, h.x, h.y + 3, { alpha: blink ? 0.45 : 1 });
    c.restore();
    if (!h.dead && G.started) {
      const bw = 74,
        bx = h.x - bw / 2,
        by = h.y - H.size * 1.18;
      D.rrect(c, bx - 2, by - 2, bw + 4, 14, 7);
      c.fillStyle = INK;
      c.fill();
      D.rrect(c, bx, by, (bw * Math.max(0, h.hp)) / h.max, 10, 5);
      c.fillStyle = h.hp > h.max * 0.45 ? "#5fe03a" : "#ffb02e";
      c.fill();
    }
  }
  function drawBoss(c, b) {
    shadow(c, b.x, b.y, b.size * 0.48 * (1 - 0.6 * (b.drop || 0)));
    c.save();
    if (b.drop) c.translate(0, -b.drop * 760);
    const sx = b.state === "windup" ? Math.sin(b.st * 70) * 5 : 0,
      sq = b.state === "charge" ? 0.94 : 1 + Math.sin(PA.realTime * 6) * 0.015;
    c.translate(b.x + sx, b.y);
    c.scale(1 / sq, sq);
    b.body.draw(c, 0, 0);
    if (b.hitT > 0) {
      c.globalCompositeOperation = "lighter";
      b.body.draw(c, 0, 0, { alpha: 0.45 });
    }
    c.restore();
    if (b.state === "recover")
      for (let k = 0; k < 3; k++) {
        const a = b.st * 6 + k * 2.1;
        c.fillStyle = "#ffe14d";
        c.beginPath();
        c.arc(b.x + Math.cos(a) * 60, b.y - b.size + Math.sin(a) * 16, 8, 0, 7);
        c.fill();
      }
  }
  function drawWorld(c) {
    const sh = PA.shakeOffset(),
      W = CFG.world,
      h = G.hero,
      b = G.boss;
    c.save();
    c.translate(-cam.x + sh.x, -cam.y + sh.y);
    c.drawImage(PA.img[W.plate], 0, 0, W.w, W.h);
    // where the hero is walking: a pulsing ring on the floor
    if (G.goal && playing()) {
      const p = (PA.realTime * 2) % 1;
      c.strokeStyle = "rgba(255,255,255," + (1 - p) + ")";
      c.lineWidth = 4;
      c.beginPath();
      c.ellipse(G.goal.x, G.goal.y, 22 + p * 22, (22 + p * 22) * ELL, 0, 0, 7);
      c.stroke();
    }
    // the boss's charge lane
    if (b && !b.dead && b.state === "windup") {
      const a = Math.atan2(b.dy, b.dx),
        pulse = 0.25 + 0.2 * Math.sin(b.st * 30);
      c.save();
      c.translate(b.x, b.y - 20);
      c.rotate(a);
      c.fillStyle = "rgba(255,60,90," + pulse + ")";
      D.rrect(c, 0, -60, 640, 120, 60);
      c.fill();
      c.restore();
    }
    const gem = CFG.pickups.gem;
    for (const g of G.gems) {
      const s = gem.size * (0.5 + 0.5 * g.pop),
        y = g.y + (g.fly ? 0 : Math.sin(g.bob) * 4);
      still(c, gem.image, g.x, y, s);
    }
    for (const it of G.items) {
      const Pk = CFG.pickups[it.kind],
        s = (Pk.size || 54) * PA.ease.outBack(Math.min(1, it.pop));
      c.globalAlpha = 0.3 + 0.15 * Math.sin(it.bob * 2);
      c.fillStyle = "#ffffff";
      c.beginPath();
      c.ellipse(it.x, it.y, s * 0.6, s * 0.25, 0, 0, 7);
      c.fill();
      c.globalAlpha = 1;
      still(c, Pk.image, it.x, it.y - 6 + Math.sin(it.bob) * 5, s);
    }
    // the hero's ring
    c.save();
    c.globalAlpha = 0.85;
    c.strokeStyle = CFG.hero.ring;
    c.lineWidth = 4;
    c.beginPath();
    c.ellipse(h.x, h.y, 46, 18, 0, 0, 7);
    c.stroke();
    c.globalAlpha = 0.25;
    c.fillStyle = CFG.hero.ring;
    c.fill();
    c.restore();
    // pulse rings under the actors
    for (const p of G.pulses) {
      const k = p.t / 0.4;
      c.save();
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = 1 - k;
      c.strokeStyle = p.color;
      c.lineWidth = 10;
      c.beginPath();
      c.ellipse(h.x, h.y - 10, p.r * (0.6 + 0.4 * k), p.r * (0.6 + 0.4 * k) * ELL, 0, 0, 7);
      c.stroke();
      c.restore();
    }
    // depth-sorted actors
    const list = [];
    for (const e of G.enemies) if (!e.dead) list.push({ y: e.y, f: drawEnemy, o: e });
    list.push({ y: h.y, f: drawHero, o: null });
    if (b && !b.dead) list.push({ y: b.y, f: drawBoss, o: b });
    list.sort(function (p, q) { return p.y - q.y; });
    for (const it of list) it.f(c, it.o);
    // drones
    if (!h.dead)
      for (const w of G.weapons) {
        if (w.def.type !== "orbit") continue;
        for (let k = 0; k < (w.def.count || 2); k++) {
          const p = orbitPos(w, k);
          if (w.def.image) {
            still(c, w.def.image, p.x, p.y, (w.def.size || 24) * 2, { center: true });
            continue;
          }
          c.globalCompositeOperation = "lighter";
          c.fillStyle = "rgba(62,232,224,0.35)";
          c.beginPath();
          c.arc(p.x, p.y, w.def.size || 24, 0, 7);
          c.fill();
          c.globalCompositeOperation = "source-over";
          c.strokeStyle = INK;
          c.lineWidth = 2.5;
          for (let r = 0; r < 3; r++) {
            const ra = w.a * 2.5 + r * 2.094;
            c.fillStyle = "#d7dee9";
            c.beginPath();
            c.ellipse(p.x + Math.cos(ra) * 15, p.y + Math.sin(ra) * 10, 8, 5.5, 0, 0, 7);
            c.fill();
            c.stroke();
          }
          c.fillStyle = w.def.color || COL.bolt;
          c.beginPath();
          c.arc(p.x, p.y, 9, 0, 7);
          c.fill();
          c.stroke();
        }
      }
    // bolts, rockets, zaps, flames, enemy shots
    for (const s of G.bolts) {
      const a = Math.atan2(s.vy, s.vx);
      if (s.W.image) {
        still(c, s.W.image, s.x, s.y, s.W.size || 28, { rot: a, center: true });
        continue;
      }
      c.save();
      c.globalCompositeOperation = "lighter";
      c.translate(s.x, s.y);
      c.rotate(a);
      c.globalAlpha = 0.55;
      c.fillStyle = s.W.color || COL.bolt;
      D.rrect(c, -26, -9, 40, 18, 9);
      c.fill();
      c.globalAlpha = 1;
      c.fillStyle = "#e9ffff";
      D.rrect(c, -14, -4, 28, 8, 4);
      c.fill();
      c.restore();
    }
    for (const r of G.rockets) {
      const t = r.t,
        arc = r.W.arc == null ? 160 : r.W.arc,
        x = r.sx + (r.tx - r.sx) * t,
        y = r.sy + (r.ty - r.sy) * t - Math.sin(t * Math.PI) * arc;
      const t2 = Math.min(1, t + 0.05),
        x2 = r.sx + (r.tx - r.sx) * t2,
        y2 = r.sy + (r.ty - r.sy) * t2 - Math.sin(t2 * Math.PI) * arc;
      const ang = Math.atan2(y2 - y, x2 - x);
      if (r.W.image) {
        still(c, r.W.image, x, y, r.W.size || 30, { rot: ang, center: true });
        continue;
      }
      c.save();
      c.translate(x, y);
      c.rotate(ang);
      c.fillStyle = "#ffb02e";
      c.beginPath();
      c.moveTo(-14, 0);
      c.lineTo(-34, -6);
      c.lineTo(-34, 6);
      c.fill();
      c.fillStyle = "#fff";
      c.strokeStyle = INK;
      c.lineWidth = 2.5;
      D.rrect(c, -14, -7, 30, 14, 7);
      c.fill();
      c.stroke();
      c.fillStyle = r.W.color || "#ff3b4f";
      c.beginPath();
      c.moveTo(16, -7);
      c.lineTo(26, 0);
      c.lineTo(16, 7);
      c.fill();
      c.restore();
    }
    c.save();
    c.globalCompositeOperation = "lighter";
    for (const z of G.zaps) {
      c.globalAlpha = Math.min(1, z.t / 0.08);
      for (let i = 0; i < z.pts.length - 1; i++) lightning(c, z.pts[i][0], z.pts[i][1], z.pts[i + 1][0], z.pts[i + 1][1], z.seed + i * 13, z.color);
    }
    for (const f of G.flames) {
      const k = f.t / 0.22;
      c.globalAlpha = 0.55 * k;
      const g = c.createRadialGradient(f.x, f.y, 4, f.x, f.y, f.range);
      g.addColorStop(0, "#fff6c2");
      g.addColorStop(0.4, f.color);
      g.addColorStop(1, "rgba(255,80,20,0)");
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(f.x, f.y);
      c.arc(f.x, f.y, f.range * (1.05 - k * 0.1), f.a - f.half, f.a + f.half);
      c.closePath();
      c.fill();
    }
    c.restore();
    c.globalAlpha = 1;
    for (const s of G.eshots) {
      if (s.R.image) {
        still(c, s.R.image, s.x, s.y, (s.R.size || 16) * 2, { center: true });
        continue;
      }
      c.fillStyle = s.R.color || COL.enemyShot;
      c.strokeStyle = "#ffffff";
      c.lineWidth = 3;
      c.beginPath();
      c.arc(s.x, s.y, s.R.size || 16, 0, 7);
      c.fill();
      c.stroke();
    }
    P.payoff.drawWorld(c, api);
    wfx.draw(c);
    c.restore();
  }
  function drawHud(c) {
    const v = PA.view,
      w = v.w;
    c.globalAlpha = G.hudA;
    // level pill + XP bar
    const need = needXp(),
      p = need ? G.xp / need.xp : G.phase === "novaReady" ? 1 : 0;
    const bx = 96,
      by = 22,
      bw = w - bx - 18,
      bh = 30;
    D.rrect(c, bx, by, bw, bh, 15);
    c.fillStyle = "rgba(15,30,70,0.8)";
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 4;
    c.stroke();
    if (p > 0) {
      D.rrect(c, bx + 4, by + 4, (bw - 8) * Math.min(1, p), bh - 8, 11);
      const g = c.createLinearGradient(0, by, 0, by + bh);
      g.addColorStop(0, COL.xp[0]);
      g.addColorStop(1, COL.xp[1]);
      c.fillStyle = G.phase === "novaReady" ? (Math.sin(PA.realTime * 18) > 0 ? "#bffcff" : CFG.nova.color) : g;
      c.fill();
    }
    D.rrect(c, 14, 12, 92, 52, 16);
    c.fillStyle = "#1d4fa8";
    c.fill();
    c.strokeStyle = "#fff";
    c.lineWidth = 4;
    c.stroke();
    D.text(c, T.lv + " " + G.level, 60, 39, { size: 32 });
    // the clock; during the survive ending, the seconds still to go
    const left = G.endT0 != null && P.win.left ? P.win.left(api) : null;
    const s = left != null ? Math.ceil(left) : Math.floor(G.t);
    D.text(c, String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"), w / 2, 90,
      { size: left != null ? 56 : 44, color: left != null ? "#ffe14d" : "#fff" });
    // weapon slots: one per weapon owned, with pips per level
    for (let i = 0; i < 4; i++) {
      const x = 16 + i * 64,
        y = 120,
        sz = 58,
        wp = G.weapons[i];
      D.rrect(c, x, y, sz, sz, 12);
      c.fillStyle = wp ? "#173a7a" : "rgba(15,30,70,0.45)";
      c.fill();
      c.strokeStyle = wp ? "#bfe8ff" : "rgba(255,255,255,0.35)";
      c.lineWidth = 3;
      c.stroke();
      if (!wp) continue;
      const im = PA.img[wp.def.icon];
      if (im && im.width) {
        const iw = sz - 6,
          ih = (iw * im.height) / im.width;
        c.save();
        D.rrect(c, x + 3, y + 3, sz - 6, sz - 6, 9);
        c.clip();
        c.drawImage(im, x + 3, y + 3 + (sz - 6 - ih) / 2, iw, ih);
        c.restore();
      }
      for (let k = 0; k < 3; k++) {
        c.fillStyle = k < wp.lv ? "#ffc83d" : INK;
        c.beginPath();
        c.arc(x + 15 + k * 14, y + sz + 9, 5, 0, 7);
        c.fill();
      }
    }
    // kill counter with a skull drawn in code
    if (CFG.hud.kills) {
      const kx = w - 190,
        ky = 72;
      D.rrect(c, kx, ky, 172, 46, 14);
      c.fillStyle = "rgba(15,30,70,0.6)";
      c.fill();
      c.fillStyle = "#fff";
      c.beginPath();
      c.arc(kx + 26, ky + 20, 13, 0, 7);
      c.fill();
      c.fillRect(kx + 18, ky + 26, 16, 12);
      c.fillStyle = INK;
      c.beginPath();
      c.arc(kx + 21, ky + 21, 4, 0, 7);
      c.arc(kx + 31, ky + 21, 4, 0, 7);
      c.fill();
      D.text(c, G.kills.toLocaleString("en-US"), kx + 160, ky + 24, { size: 34, align: "right" });
    }
    c.globalAlpha = 1;
    // the boss bar
    const b = G.boss;
    if (b && !b.dead) {
      const bbw = Math.min(460, w - 80),
        bbx = w / 2 - bbw / 2,
        bby = 210;
      D.text(c, T.bossName, w / 2, bby - 18, { size: 26, color: "#ff8aa8" });
      D.rrect(c, bbx, bby, bbw, 22, 11);
      c.fillStyle = "rgba(15,30,70,0.85)";
      c.fill();
      D.rrect(c, bbx + 3, bby + 3, ((bbw - 6) * Math.max(0, b.hp)) / b.max, 16, 8);
      c.fillStyle = "#ff3b6b";
      c.fill();
    }
    if (G.phase !== "end" && G.phase !== "result") D.ctaPill(c, w / 2 - 120, v.h - 96, 240, 68);
  }
  function plateText(c, x, y, str, size, color) {
    c.font = D.font(size);
    const w = c.measureText(str).width + size * 1.1,
      h = size * 1.45;
    D.rrect(c, x - w / 2, y - h / 2, w, h, h / 2.4);
    c.fillStyle = "rgba(19,36,77,0.72)";
    c.fill();
    D.text(c, str, x, y + size * 0.04, { size: size, color: color });
  }
  function drawHook(c) {
    if (G.hookA <= 0.01) return;
    const v = PA.view,
      logo = PA.img[CFG.endcard.logo];
    c.globalAlpha = G.hookA;
    c.save();
    const k = 0.4 + 0.6 * G.hookS;
    c.translate(v.w / 2, 200);
    c.scale(k, k);
    c.translate(-v.w / 2, -200);
    let by = 120;
    if (logo && logo.width) {
      const lw = Math.min(460, v.w * 0.62),
        lh = (lw * logo.height) / logo.width;
      c.drawImage(logo, v.w / 2 - lw / 2, 40 + Math.sin(PA.realTime * 3) * 4, lw, lh);
      by = 60 + lh + 40;
    }
    const bw = Math.min(620, v.w - 40);
    D.rrect(c, v.w / 2 - bw / 2, by - 44, bw, 88, 30);
    const g = c.createLinearGradient(0, by - 44, 0, by + 44);
    g.addColorStop(0, COL.hook[0]);
    g.addColorStop(1, COL.hook[1]);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 5;
    c.stroke();
    D.text(c, T.hook, v.w / 2, by + 2, { size: 50 });
    c.restore();
    c.globalAlpha = 1;
  }
  function drawHint(c) {
    if (!(G.phase === "play" || G.phase === "ending") || !PA.idle().hint) return;
    const v = PA.view,
      hn = P.input.hint(api);
    if (!hn) return;
    if (hn.at) {
      c.strokeStyle = "rgba(255,255,255,0.9)";
      c.lineWidth = 5;
      const r = 30 + Math.sin(PA.realTime * 6) * 4;
      c.beginPath();
      c.ellipse(hn.at.x, hn.at.y, r, r * ELL, 0, 0, 7);
      c.stroke();
      D.hintHand(c, { x: hn.at.x + 4, y: hn.at.y + 2 });
    } else D.hintHand(c, hn.from, hn.to);
    const ts = 1 + Math.sin(PA.realTime * 5) * 0.05;
    c.save();
    c.translate(v.w / 2, v.h * 0.84);
    c.scale(ts, ts);
    plateText(c, 0, 0, P.input.label ? P.input.label(api) : T.tapToMove, 36, "#ffffff");
    c.restore();
  }
  function drawCards(c) {
    const C = G.cards;
    if (!C) return;
    const v = PA.view,
      w = v.w;
    c.globalAlpha = C.a;
    c.fillStyle = "rgba(12,30,80,0.62)";
    c.fillRect(0, 0, w, v.h);
    const cy = v.h * 0.5;
    D.text(c, T.levelUp, w / 2, cy - 250 + Math.sin(PA.realTime * 4) * 4, { size: 76, color: "#ffd23a" });
    D.text(c, T.pick, w / 2, cy - 185, { size: 34, color: "#fff" });
    const n = C.keys.length,
      gap = 16,
      cw = Math.min(214, (w - 40 - gap * (n - 1)) / n),
      ch = 320;
    const x0 = w / 2 - (cw * n + gap * (n - 1)) / 2;
    C.keys.forEach(function (k, i) {
      const it = C.items[i],
        card = CFG.cards[k],
        x = x0 + i * (cw + gap),
        y = cy - 140;
      it.rect = { x: x, y: y, w: cw, h: ch };
      const s = it.s * (C.picked >= 0 && C.picked !== i ? 0.9 : 1);
      if (s > 0.01) {
        c.save();
        c.translate(x + cw / 2, y + ch / 2);
        c.scale(s, s);
        c.translate(-cw / 2, -ch / 2);
        if (C.picked >= 0 && C.picked !== i) c.globalAlpha = C.a * 0.4;
        D.rrect(c, 0, 8, cw, ch, 24);
        c.fillStyle = "rgba(5,15,45,0.4)";
        c.fill();
        D.rrect(c, 0, 0, cw, ch, 24);
        const g = c.createLinearGradient(0, 0, 0, ch);
        g.addColorStop(0, COL.card[0]);
        g.addColorStop(1, COL.card[1]);
        c.fillStyle = g;
        c.fill();
        c.lineWidth = 5;
        c.strokeStyle = C.picked === i ? "#ffd23a" : INK;
        c.stroke();
        const isz = Math.min(120, cw - 40);
        D.rrect(c, cw / 2 - isz / 2, 26, isz, isz, 20);
        c.fillStyle = "#173a7a";
        c.fill();
        const im = PA.img[card.icon || (card.weapon && CFG.weapons[card.weapon].icon)];
        if (im && im.width) {
          const iw = isz - 12,
            ih = (iw * im.height) / im.width;
          c.drawImage(im, cw / 2 - iw / 2, 26 + isz / 2 - ih / 2, iw, ih);
        }
        D.text(c, card.name, cw / 2, 190, { size: cw < 190 ? 28 : 32, color: INK, stroke: false });
        (card.desc || []).forEach(function (line, j) {
          D.text(c, line, cw / 2, 236 + j * 30, { size: 24, color: "#31508f", stroke: false });
        });
        c.restore();
      }
      PA.hit(x, y, cw, ch, function () { pickCard(i); });
    });
    c.globalAlpha = 1;
    // the hand points at the best card; nothing is picked for the player
    if (C.picked < 0 && C.t > 0.9) {
      const r = C.items[C.best].rect;
      if (r) D.hintHand(c, { x: r.x + r.w / 2 + 10, y: r.y + r.h * 0.62 });
    }
  }
  function drawOverlays(c) {
    const v = PA.view;
    if (G.warn) {
      const a = 0.5 + 0.5 * Math.sin(G.warn.t * 14);
      c.fillStyle = "rgba(255,40,80," + 0.18 * a + ")";
      c.fillRect(0, 0, v.w, v.h);
      plateText(c, v.w / 2, v.h * 0.33, T.bossWarn, 56, "#ff6fb5");
    }
    if (G.banner) {
      const b = G.banner;
      c.save();
      c.translate(v.w / 2, v.h * (b.big ? 0.4 : 0.3));
      c.scale(b.s, b.s);
      plateText(c, 0, 0, b.text, b.big ? 80 : 50, b.color);
      if (b.big && G.sub) plateText(c, 0, 88, G.sub, 32, "#ffffff");
      c.restore();
    }
  }
  function draw(c) {
    drawWorld(c);
    if (G.phase === "end") {
      const win = G.result === "win",
        E = CFG.endcard;
      PA.drawEndCard(c, {
        logo: E.logo,
        hero: E.hero,
        title: win ? (CFG.parts.win === "survive" ? T.winSurvive : T.win) : G.result ? T.close : T.idleTitle, // untouched viewers get the promise
        titleColor: win ? "#ffd23a" : G.result ? "#ff8ac8" : "#ffe14d",
        stats: G.started
          ? [{ label: T.statKills, value: G.kills.toLocaleString("en-US") }, { label: T.statTime, value: "0:" + String(Math.floor(G.t)).padStart(2, "0") },
             { label: T.statLevel, value: T.lv + " " + G.level }]
          : [],
        replay: function () {
          PA.emit("replay");
          PA.clearTweens();
          reset();
        },
      });
      ufx.draw(c);
      return;
    }
    drawHud(c);
    drawHook(c);
    drawHint(c);
    P.payoff.drawUi(c, api);
    ufx.draw(c);
    drawOverlays(c);
    drawCards(c);
  }

  // ---------- input ----------
  function onDown(x, y) {
    if (G.phase === "end" || G.phase === "result") return;
    if (!G.started) start();
    if (G.phase === "cards" || G.phase === "novaReady" || G.hero.dead) return;
    P.input.down(x, y, api);
  }
  function onMove(x, y) {
    if (G.started && playing() && P.input.move) P.input.move(x, y, api);
  }
  function onUp() {
    if (P.input.up) P.input.up(api);
  }

  // ---------- boot: pick the parts, merge the project's own ----------
  // only what the recording shows: a card, an enemy type or a heal / magnet drop with no art leaves the level, and the run
  // works without it (PA.leaveOut; a level pick left with no card goes too). The arena, the hero, the gem, the starting
  // weapons and the boss are core (PA.coreArt): without them this preset is not the game
  function fitLevel() {
    const spriteOk = function (sp) {
      if (!sp) return false;
      if (sp.sheet && window.PA_SHEETS[sp.sheet]) return true;
      return (sp.images || [sp.image]).every(PA.hasArt);
    };
    const spriteSlot = function (sp) {
      return sp ? sp.sheet || (sp.images || [sp.image]).filter(function (n) { return !PA.hasArt(n); })[0] : "";
    };
    const core = [[CFG.world.plate, "the arena plate"], [CFG.pickups.gem.image, "the XP gem"], [CFG.endcard.logo, "the logo"]];
    if (!spriteOk(CFG.hero.sprite)) core.push([spriteSlot(CFG.hero.sprite), "the hero"]);
    CFG.hero.weapons.forEach(function (id) { core.push([CFG.weapons[id].icon, "the starting weapon " + id]); });
    const boss = CFG.parts.win === "boss" ? CFG.boss.enemy : null;
    if (boss && !spriteOk(CFG.enemies[boss].sprite)) core.push([spriteSlot(CFG.enemies[boss].sprite), "the boss"]);
    Object.keys(CFG.enemies).forEach(function (t) {
      if (t === boss || spriteOk(CFG.enemies[t].sprite)) return;
      PA.leaveOut("enemy " + t, spriteSlot(CFG.enemies[t].sprite));
      delete CFG.enemies[t];
    });
    const keepWave = function (w) {
      if (w.enemy) return !!CFG.enemies[w.enemy];
      if (w.mix) Object.keys(w.mix).forEach(function (k) { if (!CFG.enemies[k]) delete w.mix[k]; });
      return !!w.mix && Object.keys(w.mix).length > 0;
    };
    Object.keys(CFG.enemies).forEach(function (t) {
      const S = CFG.enemies[t].splits;
      if (S && !CFG.enemies[S.into]) delete CFG.enemies[t].splits;
    });
    if (CFG.preplaced && !keepWave(CFG.preplaced)) CFG.preplaced = null;
    CFG.waves = CFG.waves.filter(keepWave);
    CFG.boss.waves = (CFG.boss.waves || []).filter(keepWave);
    CFG.survive.waves = (CFG.survive.waves || []).filter(keepWave);
    ["heal", "magnet"].forEach(function (k) {
      const Pk = CFG.pickups[k];
      if (Pk && Pk.chance && !PA.hasArt(Pk.image)) {
        PA.leaveOut("the " + k + " pickup", Pk.image);
        CFG.pickups[k] = null;
      }
    });
    Object.keys(CFG.cards).forEach(function (id) {
      const C = CFG.cards[id],
        icon = C.icon || (C.weapon && CFG.weapons[C.weapon].icon);
      if (PA.hasArt(icon)) return;
      PA.leaveOut("card " + id, icon);
      delete CFG.cards[id];
    });
    for (let i = LEVELS.length - 1; i >= 0; i--) {
      LEVELS[i].offer = LEVELS[i].offer.filter(function (id) { return CFG.cards[id]; });
      if (!LEVELS[i].offer.length) LEVELS.splice(i, 1);
    }
    PA.coreArt(core);
  }
  function pickParts() {
    const extra = window.PRESET_PARTS || {};
    Object.keys(extra).forEach(function (k) {
      Object.assign(PARTS[k], extra[k]);
    });
    Object.keys(PARTS).forEach(function (k) {
      const name = CFG.parts[k];
      if (!PARTS[k][name]) throw new Error("no " + k + " part named " + name);
      P[k] = PARTS[k][name];
    });
  }
  window.GAME_CFG.images = Object.assign({}, window.GAME_CFG.images, CFG.images);
  window.GAME_CFG.sounds = Object.assign({}, window.GAME_CFG.sounds, CFG.sounds);
  const game = {
    init: function () {
      pickParts();
      fitLevel();
      reset();
    },
    update: update,
    draw: draw,
    onDown: onDown,
    onMove: onMove,
    onUp: onUp,
    // QA snapshot: read by qa_bot.py and scripts/tune.py; every target in client px
    qa: function () {
      const v = PA.view,
        h = G.hero,
        b = G.boss;
      const rc = function (r) {
        return r && PA.toClient(r.x + r.w / 2, r.y + r.h / 2);
      };
      const o = G.started && playing() ? openSpot() : G.hintPt;
      const hc = toClient(h.x, h.y - 30),
        oc = o && toClient(o.x, o.y);
      return {
        phase: G.phase, t: G.t, progress: G.started ? Math.round(G.t * 100) / 100 : 0, started: G.started,
        stage: G.stage, level: G.level, xp: G.xp, kills: G.kills, goodMoves: G.goodMoves, result: G.result, ending: G.ending,
        input: CFG.parts.input, scale: v.s,
        hero: { x: h.x, y: h.y, hp: h.hp, max: h.max, dead: h.dead, sx: hc.x, sy: hc.y },
        open: oc && { x: oc.x, y: oc.y, wx: o.x, wy: o.y },
        boss: b && !b.dead ? Object.assign({ x: b.x, y: b.y, hp: b.hp, max: b.max, state: b.state, dx: b.dx, dy: b.dy },
          (function () { const q = toClient(b.x, b.y - b.size * 0.3); return { sx: q.x, sy: q.y }; })()) : null,
        enemies: G.enemies.length,
        weapons: G.weapons.map(function (w) { return w.id; }),
        cards: G.cards && G.cards.picked < 0 && G.cards.t > 0.5 ? G.cards.items.map(function (it) { return rc(it.rect); }) : null,
        best: G.cards ? G.cards.best : null,
        nova: rc(P.payoff.target(api)) || null,
        cta: PA.toClient(v.w / 2, v.h * 0.76 + 58),
      };
    },
  };
  window.__game = game;
  PA.boot(window.GAME_CFG, game);
})();
