/* Lane shooter preset: drag left and right; the squad runs up the road and fires on its own. Shoot gates to raise
 * their numbers before running through them, take upgrades from gates and crates, mow down enemy waves, then the
 * level's ending (a boss, a wall to break, a distance to reach).
 * A level is data: config.json (window.PRESET_CONFIG, merged over DEFAULTS below: objects merge, arrays replace).
 * Never autoplay: before the first touch the gameplay clock is held (nothing scrolls or fires), the units breathe,
 * the better panel of the first gate pulses under a bouncing arrow and the hand loops the drag. Nothing ever steers
 * for the player. Three endings: the level's ending (goal), rules.roundCap seconds after the first touch, 10 s
 * without input with the finger up (straight to the end card when untouched).
 *
 * Fake 3D on a static plate: every object has a lateral position u (1 = the road's edge) and a depth z (1 = the
 * squad's line, bigger is further up the road), projected with y = horizon + kz / z and a road half-width halfW / z.
 * Forward motion is faked: every object's z falls at its own approach speed and the edge dashes scroll. Far objects
 * are drawn (and hit) bigger by boost(z), the cheat the genre's art makes.
 *
 * Replaceable parts (config.parts names one of each; a project adds its own in src/parts.js as
 * window.PRESET_PARTS = {input: {tapLanes: {...}}}):
 *   input   drag       {down(x, y, api), move(x, y, api), up(api), hint(api) -> {side, amount} | null}
 *   move    strafe     (dt, api): the squad's lane u and the road distance
 *   spawn   track      {init(api), update(dt, api)}: the track's items reaching the squad line, enemies, shots
 *   payoff  boss | wallBreak | distance   the ending: {init, start, update(dt), draw(list), hit(b), done() -> result,
 *                      line(result) -> {text, sub}, steer() -> {betterU, worseU}, hud() -> {prog, label}, stat()}
 *   win     ending     (api) -> null | {result, margin}
 * Item kinds (gate, choice, crate, barrel, wall, wave) are a table too: KINDS below, extendable from parts.js as
 * window.PRESET_PARTS.kinds. Weapons, upgrades and enemy types are config tables.
 * Sprites: units and enemies are stills (or two stills), or an optional prep_assets sheet named in sprite.sheet
 * (enemies walk toward the camera: a "d" view), all drawn through PA.actor. Guns, shots, gates, crates and obstacles
 * are stills or code; motion is tweens and rotate. Runs on runtime/runtime.js (window.PA).
 */
(function () {
  "use strict";
  const D = PA.draw;

  // ---------- config: every tunable, overridden by config.json ----------
  const DEFAULTS = {
    seed: 7,
    // plate projection (720x1280 plate units), measured on the plate's road edges; boost: far objects drawn bigger
    world: { plate: "bg", horizon: 125, kz: 805, halfW: 416, walk: 1, skew: 0, skewY: 0, farZ: 7.6, boost: 0.38, boostMax: 2.6 },
    rules: {
      scroll: 1.25, // z per second the road (gates, crates, obstacles, dashes) approaches
      pxPerU: 380, // drag: logical px per lane unit (relative drag, never jump-to-finger)
      start: 3, // units at the start line
      floor: 1, // the count never drops below this before the ending
      maxDrawn: 30, // draw at most this many; the bubble shows the true count
      maxShots: 520,
      roundCap: 42, // seconds of play after the first touch
      ownWindow: 3, // a pick counts as the player's own when the finger is down or input came within this many s
      resultHold: 4.2, // seconds the result shows before the end card
      coins: 3480, // the HUD's coin pill; each kill adds killCoins
      killCoins: 2,
      unitH: [96, 54], // unit height at the squad line: few units .. many
      reach: 0.16, // how far beside the squad a crate still counts as taken
    },
    // lanes: gates split the road into `count` panels; `width` is how far (in road half-widths) the squad may move
    lanes: { count: 2, width: 0.8 },
    // difficulty multipliers on the ending's size (scripts/tune.py writes good and careless)
    difficulty: {
      good: 0.72, // ending sized from the player's own fire power x good, for >= goodPicks own good picks
      careless: 1.24, // ... x careless otherwise
      goodPicks: 2,
    },
    parts: { input: "drag", move: "strafe", spawn: "track", payoff: "boss", win: "ending" },
    // the squad. sprite: {image | images: [a, b] | sheet, faces: "u", motion: {...}}; gun: an optional still held
    squad: { sprite: { images: ["unit1", "unit2"], faces: "u", motion: { step: 14, bob: 6 } }, cheer: "cheer", weapon: "blaster",
      gun: null, name: "UNIT", plural: "UNITS" },
    // weapons: kind "bolt" (straight; pierce: enemies it passes through) or "rocket" (splash on impact; homing: true
    //   aims at the nearest target). rate = seconds between shots per gun, dmg, speed (z/s), range (z), splash (u),
    //   splashDmg; image: an optional still (else code-drawn); color, glow, width, len for code-drawn bolts
    weapons: {
      blaster: { kind: "bolt", rate: 0.5, dmg: 1, speed: 9, range: 3.7, color: "#ffe14a", glow: "rgba(255,170,40,0.45)", width: 11, len: 0.2, label: "BLASTER" },
    },
    // upgrades a gate panel or a crate can give (or inline in an option's give):
    //   {up: "rate", v} fire rate x v   {up: "damage", v} damage x v   {up: "guns", v} +v guns per unit
    //   {up: "spread", v} +v pairs of side shots   {weapon: id} the squad's gun becomes id   {extra: id} a launcher
    upgrades: {},
    // enemy types: hp, speed (z/s toward the squad), size (px at the line), r (hit radius, road half-widths), armour
    //   (flat, at least 20% gets through), cost (units taken when it reaches the squad), chase (drift toward the squad),
    //   splits {into, count}, boss (drawn with an HP bar), reward (coins), sprite
    enemies: {
      grunt: { hp: 2, speed: 1.7, size: 96, r: 0.09, cost: 1, chase: 0.12, sprite: { images: ["enemy1"], faces: "d", motion: { step: 10, bob: 8 } } },
    },
    // track: [{at (s after the first touch, arrival at the squad line), kind, ...}]
    //   gate / choice: {options: [{op: "+" | "-" | "x" | "/", v, step?, cap?} | {give: id | {...}, label, icon}], shoot}
    //   crate: {options: [{u | lane, give, label, icon}], hp}   barrel: {u | lane, hp, splash, dmg, cost}
    //   wall: {u: [lo, hi], hp, cost}   wave: {groups: [{enemy, n, cols, u | lane, spacing, rowGap, dz, hp}], banner}
    track: [],
    // ending (payoff part): boss {at, enemy, z0, speed, size, r} | wallBreak {at, z0, speed, image} |
    //   distance {at, dur, enemy, cols, rows, z0}
    ending: { at: 26.4, enemy: "boss", z0: 5.6, speed: 0.8, size: 340, r: 0.36 },
    gates: { good: "gateGood", bad: "gateBad", card: "card", hits: 3, grow: 3, cap: 4, xHits: 220 },
    obstacles: { crate: "crate", barrel: "barrel", wall: "wall" },
    text: {
      hook: "DRAG TO THE BLUE GATE!",
      go: "SHOOT THE GATES!",
      drag: "DRAG TO MOVE",
      level: "LEVEL 1",
      win: "LEVEL COMPLETE",
      close: "SO CLOSE!",
      lost: "SO CLOSE!",
      timeUp: "TIME'S UP!",
      timeOut: "TIME OUT!",
      bossName: "BOSS",
      bossIn: "{name} INCOMING!",
      bossDown: "{name} DOWN!",
      bossHad: "{name} HAD {pct}% HP LEFT",
      bossWon: "THE {name} WON!",
      wallName: "WALL",
      wallIn: "BREAK THE {name}!",
      wallDown: "BREAK THROUGH!",
      wallHad: "{name} HAD {pct}% LEFT",
      runIn: "REACH THE FINISH!",
      runWin: "FINISH!",
      runHad: "{pct}% OF THE WAY",
      bestPick: "BEST PICK!",
      promise: "BLAST THE BOSS!",
      statSquad: "BIGGEST SQUAD",
      statKills: "BLASTED",
    },
    hud: { coin: "coin", flag: "flag", drag: null },
    colors: { hook: ["#ffd84a", "#ff8a1a"], panel: "#1b2f6e", dash: "rgba(255,255,255,0.92)", shadow: "rgba(120,60,20,0.22)",
      chunks: ["#5cb82e", "#3f8f1f", "#8fd650"] },
    endcard: { logo: "logo", hero: "cheer" },
    sounds: {}, // the engine plays shot, pop, good, bad, pickup, boom, boss, win, fail
    images: {},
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
    W = CFG.world,
    LN = CFG.lanes;
  const INK = "#12245a";
  const CONFETTI = ["#ff5fa8", "#ffe14a", "#2fd3ff", "#7cff6b", "#ffffff", "#ff8a2e"];
  let rand = Math.random;
  function seed(s) {
    rand = function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function fmt(s, o) {
    return String(s).replace(/\{(\w+)\}/g, function (m, k) {
      return o[k] == null ? m : o[k];
    });
  }

  // ---------- projection ----------
  const P = { k: 1, ox: 0, oy: 0 };
  function layout() {
    const v = PA.view;
    P.k = Math.max(v.w / 720, v.h / 1280);
    P.ox = (v.w - 720 * P.k) / 2;
    P.oy = Math.min(0, Math.max(v.h - 1280 * P.k, (v.h - 1280 * P.k) / 2));
  }
  function proj(u, z) {
    z = Math.max(0.3, z);
    const yp = W.horizon + W.kz / z,
      cx = 360 - (yp - W.skewY) * W.skew,
      hw = W.halfW / z;
    return { x: P.ox + P.k * (cx + u * W.walk * hw), y: P.oy + P.k * yp, s: P.k / z, hw: P.k * hw * W.walk, cx: P.ox + P.k * cx };
  }
  function boost(z) {
    return Math.min(W.boostMax, 1 + W.boost * Math.max(0, z - 1));
  }
  function farAlpha(z) {
    return Math.max(0, Math.min(1, (W.farZ - z) / 0.7));
  }

  // ---------- bodies: a still, two stills, or a sheet, all through PA.actor ----------
  window.PA_SHEETS = window.PA_SHEETS || {};
  function stillSheet(names, faces, fps) {
    const key = "__" + names.join("+") + ":" + faces;
    if (window.PA_SHEETS[key]) return key;
    const ims = names.map(function (n) {
      return PA.img[n];
    });
    const w = Math.max.apply(null, ims.map(function (i) { return (i && i.width) || 1; })),
      h = Math.max.apply(null, ims.map(function (i) { return (i && i.height) || 1; }));
    const cv = document.createElement("canvas");
    cv.width = w * ims.length;
    cv.height = h;
    const c = cv.getContext("2d");
    ims.forEach(function (im, i) {
      if (im && im.width) c.drawImage(im, i * w + (w - im.width) / 2, h - im.height);
    });
    PA.img[key] = cv;
    const views = {};
    views[faces] = 0;
    window.PA_SHEETS[key] = { w: w, h: h, ax: w / 2, ay: h, anchor: "base", anims: { move: { views: views, frames: ims.length, fps: fps } } };
    return key;
  }
  function makeBody(sp, phase) {
    sp = sp || {};
    const m = Object.assign({ size: 100, phase: phase || 0, mirror: false }, sp.motion || {});
    if (sp.sheet && window.PA_SHEETS[sp.sheet]) return PA.actor(sp.sheet, m); // an optional sheet; else the stills
    return PA.actor(stillSheet(sp.images || [sp.image], sp.faces || "u", (sp.motion || {}).fps), m);
  }
  function still(c, name, x, y, h, o) {
    o = o || {};
    const im = PA.img[name];
    if (!im || !im.width) return;
    const w = (h * im.width) / im.height;
    c.save();
    c.translate(x, y);
    if (o.rot) c.rotate(o.rot);
    if (o.flip) c.scale(-1, 1);
    if (o.alpha != null) c.globalAlpha *= o.alpha;
    c.drawImage(im, -w / 2, o.center ? -h / 2 : -h, w, h);
    if (o.flash > 0.02) {
      c.globalCompositeOperation = "lighter";
      c.globalAlpha *= Math.min(0.45, o.flash * 0.6); // capped: a full additive flash reads as a white blob
      c.drawImage(im, -w / 2, o.center ? -h / 2 : -h, w, h);
    }
    c.restore();
  }
  function has(name) {
    const im = name && PA.img[name];
    return !!(im && im.width);
  }
  function shadow(c, x, y, r) {
    c.fillStyle = CFG.colors.shadow;
    c.beginPath();
    c.ellipse(x, y, r, r * 0.3, 0, 0, 7);
    c.fill();
  }
  function puff(x, y, sc) {
    fx.burst(x, y, { n: 6, colors: ["#ffffff", "#f4f8ff", "#e2ecff"], speed: 160 * sc, life: 0.45, size: 24 * sc, shape: "circle", drag: 4 });
  }

  let G;
  const fx = PA.makeFx(),
    ufx = PA.makeFx();
  const PARTS = { input: {}, move: {}, spawn: {}, payoff: {}, win: {}, kinds: {} };
  const KINDS = PARTS.kinds;
  let Pt = {}; // the chosen parts
  let END = null; // the ending (payoff part)

  // ---------- squad ----------
  function unitH(n) {
    return Math.max(R.unitH[1], R.unitH[0] - n * 0.9);
  }
  function spacing(n) {
    return (unitH(n) * 0.72) / W.halfW;
  }
  function radius(n) {
    return spacing(n) * 0.55 * Math.sqrt(Math.max(1, n));
  }
  function squadR() {
    return radius(Math.min(G.count, R.maxDrawn));
  }
  function maxU() {
    return Math.max(0.25, LN.width - squadR() * 0.55);
  }
  function slot(i, n) {
    const r = spacing(n) * 0.55 * Math.sqrt(i + 0.5),
      a = i * 2.39996 + 1.2;
    return { u: Math.cos(a) * r, dz: Math.sin(a) * r * 0.26 };
  }
  // each unit keeps its slot; a removed unit's slot goes to the outermost one, so the blob shrinks from the rim
  function syncUnits(dt) {
    const want = Math.min(G.count, R.maxDrawn),
      U = G.units;
    let add = 0;
    while (U.length < want && add < 4) {
      const sl = slot(U.length, want),
        un = { k: U.length, u: sl.u * 0.4, dz: sl.dz * 0.4, s: 0, ph: rand() * 6, recoil: 0, body: makeBody(CFG.squad.sprite, rand() * 2) };
      U.push(un);
      PA.tween(un, { s: 1 }, 0.3, { ease: "outBack" });
      if (G.phase !== "wait") {
        const p = proj(G.u + sl.u, 1 + sl.dz);
        puff(p.x, p.y - 30 * p.s, 0.6);
      }
      add++;
    }
    while (U.length > want) {
      let fi = 0;
      for (let i = 1; i < U.length; i++) if (U[i].dz > U[fi].dz) fi = i; // the front-most goes first
      const un = U[fi],
        p = proj(G.u + un.u, 1 + un.dz);
      puff(p.x, p.y - 30 * p.s, 0.8);
      let li = 0;
      for (let i = 1; i < U.length; i++) if (U[i].k > U[li].k) li = i;
      U[li].k = un.k;
      U.splice(fi, 1);
    }
    const vx = (G.u - (G.lastU == null ? G.u : G.lastU)) / Math.max(1e-3, dt);
    for (let i = 0; i < U.length; i++) {
      const un = U[i],
        sl = slot(un.k, U.length),
        f = Math.min(1, dt * 8);
      un.u += (sl.u - un.u) * f;
      un.dz += (sl.dz - un.dz) * f;
      un.ph += dt * (G.phase === "wait" ? 2.6 + (i % 3) * 0.4 : 10 + (i % 4));
      un.recoil = Math.max(0, un.recoil - dt * 8);
      un.body.update(dt, vx * 120, G.phase === "play" ? -200 : 0);
    }
    G.lastU = G.u;
  }
  function setCount(n) {
    const before = G.count;
    G.count = Math.max(G.stage === "ending" && END.floor != null ? END.floor : R.floor, Math.round(n));
    G.peak = Math.max(G.peak, G.count);
    G.bump = 1;
    return G.count - before;
  }
  function own() {
    return PA.input.down || PA.input.idle < R.ownWindow;
  }
  function noteChoice(good) {
    G.picks++;
    if (good) {
      G.good++;
      if (own()) G.goodOwn++;
    }
  }

  // ---------- weapons: fire power, upgrades ----------
  function weapon(id) {
    return CFG.weapons[id] || CFG.weapons.blaster || { kind: "bolt", rate: 0.5, dmg: 1, speed: 9, range: 3.7 };
  }
  function upgrade(g) {
    return typeof g === "string" ? CFG.upgrades[g] || {} : g || {};
  }
  // shots per second that land on a target the squad is lined up with, x damage: what sizes the ending
  function powerOf(s) {
    const w = weapon(s.weapon),
      per = s.guns * (1 + 2 * s.spread),
      dmg = (w.dmg || 1) * s.dmg * (w.kind === "rocket" ? 1 + (w.splashDmg || 0) / Math.max(1, w.dmg || 1) : 1) * (w.pierce ? 1 + w.pierce * 0.5 : 1);
    let p = ((s.count * per) / ((w.rate || 0.5) / s.rate)) * dmg;
    s.extras.forEach(function (id) {
      const e = weapon(id);
      p += ((e.dmg || 1) + (e.splashDmg || 0)) / (e.rate || 1);
    });
    return p;
  }
  function loadout() {
    return { count: G.count, weapon: G.weapon, guns: G.mod.guns, spread: G.mod.spread, rate: G.mod.rate, dmg: G.mod.dmg, extras: G.extras.slice() };
  }
  function firePower() {
    return powerOf(loadout());
  }
  function applyMath(o, n) {
    if (o.op === "+") return n + o.v;
    if (o.op === "-") return n - o.v;
    if (o.op === "x") return n * o.v;
    if (o.op === "/") return Math.ceil(n / o.v);
    return n;
  }
  function withOption(s, o) {
    if (!o.give) {
      s.count = Math.max(R.floor, applyMath(o, s.count));
      return s;
    }
    const g = upgrade(o.give);
    if (g.up === "rate") s.rate *= g.v || 1.5;
    else if (g.up === "damage") s.dmg *= g.v || 2;
    else if (g.up === "guns") s.guns += g.v || 1;
    else if (g.up === "spread") s.spread += g.v || 1;
    if (g.weapon) s.weapon = g.weapon;
    if (g.extra && s.extras.indexOf(g.extra) < 0) s.extras.push(g.extra);
    if (g.units) s.count += g.units;
    return s;
  }
  function value(o) {
    return powerOf(withOption(loadout(), o)) + (o.give ? 0.01 : 0);
  }
  function isGood(o) {
    return o.give ? true : o.op === "+" || o.op === "x";
  }
  function optLabel(o) {
    if (o.label) return o.label;
    if (!o.give) return o.op === "x" ? "x" + o.v : o.op === "/" ? "÷" + o.v : o.op + o.v;
    const g = upgrade(o.give);
    if (g.label) return g.label;
    if (g.up === "rate") return "FIRE RATE x" + (g.v || 1.5);
    if (g.up === "damage") return "DAMAGE x" + (g.v || 2);
    if (g.up === "guns") return "+" + (g.v || 1) + " GUN";
    if (g.up === "spread") return "SPREAD";
    if (g.weapon) return weapon(g.weapon).label || g.weapon.toUpperCase();
    if (g.extra) return weapon(g.extra).label || g.extra.toUpperCase();
    return "?";
  }
  function optIcon(o) {
    return o.icon || (o.give && upgrade(o.give).icon);
  }
  function takeOption(o, at) {
    const before = G.count,
      after = withOption(loadout(), o);
    const g = o.give ? upgrade(o.give) : null;
    if (g) {
      G.weapon = after.weapon;
      G.mod = { guns: after.guns, spread: after.spread, rate: after.rate, dmg: after.dmg };
      G.extras = after.extras;
      G.badges.push(optLabel(o));
      if (g.units) setCount(after.count);
      const q = at || proj(G.u, 1.05);
      fx.burst(q.x, q.y - 60, { n: 30, colors: ["#ffe14a", "#ffffff", "#2fd3ff", "#ff8a2e"], speed: 560, life: 0.6, size: 14, shape: "spark", additive: true });
      ufx.text(Math.max(200, Math.min(PA.view.w - 200, q.x)), q.y - 190 * q.s, optLabel(o) + "!", { size: 50, color: "#ffe14a", life: 1.1, rise: 80 });
      PA.audio.play("pickup", 1);
      PA.audio.duck(0.12, 0.9);
      PA.shake(4, 0.2);
      PA.emit("pickup", { label: optLabel(o), power: Math.round(firePower()) });
    } else {
      const d = setCount(after.count),
        q = proj(G.u, 1.1);
      ufx.text(q.x, q.y - 200 * q.s, (d >= 0 ? "+" : "") + d, { size: 66, color: d >= 0 ? "#7dff5a" : "#ff5a6e", life: 0.9, rise: 90 });
    }
    return G.count - before;
  }
  function bestIdx(opts) {
    let b = 0;
    opts.forEach(function (o, i) {
      if (value(o) > value(opts[b])) b = i;
    });
    return b;
  }
  function worstIdx(opts) {
    let b = 0;
    opts.forEach(function (o, i) {
      if (value(o) < value(opts[b])) b = i;
    });
    return b;
  }

  // ---------- lanes ----------
  function lanes(n) {
    const out = [];
    for (let i = 0; i < n; i++) out.push({ lo: -1 + (2 * i) / n, hi: -1 + (2 * (i + 1)) / n, mid: (-1 + (2 * i + 1) / n) * 0.96 });
    return out;
  }
  function laneU(it) {
    if (it.u != null && !Array.isArray(it.u)) return it.u;
    if (it.lane != null) return lanes(LN.count)[Math.max(0, Math.min(LN.count - 1, it.lane))].mid;
    return 0;
  }
  function clampU(u) {
    const m = maxU();
    return Math.max(-m, Math.min(m, u));
  }
  // the lane furthest from every u in us (the careless player who never lines up)
  function awayFrom(us) {
    const m = maxU();
    let best = m,
      bd = -1;
    [-m, -m / 2, 0, m / 2, m].forEach(function (c) {
      const d = Math.min.apply(null, us.map(function (u) { return Math.abs(u - c); }));
      if (d > bd) {
        bd = d;
        best = c;
      }
    });
    return best;
  }
  function overlap(lo, hi) {
    const r = Math.max(0.08, squadR() * 0.85),
      a = G.u - r,
      b = G.u + r;
    return Math.max(0, Math.min(b, hi) - Math.max(a, lo)) / (b - a);
  }
  function safeU(lo, hi) {
    const m = maxU(),
      r = Math.max(0.08, squadR() * 0.85) + 0.04;
    const lw = Math.min(m, lo) + m,
      rw = m - Math.max(-m, hi);
    return lw >= rw ? Math.max(-m, Math.min(m, lo - r)) : Math.min(m, Math.max(-m, hi + r));
  }

  // ---------- item kinds: each says what shots do to it, what it does at the squad line, and where to steer ----------
  // gate: panels across the road; shots raise the panel they hit; the squad's lane picks one when it passes
  function gateLanes(it) {
    return lanes(it.options.length);
  }
  function sideOf(it) {
    const L = gateLanes(it),
      u = G.u / 0.96;
    let side = 0;
    L.forEach(function (l, i) {
      if (u >= l.lo && u < l.hi) side = i;
    });
    if (u >= 1) side = L.length - 1;
    return side;
  }
  function panelGrow(it, o) {
    if (it.kind === "choice" || it.shoot === false || o.give || o.op === "/") return;
    const G2 = CFG.gates,
      cap = o.cap != null ? o.cap : o.op === "x" ? 1 : G2.cap,
      need = o.op === "x" ? G2.xHits * (1 + o.steps) : (o.hits || G2.hits) + G2.grow * o.steps;
    o.hitN++;
    if (o.steps < cap && o.hitN >= need) {
      o.hitN = 0;
      o.steps++;
      const st = o.step || 1;
      if (o.op === "-") {
        o.v -= st;
        if (o.v <= 0) {
          o.op = "+";
          o.v = -o.v;
        }
      } else o.v += st;
      o.pulse = 1;
      const pp = proj(gateLanes(it)[it.options.indexOf(o)].mid, it.z);
      fx.burst(pp.x, pp.y - 60 * pp.s, { n: 8, colors: ["#ffffff", "#bfe8ff", "#ffe14a"], speed: 220, life: 0.4, size: 10, shape: "spark", additive: true });
      PA.audio.play("good", 0.28, 1.5 + o.steps * 0.08);
      PA.emit("gateUp", { i: it.i, label: optLabel(o) });
    }
  }
  const gateKind = {
    init: function (it) {
      it.options = it.options.map(function (o) {
        return Object.assign({ hitN: 0, steps: 0, pulse: 0 }, o);
      });
      it.speed = R.scroll;
    },
    steer: function (it) {
      const L = gateLanes(it);
      return { betterU: L[bestIdx(it.options)].mid * 0.9, worseU: L[worstIdx(it.options)].mid * 0.9 };
    },
    // a shot crossing the gate's line: the panel under it; a choice row lets shots through
    hitTest: function (it, b, z0, z1) {
      if (it.kind === "choice" || it.done) return null;
      return it.z >= z0 - 0.02 && it.z <= z1 + 0.02 && Math.abs(b.u) < 0.96 ? it.z : null;
    },
    hit: function (it, b) {
      const L = gateLanes(it);
      let side = 0;
      L.forEach(function (l, i) {
        if (b.u / 0.96 >= l.lo && b.u / 0.96 < l.hi) side = i;
      });
      panelGrow(it, it.options[side]);
      if (rand() < 0.25) {
        const pp = proj(b.u, it.z);
        fx.burst(pp.x, pp.y - 70 * pp.s, { n: 2, colors: ["#fff6b0", "#ffffff"], speed: 120, life: 0.22, size: 8, shape: "spark", additive: true });
      }
      return true;
    },
    pass: function (it) {
      const side = sideOf(it),
        o = it.options[side],
        best = bestIdx(it.options),
        good = side === best || value(o) >= value(it.options[best]);
      it.side = side;
      it.flash = 1;
      const before = G.count;
      takeOption(o);
      noteChoice(good);
      const p = proj(G.u, 1.15);
      if (good && it.options.every(isGood)) ufx.text(p.x, p.y - 290 * p.s, T.bestPick, { size: 44, color: "#ffd23a", life: 1.0 });
      fx.burst(p.x, p.y - 80, { n: 26, colors: isGood(o) ? ["#ffffff", "#7fdcff", "#3fb6ff"] : ["#ffffff", "#ff8a96", "#ff4f6d"], speed: 520, life: 0.6, size: 13, shape: "spark", additive: true });
      if (!o.give) PA.audio.play(isGood(o) ? "good" : "bad", isGood(o) ? 1 : 0.85);
      if (isGood(o)) PA.audio.duck(0.12, 0.8);
      else PA.shake(6, 0.25);
      PA.emit("gate", { i: it.i, label: optLabel(o), good: good, count: G.count, before: before });
    },
    draw: function (list, it) {
      list.push({ z: it.z + 0.001, f: function (c) { drawGate(c, it); } });
    },
  };
  KINDS.gate = gateKind;
  KINDS.choice = Object.assign({}, gateKind, { kind: "choice" });
  // crate: one or more upgrades on the road (a pick-one when several); steer into one. With hp, shots break it open
  // first and the upgrade flies to the squad.
  KINDS.crate = {
    init: function (it) {
      it.speed = R.scroll;
      const opts = it.options || [{ u: it.u, lane: it.lane, give: it.give, label: it.label, icon: it.icon }];
      it.options = opts.map(function (o) {
        return Object.assign({}, o, { u: laneU(o), hp: it.hp || 0, got: false });
      });
    },
    steer: function (it) {
      const b = it.options[bestIdx(it.options)];
      return { betterU: clampU(b.u), worseU: awayFrom(it.options.map(function (o) { return o.u; })) };
    },
    hitTest: function (it, b, z0, z1) {
      if (it.done || !it.hp) return null;
      if (!(it.z >= z0 - 0.06 && it.z <= z1 + 0.06)) return null;
      for (const o of it.options) if (!o.got && Math.abs(o.u - b.u) < 0.14 * boost(it.z)) return it.z;
      return null;
    },
    hit: function (it, b) {
      let o = null;
      for (const q of it.options) if (!q.got && (!o || Math.abs(q.u - b.u) < Math.abs(o.u - b.u))) o = q;
      if (!o) return false;
      o.hp -= b.dmg;
      o.flash = 1;
      if (o.hp <= 0) KINDS.crate.take(it, o);
      return true;
    },
    take: function (it, o) {
      if (it.done) return;
      it.done = true;
      o.got = true;
      takeOption(o, proj(o.u, Math.max(1.05, it.z)));
      const best = it.options[bestIdx(it.options)];
      noteChoice(o === best || value(o) >= value(best));
    },
    pass: function (it) {
      const r = squadR();
      let took = null;
      for (const o of it.options) if (!o.got && Math.abs(o.u - G.u) < r + R.reach && (!took || Math.abs(o.u - G.u) < Math.abs(took.u - G.u))) took = o;
      if (took) KINDS.crate.take(it, took);
      else noteChoice(false);
    },
    draw: function (list, it) {
      for (const o of it.options) list.push({ z: it.z, f: function (c) { drawCrate(c, it, o); } });
    },
  };
  // barrel: shoot it and it blows up whatever stands around it; one that reaches the squad blows up there
  KINDS.barrel = {
    init: function (it) {
      it.speed = R.scroll;
      it.u = laneU(it);
      it.hp = it.hp || 3;
    },
    steer: function (it) {
      return { betterU: clampU(it.u), worseU: awayFrom([it.u]) };
    },
    hitTest: function (it, b, z0, z1) {
      return !it.done && it.z >= z0 - 0.06 && it.z <= z1 + 0.06 && Math.abs(it.u - b.u) < 0.13 * boost(it.z) ? it.z : null;
    },
    hit: function (it, b) {
      it.hp -= b.dmg;
      it.flash = 1;
      if (it.hp <= 0) {
        it.done = true;
        it.blown = true;
        explode(it.u, it.z, it.splash || 0.35, it.dmg || 10, true);
        noteChoice(true);
        PA.emit("obstacle", { i: it.i, kind: "barrel", hit: false, count: G.count });
      }
      return true;
    },
    pass: function (it) {
      if (overlap(it.u - 0.12, it.u + 0.12) > 0.05) {
        explode(it.u, 1.05, 0.2, 0, true);
        const before = G.count;
        setCount(G.count - (it.cost || 3));
        hurtText(before);
        PA.emit("obstacle", { i: it.i, kind: "barrel", hit: true, count: G.count });
      }
      noteChoice(false);
    },
    draw: function (list, it) {
      if (it.done || it.z < 0.8 || it.z > W.farZ) return;
      list.push({ z: it.z, f: function (c) {
        const p = proj(it.u, it.z),
          h = 110 * p.s * boost(it.z);
        c.globalAlpha = farAlpha(it.z);
        shadow(c, p.x, p.y, h * 0.4);
        still(c, CFG.obstacles.barrel, p.x, p.y, h, { flash: it.flash });
        it.flash = Math.max(0, (it.flash || 0) - 0.08);
        c.globalAlpha = 1;
      } });
    },
  };
  // wall: blocks a lane span; shots chip it and break it; an intact wall at the squad line costs units
  KINDS.wall = {
    init: function (it) {
      it.speed = R.scroll;
      it.span = it.u || [-1, 0];
      it.hp = it.max = it.hp || 30;
    },
    steer: function (it) {
      return { betterU: safeU(it.span[0], it.span[1]), worseU: clampU((it.span[0] + it.span[1]) / 2) };
    },
    hitTest: function (it, b, z0, z1) {
      return !it.done && it.hp > 0 && it.z >= z0 - 0.04 && it.z <= z1 + 0.04 && b.u >= it.span[0] && b.u <= it.span[1] ? it.z : null;
    },
    hit: function (it, b) {
      it.hp -= b.dmg;
      it.flash = 1;
      if (it.hp <= 0) {
        const p = proj((it.span[0] + it.span[1]) / 2, it.z);
        fx.burst(p.x, p.y - 50 * p.s, { n: 26, colors: ["#c46a4a", "#8a4430", "#ffffff"], speed: 460, life: 0.6, size: 14, gravity: 700, lift: 200 });
        PA.audio.play("boom", 0.7);
        PA.emit("wallDown", { i: it.i });
      }
      return true;
    },
    pass: function (it) {
      if (it.hp > 0 && overlap(it.span[0], it.span[1]) > 0.12) {
        const before = G.count;
        setCount(G.count - (it.cost || 5));
        hurtText(before);
        PA.audio.play("bad", 0.8);
        PA.shake(8, 0.3);
        noteChoice(false);
        PA.emit("obstacle", { i: it.i, kind: "wall", hit: true, count: G.count });
      } else {
        noteChoice(true);
        PA.emit("obstacle", { i: it.i, kind: "wall", hit: false, count: G.count });
      }
    },
    draw: function (list, it) {
      if (it.z < 0.8 || it.z > W.farZ || (it.hp <= 0 && it.z < 1.5)) return;
      list.push({ z: it.z, f: function (c) {
        if (it.hp <= 0) return;
        const a = proj(it.span[0], it.z),
          b = proj(it.span[1], it.z);
        c.globalAlpha = farAlpha(it.z) * (it.done ? 0.4 : 1);
        drawWall(c, a.x, a.y, b.x - a.x, 120 * a.s * Math.min(1.6, boost(it.z)), it.hp / it.max, it.flash);
        it.flash = Math.max(0, (it.flash || 0) - 0.08);
        c.globalAlpha = 1;
      } });
    },
  };
  // wave: groups of enemy types walking down the road; it is done when every member is down or past the squad
  KINDS.wave = {
    init: function (it) {
      it.members = [];
      (it.groups || [it]).forEach(function (gr) {
        const E = CFG.enemies[gr.enemy];
        if (!E) throw new Error("no enemy type " + gr.enemy);
        const n = gr.n || 1,
          cols = gr.cols || Math.min(n, 5),
          sp = gr.spacing || 0.2,
          half = (cols - 1) / 2,
          u0 = laneU(gr),
          gap = gr.rowGap || 0.26;
        for (let k = 0; k < n; k++) {
          const r = Math.floor(k / cols),
            col = k % cols;
          const u = u0 + (col - half) * sp + (r % 2 ? sp * 0.4 : 0) + (rand() - 0.5) * 0.05;
          it.members.push(spawnEnemy(gr.enemy, u, 1 + (E.speed || 1.7) * it.at + r * gap + (gr.dz || 0) + (rand() - 0.5) * 0.08, it, gr.hp));
        }
      });
      it.alive = it.members.length;
    },
    steer: function (it) {
      const g = groupU(it) || { u: 0 };
      return { betterU: clampU(g.u), worseU: g.u > 0 ? -maxU() * 0.75 : maxU() * 0.75 };
    },
    update: function (it) {
      let alive = 0;
      for (const e of it.members) if (e.alive) alive++;
      it.alive = alive;
      if (!it.near && it.members.some(function (e) { return e.alive && e.z < 4.5; })) {
        it.near = true;
        PA.emit("waveNear", { i: it.i, n: it.members.length });
        if (it.banner) startWave(it);
      }
      if (!it.done && (alive === 0 || it.members.every(function (e) { return !e.alive || e.z < 0.95; }))) {
        it.done = true;
        PA.emit("waveDone", { i: it.i, survivors: it.members.filter(function (e) { return e.alive; }).length });
        if (it.banner) PA.audio.musicTo(PA.cfg.musicVolume, 0.6);
      }
    },
    draw: function () {}, // members are drawn with the enemies
  };
  function startWave(it) {
    G.banner = { text: it.banner, color: "#ffe14a", s: 0 };
    PA.tween(G.banner, { s: 1 }, 0.35, { ease: "outBack", real: true });
    PA.after(1.3, function () { if (G.banner && G.banner.text === it.banner) G.banner = null; }, true);
    PA.audio.musicTo(0.12, 0.2); // restored when the wave is done
    PA.emit("wave", { i: it.i, count: G.count });
  }
  function groupU(it) {
    let s = 0,
      n = 0,
      zmin = 99;
    for (const e of it.members)
      if (e.alive && e.z > 1) {
        s += e.u;
        n++;
        zmin = Math.min(zmin, e.z);
      }
    return n ? { u: s / n, z: zmin } : null;
  }
  function hurtText(before) {
    if (before === G.count) return;
    const p = proj(G.u, 1);
    ufx.text(p.x, p.y - 160, "-" + (before - G.count), { size: 54, color: "#ff5a6e", life: 0.8 });
  }

  // ---------- enemies ----------
  function spawnEnemy(type, u, z, group, hp) {
    const E = CFG.enemies[type],
      h = hp || E.hp || 1;
    const e = { type: type, E: E, u: u, z: z, hp: h, max: h, r: E.r || 0.09, alive: true, flash: 0, group: group,
      body: makeBody(E.sprite, rand() * 3) };
    G.enemies.push(e);
    return e;
  }
  function damage(e, d) {
    const a = e.E.armour || 0;
    e.hp -= Math.max(d * 0.2, d - a);
    e.flash = 1;
    if (e.hp <= 0 && e.alive) kill(e);
  }
  function kill(e) {
    e.alive = false;
    G.kills++;
    G.coins += e.E.reward == null ? R.killCoins : e.E.reward;
    const p = proj(e.u, e.z),
      big = e.max >= 10,
      sc = big ? 1.8 : 1;
    fx.burst(p.x, p.y - 40 * p.s * sc, { n: big ? 18 : 8, colors: e.E.chunks || CFG.colors.chunks, speed: 300 * Math.max(0.5, p.s * 2) * sc, life: 0.55, size: 14 * Math.max(0.5, p.s * 1.6) * sc, gravity: 600, lift: 120 });
    PA.audio.play("pop", big ? 0.9 : 0.5, 0.85 + rand() * 0.35);
    if (big) PA.shake(5, 0.2);
    const sp = e.E.splits;
    if (sp && sp.into && CFG.enemies[sp.into])
      for (let k = 0; k < (sp.count || 2); k++) {
        const c = spawnEnemy(sp.into, e.u + (k - ((sp.count || 2) - 1) / 2) * 0.1, e.z + 0.05, e.group);
        if (e.group && e.group.members) e.group.members.push(c);
      }
  }
  function updateEnemies(dt) {
    const r = squadR();
    for (const e of G.enemies) {
      if (!e.alive) continue;
      const v = e.E.speed || 1.7;
      e.z -= v * dt;
      const ch = e.E.chase == null ? 0.12 : e.E.chase;
      let vx = 0;
      if (e.z < 4.5 && e.z > 1.3) {
        vx = Math.max(-1, Math.min(1, (G.u - e.u) * 3)) * ch;
        e.u += vx * dt;
      }
      e.flash = Math.max(0, e.flash - dt * 6);
      e.body.update(dt, vx * 400, 160);
      if (!e.reached && e.z <= 1.02) {
        e.reached = true;
        if (Math.abs(e.u - G.u) < r + e.r) {
          e.alive = false;
          const before = G.count;
          setCount(G.count - (e.E.cost || 1));
          const p = proj(G.u, 1);
          puff(p.x + (e.u - G.u) * p.hw, p.y - 40, 1);
          hurtText(before);
          PA.audio.play("bad", 0.6, 1.2);
          PA.shake(5, 0.2);
          PA.emit("hurt", { cost: before - G.count, count: G.count });
        }
      }
      if (e.z < 0.55) e.alive = false;
    }
    if (G.enemies.length > 400) G.enemies = G.enemies.filter(function (e) { return e.alive || e.z > 0.55; });
  }

  // ---------- shots ----------
  function shoot(dt) {
    if (!G.units.length) return;
    const w = weapon(G.weapon),
      interval = (w.rate || 0.5) / G.mod.rate;
    G.fireAcc += (dt * G.count) / interval;
    let fired = 0;
    while (G.fireAcc >= 1) {
      G.fireAcc -= 1;
      const un = G.units[(rand() * G.units.length) | 0],
        u = G.u + un.u,
        z = 1 + un.dz + 0.03;
      un.recoil = 1;
      for (let gI = 0; gI < G.mod.guns; gI++) {
        const off = (gI - (G.mod.guns - 1) / 2) * 0.035;
        addShot(w, u + off, z, 0);
        for (let s = 1; s <= G.mod.spread; s++) {
          addShot(w, u + off, z, -0.32 * s);
          addShot(w, u + off, z, 0.32 * s);
        }
      }
      fired++;
    }
    if (fired) PA.audio.play("shot", 0.16, 0.9 + rand() * 0.25);
    // launchers (extras) fire from the squad at the nearest target
    G.extras.forEach(function (id) {
      const e = weapon(id);
      G.extraT[id] = (G.extraT[id] == null ? 0.2 : G.extraT[id]) - dt;
      if (G.extraT[id] > 0) return;
      const tg = nearestTarget(e.range || 3.7);
      if (!tg) return;
      G.extraT[id] = e.rate || 0.9;
      G.shots.push({ w: e, id: id, u: G.u, z: 1.05, u0: G.u, z0: 1.05, t: 0, dur: 0.55, tgt: tg, dmg: (e.dmg || 1) * G.mod.dmg, homing: true });
    });
  }
  function addShot(w, u, z, vx) {
    if (G.shots.length >= R.maxShots) return;
    G.shots.push({ w: w, u: u, z: z, vx: vx, dmg: (w.dmg || 1) * G.mod.dmg, pierce: w.pierce || 0, seen: w.pierce ? [] : null });
  }
  function nearestTarget(range) {
    const t = END.target && END.target();
    if (t && t.z < range + 0.5) return t;
    let best = null;
    for (const e of G.enemies) if (e.alive && e.z > 1.4 && e.z < range && (!best || e.z < best.z)) best = e;
    return best;
  }
  function explode(u, z, rad, dmg, big) {
    const p = proj(u, z);
    fx.burst(p.x, p.y - 50 * p.s, { n: big ? 22 : 12, colors: ["#ffe14a", "#ff8a2e", "#ffffff", "#ff5a3a"], speed: 420 * Math.max(0.6, p.s * 2), life: 0.5, size: 16, shape: "circle", additive: true });
    fx.burst(p.x, p.y - 50 * p.s, { n: 8, colors: ["#ffffff", "#ffe9c0"], speed: 200, life: 0.6, size: 30 * Math.max(0.6, p.s * 2), shape: "circle", drag: 4 });
    PA.audio.play("boom", 0.7, 0.9 + rand() * 0.2);
    PA.shake(big ? 6 : 4, 0.15);
    if (dmg > 0) {
      for (const e of G.enemies) if (e.alive && Math.abs(e.u - u) < rad && Math.abs(e.z - z) < rad * 1.8) damage(e, dmg);
      if (END.hit) END.hit({ u: u, z: z, dmg: dmg, splash: rad });
    }
  }
  function updateShots(dt) {
    const S = G.shots,
      items = G.items.filter(function (it) { return !it.done && KINDS[it.kind].hitTest && it.z < 4.5; });
    for (let i = S.length - 1; i >= 0; i--) {
      const b = S[i];
      if (b.homing) {
        b.t += dt;
        if (b.tgt && b.tgt.alive !== false) {
          b.tu = b.tgt.u;
          b.tz = b.tgt.z;
        }
        if (b.tu == null) {
          b.tu = b.u0;
          b.tz = 3;
        }
        if (b.t >= b.dur) {
          S.splice(i, 1);
          explode(b.tu, b.tz, b.w.splash || 0.22, b.dmg + (b.w.splashDmg || 0), false);
        }
        continue;
      }
      const z0 = b.z,
        z1 = b.z + (b.w.speed || 9) * dt;
      b.u += b.vx * dt;
      b.z = z1;
      if (z1 > (b.w.range || 3.7) || Math.abs(b.u) > 1.3) {
        S.splice(i, 1);
        continue;
      }
      let hz = 99,
        hit = null,
        kind = null;
      for (const it of items) {
        const z = KINDS[it.kind].hitTest(it, b, z0, z1);
        if (z != null && z < hz) {
          hz = z;
          hit = it;
          kind = "item";
        }
      }
      for (const e of G.enemies) {
        if (!e.alive || (b.seen && b.seen.indexOf(e) >= 0)) continue;
        if (e.z >= z0 - 0.06 && e.z <= z1 + 0.06 && e.z < hz && Math.abs(e.u - b.u) < e.r * boost(e.z)) {
          hz = e.z;
          hit = e;
          kind = "enemy";
        }
      }
      const tz = END.hitTest ? END.hitTest(b, z0, z1) : null;
      if (tz != null && tz < hz) {
        hz = tz;
        hit = null;
        kind = "end";
      }
      if (!kind) continue;
      if (kind === "item") KINDS[hit.kind].hit(hit, b);
      else if (kind === "enemy") damage(hit, b.dmg);
      else END.hit(b);
      if (b.w.splash) explode(b.u, hz, b.w.splash, b.w.splashDmg || 0, false);
      if (kind === "enemy" && b.pierce > 0) {
        b.pierce--;
        b.seen.push(hit);
        continue;
      }
      S.splice(i, 1);
    }
  }

  // ---------- endings (the payoff part) ----------
  // The ending is sized when it starts, from the player's own fire power: a good player beats it with time to
  // spare, a careless one comes close. Every result line is read from what is left.
  function goodRun() {
    return PA.input.touched && G.touchedPlay && G.goodOwn >= DIFF.goodPicks;
  }
  function sizeF() {
    return goodRun() ? DIFF.good : DIFF.careless;
  }
  // boss and wallBreak: one big target walking (or scrolling) toward the squad; shots take its HP
  function bigTarget(kind) {
    const B = CFG.ending,
      isWall = kind === "wall",
      name = isWall ? B.name || T.wallName : B.name || T.bossName,
      txt = function (s, pct) { return fmt(s, { name: name, pct: pct }); };
    const E = {
      init: function () {
        E.b = null;
      },
      start: function () {
        const z0 = B.z0 || (isWall ? 6 : 5.6),
          v = B.speed || (isWall ? R.scroll : 0.8),
          range = weapon(G.weapon).range || 3.7,
          line = B.line || 1.12;
        const hp = Math.max(B.minHp || 10, Math.round(firePower() * ((range - line) / v) * sizeF()));
        const ET = (!isWall && CFG.enemies[B.enemy]) || {};
        E.b = { u: 0, z: z0, z0: z0, v: v, line: line, range: range, hp: hp, max: hp, alive: true, flash: 0, ph: 0, stomp: 0,
          r: B.r || ET.r || 0.36, size: B.size || ET.size || 340, armour: ET.armour || 0,
          body: isWall ? null : makeBody(B.sprite || ET.sprite || CFG.enemies[Object.keys(CFG.enemies)[0]].sprite, 0) };
        G.banner = { text: txt(isWall ? T.wallIn : T.bossIn), color: "#ff7a4a", s: 0 };
        const bt = G.banner.text;
        PA.tween(G.banner, { s: 1 }, 0.35, { ease: "outBack", real: true });
        PA.after(1.6, function () { if (G.banner && G.banner.text === bt) G.banner = null; }, true);
        PA.audio.play("boss", 1);
        PA.audio.duck(0.12, 1.4);
        PA.shake(8, 0.5);
        PA.emit("boss", { kind: kind, hp: hp, good: goodRun(), power: Math.round(firePower()), count: G.count });
      },
      target: function () {
        return E.b && E.b.alive ? E.b : null;
      },
      hitTest: function (b, z0, z1) {
        const t = E.b;
        if (!t || !t.alive) return null;
        if (!(t.z >= z0 - 0.15 && t.z <= z1 + 0.15)) return null;
        return (isWall ? Math.abs(b.u) < 1.05 : Math.abs(t.u - b.u) < t.r * boost(t.z)) ? t.z : null;
      },
      hit: function (b) {
        const t = E.b;
        if (!t || !t.alive) return;
        if (b.splash && Math.abs(t.z - b.z) > 0.5) return;
        t.hp -= Math.max(b.dmg * 0.2, b.dmg - t.armour);
        t.flash = 1;
        if (t.hp <= 0) {
          t.hp = 0;
          E.result = "win";
        }
      },
      update: function (dt) {
        const t = E.b;
        if (!t || !t.alive || G.phase !== "play") return;
        t.z -= t.v * dt;
        t.ph += dt;
        t.flash = Math.max(0, t.flash - dt * 6);
        if (!isWall) {
          t.stomp -= dt;
          if (t.stomp <= 0) {
            t.stomp = 0.9;
            PA.shake(t.z < 3 ? 5 : 3, 0.18);
          }
          t.body.update(dt, 0, 120);
        }
        if (t.z <= t.line && !E.result) E.result = "close";
      },
      steer: function () {
        const t = E.b;
        // the careless player lines up too: the loss comes from the weak run that led here, and stays tunable
        return { betterU: t ? clampU(t.u) : 0, worseU: t ? clampU(t.u) : 0 };
      },
      done: function () {
        const t = E.b;
        if (!E.result || !t) return null;
        if (E.result === "win") return { result: "win", margin: Math.round(((t.z - t.line) / (t.range - t.line)) * 1000) / 1000 };
        return { result: "close", margin: -Math.round((t.hp / t.max) * 1000) / 1000 };
      },
      pct: function () {
        const t = E.b;
        return t ? Math.max(1, Math.ceil((t.hp / t.max) * 100)) : 100;
      },
      onResult: function (r) {
        const t = E.b;
        if (r === "win") {
          t.alive = false;
          const p = proj(t.u, t.z);
          PA.setTimeScale(0.3, 0.1);
          PA.after(0.9, function () { PA.setTimeScale(1, 0.3); }, true);
          for (let k = 0; k < 4; k++)
            PA.after(k * 0.12, function () {
              fx.burst(p.x + (Math.random() - 0.5) * 320 * p.s, p.y - 320 * p.s * Math.random(), { n: 26, colors: (isWall ? ["#c46a4a", "#8a4430"] : CFG.colors.chunks).concat(["#ff5fa8", "#ffe14a", "#ffffff"]), speed: 700, life: 0.9, size: 18, gravity: 500, lift: 200 });
            }, true);
          PA.flash("#ffffff", 0.6, 0.4);
          PA.shake(14, 0.6);
          PA.audio.play("boom", 1, 0.8);
        } else {
          // the target reaches the line and flattens the squad
          PA.shake(16, 0.7);
          PA.audio.play("boss", 0.9, 0.9);
          for (const un of G.units) {
            const q = proj(G.u + un.u, 1 + un.dz);
            puff(q.x, q.y - 30 * q.s, 1.2);
          }
          G.count = 0;
          G.units.length = 0;
        }
      },
      line: function (r) {
        if (r === "win") return { text: txt(isWall ? T.wallDown : T.bossDown), sub: T.win };
        const pct = E.pct();
        return { text: isWall || pct <= 35 ? T.close : txt(T.bossWon), sub: txt(isWall ? T.wallHad : T.bossHad, pct) };
      },
      stat: function (r) {
        return { label: name, value: r === "win" ? "DOWN" : E.b ? E.pct() + "% LEFT" : "AHEAD" };
      },
      hud: function () {
        const t = E.b;
        return t ? { prog: Math.max(0, t.hp / t.max), boss: true, label: name + " " + E.pct() + "%" } : null;
      },
      draw: function (list) {
        const t = E.b;
        if (!t || (!t.alive && G.result === "win") || t.z > W.farZ) return;
        list.push({ z: t.z, f: function (c) {
          const p = proj(t.u, t.z);
          c.globalAlpha = farAlpha(t.z);
          if (isWall) {
            const a = proj(-1.02, t.z),
              b = proj(1.02, t.z),
              h = 230 * a.s * Math.min(1.8, boost(t.z));
            if (has(B.image)) {
              const im = PA.img[B.image],
                hh = ((b.x - a.x) * im.height) / im.width;
              still(c, B.image, (a.x + b.x) / 2, a.y, hh, { flash: t.flash });
            } else drawWall(c, a.x, a.y, b.x - a.x, h, t.hp / t.max, t.flash);
          } else {
            const H = t.size * p.s * boost(t.z),
              step = Math.abs(Math.sin(t.ph * 3.5)) * 14 * p.s;
            shadow(c, p.x, p.y, H * 0.42);
            if (has(B.image)) still(c, B.image, p.x, p.y - step, H, { flash: t.flash });
            else {
              t.body.draw(c, p.x, p.y - step, { size: H });
              if (t.flash > 0.02) {
                c.save();
                c.globalCompositeOperation = "lighter";
                t.body.draw(c, p.x, p.y - step, { size: H, alpha: Math.min(0.45, t.flash * 0.6) });
                c.restore();
              }
            }
          }
          c.globalAlpha = 1;
        } });
      },
    };
    return E;
  }
  // distance: a final stretch of enemy rows to the finish line; the rows' total HP is sized from the fire power.
  // Units lost on the way never come back (floor 0); reaching the finish with any unit left wins.
  function distanceEnding() {
    const B = CFG.ending;
    const E = {
      floor: 0,
      init: function () {
        E.on = false;
      },
      start: function () {
        const ET = CFG.enemies[B.enemy];
        if (!ET) throw new Error("ending.enemy: no enemy type " + B.enemy);
        const dur = B.dur || 7,
          z0 = B.z0 || 6,
          v = ET.speed || 1.7,
          cols = B.cols || 6;
        E.t0 = G.t;
        E.tFin = G.t + dur + (z0 - 1) / v + 0.3;
        E.n0 = G.count;
        // rows arrive every `gap` s; each row's HP is the fire the squad can put on it in that gap x the size
        // factor: below 1 the squad keeps up, above 1 a backlog builds until a row gets through. Rows are as wide as
        // the squad (count / 4 enemies, at most cols), so a weak squad meets short rows it can line up with.
        const range = weapon(G.weapon).range || 3.7,
          win = (range - 1.02) / v,
          rows = B.rows || Math.max(3, Math.ceil(dur / (win * 0.5))),
          gap = dur / rows,
          k = Math.max(1, Math.min(cols, Math.round(G.count / 4)));
        E.hp = Math.max(0.5, (firePower() * gap * sizeF()) / k);
        E.rows = [];
        for (let r = 0; r < rows; r++) E.rows.push({ t: G.t + r * gap, n: k });
        const n = rows * k;
        E.on = true;
        E.group = { members: [], kind: "final" };
        G.banner = { text: T.runIn, color: "#ffe14a", s: 0 };
        PA.tween(G.banner, { s: 1 }, 0.35, { ease: "outBack", real: true });
        PA.after(1.6, function () { if (G.banner && G.banner.text === T.runIn) G.banner = null; }, true);
        PA.audio.play("boss", 0.8);
        PA.audio.duck(0.12, 1.4);
        PA.emit("boss", { kind: "distance", enemies: n, good: goodRun(), power: Math.round(firePower()), count: G.count });
      },
      update: function () {
        if (!E.on || G.phase !== "play") return;
        const sp = 1.7 / (B.cols || 6);
        while (E.rows.length && E.rows[0].t <= G.t) {
          const row = E.rows.shift();
          for (let k = 0; k < row.n; k++) E.group.members.push(spawnEnemy(B.enemy, (k - (row.n - 1) / 2) * sp + (rand() - 0.5) * 0.04, B.z0 || 6, E.group, E.hp));
        }
        if (G.count <= 0 && !E.result) E.result = "close";
        else if (G.t >= E.tFin && !E.result) E.result = "win";
      },
      frac: function () {
        return E.on ? Math.max(0, Math.min(1, (G.t - E.t0) / (E.tFin - E.t0))) : 0;
      },
      steer: function () {
        const g = groupU(E.group || { members: [] });
        // rows span the road: the careless player faces them too, and loses on the fire power its run built
        return { betterU: g ? clampU(g.u) : 0, worseU: g ? clampU(g.u) : 0 };
      },
      done: function () {
        if (!E.result) return null;
        if (E.result === "win") return { result: "win", margin: Math.round((G.count / Math.max(1, E.n0)) * 1000) / 1000 };
        return { result: "close", margin: -Math.round((1 - E.frac()) * 1000) / 1000 };
      },
      onResult: function (r) {
        if (r === "win") {
          PA.flash("#ffffff", 0.5, 0.4);
          PA.audio.play("boom", 0.8, 1.2);
        }
      },
      line: function (r) {
        if (r === "win") return { text: T.runWin, sub: G.count + " " + (G.count === 1 ? CFG.squad.name : CFG.squad.plural) + " MADE IT" };
        return { text: T.close, sub: fmt(T.runHad, { pct: Math.min(99, Math.floor(E.frac() * 100)) }) };
      },
      stat: function (r) {
        return { label: "DISTANCE", value: r === "win" ? "100%" : Math.floor(E.frac() * 100) + "%" };
      },
      hud: function () {
        return E.on ? { prog: E.frac(), boss: false, label: Math.floor(E.frac() * 100) + "%" } : null;
      },
      draw: function (list) {
        if (!E.on) return;
        const zf = 1 + (E.tFin - G.t) * R.scroll; // the finish line scrolls in
        if (zf > W.farZ || zf < 0.8) return;
        list.push({ z: zf + 0.002, f: function (c) {
          const a = proj(-1.02, zf),
            b = proj(1.02, zf),
            h = 26 * a.s,
            n = 12;
          for (let k = 0; k < n; k++) {
            c.fillStyle = k % 2 ? "#ffffff" : "#13244d";
            c.fillRect(a.x + ((b.x - a.x) * k) / n, a.y - h, (b.x - a.x) / n + 1, h);
          }
          if (has(CFG.hud.flag)) {
            still(c, CFG.hud.flag, a.x, a.y, 160 * a.s);
            still(c, CFG.hud.flag, b.x, b.y, 160 * a.s, { flip: true });
          }
        } });
      },
    };
    return E;
  }
  PARTS.payoff.boss = function () { return bigTarget("boss"); };
  PARTS.payoff.wallBreak = function () { return bigTarget("wall"); };
  PARTS.payoff.distance = distanceEnding;
  PARTS.win.ending = function () {
    return END.done();
  };

  // ---------- input: a relative horizontal drag ----------
  PARTS.input.drag = {
    down: function (x) {
      G.drag = { sx: x, u0: G.u };
      G.tu = G.u;
    },
    move: function (x) {
      if (G.drag) G.tu = G.drag.u0 + (x - G.drag.sx) / R.pxPerU;
    },
    up: function () {
      G.drag = null;
    },
    hint: function () {
      const st = steerNext();
      return st ? { side: Math.sign(st.betterU - G.u) || 0, amount: Math.min(1, Math.abs(st.betterU - G.u) * 1.6 + 0.4) } : null;
    },
  };
  // move: the squad slides to the dragged lane; the road scrolls on its own (the genre)
  PARTS.move.strafe = function (dt) {
    const m = maxU();
    G.tu = Math.max(-m, Math.min(m, G.tu));
    G.u += (G.tu - G.u) * Math.min(1, dt * 12);
    G.u = Math.max(-m, Math.min(m, G.u));
    G.road += R.scroll * dt;
  };
  // spawn: the track's items, set up once, approaching at their own speed and resolved at the squad line
  PARTS.spawn.track = {
    init: function () {
      CFG.track.forEach(function (it0, n) {
        const it = Object.assign({ i: n, done: false, fade: 1, flash: 0, side: -1 }, JSON.parse(JSON.stringify(it0)));
        if (!KINDS[it.kind]) throw new Error("no item kind " + it.kind);
        it.at = it.at || 0;
        if (KINDS[it.kind].init) KINDS[it.kind].init(it);
        if (it.speed) it.z = 1 + it.speed * it.at;
        G.items.push(it);
      });
      G.items.sort(function (a, b) { return a.at - b.at; });
    },
    update: function (dt) {
      for (const it of G.items) {
        const K = KINDS[it.kind];
        if (it.speed) {
          it.z -= it.speed * dt;
          if (!it.near && it.z < 3.0) {
            it.near = true;
            PA.emit(it.kind + "Near", { i: it.i });
          }
          if (it.options) for (const o of it.options) o.pulse = Math.max(0, (o.pulse || 0) - dt * 4);
          if (!it.done && it.z <= 1.0) {
            K.pass(it);
            it.done = true;
          }
          if (it.done) {
            it.fade = Math.max(0, it.fade - dt * 2.5);
            it.flash = Math.max(0, it.flash - dt * 3);
          }
        }
        if (K.update) K.update(it, dt);
      }
      updateEnemies(dt);
      if (G.stage !== "ending" && G.t >= CFG.ending.at) {
        G.stage = "ending";
        END.start(api);
      }
      if (G.stage === "ending") END.update(dt, api);
      shoot(dt);
      updateShots(dt);
    },
  };
  // the next thing to steer for: the first unresolved item, or the ending
  function nextItem() {
    for (const it of G.items) {
      if (it.done) continue;
      if (it.members) {
        if (it.alive !== 0) return it;
      } else if (it.z > 0.98) return it;
    }
    return null;
  }
  function steerNext() {
    const it = nextItem();
    if (it) return KINDS[it.kind].steer(it);
    if (G.stage === "ending") return END.steer();
    return { betterU: 0, worseU: maxU() * 0.75 };
  }

  // ---------- results ----------
  function finish(kind, margin) {
    if (G.phase === "result" || G.phase === "end") return;
    G.phase = "result";
    G.result = kind;
    END.onResult(kind);
    const ln = END.line(kind);
    PA.emit("result", { result: kind, count: G.count, peak: G.peak, kills: G.kills, good: G.good, goodOwn: G.goodOwn, margin: margin });
    G.banner = { text: ln.text, sub: ln.sub, color: kind === "win" ? "#ffe14a" : "#ff8ac8", s: 0, big: true };
    if (kind === "win") {
      PA.audio.play("win", 1);
      PA.audio.duck(0.15, 2.6);
      for (let i = 0; i < 6; i++) PA.after(0.3 + i * 0.35, confetti, true);
      PA.tween(G, { cheer: 1 }, 0.3, { delay: 0.6, real: true });
    } else {
      PA.after(0.35, function () { PA.audio.play("fail", 1); }, true);
      PA.audio.duck(0.15, R.resultHold);
    }
    PA.tween(G.banner, { s: 1 }, 0.5, { ease: "outBack", real: true });
    PA.after(R.resultHold, endCard, true);
  }
  function confetti() {
    const w = PA.view.w;
    for (let k = 0; k < 3; k++)
      ufx.burst(w * (0.15 + Math.random() * 0.7), PA.view.h * 0.22, { n: 24, colors: CONFETTI, speed: 520, life: 1.6, size: 15, gravity: 900, lift: 300, drag: 1.4 });
  }
  function endCard() {
    if (G.phase === "end") return;
    G.phase = "end";
    G.banner = null;
    PA.audio.musicTo(0.28, 0.6);
    PA.emit("endcard", { result: G.result });
  }
  // idle timeout or round cap during the run: one honest line from the real state, then the end card
  function stopLine(why) {
    G.phase = "result";
    G.result = "close";
    const t = END.hud && END.hud();
    G.banner = { text: why === "cap" ? T.timeUp : T.timeOut,
      sub: t && t.boss ? t.label : G.count + " " + (G.count === 1 ? CFG.squad.name : CFG.squad.plural) + ", " + G.kills + " " + T.statKills,
      color: "#ffe14a", s: 0, big: true };
    PA.tween(G.banner, { s: 1 }, 0.35, { ease: "outBack", real: true });
    if (why === "cap") PA.audio.play("fail", 0.8);
    PA.emit("result", { result: "close", why: why, count: G.count, kills: G.kills, margin: -1 });
    PA.after(why === "idle" ? 1.5 : 2.5, endCard, true);
  }

  // what a part may use
  const api = {
    get G() { return G; },
    CFG: CFG, KINDS: KINDS, proj: proj, boost: boost, maxU: maxU, setCount: setCount, firePower: firePower,
    finish: finish, nextItem: nextItem, steerNext: steerNext, spawnEnemy: spawnEnemy, damage: damage, explode: explode,
    fx: fx, ufx: ufx, rand: function () { return rand(); },
  };

  // ---------- reset, start ----------
  function reset() {
    seed(CFG.seed);
    G = {
      t: 0, road: 0, phase: "wait", stage: "track", count: R.start, peak: R.start, coins: R.coins, kills: 0, good: 0, goodOwn: 0,
      picks: 0, u: 0, tu: 0, drag: null, units: [], items: [], enemies: [], shots: [], fireAcc: 0, extraT: {},
      weapon: CFG.squad.weapon, mod: { guns: 1, spread: 0, rate: 1, dmg: 1 }, extras: [], badges: [], banner: null,
      hookA: 1, hookS: 0, hookText: T.hook, result: null, bump: 0, cheer: 0, touchedPlay: false,
    };
    fx.parts.length = fx.texts.length = 0;
    ufx.parts.length = ufx.texts.length = 0;
    PA.setTimeScale(1);
    Pt.spawn.init(api);
    END = Pt.payoff(api);
    END.init(api);
    // the hook pops in (visible motion in the first second) and pulses while it waits
    PA.tween(G, { hookS: 1 }, 0.45, { ease: "outBack", delay: 0.1, real: true });
    PA.resetEndCard();
  }
  function startRun() {
    if (G.phase !== "wait") return;
    G.phase = "play";
    G.hookText = T.go;
    PA.killTweens(G, "hookA");
    G.hookA = 1;
    PA.tween(G, { hookA: 0 }, 0.5, { delay: 1.8, real: true });
    PA.emit("play");
  }

  // ---------- update ----------
  function update(dt, rdt) {
    layout();
    if (G.phase === "end") {
      fx.update(dt);
      ufx.update(rdt);
      return;
    }
    const idle = PA.idle();
    if (G.phase === "wait") {
      if (idle.timeout) endCard(); // untouched: straight to the end card, no result line
      dt = 0; // the gameplay clock is held until the first touch
    }
    if (G.phase === "play") {
      G.t += dt;
      if (PA.input.down && G.t > 0.3) G.touchedPlay = true;
      if (idle.timeout) stopLine("idle");
      else if (G.t > R.roundCap) stopLine("cap");
    }
    if (G.phase === "play") {
      Pt.move(dt, api);
      Pt.spawn.update(dt, api);
      const w = Pt.win(api);
      if (w) finish(w.result, w.margin);
    } else if (G.phase === "result" && G.result === "win") updateShots(dt);
    syncUnits(dt || rdt);
    G.bump = Math.max(0, G.bump - (dt || rdt) * 3);
    fx.update(dt || rdt);
    ufx.update(rdt);
  }

  // ---------- draw ----------
  // only what the recording shows: a barrel, crate, wall or pick-one row with no art leaves the track, and the run works
  // without it (PA.leaveOut); the gate panels, and the wall when the ending breaks one, are core (PA.coreArt)
  function fitLevel() {
    let gates = false;
    CFG.track = CFG.track.filter(function (it) {
      if (CFG.obstacles[it.kind] !== undefined && !PA.hasArt(CFG.obstacles[it.kind])) {
        PA.leaveOut("the " + it.kind, CFG.obstacles[it.kind]);
        return false;
      }
      if (it.kind === "choice" && !PA.hasArt(CFG.gates.card)) {
        PA.leaveOut("a pick-one row", CFG.gates.card);
        return false;
      }
      if (it.kind === "gate") gates = true;
      return true;
    });
    const core = gates ? [[CFG.gates.good, "the good gate panel"], [CFG.gates.bad, "the bad gate panel"]] : [];
    if (CFG.parts.payoff === "wallBreak") core.push([CFG.ending.image || CFG.obstacles.wall, "the wall the ending breaks"]);
    PA.coreArt(core);
  }
  function drawWall(c, x, y, w, h, frac, flash) {
    if (has(CFG.obstacles.wall)) {
      const im = PA.img[CFG.obstacles.wall];
      c.save();
      c.drawImage(im, x, y - h, w, h);
      if (flash > 0.02) {
        c.globalCompositeOperation = "lighter";
        c.globalAlpha *= Math.min(0.45, flash * 0.6);
        c.drawImage(im, x, y - h, w, h);
      }
      c.restore();
    }
    // cracks as it loses HP
    if (frac < 0.85) {
      c.strokeStyle = "rgba(20,10,5,0.75)";
      c.lineWidth = Math.max(2, h * 0.025);
      const n = Math.ceil((1 - frac) * 6);
      for (let k = 0; k < n; k++) {
        const cx = x + w * ((k * 0.37 + 0.15) % 1);
        c.beginPath();
        c.moveTo(cx, y - h);
        c.lineTo(cx + h * 0.12, y - h * 0.6);
        c.lineTo(cx - h * 0.08, y - h * 0.3);
        c.stroke();
      }
    }
    if (frac < 1) {
      D.rrect(c, x + w * 0.2, y - h - 26, w * 0.6, 16, 8);
      c.fillStyle = "rgba(15,30,70,0.85)";
      c.fill();
      D.rrect(c, x + w * 0.2 + 2, y - h - 24, Math.max(6, (w * 0.6 - 4) * Math.max(0, frac)), 12, 6);
      c.fillStyle = "#ff8a2e";
      c.fill();
    }
  }
  function drawRoad(c) {
    // the plate's static edge dashes are painted out; these scroll with the road
    const step = 0.62,
      len = 0.26,
      base = Math.floor(G.road / step) * step;
    c.fillStyle = CFG.colors.dash;
    for (let j = 0; j < 40; j++) {
      const za = 0.68 + base + j * step - G.road,
        zb = za + len;
      if (zb < 0.68 || za > 8) continue;
      for (const side of [-1, 1]) {
        const a = proj(side * 0.985, za),
          b = proj(side * 1.03, za),
          cc = proj(side * 1.03, zb),
          d = proj(side * 0.985, zb);
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.lineTo(cc.x, cc.y);
        c.lineTo(d.x, d.y);
        c.closePath();
        c.fill();
      }
    }
  }
  function drawGate(c, it) {
    const z = it.z;
    if (z < 0.8 || z > W.farZ) return;
    const alpha = farAlpha(z) * it.fade * Math.max(0, Math.min(1, (z - 0.92) / 0.15 + (it.done ? 0 : 1)));
    if (alpha <= 0.01) return;
    const n = it.options.length,
      L = gateLanes(it),
      p = proj(0, z),
      half = 0.96 * p.hw,
      first = G.phase === "wait" && it === nextItem(),
      best = first ? bestIdx(it.options) : -1;
    c.save();
    c.globalAlpha = alpha;
    it.options.forEach(function (o, i) {
      const isCard = it.kind === "choice",
        want = isCard ? CFG.gates.card : isGood(o) ? CFG.gates.good : CFG.gates.bad,
        im = PA.img[want];
      if (!im || !im.width) return;
      const w = ((half * 2) / n) * 0.98,
        h = ((w * im.height) / im.width) * (isCard ? 1.2 : 1),
        x = p.x + L[i].mid * half / 0.96;
      const chosen = it.done && it.side === i,
        pulse = best === i ? 0.5 + 0.5 * Math.sin(PA.realTime * 6) : o.pulse || 0,
        sc = (chosen ? 1 + it.flash * 0.12 : 1) * (1 + pulse * 0.08);
      c.save();
      c.translate(x, p.y);
      c.scale(sc, sc);
      c.drawImage(im, -w / 2, -h, w, h);
      if (pulse > 0.02 || (chosen && it.flash > 0)) {
        c.globalCompositeOperation = "lighter";
        c.globalAlpha = alpha * Math.max(chosen ? it.flash : 0, pulse * 0.6);
        c.drawImage(im, -w / 2, -h, w, h);
        c.globalCompositeOperation = "source-over";
        c.globalAlpha = alpha;
      }
      const lab = optLabel(o),
        icon = optIcon(o),
        fs = Math.max(34, Math.min(h * (o.give ? 0.24 : 0.5), (w * 1.7) / Math.max(2, lab.length))) * (1 + (o.pulse || 0) * 0.25);
      if (has(icon)) still(c, icon, 0, -h * 0.4, h * 0.42);
      D.text(c, lab, 0, has(icon) ? -h * 0.2 : -h * 0.52, { size: fs, color: "#fff", stroke: isGood(o) ? "#0d3a9e" : "#8a0f1c", sw: Math.max(4, fs * 0.14) });
      if (best === i) {
        // waiting: a bouncing arrow over the better panel
        const y = -h - 14 - Math.abs(Math.sin(PA.realTime * 4.5)) * 16;
        c.beginPath();
        c.moveTo(-26, y - 30);
        c.lineTo(26, y - 30);
        c.lineTo(0, y);
        c.closePath();
        c.fillStyle = "#ffe14a";
        c.fill();
        c.lineWidth = 5;
        c.lineJoin = "round";
        c.strokeStyle = INK;
        c.stroke();
      }
      c.restore();
    });
    c.restore();
  }
  function drawCrate(c, it, o) {
    const z = it.z;
    if (o.got || z < 0.8 || z > W.farZ || (it.done && z < 1)) return;
    const p = proj(o.u, z),
      h = 104 * p.s * boost(z),
      bob = Math.sin(PA.realTime * 4 + o.u * 5) * 8 * p.s;
    c.save();
    c.globalAlpha = farAlpha(z) * it.fade;
    shadow(c, p.x, p.y, h * 0.45);
    c.globalCompositeOperation = "lighter";
    const g = c.createRadialGradient(p.x, p.y - h * 0.6 - bob, 0, p.x, p.y - h * 0.6 - bob, h * 0.9);
    g.addColorStop(0, "rgba(255,230,120,0.55)");
    g.addColorStop(1, "rgba(255,230,120,0)");
    c.fillStyle = g;
    c.beginPath();
    c.arc(p.x, p.y - h * 0.6 - bob, h * 0.9, 0, 7);
    c.fill();
    c.globalCompositeOperation = "source-over";
    const icon = optIcon(o);
    still(c, CFG.obstacles.crate, p.x, p.y - 10 * p.s - bob, h, { flash: o.flash });
    if (has(icon)) still(c, icon, p.x, p.y - h * 0.35 - bob, h * 0.5);
    o.flash = Math.max(0, (o.flash || 0) - 0.08);
    // the label reads from far: at least 28 logical px, shown from z < 4.2
    if (z < 4.2) D.text(c, optLabel(o), p.x, p.y - h * 1.25 - bob, { size: Math.max(28, 40 * p.s), color: "#ffe14a" });
    if (o.hp > 0 && it.hp && o.hp < it.hp) {
      const bw = h * 0.9;
      D.rrect(c, p.x - bw / 2, p.y - h * 1.05 - bob, bw, 10, 5);
      c.fillStyle = "rgba(18,36,90,0.8)";
      c.fill();
      D.rrect(c, p.x - bw / 2 + 2, p.y - h * 1.05 - bob + 2, Math.max(4, (bw - 4) * (o.hp / it.hp)), 6, 3);
      c.fillStyle = "#ffe14a";
      c.fill();
    }
    c.restore();
  }
  function drawEnemy(c, e) {
    const z = e.z;
    if (z < 0.6 || z > W.farZ) return;
    const p = proj(e.u, z),
      H = (e.E.size || 96) * p.s * boost(z);
    c.save();
    c.globalAlpha = farAlpha(z) * (z < 0.9 ? Math.max(0, (z - 0.6) / 0.3) : 1);
    shadow(c, p.x, p.y, H * 0.3);
    e.body.draw(c, p.x, p.y, { size: H, alpha: c.globalAlpha });
    if (e.flash > 0.02) {
      c.save();
      c.globalCompositeOperation = "lighter";
      e.body.draw(c, p.x, p.y, { size: H, alpha: Math.min(0.45, e.flash * 0.6) * c.globalAlpha });
      c.restore();
    }
    if ((e.E.boss || e.max >= 10) && e.hp < e.max && z < 5) {
      const bw = 90 * p.s * 1.6,
        bx = p.x - bw / 2,
        by = p.y - H - 14 * p.s - 10;
      D.rrect(c, bx, by, bw, 10, 5);
      c.fillStyle = "rgba(18,36,90,0.8)";
      c.fill();
      D.rrect(c, bx + 2, by + 2, Math.max(4, ((bw - 4) * e.hp) / e.max), 6, 3);
      c.fillStyle = "#ff5a3a";
      c.fill();
    }
    c.restore();
  }
  function drawUnit(c, un, i) {
    const zz = 1 + un.dz,
      p = proj(G.u + un.u, zz),
      hh = unitH(G.units.length) * p.s * un.s;
    if (hh < 1) return;
    shadow(c, p.x, p.y, hh * 0.34);
    if (G.cheer > 0.5 && has(CFG.squad.cheer)) {
      still(c, CFG.squad.cheer, p.x, p.y - Math.abs(Math.sin(un.ph)) * 12 * p.s, hh * 1.08);
      return;
    }
    if (G.phase === "wait") {
      // before the first touch: a slow breathe-bob, desynced
      const b = Math.abs(Math.sin(un.ph)) * 12 * p.s;
      un.body.draw(c, p.x, p.y - b, { size: hh });
    } else un.body.draw(c, p.x, p.y + un.recoil * 3, { size: hh });
    const gun = (weapon(G.weapon).gun || CFG.squad.gun);
    if (has(gun)) still(c, gun, p.x + hh * 0.18, p.y - hh * 0.38 + un.recoil * 4, hh * 0.4);
  }
  // waiting: glowing dots flow up the road from the squad toward the better panel of the first item
  function drawGuide(c) {
    const it = nextItem();
    if (!it || it.z == null) return;
    const side = KINDS[it.kind].steer(it).betterU;
    for (let k = 0; k < 14; k++) {
      const f = (k / 14 + PA.realTime * 0.45) % 1,
        z = 1.3 + (it.z - 1.35) * f,
        u = G.u + (side - G.u) * Math.min(1, f * 1.6),
        q = proj(u, z),
        r = 16 * q.s + 3;
      c.save();
      c.globalAlpha = 0.85 * Math.sin(f * Math.PI);
      c.fillStyle = "#ffffff";
      c.strokeStyle = "#2f7dff";
      c.lineWidth = 3;
      c.beginPath();
      c.ellipse(q.x, q.y, r, r * 0.45, 0, 0, 7);
      c.fill();
      c.stroke();
      c.restore();
    }
  }
  function drawShots(c) {
    c.save();
    c.globalCompositeOperation = "lighter";
    c.lineCap = "round";
    for (const b of G.shots) {
      if (b.homing) continue;
      const w = b.w;
      if (w.image && has(w.image)) continue;
      const a = proj(b.u, b.z),
        t = proj(b.u - b.vx * 0.02, Math.max(0.7, b.z - (w.len || 0.2))),
        lift = 52;
      c.strokeStyle = w.glow || "rgba(255,170,40,0.45)";
      c.lineWidth = Math.max(5, (w.width || 11) * 2.2 * a.s);
      c.beginPath();
      c.moveTo(t.x, t.y - lift * t.s);
      c.lineTo(a.x, a.y - lift * a.s);
      c.stroke();
      c.strokeStyle = w.color || "#ffe14a";
      c.lineWidth = Math.max(2.5, (w.width || 11) * a.s);
      c.beginPath();
      c.moveTo(t.x, t.y - lift * t.s);
      c.lineTo(a.x, a.y - lift * a.s);
      c.stroke();
    }
    c.restore();
    for (const b of G.shots) {
      const w = b.w;
      if (!b.homing && !(w.image && has(w.image))) continue;
      let u = b.u,
        z = b.z,
        arc = 0,
        rot = 0;
      if (b.homing) {
        const e = Math.min(1, b.t / b.dur);
        u = b.u0 + ((b.tu == null ? b.u0 : b.tu) - b.u0) * e;
        z = b.z0 + ((b.tz == null ? 3 : b.tz) - b.z0) * e;
        rot = ((b.tu == null ? 0 : b.tu) - b.u0) * 0.6 * (1 - e);
        arc = Math.sin(e * Math.PI) * 160;
      }
      const p = proj(u, z),
        h = Math.max(26, 70 * p.s),
        y = p.y - 50 * p.s - arc * Math.max(0.35, p.s);
      if (w.image && has(w.image)) still(c, w.image, p.x, y, h, { center: true, rot: rot });
      else {
        c.save();
        c.translate(p.x, y);
        c.rotate(rot);
        c.fillStyle = "#ffffff";
        c.strokeStyle = INK;
        c.lineWidth = 3;
        D.rrect(c, -h * 0.16, -h / 2, h * 0.32, h * 0.8, h * 0.16);
        c.fill();
        c.stroke();
        c.fillStyle = "#ff8a2e";
        c.beginPath();
        c.moveTo(-h * 0.14, h * 0.3);
        c.lineTo(0, h * 0.62);
        c.lineTo(h * 0.14, h * 0.3);
        c.closePath();
        c.fill();
        c.restore();
      }
      if (b.homing && Math.random() < 0.6) fx.burst(p.x, y + h * 0.4, { n: 1, colors: ["#ffffff", "#ffe9c0"], speed: 40, life: 0.35, size: 10, shape: "circle", drag: 3 });
    }
  }
  function drawWorld(c) {
    const sh = PA.shakeOffset();
    c.save();
    c.translate(sh.x, sh.y);
    c.drawImage(PA.img[W.plate], P.ox, P.oy, 720 * P.k, 1280 * P.k);
    drawRoad(c);
    if (G.phase === "wait") drawGuide(c);
    const list = [];
    for (const it of G.items) KINDS[it.kind].draw(list, it);
    for (const e of G.enemies) if (e.alive && e.z < W.farZ) list.push({ z: e.z, f: function (c2) { drawEnemy(c2, e); } });
    END.draw(list);
    G.units.forEach(function (un, i) {
      list.push({ z: 1 + un.dz, f: function (c2) { drawUnit(c2, un, i); } });
    });
    list.sort(function (a, b) { return b.z - a.z; });
    for (const e of list) e.f(c);
    drawShots(c);
    fx.draw(c);
    c.restore();
    drawBubbles(c);
  }
  function bubble(c, x, y, str, red, sc) {
    const fs = 40 * sc;
    c.font = D.font(fs);
    const tw = c.measureText(str).width,
      w = Math.max(fs * 1.7, tw + fs * 0.9),
      h = fs * 1.35;
    c.save();
    c.fillStyle = red ? "#e3313c" : "#ffffff";
    c.strokeStyle = red ? "#ffffff" : "#6d86c6";
    c.lineWidth = 4 * sc;
    D.rrect(c, x - w / 2, y - h, w, h, h * 0.45);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(x - 10 * sc, y - 2);
    c.lineTo(x, y + 13 * sc);
    c.lineTo(x + 10 * sc, y - 2);
    c.closePath();
    c.fill();
    D.text(c, str, x, y - h * 0.48, { size: fs, color: red ? "#ffffff" : INK, stroke: red ? "#7a0f18" : false });
    c.restore();
  }
  function drawBubbles(c) {
    if (G.phase === "end") return;
    if (G.count > 0) {
      const top = G.units.reduce(function (m, un) { return Math.max(m, un.dz); }, 0),
        p = proj(G.u, 1 + top + 0.02);
      bubble(c, p.x, p.y - unitH(G.units.length) * p.s - 16, String(G.count), false, 1 + G.bump * 0.3);
    }
    for (const it of G.items) {
      if (!it.members || it.banner || it.done) continue;
      const g = groupU(it);
      if (!g || g.z > W.farZ - 0.3 || g.z < 1.3) continue;
      let zmax = 0,
        n = 0;
      for (const e of it.members)
        if (e.alive) {
          zmax = Math.max(zmax, e.z);
          n++;
        }
      const p = proj(g.u, Math.min(zmax, W.farZ) + 0.1);
      bubble(c, p.x, p.y - 100 * p.s * boost(g.z) - 6, String(n), true, 0.5 + 0.5 / Math.max(1, g.z * 0.6));
    }
  }
  function drawHud(c) {
    const w = PA.view.w,
      NAVY = CFG.colors.panel;
    D.rrect(c, 16, 26, 172, 58, 29);
    c.fillStyle = NAVY;
    c.fill();
    c.strokeStyle = "#4f8dff";
    c.lineWidth = 4;
    c.stroke();
    D.text(c, T.level, 102, 56, { size: 32, stroke: false });
    // progress to the ending, or the ending's own bar (a boss's HP) once it is here
    const bx = 214,
      bw = w - 214 - 230,
      by = 40,
      bh = 30,
      eh = G.stage === "ending" && END.hud ? END.hud() : null;
    D.rrect(c, bx, by, bw, bh, 15);
    c.fillStyle = NAVY;
    c.fill();
    const prog = eh ? eh.prog : Math.min(1, G.t / CFG.ending.at),
      col = eh && eh.boss ? ["#ff8a5a", "#e0302c"] : ["#8dff5a", "#36c42a"];
    if (prog > 0.01) {
      D.rrect(c, bx + 4, by + 5, Math.max(14, (bw - 8) * prog), bh - 10, 10);
      const g = c.createLinearGradient(0, by, 0, by + bh);
      g.addColorStop(0, col[0]);
      g.addColorStop(1, col[1]);
      c.fillStyle = g;
      c.fill();
    }
    if (has(CFG.hud.flag)) still(c, CFG.hud.flag, bx + bw + 4, by + bh + 8, 52);
    if (eh) D.text(c, eh.label, bx + bw / 2, by + bh + 26, { size: 26, color: "#ffe0d0" });
    const cx = w - 196;
    D.rrect(c, cx, 26, 180, 58, 29);
    c.fillStyle = NAVY;
    c.fill();
    c.strokeStyle = "#4f8dff";
    c.lineWidth = 4;
    c.stroke();
    if (has(CFG.hud.coin)) still(c, CFG.hud.coin, cx + 32, 82, 54);
    D.text(c, G.coins.toLocaleString("en-US"), cx + 168, 56, { size: 32, align: "right", stroke: false });
    // upgrades taken, under the LEVEL pill
    let wy = 100;
    G.badges.slice(-4).forEach(function (b) {
      c.font = D.font(22);
      const tw = c.measureText(b).width + 24;
      D.rrect(c, 16, wy, tw, 34, 17);
      c.fillStyle = "rgba(27,47,110,0.85)";
      c.fill();
      D.text(c, b, 16 + tw / 2, wy + 17, { size: 22, color: "#ffe14a", stroke: false });
      wy += 40;
    });
    if (G.phase !== "end") D.ctaPill(c, w - 190, 100, 174, 54);
  }
  function drawHint(c) {
    const v = PA.view,
      inp = PA.input;
    if (G.phase !== "play" && G.phase !== "wait") return;
    if (!(G.phase === "wait" ? !inp.down : PA.idle().hint)) return;
    const bw = Math.min(484, v.w - 60),
      bar = CFG.hud.drag && PA.img[CFG.hud.drag];
    const bh = bar && bar.width ? (bw * bar.height) / bar.width : 80,
      by = Math.min(v.h - bh - 40, 1134 * P.k + P.oy);
    if (bar && bar.width) c.drawImage(bar, v.w / 2 - bw / 2, by, bw, bh);
    else {
      D.rrect(c, v.w / 2 - bw / 2, by, bw, bh, bh / 2);
      c.fillStyle = "rgba(19,36,77,0.78)";
      c.fill();
      c.strokeStyle = "rgba(255,255,255,0.7)";
      c.lineWidth = 4;
      c.stroke();
      D.text(c, T.drag, v.w / 2, by + bh / 2, { size: 36 });
    }
    // the hand loops the real move: a drag toward the better lane, hold, back. It only points.
    const h = Pt.input.hint(api);
    if (!h) return;
    const ph = (PA.realTime / 2.6) % 1,
      e = ph < 0.4 ? PA.ease.inOutQuad(ph / 0.4) : ph < 0.65 ? 1 : 1 - PA.ease.inOutQuad((ph - 0.65) / 0.35),
      hx = v.w / 2 + h.side * 200 * h.amount * e;
    D.hand(c, hx + 6, by + bh * 0.86, G.phase === "wait" ? 1.4 : 1.15, true);
  }
  function drawHook(c) {
    if (G.hookA <= 0.01) return;
    const v = PA.view;
    c.globalAlpha = G.hookA;
    const by = Math.min(v.h - 200, 1040 * P.k + P.oy) + Math.sin(PA.realTime * 4) * 3,
      bw = Math.min(620, v.w - 60),
      k = G.hookS * (G.phase === "wait" ? 1 + 0.05 * Math.sin(PA.realTime * 4.2) : 1);
    c.save();
    c.translate(v.w / 2, by);
    c.scale(k, k);
    c.translate(-v.w / 2, -by);
    D.rrect(c, v.w / 2 - bw / 2, by - 40, bw, 80, 30);
    const g = c.createLinearGradient(0, by - 40, 0, by + 40);
    g.addColorStop(0, CFG.colors.hook[0]);
    g.addColorStop(1, CFG.colors.hook[1]);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 5;
    c.stroke();
    D.text(c, G.hookText, v.w / 2, by + 2, { size: G.phase === "wait" ? 42 : 46 });
    c.restore();
    c.globalAlpha = 1;
  }
  function drawBanner(c) {
    const v = PA.view,
      b = G.banner;
    if (!b) return;
    c.save();
    c.translate(v.w / 2, b.big ? 300 : 640);
    c.scale(b.s, b.s);
    c.font = D.font(b.big ? 70 : 54);
    const tw = c.measureText(b.text).width,
      pw = Math.min(v.w - 24, Math.max(b.sub ? 560 : 0, tw + 70)),
      ph = b.big ? (b.sub ? 190 : 120) : 88,
      top = b.big ? -68 : -46;
    D.rrect(c, -pw / 2, top, pw, ph, 32);
    const g = c.createLinearGradient(0, top, 0, top + ph);
    g.addColorStop(0, "rgba(27,47,110,0.94)");
    g.addColorStop(1, "rgba(12,24,70,0.94)");
    c.fillStyle = g;
    c.fill();
    c.lineWidth = 5;
    c.strokeStyle = "#6fb6ff";
    c.stroke();
    D.text(c, b.text, 0, 0, { size: Math.min(b.big ? 70 : 54, ((v.w - 60) / Math.max(1, tw)) * (b.big ? 70 : 54)), color: b.color, sw: 11 });
    if (b.sub) D.text(c, b.sub, 0, 80, { size: 38, color: "#ffffff", sw: 8 });
    c.restore();
  }
  function draw(c) {
    layout();
    drawWorld(c);
    if (G.phase === "end") {
      const win = G.result === "win",
        ln = G.result && G.result !== "close" ? END.line(G.result) : null;
      PA.drawEndCard(c, {
        logo: CFG.endcard.logo,
        hero: CFG.endcard.hero,
        title: !G.result ? T.promise : win ? ln.text : T.close, // untouched viewers get the promise, not a result
        titleColor: G.result && !win ? "#ff8ac8" : "#ffe14a",
        stats: !G.result ? [] : [{ label: T.statSquad, value: String(G.peak) }, { label: T.statKills, value: String(G.kills) }, END.stat(G.result)],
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
    ufx.draw(c); // under the banners: confetti must not cover the result
    drawBanner(c);
  }

  // ---------- boot: pick the parts, merge the project's own ----------
  function pickParts() {
    const extra = window.PRESET_PARTS || {};
    Object.keys(extra).forEach(function (k) {
      if (PARTS[k]) Object.assign(PARTS[k], extra[k]);
    });
    ["input", "move", "spawn", "payoff", "win"].forEach(function (k) {
      const name = CFG.parts[k];
      if (!PARTS[k][name]) throw new Error("no " + k + " part named " + name);
      Pt[k] = PARTS[k][name];
    });
  }
  window.GAME_CFG.images = Object.assign({}, window.GAME_CFG.images, CFG.images);
  window.GAME_CFG.sounds = Object.assign({}, window.GAME_CFG.sounds, CFG.sounds);
  const game = {
    init: function () {
      pickParts();
      fitLevel();
      layout();
      reset();
    },
    resize: layout,
    update: update,
    draw: draw,
    onDown: function (x, y) {
      if (G.phase !== "wait" && G.phase !== "play") return;
      startRun();
      Pt.input.down(x, y, api);
    },
    onMove: function (x, y) {
      if (G.phase === "play") Pt.input.move(x, y, api);
    },
    onUp: function () {
      Pt.input.up(api);
    },
    // QA snapshot: read by qa_bot.py and scripts/tune.py
    qa: function () {
      const v = PA.view,
        nx = nextItem(),
        st = steerNext(),
        tg = END.target && END.target();
      return {
        phase: G.phase, t: G.t, scale: v.s, count: G.count, peak: G.peak, kills: G.kills, good: G.good, goodOwn: G.goodOwn,
        result: G.result, progress: Math.round(G.road * 100) / 100, power: Math.round(firePower() * 10) / 10,
        u: G.u, u0: G.drag ? G.drag.u0 : null, pxPerU: R.pxPerU, maxU: maxU(),
        next: st && { kind: nx ? nx.kind : G.stage === "ending" ? "ending" : "none", i: nx ? nx.i : -1, betterU: st.betterU, worseU: st.worseU },
        stage: G.stage, ending: CFG.parts.payoff, boss: tg ? { hp: tg.hp, max: tg.max, z: tg.z } : null,
        cta: PA.toClient(v.w / 2, v.h * 0.76 + 58),
        pill: PA.toClient(v.w - 190 + 87, 127),
      };
    },
  };
  window.__game = game;
  PA.boot(window.GAME_CFG, game);
})();
