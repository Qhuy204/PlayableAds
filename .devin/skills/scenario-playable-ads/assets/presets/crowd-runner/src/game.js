/* Crowd runner preset: drag left and right, the crowd runs forward through gates and past obstacles to an ending.
 * A level is data: config.json (window.PRESET_CONFIG, merged over DEFAULTS below: objects merge, arrays replace).
 * Never autoplay: before the first touch the crowd waits at the start line, the better side of the first gate glows
 * and the hand loops the swipe. Nothing ever steers for the player. Three endings: the level's ending (goal),
 * rules.roundCap seconds after the first touch, 10 s without input (straight to the end card when untouched).
 *
 * Pseudo-3D on a static plate: every object has a runway distance s, depth z = 1 + s - S (S = distance run), and
 * is projected with y = horizon + kz / z; the runway half-width is halfW / z (measure them on the plate).
 *
 * Replaceable parts (config.parts names one of each; a project adds its own in src/parts.js as
 * window.PRESET_PARTS = {input: {tapLanes: {...}}}):
 *   input   drag          {down(x, y, api), move(x, y, api), up(api), hint(api) -> {from, to} | null}
 *   move    runForward    (dt, api): forward distance S and the crowd's lane u
 *   spawn   track         {init(api), update(dt, api)}: segments, gates and obstacles reaching the crowd line
 *   payoff  castleClash | boss | stairs | ramp   the ending: {init, update(dt), draw(list, c), done() -> result}
 *   win     ending        (api) -> null | {result, why}
 * Item kinds (gate, choice, walkers, barrel, saw, wall, gap, crowd) are a table too: KINDS below, extendable from
 * parts.js as window.PRESET_PARTS.kinds.
 * Sprites: units and enemies are stills, or at most a 2-frame run (two stills, or a prep_assets sheet named in
 * sprite.sheet), all drawn through PA.actor. Gates, obstacles and icons are stills; motion is tweens and rotate.
 * Runs on runtime/runtime.js (window.PA).
 */
(function () {
  "use strict";
  const D = PA.draw;

  // ---------- config: every tunable, overridden by config.json ----------
  const DEFAULTS = {
    seed: 3,
    // plate projection (720x1280 plate units), measured on the plate's runway edges
    world: { plate: "bg", horizon: 144, kz: 816, halfW: 424, walk: 0.84, skew: 0.09, skewY: 287.5, farZ: 8.6 },
    rules: {
      speed: 2.4, // runway units per second (a segment may scale it)
      pxPerU: 220, // drag: logical px per lane unit (relative drag, never jump-to-finger)
      start: 5, // units at the start line
      floor: 1, // the count never drops below this before the ending
      maxDrawn: 70, // draw at most this many; the bubble shows the true count
      maxEnemies: 84,
      roundCap: 40, // seconds of play after the first touch
      ownWindow: 3, // a pick counts as the player's own when the finger is down or input came within this many s
      resultHold: 4.6, // seconds the result shows before the end card
      coins: 1250, // the HUD's coin pill; a win adds rules.winCoins
      winCoins: 250,
    },
    // difficulty multipliers (scripts/tune.py writes good and careless)
    difficulty: {
      good: 0.7, // enemy strength = player's strength x good, for a player with >= goodPicks own good picks
      careless: 1.0, // ... x careless otherwise (and always at least one more than the player)
      goodPicks: 3,
      minEnemies: 10,
    },
    parts: { input: "drag", move: "runForward", spawn: "track", payoff: "castleClash", win: "ending" },
    // units: the player's crowd. sprite: {image | images: [run1, run2] | sheet, faces: "u", motion: {...}}
    units: { sprite: { images: ["run1", "run2"], faces: "u", motion: { step: 30, bob: 5 } }, cheer: "cheer", size: [106, 62],
      skins: {}, heroes: {} },
    // enemy: the look of walkers, enemy crowds and the castle army
    enemy: { sprite: { image: "enemy", faces: "d", motion: { step: 20, bob: 4 } }, size: 66, name: "ENEMY", plural: "ENEMIES" },
    weapons: {}, // id -> {icon, power, label}: an icon gate {give: {weapon: id}} multiplies the crowd's strength
    // segments: [{dur, speed (x rules.speed), width (lane width, 1 = full), items: [{at (s into the segment), kind, ...}]}]
    //   gate / choice: {options: [{op: "+" | "-" | "x" | "/", v} | {icon, label, give: {weapon | hero, n | skin}}]}, left to right
    //   walkers: {u: [lo, hi], n}   barrel: {u, cost, roll}   saw: {u, amp, period, cost}   wall: {u: [lo, hi], cost}
    //   gap: {u: [lo, hi]}   crowd: {n} (full width, a small clash)
    segments: [],
    gates: { good: "gateGood", bad: "gateBad", icon: "gateIcon", card: "card" },
    obstacles: { barrel: "barrel", saw: "saw", wall: "wall", gap: "gap" }, // art slots; the level only uses what the recording shows
    // ending: castleClash {army: n shown as "?"} | boss {image, size, hpPerUnit} |
    //   stairs {steps: [multipliers], winStep} | ramp {zones: [multipliers], winZone}
    ending: { approach: 0.45 },
    text: {
      hook: "PICK THE RIGHT GATE!",
      swipe: "SWIPE TO MOVE",
      level: "LEVEL 1",
      win: "LEVEL COMPLETE!",
      close: "SO CLOSE!",
      timeUp: "TIME'S UP!",
      waiting: "THE ENEMY IS WAITING",
      armyOf: "ARMY OF",
      charge: "CHARGE!",
      bestPick: "BEST PICK!",
      dodged: "DODGED!",
      promise: "BUILD THE BIGGEST ARMY!",
      statArmy: "BIGGEST ARMY",
      statPicks: "BEST PICKS",
      statBeaten: "BEATEN",
    },
    hud: { coin: "coin", flag: "flag", swipe: null },
    colors: { hook: ["#5fd0ff", "#1e7bff"], panel: "#1d3a7a", chevron: "rgba(255,255,255,0.32)" },
    endcard: { logo: "logo", hero: "cheer" },
    sounds: {}, // the engine plays good, bad, pop, clash, win, fail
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
    W = CFG.world;
  const INK = "#0f2a5c";
  const CONFETTI = ["#ff4f6d", "#ffd23a", "#3fd1ff", "#7cff6b", "#ffffff", "#ff9a2e", "#b06bff"];
  let rand = Math.random;
  function seed(s) {
    rand = function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- track timing: segments set arrival times and speeds ----------
  const SEG = [];
  (function () {
    let t = 0;
    CFG.segments.forEach(function (sg, i) {
      SEG.push({ i: i, t0: t, t1: t + sg.dur, k: sg.speed || 1, width: sg.width == null ? 1 : sg.width, def: sg });
      t += sg.dur;
    });
  })();
  const T_END = SEG.length ? SEG[SEG.length - 1].t1 : 20;
  const T_CONTACT = T_END + (CFG.ending.approach || 0);
  function sAt(t) {
    let s = 0;
    for (const g of SEG) {
      if (t <= g.t0) break;
      s += (Math.min(t, g.t1) - g.t0) * R.speed * g.k;
    }
    if (t > T_END) s += (t - T_END) * R.speed * (SEG.length ? SEG[SEG.length - 1].k : 1);
    return s;
  }
  function segAt(t) {
    for (const g of SEG) if (t < g.t1) return g;
    return SEG[SEG.length - 1] || { width: 1 };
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
    const yp = W.horizon + W.kz / z,
      cx = 360 - (yp - W.skewY) * W.skew,
      hw = W.halfW / z;
    return { x: P.ox + P.k * (cx + u * W.walk * hw), y: P.oy + P.k * yp, s: P.k / z, hw: P.k * hw, cx: P.ox + P.k * cx };
  }
  function zOf(s) {
    return 1 + s - G.S;
  }

  // ---------- bodies: a still, two stills, or a sheet, all through PA.actor ----------
  window.PA_SHEETS = window.PA_SHEETS || {};
  function stillSheet(names, faces, fps) {
    const key = "__" + names.join("+") + ":" + faces;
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
      if (im.width) c.drawImage(im, i * w + (w - im.width) / 2, h - im.height);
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
    c.restore();
  }
  function has(name) {
    const im = name && PA.img[name];
    return !!(im && im.width);
  }
  // only what the recording shows: an obstacle, an icon gate or a pick-one row with no art leaves the track, and the run
  // works without it (PA.leaveOut); the math gate panels are core (PA.coreArt): without them this is not the game
  function fitLevel() {
    const iconOf = function (o) {
      return o.icon || (o.give.weapon && (CFG.weapons[o.give.weapon] || {}).icon) || (o.give.hero && (CFG.units.heroes[o.give.hero] || {}).icon);
    };
    let math = false;
    CFG.segments.forEach(function (sg) {
      sg.items = (sg.items || []).filter(function (it) {
        if (CFG.obstacles[it.kind] !== undefined && !PA.hasArt(CFG.obstacles[it.kind])) {
          PA.leaveOut("the " + it.kind + " obstacle", CFG.obstacles[it.kind]);
          return false;
        }
        if (it.kind !== "gate" && it.kind !== "choice") return true;
        const opts = it.options || [];
        if (it.kind === "choice" && !PA.hasArt(CFG.gates.card)) {
          PA.leaveOut("a pick-one row", CFG.gates.card);
          return false;
        }
        for (const o of opts)
          if (o.give && (!PA.hasArt(iconOf(o)) || (it.kind === "gate" && !PA.hasArt(CFG.gates.icon)))) {
            PA.leaveOut("the " + optLabel(o) + " gate", PA.hasArt(iconOf(o)) ? CFG.gates.icon : iconOf(o) || "icon");
            return false;
          }
        if (it.kind === "gate" && opts.some(function (o) { return !o.give; })) math = true;
        return true;
      });
    });
    PA.coreArt(math ? [[CFG.gates.good, "the good gate panel"], [CFG.gates.bad, "the bad gate panel"]] : []);
  }
  function shadow(c, x, y, r) {
    c.fillStyle = "rgba(40,80,140,0.22)";
    c.beginPath();
    c.ellipse(x, y, r, r * 0.32, 0, 0, 7);
    c.fill();
  }

  let G;
  const fx = PA.makeFx(),
    ufx = PA.makeFx();
  const PARTS = { input: {}, move: {}, spawn: {}, payoff: {}, win: {}, kinds: {} };
  const KINDS = PARTS.kinds;
  let Pt = {}; // the chosen parts
  let END = null; // the ending (payoff part)

  // ---------- crowd ----------
  function strength() {
    return G.count * G.power;
  }
  function radius(n) {
    return Math.min(0.075, 0.7 / Math.sqrt(Math.max(1, n))) * Math.sqrt(Math.max(1, n));
  }
  function slot(i, n) {
    const r0 = Math.min(0.075, 0.7 / Math.sqrt(Math.max(1, n))),
      r = r0 * Math.sqrt(i + 0.5),
      a = i * 2.39996;
    return { u: Math.cos(a) * r, dz: Math.sin(a) * r * 0.42 };
  }
  function unitSize(n) {
    return Math.max(R.size ? R.size[1] : CFG.units.size[1], CFG.units.size[0] - n * 0.4);
  }
  function maxU() {
    return Math.max(0.22, segAt(G.t).width - radius(Math.min(G.count, R.maxDrawn)) * 0.85);
  }
  function crowdZ() {
    return G.crowdZ || 1;
  }
  function unitSprite() {
    return G.skin && CFG.units.skins[G.skin] ? CFG.units.skins[G.skin] : CFG.units.sprite;
  }
  // each unit keeps its slot; a removed unit's slot goes to the outermost one, so the blob shrinks from the rim
  function syncUnits(dt) {
    const want = Math.min(G.count, R.maxDrawn),
      U = G.units;
    let add = 0;
    while (U.length < want && add < 3) {
      const sl = slot(U.length, want),
        un = { k: U.length, u: sl.u * 0.3, dz: sl.dz * 0.3, s: 0, body: makeBody(unitSprite(), rand() * 2) };
      U.push(un);
      PA.tween(un, { s: 1 }, 0.3, { ease: "outBack" });
      add++;
    }
    while (U.length > want) {
      let fi = 0;
      for (let i = 1; i < U.length; i++) if (U[i].dz > U[fi].dz) fi = i; // the front-most goes first
      const un = U[fi],
        p = proj(G.u + un.u, crowdZ() + un.dz);
      puff(p.x, p.y - 40 * p.s, 0.7);
      let li = 0;
      for (let i = 1; i < U.length; i++) if (U[i].k > U[li].k) li = i;
      U[li].k = un.k;
      U.splice(fi, 1);
    }
    const vx = (G.u - (G.lastU == null ? G.u : G.lastU)) / Math.max(1e-3, dt);
    for (let i = 0; i < U.length; i++) {
      const un = U[i],
        sl = slot(un.k, U.length),
        f = Math.min(1, dt * 7);
      un.u += (sl.u - un.u) * f;
      un.dz += (sl.dz - un.dz) * f;
      un.body.update(dt, vx * 120, G.phase === "play" || G.phase === "clash" ? -200 : 0);
    }
    for (const h of G.heroes) h.body.update(dt, vx * 120, G.phase === "play" ? -200 : 0);
    G.lastU = G.u;
  }
  function reskin() {
    for (const un of G.units) un.body = makeBody(unitSprite(), rand() * 2);
  }
  function puff(x, y, sc) {
    fx.burst(x, y, { n: 6, colors: ["#ffffff", "#f2f8ff", "#dbeaff"], speed: 160 * sc, life: 0.45, size: 26 * sc, shape: "circle", drag: 4 });
    fx.burst(x, y, { n: 3, colors: ["#ffe14d", "#ffffff"], speed: 260 * sc, life: 0.4, size: 16 * sc, shape: "spark" });
  }
  function setCount(n, why) {
    const before = G.count;
    G.count = Math.max(R.floor, Math.round(n));
    G.peak = Math.max(G.peak, G.count);
    // heroes leave when the count no longer covers what they are worth
    while (G.heroes.length && G.heroes.reduce(function (s, h) { return s + h.worth; }, 0) > G.count) G.heroes.pop();
    const d = G.count - before;
    if (d !== 0 || why) {
      G.bump = 1;
      const p = proj(G.u, 1.15);
      ufx.text(p.x, p.y - 210 * p.s, (d >= 0 ? "+" : "") + d, { size: 64, color: d >= 0 ? "#7dff5a" : "#ff5a6e", life: 0.9, rise: 90 });
    }
    return d;
  }
  function own() {
    return PA.input.down || PA.input.idle < R.ownWindow;
  }
  // the crowd's lane span, as an overlap fraction of [lo, hi]
  function overlap(lo, hi) {
    const r = Math.max(0.08, radius(Math.min(G.count, R.maxDrawn)) * 0.85),
      a = G.u - r,
      b = G.u + r;
    return Math.max(0, Math.min(b, hi) - Math.max(a, lo)) / (b - a);
  }
  // the lane that clears a blocked [lo, hi] with the whole crowd, on the side with more room
  function safeU(lo, hi) {
    const m = maxU(),
      r = Math.max(0.08, radius(Math.min(G.count, R.maxDrawn)) * 0.85) + 0.04;
    const lw = Math.min(m, lo) + m,
      rw = m - Math.max(-m, hi);
    return lw >= rw ? Math.max(-m, Math.min(m, lo - r)) : Math.min(m, Math.max(-m, hi + r));
  }

  // ---------- item kinds: each says what it does when it reaches the crowd line, and where to steer ----------
  function lanes(n) {
    const out = [];
    for (let i = 0; i < n; i++) out.push({ lo: -1 + (2 * i) / n, hi: -1 + (2 * (i + 1)) / n, mid: -1 + (2 * i + 1) / n });
    return out;
  }
  function apply(o, n) {
    if (o.op === "+") return n + o.v;
    if (o.op === "-") return n - o.v;
    if (o.op === "x") return n * o.v;
    if (o.op === "/") return Math.ceil(n / o.v);
    return n;
  }
  function isGood(o) {
    return o.give ? true : o.op === "+" || o.op === "x";
  }
  function optLabel(o) {
    if (o.label) return o.label;
    if (o.give) return "+" + (o.give.weapon || o.give.hero || o.give.skin || "?").toUpperCase();
    return (o.op === "/" ? "÷" : o.op) + o.v;
  }
  // what the crowd's strength would be after taking this option
  function value(o) {
    if (!o.give) return Math.max(R.floor, apply(o, G.count)) * G.power;
    const g = o.give;
    if (g.weapon) return G.count * Math.max(G.power, (CFG.weapons[g.weapon] || {}).power || 1);
    if (g.hero) return (G.count + (g.n || 1) * ((CFG.units.heroes[g.hero] || {}).worth || 5)) * G.power;
    if (g.skin) return G.count * G.power * ((CFG.units.skins[g.skin] || {}).power || 1) + 0.01;
    return strength();
  }
  function bestIdx(it) {
    let b = 0;
    it.options.forEach(function (o, i) {
      if (value(o) > value(it.options[b])) b = i;
    });
    return b;
  }
  function worstIdx(it) {
    let b = 0;
    it.options.forEach(function (o, i) {
      if (value(o) < value(it.options[b])) b = i;
    });
    return b;
  }
  function takeOption(o) {
    const before = G.count;
    if (!o.give) setCount(apply(o, G.count));
    else if (o.give.weapon) {
      G.power = Math.max(G.power, (CFG.weapons[o.give.weapon] || {}).power || 1);
      G.weapon = o.give.weapon;
      ufx.text(proj(G.u, 1.15).x, proj(G.u, 1.15).y - 280, "POWER x" + G.power, { size: 48, color: "#ffd23a", life: 1.0 });
    } else if (o.give.hero) {
      const H = CFG.units.heroes[o.give.hero] || { worth: 5 };
      for (let k = 0; k < (o.give.n || 1); k++)
        G.heroes.push({ type: o.give.hero, worth: H.worth || 5, body: makeBody(H.sprite || CFG.units.sprite, k), size: H.size || 1.8 });
      setCount(G.count + (o.give.n || 1) * (H.worth || 5));
    } else if (o.give.skin) {
      G.skin = o.give.skin;
      reskin();
    }
    return G.count - before;
  }
  const gateKind = {
    kind: "gate",
    steer: function (it) {
      const L = lanes(it.options.length);
      return { betterU: L[bestIdx(it)].mid, worseU: L[worstIdx(it)].mid };
    },
    pass: function (it) {
      const L = lanes(it.options.length);
      let side = 0;
      L.forEach(function (l, i) {
        if (G.u >= l.lo && G.u < l.hi) side = i;
      });
      if (G.u >= 1) side = L.length - 1;
      const o = it.options[side],
        best = bestIdx(it),
        good = side === best || value(o) >= value(it.options[best]);
      it.side = side;
      it.flash = 1;
      takeOption(o);
      if (good) {
        G.good++;
        if (own()) G.goodOwn++;
      }
      G.picks++;
      const p = proj(G.u, 1.15);
      if (good && it.options.every(isGood)) ufx.text(p.x, p.y - 290 * p.s, T.bestPick, { size: 44, color: "#ffd23a", life: 1.0 });
      fx.burst(p.x, p.y - 60, { n: 26, colors: isGood(o) ? ["#ffffff", "#7fdcff", "#3fb6ff"] : ["#ffffff", "#ff8a96", "#ff4f6d"], speed: 520, life: 0.6, size: 13, shape: "spark", additive: true });
      PA.audio.play(isGood(o) ? "good" : "bad", 0.9);
      if (!isGood(o)) PA.shake(6, 0.25);
      PA.emit("gate", { i: it.i, label: optLabel(o), good: good, count: G.count });
    },
    draw: function (list, it, z) {
      list.push({ z: z + 0.001, f: function (c) { drawGate(c, it, z); } });
    },
  };
  KINDS.gate = gateKind;
  KINDS.choice = Object.assign({}, gateKind, { kind: "choice" });
  // obstacles: one blocked lane span; hitting it costs units (or all on the span for a gap)
  function obstacle(span, hit) {
    return {
      steer: function (it) {
        const s = span(it);
        return { betterU: safeU(s[0], s[1]), worseU: (Math.max(-maxU(), s[0]) + Math.min(maxU(), s[1])) / 2 };
      },
      pass: function (it) {
        const s = span(it),
          ov = overlap(s[0], s[1]);
        const p = proj(G.u, 1.15);
        if (ov > 0.12) {
          hit(it, ov);
          PA.audio.play("bad", 0.8);
          PA.shake(8, 0.3);
          PA.emit("obstacle", { i: it.i, kind: it.kind, hit: true, count: G.count });
        } else {
          G.good++;
          if (own()) G.goodOwn++;
          G.picks++;
          PA.audio.play("good", 0.5, 1.3);
          ufx.text(p.x, p.y - 290 * p.s, T.dodged, { size: 48, color: "#ffd23a", life: 0.9 });
          PA.emit("obstacle", { i: it.i, kind: it.kind, hit: false, count: G.count });
        }
        it.hit = ov > 0.12;
      },
    };
  }
  function lose(n) {
    G.beaten += 0;
    setCount(G.count - n);
  }
  KINDS.walkers = Object.assign(obstacle(function (it) { return it.u || [-1, -0.1]; }, function (it) {
    for (const e of it.enemies) e.dead = true;
    G.beaten += it.n;
    lose(it.n);
    PA.audio.play("clash", 0.9);
  }), {
    init: function (it) {
      const s = it.u || [-1, -0.1],
        cols = Math.max(2, Math.round((s[1] - s[0]) / 0.22));
      it.enemies = [];
      for (let k = 0; k < it.n; k++)
        it.enemies.push({ u: s[0] + 0.1 + (k % cols) * ((s[1] - s[0] - 0.2) / Math.max(1, cols - 1)) + (rand() - 0.5) * 0.05,
          dz: Math.floor(k / cols) * 0.22, dead: false, body: makeBody(CFG.enemy.sprite, rand() * 3) });
    },
    draw: function (list, it, z) {
      for (const e of it.enemies)
        if (!e.dead) {
          const zz = z + e.dz;
          if (zz > 0.7 && zz < W.farZ) list.push({ z: zz, f: function (c) { drawEnemy(c, e, e.u, zz, 1); } });
        }
      if (!it.done && z < 7 && z > 1) list.push({ z: 0, f: function (c) { const s = it.u || [-1, -0.1], p = proj((s[0] + s[1]) / 2, z + 0.3); bubble(c, p.x, p.y - 70 * p.s - 6, String(it.n), true, 0.55 + 0.4 / z); } });
    },
  });
  // a barrel rolls down the runway toward the crowd (faster than the runway scrolls)
  KINDS.barrel = Object.assign(obstacle(function (it) { return [it.u - 0.26, it.u + 0.26]; }, function (it) {
    lose(it.cost || 5);
  }), {
    sOf: function (it) {
      return it.s + (it.roll || 1.2) * (it.tArr - G.t);
    },
    draw: function (list, it) {
      const z = zOf(KINDS.barrel.sOf(it));
      if (it.done || z < 0.75 || z > W.farZ) return;
      list.push({ z: z, f: function (c) {
        const p = proj(it.u, z),
          h = 150 * p.s;
        shadow(c, p.x, p.y, h * 0.4);
        still(c, CFG.obstacles.barrel, p.x, p.y - h / 2, h, { center: true, rot: -G.S * 4 - G.t * 6 });
      } });
    },
  });
  // a saw sweeps across the lane; where it is when it reaches the crowd decides
  KINDS.saw = Object.assign(obstacle(function (it) {
    const u = sawU(it, it.tArr);
    return [u - 0.28, u + 0.28];
  }, function (it) {
    lose(it.cost || 6);
  }), {
    draw: function (list, it, z) {
      if (z < 0.75 || z > W.farZ || (it.done && z < 0.95)) return;
      list.push({ z: z, f: function (c) {
        const p = proj(sawU(it, G.t), z),
          h = 170 * p.s;
        still(c, CFG.obstacles.saw, p.x, p.y - h * 0.4, h, { center: true, rot: G.t * 12 + PA.realTime * 2 });
      } });
    },
  });
  function sawU(it, t) {
    return (it.u || 0) + (it.amp == null ? 0.6 : it.amp) * Math.sin((2 * Math.PI * t) / (it.period || 2.4));
  }
  KINDS.wall = Object.assign(obstacle(function (it) { return it.u || [-1, 0]; }, function (it) {
    lose(it.cost || 8);
  }), {
    draw: function (list, it, z) {
      if (z < 0.75 || z > W.farZ) return;
      const s = it.u || [-1, 0];
      list.push({ z: z, f: function (c) {
        const a = proj(s[0], z),
          b = proj(s[1], z),
          im = PA.img[CFG.obstacles.wall],
          w = b.x - a.x,
          h = im && im.width ? (w * im.height) / im.width : 110 * a.s;
        c.globalAlpha = Math.min(1, (W.farZ - z) / 1.2) * (it.done ? 0.4 : 1);
        if (im && im.width) c.drawImage(im, a.x, a.y - h, w, h);
        c.globalAlpha = 1;
      } });
    },
  });
  // a gap: every unit over it falls
  KINDS.gap = Object.assign(obstacle(function (it) { return it.u || [0.1, 1]; }, function (it, ov) {
    lose(Math.ceil(G.count * Math.min(1, ov)));
  }), {
    draw: function (list, it, z) {
      if (z < 0.7 || z > W.farZ) return;
      const s = it.u || [0.1, 1];
      list.push({ z: 99, f: function (c) { // drawn under everything standing on the runway
        const a = proj(s[0] * 1.04, z),
          b = proj(s[1] * 1.04, z),
          a2 = proj(s[0] * 1.04, z + 0.35),
          b2 = proj(s[1] * 1.04, z + 0.35);
        const im = PA.img[CFG.obstacles.gap]; // the hole's art from the recording, fitted to the runway span
        if (!im || !im.width) return;
        c.save();
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.lineTo(b2.x, b2.y);
        c.lineTo(a2.x, a2.y);
        c.closePath();
        c.clip();
        const x0 = Math.min(a.x, a2.x), x1 = Math.max(b.x, b2.x);
        c.drawImage(im, x0, a2.y, x1 - x0, a.y - a2.y);
        c.restore();
      } });
    },
  });
  // an enemy crowd across the whole runway: no dodging, the front rows cancel by strength
  KINDS.crowd = {
    init: function (it) {
      KINDS.walkers.init(Object.assign(it, { u: [-0.95, 0.95] }));
    },
    steer: function () {
      return { betterU: 0, worseU: 0, avoidable: false };
    },
    pass: function (it) {
      for (const e of it.enemies) e.dead = true;
      const p = proj(G.u, 1.2);
      for (let k = 0; k < 6; k++) puff(p.x + (rand() - 0.5) * 300, p.y - 40, 1.1);
      G.beaten += it.n;
      setCount(G.count - Math.ceil(it.n / G.power));
      PA.audio.play("clash", 1);
      PA.shake(10, 0.4);
      PA.emit("obstacle", { i: it.i, kind: "crowd", hit: true, count: G.count });
    },
    draw: function (list, it, z) {
      KINDS.walkers.draw(list, it, z);
    },
  };

  // ---------- endings (the payoff part) ----------
  // the enemy side is sized when it is revealed, from the player's own picks: a good player beats it, a careless one
  // ends one short. Every result line is computed from what is left.
  function sizeEnemy(S) {
    const goodRun = PA.input.touched && G.goodOwn >= DIFF.goodPicks && G.touchedPlay;
    return { n: goodRun ? Math.max(DIFF.minEnemies, Math.round(S * DIFF.good)) : Math.max(Math.floor(S) + 1, Math.round(S * DIFF.careless)), good: goodRun };
  }
  function armySlots(n) {
    const cols = 7,
      order = [3, 2, 4, 1, 5, 0, 6],
      out = [];
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / cols),
        c = order[i % cols],
        off = r % 2 ? 0.12 : 0;
      const j = Math.sin(i * 12.9898) * 43758.5453,
        jr = j - Math.floor(j);
      out.push({ u: -0.84 + c * 0.28 + (c === cols - 1 ? -off : off) + (jr - 0.5) * 0.08, dz: r * 0.16 + (jr - 0.5) * 0.05, sz: 0.88 + jr * 0.24 });
    }
    return out;
  }
  // castle clash (also the base of boss): both sides cancel at a contact line
  function clashEnding(isBoss) {
    const E = {
      init: function () {
        E.s = sAt(T_CONTACT) + 0.45;
        E.n = CFG.ending.army || 35;
        E.n0 = E.n;
        E.revealed = false;
        E.pop = 0;
        E.units = [];
        E.acc = 0;
        E.snd = 0;
      },
      z: function () {
        return E.zFix || Math.min(7.9, zOf(E.s));
      },
      reveal: function () {
        E.revealed = true;
        PA.tween(E, { pop: 1 }, 0.4, { ease: "outBack" });
        const sz = sizeEnemy(strength());
        E.n = E.n0 = sz.n;
        G.banner = { text: T.charge, color: "#ffd23a", s: 0 };
        PA.tween(G.banner, { s: 1 }, 0.35, { ease: "outBack", real: true });
        PA.after(1.3, function () { if (G.banner && G.banner.text === T.charge) G.banner = null; }, true);
        PA.audio.play("bad", 0.6, 0.6);
        PA.shake(5, 0.3);
        PA.emit("reveal", { enemies: E.n, count: G.count, strength: strength(), good: sz.good });
      },
      update: function (dt) {
        const az = zOf(E.s);
        if (!E.revealed && az < 7.5 && !nextItem()) E.reveal(); // sized only once every gate and obstacle has passed
        if (G.phase === "play" && E.revealed && az <= 1.45) {
          G.phase = "clash";
          E.contactZ = 1.32;
          E.S0 = strength();
          E.left = E.S0;
          E.rate = Math.max(E.S0, E.n) / 5;
          PA.audio.duck(0.12, 6);
          PA.emit("clash", { count: G.count, enemies: E.n });
        }
        if (G.phase === "clash") {
          const last = Math.min(G.count, E.n) <= 4;
          if (last && !G.slow) {
            G.slow = true;
            PA.setTimeScale(0.45, 0.2);
          }
          E.acc += dt * (last ? 4 : E.rate);
          E.snd -= dt;
          if (E.snd <= 0) {
            E.snd = 1.5;
            PA.audio.play("clash", 1);
          }
          while (E.acc >= 1 && E.left >= 1 && E.n > 0) {
            E.acc -= 1;
            E.left -= 1; // one enemy costs one unit of strength (a weapon makes a unit worth more)
            E.n--;
            G.beaten++;
            G.count = Math.max(0, Math.ceil(E.left / G.power - 1e-6));
            if (E.left < 1) G.count = 0;
            G.bump = 0.6;
            G.cbump = 0.6;
            const p = proj((rand() - 0.5) * 1.3, E.contactZ);
            puff(p.x, p.y - 36 * p.s, 1.1);
            PA.audio.play("pop", 0.55, 0.85 + rand() * 0.4);
            PA.shake(3, 0.12);
          }
          if (E.left < 1 || E.n <= 0) E.result = E.n <= 0 ? "win" : "close";
        }
        // the army keeps its slots; front rows fall and the back steps up
        const want = Math.min(E.n, R.maxEnemies),
          C = E.units;
        while (C.length < want) C.push({ k: C.length, init: false, body: makeBody(CFG.enemy.sprite, rand() * 3) });
        while (C.length > want) {
          let fi = 0,
            li = 0;
          for (let i = 1; i < C.length; i++) {
            if (C[i].k < C[fi].k) fi = i;
            if (C[i].k > C[li].k) li = i;
          }
          C[li].k = C[fi].k;
          C.splice(fi, 1);
        }
        const sl = armySlots(R.maxEnemies);
        for (const c of C) {
          const s0 = sl[c.k];
          if (!c.init) {
            c.u = s0.u;
            c.dz = s0.dz;
            c.init = true;
          }
          const f = Math.min(1, dt * 5);
          c.u += (s0.u - c.u) * f;
          c.dz += (s0.dz - c.dz) * f;
          c.sz = s0.sz;
          c.body.update(dt, 0, G.phase === "clash" ? 160 : 40);
        }
        if (G.phase === "clash" || G.phase === "result") {
          const front = G.units.reduce(function (m, un) { return Math.max(m, un.dz); }, 0);
          const tz = Math.min(1.25, E.contactZ - 0.08 - front);
          G.crowdZ = crowdZ() + (Math.max(1, tz) - crowdZ()) * Math.min(1, dt * 3);
          E.zFix = E.contactZ + 0.06;
        }
      },
      draw: function (list) {
        const az = E.z(),
          sc = G.result === "close" ? 1.5 : 1;
        for (const cr of E.units) {
          const zz = az + cr.dz;
          list.push({ z: zz, f: function (c) { drawEnemy(c, cr, cr.u, zz, sc * (cr.sz || 1)); } });
        }
      },
      bubble: function (c) {
        if (E.n <= 0 && G.phase !== "clash") return;
        const az = E.z(),
          rows = Math.ceil(Math.min(E.n, R.maxEnemies) / 7),
          p = proj(0, az + rows * 0.16 + 0.1);
        const pop = E.revealed ? 1 + (1 - E.pop) * 0.6 : 1;
        bubble(c, p.x, p.y - 70 * p.s - 8, E.revealed ? String(E.n) : "?", true, (0.7 + 0.3 * Math.min(1, 2.2 / az)) * (1 + G.cbump * 0.3) * pop);
      },
      done: function () {
        return E.result ? { result: E.result, margin: E.result === "win" ? Math.round((E.left / E.S0) * 1000) / 1000 : -Math.round((E.n / E.n0) * 1000) / 1000 } : null;
      },
      line: function (kind) {
        if (kind === "win") return { text: T.win, sub: G.count + " LEFT STANDING" };
        return { text: T.close, sub: E.n + " " + (E.n === 1 ? CFG.enemy.name : CFG.enemy.plural) + " LEFT" };
      },
      progressEnd: function () {
        return E.s - 0.5;
      },
    };
    if (!isBoss) return E;
    // boss: one big enemy whose HP is the army's strength x hpPerUnit; the crowd charges into it
    const B = CFG.ending;
    E.draw = function (list) {
      const az = E.z();
      list.push({ z: az, f: function (c) {
        const p = proj(0, az),
          h = (B.size || 420) * p.s * (G.result === "win" ? Math.max(0, 1 - (G.endT || 0) * 2) : 1),
          hit = G.cbump > 0.3;
        if (h <= 1) return;
        shadow(c, p.x, p.y, h * 0.35);
        const by = p.y - Math.abs(Math.sin(PA.realTime * 3)) * 6 * p.s;
        // no boss art yet: the enemy unit, big
        const drawB = function (al) {
          if (has(B.image || "boss")) still(c, B.image || "boss", p.x, by, h, { alpha: al });
          else (E.body = E.body || makeBody(CFG.enemy.sprite, 0)).draw(c, p.x, by, { size: h, alpha: al });
        };
        drawB(1);
        if (hit) {
          c.save();
          c.globalCompositeOperation = "lighter";
          drawB(0.4);
          c.restore();
        }
      } });
    };
    E.bubble = function (c) {
      const az = E.z(),
        p = proj(0, az),
        h = (B.size || 420) * p.s,
        w = Math.min(320, 260 * p.s * 2);
      if (G.result === "win") return;
      D.rrect(c, p.x - w / 2, p.y - h - 40, w, 24, 12);
      c.fillStyle = "rgba(15,30,70,0.9)";
      c.fill();
      D.rrect(c, p.x - w / 2 + 3, p.y - h - 37, (w - 6) * (E.revealed ? E.n / E.n0 : 1), 18, 9);
      c.fillStyle = "#ff3b6b";
      c.fill();
      D.text(c, E.revealed ? String(E.n * (B.hpPerUnit || 10)) : "?", p.x, p.y - h - 62, { size: 34, color: "#fff" });
    };
    E.update = (function (base) {
      return function (dt) {
        base(dt);
        E.units.length = 0; // the boss is one body, not an army
      };
    })(E.update);
    E.line = function (kind) {
      if (kind === "win") return { text: T.win, sub: (B.name || "BOSS") + " DOWN!" };
      return { text: T.close, sub: (B.name || "BOSS") + " HAD " + Math.max(1, Math.round((E.n / E.n0) * 100)) + "% HP" };
    };
    return E;
  }
  // stairs and ramp: the strength buys steps (or distance); each step is sized at the start from the own picks
  function climbEnding(kind) {
    const B = CFG.ending,
      list = kind === "stairs" ? B.steps || [1.2, 1.4, 1.6, 1.8, 2, 2.5, 3, 4, 5, 10] : B.zones || [1, 1.5, 2, 3, 4, 5, 6, 8, 10],
      win = kind === "stairs" ? B.winStep || 6 : B.winZone || 5;
    const E = {
      init: function () {
        E.s = sAt(T_CONTACT) + 0.2;
        E.reached = 0;
        E.t = 0;
        E.per = 0;
        E.started = false;
      },
      zStep: function (k) {
        return Math.max(1.02, zOf(E.s) + k * (kind === "stairs" ? 0.28 : 0.45));
      },
      update: function (dt) {
        if (G.phase === "play" && zOf(E.s) <= 1.05) {
          G.phase = "clash";
          const sz = sizeEnemy(strength());
          E.S0 = strength();
          // units per step: a good player clears win+ steps, a careless one ends one short of win
          const f = sz.good ? DIFF.good : DIFF.careless;
          E.per = Math.max(1e-3, (E.S0 * f) / (win - 0.5));
          E.reachable = Math.min(list.length, Math.floor(E.S0 / E.per + 1e-9));
          E.good = sz.good;
          PA.audio.duck(0.12, 5);
          PA.emit("clash", { count: G.count, steps: E.reachable, per: Math.round(E.per * 10) / 10 });
        }
        if (G.phase !== "clash") return;
        E.t += dt;
        const k = Math.floor(E.t / (kind === "stairs" ? 0.42 : 0.3));
        while (E.reached < Math.min(k, E.reachable)) {
          E.reached++;
          G.count = Math.max(0, Math.ceil((E.S0 - E.reached * E.per) / G.power - 1e-6));
          G.bump = 0.8;
          PA.audio.play("pop", 0.6, 0.8 + E.reached * 0.08);
          const p = proj(0, E.zStep(E.reached));
          fx.burst(p.x, p.y - 40, { n: 14, colors: CONFETTI, speed: 320, life: 0.6, size: 12, shape: "spark" });
          PA.emit("step", { n: E.reached, x: list[E.reached - 1] });
        }
        if (k > E.reachable + 1 && !E.result) E.result = E.reached >= win ? "win" : "close";
      },
      draw: function (lst) {
        list.forEach(function (m, i) {
          const z = E.zStep(i + 1),
            z2 = E.zStep(i + 2) - 0.02;
          if (z > W.farZ) return;
          lst.push({ z: z + 0.01, f: function (c) {
            const a = proj(-1, z),
              b = proj(1, z),
              a2 = proj(-1, z2),
              b2 = proj(1, z2),
              lift = kind === "stairs" ? (i + 1) * 14 * a.s : 0;
            const hue = Math.round(200 - (i / list.length) * 200),
              lit = i < E.reached;
            c.fillStyle = "hsl(" + hue + ",80%," + (lit ? 66 : 52) + "%)";
            c.beginPath();
            c.moveTo(a.x, a.y - lift);
            c.lineTo(b.x, b.y - lift);
            c.lineTo(b2.x, b2.y - lift);
            c.lineTo(a2.x, a2.y - lift);
            c.closePath();
            c.fill();
            if (kind === "stairs") {
              c.fillStyle = "hsl(" + hue + ",70%,38%)";
              c.fillRect(a.x, a.y - lift, b.x - a.x, lift * 0.9);
            }
            D.text(c, "x" + m, (a.x + b.x) / 2, (a.y + a2.y) / 2 - lift, { size: Math.max(22, 44 * a.s), color: i + 1 === win ? "#ffd23a" : "#fff" });
          } });
        });
      },
      bubble: function () {},
      crowdZ: function () {
        return E.reached ? E.zStep(E.reached) - (kind === "ramp" ? 0 : 0.05) : 1;
      },
      lift: function () {
        if (kind === "stairs") return E.reached * 14;
        if (G.phase !== "clash" && G.phase !== "result") return 0;
        const k = Math.min(1, E.t / Math.max(0.3, E.reachable * 0.3));
        return Math.sin(k * Math.PI) * 260; // the ramp: one arc to the landing zone
      },
      done: function () {
        if (!E.result) return null;
        return { result: E.result, margin: Math.round(((E.reached + 0.5 - win) / list.length) * 1000) / 1000 };
      },
      line: function (r) {
        const x = E.reached ? list[E.reached - 1] : 1;
        if (r === "win") return { text: T.win, sub: "x" + x + "!" };
        const short = win - E.reached;
        return { text: T.close, sub: "x" + x + ", " + short + (short === 1 ? " STEP" : " STEPS") + " SHORT" };
      },
      progressEnd: function () {
        return E.s;
      },
    };
    return E;
  }
  PARTS.payoff.castleClash = function () { return clashEnding(false); };
  PARTS.payoff.boss = function () { return clashEnding(true); };
  PARTS.payoff.stairs = function () { return climbEnding("stairs"); };
  PARTS.payoff.ramp = function () { return climbEnding("ramp"); };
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
      const nx = nextItem(),
        st = nx ? KINDS[nx.kind].steer(nx) : { betterU: 0 };
      return { side: Math.sign(st.betterU - G.u) || 0, amount: Math.min(1, Math.abs(st.betterU - G.u) * 2 + 0.4) };
    },
  };
  // move: the crowd runs forward on its own (the genre), and slides to the dragged lane
  PARTS.move.runForward = function (dt) {
    const m = maxU();
    G.tu = Math.max(-m, Math.min(m, G.tu));
    G.u += (G.tu - G.u) * Math.min(1, dt * 12);
    G.u = Math.max(-m, Math.min(m, G.u));
    G.S = sAt(G.t);
  };
  // spawn: every segment's items, resolved when they reach the crowd line
  PARTS.spawn.track = {
    init: function () {
      let n = 0;
      SEG.forEach(function (g) {
        (g.def.items || []).forEach(function (it0) {
          const t = g.t0 + (it0.at || 0),
            it = Object.assign({ i: n++, tArr: t, s: sAt(t), done: false, fade: 1, flash: 0, side: -1 }, it0);
          if (!KINDS[it.kind]) throw new Error("no item kind " + it.kind);
          if (KINDS[it.kind].init) KINDS[it.kind].init(it);
          G.items.push(it);
        });
      });
      G.items.sort(function (a, b) { return a.tArr - b.tArr; });
    },
    update: function (dt) {
      for (const it of G.items) {
        const K = KINDS[it.kind],
          z = zOf(K.sOf ? K.sOf(it) : it.s);
        if (!it.near && z < 2.6) {
          it.near = true;
          PA.emit(it.kind + "Near", { i: it.i });
        }
        if (!it.done && G.t >= it.tArr - 1e-6 && G.phase === "play") {
          it.done = true;
          K.pass(it);
        }
        if (it.done) {
          it.fade = Math.max(0, it.fade - dt * 2.2);
          it.flash = Math.max(0, it.flash - dt * 3);
        }
      }
    },
  };
  // picks the player could get right: every item but the unavoidable ones (an enemy crowd)
  function choices() {
    return G.items.filter(function (it) {
      return KINDS[it.kind].steer(it).avoidable !== false;
    }).length;
  }
  function nextItem() {
    for (const it of G.items) if (!it.done) return it;
    return null;
  }

  // ---------- results ----------
  function finish(kind, margin) {
    if (G.phase === "result" || G.phase === "end") return;
    G.phase = "result";
    G.result = kind;
    G.slow = false;
    PA.setTimeScale(1, 0.3);
    const ln = END.line(kind);
    PA.emit("result", { result: kind, count: G.count, peak: G.peak, good: G.good, goodOwn: G.goodOwn, margin: margin });
    G.banner = { text: ln.text, sub: ln.sub, color: kind === "win" ? "#ffd23a" : "#ff8ac8", s: 0, big: true };
    if (kind === "win") {
      PA.audio.play("win", 1);
      PA.audio.duck(0.15, 1.2);
      PA.tween(G, { march: 1 }, 2.6, { ease: "inQuad", delay: 1.0 });
      for (let i = 0; i < 6; i++) PA.after(i * 0.35, confetti, true);
      const coins = { v: G.coins };
      PA.tween(coins, { v: G.coins + R.winCoins }, 1.4, { delay: 0.8, real: true });
      G.coinTw = coins;
    } else {
      PA.audio.play("fail", 1);
      PA.audio.duck(0.15, R.resultHold);
    }
    PA.tween(G.banner, { s: 1 }, 0.5, { ease: "outBack", real: true });
    PA.after(R.resultHold, endCard, true);
  }
  function confetti() {
    const w = PA.view.w;
    for (let k = 0; k < 3; k++)
      ufx.burst(w * (0.15 + rand() * 0.7), PA.view.h * 0.25, { n: 26, colors: CONFETTI, speed: 520, life: 1.6, size: 15, gravity: 900, lift: 300, drag: 1.4 });
  }
  function endCard() {
    if (G.phase === "end") return;
    G.phase = "end";
    G.banner = null;
    PA.audio.musicTo(0.25, 0.6);
    PA.emit("endcard", { result: G.result });
  }
  // idle timeout or round cap during the run: one honest line from the real state, then the end card
  function stopLine(why) {
    G.phase = "result";
    G.result = "close";
    G.banner = { text: why === "cap" ? T.timeUp : T.armyOf + " " + G.count, sub: T.waiting, color: "#ffd23a", s: 0, big: true };
    PA.tween(G.banner, { s: 1 }, 0.35, { ease: "outBack", real: true });
    PA.emit("result", { result: "close", why: why, count: G.count, good: G.good, margin: -1 });
    PA.after(why === "idle" ? 1.4 : 1.5, endCard, true);
  }

  // what a part may use
  const api = {
    get G() { return G; },
    CFG: CFG, KINDS: KINDS, proj: proj, zOf: zOf, sAt: sAt, maxU: maxU, setCount: setCount, strength: strength,
    finish: finish, nextItem: nextItem, fx: fx, ufx: ufx, rand: function () { return rand(); },
  };

  // ---------- reset, start ----------
  function reset() {
    seed(CFG.seed);
    G = {
      t: 0, S: 0, phase: "wait", count: R.start, peak: R.start, coins: R.coins, good: 0, goodOwn: 0, picks: 0, power: 1,
      weapon: null, skin: null, heroes: [], u: 0, tu: 0, drag: null, units: [], items: [], banner: null, hookA: 1,
      hudA: 0, hookS: 0, result: null, endT: 0, bump: 0, cbump: 0, beaten: 0, march: 0, crowdZ: 1, touchedPlay: false,
    };
    fx.parts.length = fx.texts.length = 0;
    ufx.parts.length = ufx.texts.length = 0;
    PA.setTimeScale(1);
    Pt.spawn.init(api);
    END = Pt.payoff(api);
    END.init(api);
    PA.tween(G, { hudA: 1 }, 0.5, { delay: 2.0, real: true });
    // the hook pops in (visible motion in the first second, as the template does) and pulses while it waits
    PA.tween(G, { hookS: 1 }, 0.45, { ease: "outBack", delay: 0.1, real: true });
    PA.resetEndCard();
  }
  function startRun() {
    if (G.phase !== "wait") return;
    G.phase = "play";
    PA.tween(G, { hookA: 0 }, 0.4, { real: true });
    PA.emit("play");
  }

  // ---------- update ----------
  function update(dt, rdt) {
    layout();
    if (G.phase === "end") {
      G.endT += rdt;
      fx.update(dt);
      ufx.update(rdt);
      return;
    }
    const idle = PA.idle();
    if (G.phase === "wait") {
      if (idle.timeout) endCard(); // untouched: straight to the end card, no result line
      dt = 0; // the gameplay clock is held until the first touch
    }
    G.t += dt;
    if (G.phase !== "wait") G.touchedPlay = true;
    if (G.phase === "play" && idle.timeout) stopLine("idle");
    else if (G.phase === "play" && G.t > R.roundCap) stopLine("cap");
    if (G.phase === "play") Pt.move(dt, api);
    if (G.phase !== "wait") Pt.spawn.update(dt, api);
    END.update(dt, api);
    if (G.phase === "clash") {
      const w = Pt.win(api);
      if (w) finish(w.result, w.margin);
    }
    if (G.phase === "result" && END.result) G.endT += rdt;
    if (END.crowdZ && (G.phase === "clash" || G.phase === "result")) G.crowdZ = END.crowdZ();
    if (G.march > 0) G.crowdZ = 1 + G.march * 5;
    syncUnits(dt || rdt * 0.35);
    G.bump = Math.max(0, G.bump - dt * 3);
    G.cbump = Math.max(0, G.cbump - dt * 3);
    if (G.coinTw) G.coins = Math.round(G.coinTw.v);
    fx.update(dt);
    ufx.update(rdt);
  }

  // ---------- draw ----------
  function drawEnemy(c, e, u, z, sc) {
    const p = proj(u, z),
      h = CFG.enemy.size * 1.6 * p.s * (sc || 1);
    shadow(c, p.x, p.y, h * 0.32);
    e.body.draw(c, p.x, p.y, { size: h });
  }
  function drawUnit(c, un, i, cz) {
    const zz = cz + un.dz,
      p = proj(G.u + un.u, zz),
      hh = unitSize(G.units.length) * p.s * un.s,
      lift = END.lift ? END.lift() * p.s : 0;
    if (hh < 1) return;
    shadow(c, p.x, p.y, hh * 0.32);
    if (G.phase === "wait") {
      // before the first touch: facing the viewer, hopping in place, desynced
      const t = PA.realTime + i * 0.37,
        hop = Math.abs(Math.sin(t * 4.2)) * 12 * p.s,
        sq = 1 + Math.sin(t * 8.4) * 0.04;
      c.save();
      c.translate(p.x, p.y - hop);
      c.rotate(Math.sin(t * 2.1 + i) * 0.08);
      c.scale(1 / sq, sq);
      still(c, CFG.units.cheer, 0, 0, hh * 1.02);
      c.restore();
      return;
    }
    if (G.phase === "result" && G.result === "win" && G.march < 0.05) still(c, CFG.units.cheer, p.x, p.y - lift - Math.abs(Math.sin(PA.realTime * 8 + i)) * 10 * p.s, hh * 1.05);
    else un.body.draw(c, p.x, p.y - lift, { size: hh });
    if (G.weapon && CFG.weapons[G.weapon] && has(CFG.weapons[G.weapon].icon)) still(c, CFG.weapons[G.weapon].icon, p.x + hh * 0.28, p.y - lift - hh * 0.45, hh * 0.42);
  }
  function drawTrack(c) {
    // scrolling chevrons sell the forward motion over the static plate
    const step = 0.7,
      base = Math.floor(G.S / step) * step;
    c.save();
    c.fillStyle = CFG.colors.chevron;
    for (let j = 0; j < 14; j++) {
      const s = base + j * step,
        z = zOf(s);
      if (z < 0.62 || z > 7) continue;
      const a = proj(-1, z), m = proj(0, z + 0.16), b = proj(1, z), a2 = proj(-1, z + 0.09), m2 = proj(0, z + 0.25), b2 = proj(1, z + 0.09);
      c.globalAlpha = Math.min(1, (7 - z) / 2);
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(m.x, m.y);
      c.lineTo(b.x, b.y);
      c.lineTo(b2.x, b2.y);
      c.lineTo(m2.x, m2.y);
      c.lineTo(a2.x, a2.y);
      c.closePath();
      c.fill();
    }
    c.restore();
    // a narrow segment: rails where the lane ends
    for (const g of SEG) {
      if (g.width >= 1) continue;
      const z0 = Math.max(0.65, zOf(sAt(g.t0))),
        z1 = Math.min(W.farZ, zOf(sAt(g.t1)));
      if (z1 <= z0) continue;
      [-1, 1].forEach(function (sd) {
        const a = proj(sd * g.width, z0),
          b = proj(sd * g.width, z1);
        c.strokeStyle = "rgba(255,90,110,0.85)";
        c.lineWidth = 10 * a.s;
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.stroke();
      });
    }
  }
  // waiting: glowing arrows flow up the lane toward the better side of the first item
  function drawGuide(c) {
    const it = G.items[0];
    if (!it) return;
    const side = KINDS[it.kind].steer(it).betterU,
      zg = zOf(it.s);
    c.save();
    for (let k = 0; k < 6; k++) {
      const f = (PA.realTime * 0.7 + k / 6) % 1,
        z = 1.35 + f * (zg - 1.6);
      const p = proj(side, z),
        q = proj(side, z + 0.18),
        sz = 34 * p.s;
      c.globalAlpha = Math.sin(f * Math.PI) * 0.85;
      c.fillStyle = "#ffffff";
      c.strokeStyle = "#1e7bff";
      c.lineWidth = 4 * p.s;
      c.beginPath();
      c.moveTo(p.x - sz, p.y);
      c.lineTo(q.x, q.y - sz * 0.4);
      c.lineTo(p.x + sz, p.y);
      c.lineTo(p.x + sz * 0.55, p.y + sz * 0.35);
      c.lineTo(q.x, q.y + sz * 0.15);
      c.lineTo(p.x - sz * 0.55, p.y + sz * 0.35);
      c.closePath();
      c.fill();
      c.stroke();
    }
    c.restore();
  }
  function drawGate(c, it, z) {
    if (z < 0.75 || z > W.farZ) return;
    const alpha = Math.min(1, (W.farZ - z) / 1.2) * it.fade * Math.max(0, Math.min(1, (z - crowdZ() + 0.05) / 0.2));
    if (alpha <= 0.01) return;
    const n = it.options.length,
      L = lanes(n),
      p = proj(0, z),
      half = p.hw * 0.99,
      best = G.phase === "wait" && it === G.items[0] ? bestIdx(it) : -1;
    c.save();
    c.globalAlpha = alpha;
    it.options.forEach(function (o, i) {
      const isCard = it.kind === "choice",
        want = isCard ? CFG.gates.card : o.give ? CFG.gates.icon : isGood(o) ? CFG.gates.good : CFG.gates.bad,
        im = PA.img[want];
      if (!im || !im.width) return;
      const w = ((half * 2) / n) * 1.02,
        h = (w * im.height) / im.width * (isCard ? 1.25 : 1),
        x = p.cx + L[i].lo * half;
      const chosen = it.done && it.side === i,
        pulse = best === i ? 0.5 + 0.5 * Math.sin(PA.realTime * 6) : 0,
        sc = chosen ? 1 + it.flash * 0.12 : 1 + pulse * 0.1;
      c.save();
      c.translate(x + w / 2, p.y);
      c.scale(sc, sc);
      c.drawImage(im, -w / 2, -h, w, h);
      if (pulse || (chosen && it.flash > 0)) {
        c.globalCompositeOperation = "lighter";
        c.globalAlpha = alpha * (chosen ? it.flash : 0.25 + pulse * 0.45);
        c.drawImage(im, -w / 2, -h, w, h);
        c.globalCompositeOperation = "source-over";
        c.globalAlpha = alpha;
      }
      const fs = Math.max(34, h * (o.give ? 0.24 : 0.42)); // never below 34 px: the far gate is the hook
      if (o.give) {
        const icon = o.icon || (o.give.weapon && (CFG.weapons[o.give.weapon] || {}).icon) || (o.give.hero && (CFG.units.heroes[o.give.hero] || {}).icon);
        if (has(icon)) still(c, icon, 0, -h * 0.36, h * 0.46);
        D.text(c, optLabel(o), 0, -h * 0.2, { size: fs, color: "#fff", stroke: INK, sw: Math.max(4, fs * 0.14) });
      } else D.text(c, optLabel(o), 0, -h * 0.5, { size: fs, color: "#fff", stroke: INK, sw: Math.max(4, fs * 0.14) });
      c.restore();
    });
    c.restore();
  }
  function bubble(c, x, y, str, red, sc) {
    const fs = 40 * sc;
    c.font = D.font(fs);
    const tw = c.measureText(str).width,
      w = Math.max(fs * 1.7, tw + fs * 0.9),
      h = fs * 1.35;
    c.save();
    c.fillStyle = red ? "#d8323c" : "#ffffff";
    c.strokeStyle = red ? "#ffffff" : "#5577b8";
    c.lineWidth = 4 * sc;
    D.rrect(c, x - w / 2, y - h, w, h, h * 0.45);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(x - 10 * sc, y - 2);
    c.lineTo(x, y + 14 * sc);
    c.lineTo(x + 10 * sc, y - 2);
    c.closePath();
    c.fill();
    D.text(c, str, x, y - h * 0.48, { size: fs, color: red ? "#ffffff" : "#0b2a6b", stroke: red ? "#7a0f18" : false });
    c.restore();
  }
  function drawWorld(c) {
    const sh = PA.shakeOffset();
    c.save();
    c.translate(sh.x, sh.y);
    c.drawImage(PA.img[W.plate], P.ox, P.oy, 720 * P.k, 1280 * P.k);
    drawTrack(c);
    if (G.phase === "wait") drawGuide(c);
    const list = [];
    for (const it of G.items) KINDS[it.kind].draw(list, it, zOf(it.s));
    END.draw(list);
    const cz = crowdZ();
    G.units.forEach(function (un, i) {
      list.push({ z: cz + un.dz, f: function (c2) { drawUnit(c2, un, i, cz); } });
    });
    G.heroes.forEach(function (h, i) {
      const zz = cz - 0.06,
        u = G.u + (i - (G.heroes.length - 1) / 2) * 0.22;
      list.push({ z: zz, f: function (c2) {
        const p = proj(u, zz),
          hh = unitSize(G.units.length) * h.size * p.s;
        shadow(c2, p.x, p.y, hh * 0.3);
        h.body.draw(c2, p.x, p.y - (END.lift ? END.lift() * p.s : 0), { size: hh });
      } });
    });
    list.sort(function (a, b) { return b.z - a.z; });
    for (const e of list) e.f(c);
    fx.draw(c);
    c.restore();
    drawBubbles(c);
  }
  function drawBubbles(c) {
    if (G.phase === "result" && G.march > 0.3) return;
    const cz = crowdZ(),
      r = radius(Math.min(G.count, R.maxDrawn));
    if (G.count > 0) {
      const p = proj(G.u, cz + r * 0.42 + 0.05),
        size = unitSize(G.units.length),
        lift = END.lift ? END.lift() * p.s : 0;
      bubble(c, p.x, p.y - size * p.s - 14 - lift, String(G.count), false, 1 + G.bump * 0.3);
      if (G.power > 1) D.text(c, "x" + G.power + " POWER", p.x, p.y - size * p.s - 96 * (1 + G.bump * 0.3) - lift, { size: 28, color: "#ffd23a" });
    }
    END.bubble(c);
  }
  function drawHud(c) {
    const w = PA.view.w,
      NAVY = CFG.colors.panel;
    c.globalAlpha = G.hudA;
    D.rrect(c, 16, 26, 168, 56, 28);
    c.fillStyle = NAVY;
    c.fill();
    c.strokeStyle = "#9fd0ff";
    c.lineWidth = 4;
    c.stroke();
    D.text(c, T.level, 100, 55, { size: 30, stroke: false });
    const total = END.progressEnd(),
      prog = G.result === "win" ? 1 : Math.min(1, G.S / total);
    const bx = 200,
      bw = w - 196 - bx - 58,
      by = 42,
      bh = 24;
    D.rrect(c, bx, by, bw, bh, 12);
    c.fillStyle = NAVY;
    c.fill();
    c.strokeStyle = "#ffffff";
    c.lineWidth = 4;
    c.stroke();
    const fw = Math.max(bh, bw * prog);
    D.rrect(c, bx + 3, by + 3, fw - 6, bh - 6, 9);
    c.fillStyle = G.result === "win" ? "#2fbf3a" : "#1e9bff";
    c.fill();
    const fl = PA.img[CFG.hud.flag];
    if (fl && fl.width) c.drawImage(fl, bx + bw + 2, by - 22, (46 * fl.width) / fl.height, 46);
    const cx = w - 196;
    D.rrect(c, cx, 26, 180, 56, 28);
    c.fillStyle = NAVY;
    c.fill();
    c.strokeStyle = "#9fd0ff";
    c.lineWidth = 4;
    c.stroke();
    const ci = PA.img[CFG.hud.coin];
    if (ci && ci.width) c.drawImage(ci, cx - 6, 22, (64 * ci.width) / ci.height, 64);
    D.text(c, G.coins.toLocaleString("en-US"), cx + 168, 55, { size: 32, align: "right", stroke: false });
    c.globalAlpha = 1;
    if (G.phase !== "end") D.ctaPill(c, w - 190, 100, 174, 54);
  }
  function drawHint(c) {
    const v = PA.view,
      inp = PA.input;
    if (G.phase !== "play" && G.phase !== "wait") return;
    if (!(G.phase === "wait" ? !inp.down : PA.idle().hint)) return;
    const bw = Math.min(520, v.w - 60),
      sw = CFG.hud.swipe && PA.img[CFG.hud.swipe];
    const bh = sw && sw.width ? (bw * sw.height) / sw.width : 84,
      by = v.h - bh - 70;
    if (sw && sw.width) c.drawImage(sw, v.w / 2 - bw / 2, by, bw, bh);
    else {
      D.rrect(c, v.w / 2 - bw / 2, by, bw, bh, bh / 2);
      c.fillStyle = "rgba(19,36,77,0.78)";
      c.fill();
      c.strokeStyle = "rgba(255,255,255,0.7)";
      c.lineWidth = 4;
      c.stroke();
      D.text(c, T.swipe, v.w / 2, by + bh / 2, { size: 38 });
    }
    // the hand swipes toward the better side: press at the centre, swipe, lift, come back. It only points.
    const h = Pt.input.hint(api);
    if (!h) return;
    const ph = (PA.realTime / 2.2) % 1,
      go = PA.ease.inOutQuad(Math.min(1, ph / 0.55)),
      hx = v.w / 2 + h.side * 190 * h.amount * go,
      lift = ph > 0.7;
    c.globalAlpha = ph > 0.85 ? (1 - ph) / 0.15 : 1;
    D.hand(c, hx + 8, by + bh * 0.7 - (lift ? 14 : 0), 1.15, !lift);
    c.globalAlpha = 1;
  }
  function drawHook(c) {
    if (G.hookA <= 0.01) return;
    const v = PA.view;
    c.globalAlpha = G.hookA;
    const by = 575 + Math.sin(PA.realTime * 4) * 4,
      bw = Math.min(640, v.w - 40),
      ps = G.hookS * (1 + Math.sin(PA.realTime * 4) * 0.04);
    c.save();
    c.translate(v.w / 2, by);
    c.scale(ps, ps);
    c.translate(-v.w / 2, -by);
    D.rrect(c, v.w / 2 - bw / 2, by - 46, bw, 92, 32);
    const g = c.createLinearGradient(0, by - 46, 0, by + 46);
    g.addColorStop(0, CFG.colors.hook[0]);
    g.addColorStop(1, CFG.colors.hook[1]);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 5;
    c.stroke();
    D.text(c, T.hook, v.w / 2, by + 2, { size: 50 });
    c.restore();
    c.globalAlpha = 1;
  }
  function drawBanner(c) {
    const v = PA.view,
      b = G.banner;
    if (!b) return;
    c.save();
    c.translate(v.w / 2, v.h * (b.big ? 0.27 : 0.3));
    c.scale(b.s, b.s);
    if (b.big) {
      const pw = Math.min(v.w - 30, 640),
        ph = b.sub ? 186 : 120;
      D.rrect(c, -pw / 2, -64, pw, ph, 34);
      c.fillStyle = "rgba(19,40,100,0.92)";
      c.fill();
      c.lineWidth = 5;
      c.strokeStyle = "#9fd0ff";
      c.stroke();
    }
    D.text(c, b.text, 0, 0, { size: b.big ? 66 : 64, color: b.color, sw: 12 });
    if (b.sub) D.text(c, b.sub, 0, 78, { size: 40, color: "#ffffff", sw: 9 });
    c.restore();
  }
  function draw(c) {
    layout();
    drawWorld(c);
    if (G.phase === "end") {
      const win = G.result === "win",
        ln = G.result ? END.line(G.result) : null;
      PA.drawEndCard(c, {
        logo: CFG.endcard.logo,
        hero: CFG.endcard.hero,
        title: ln ? (win ? ln.text : ln.sub) : T.promise, // untouched viewers get the promise, not a result
        titleColor: G.result && !win ? "#ff8ac8" : "#ffd23a",
        stats: !G.result ? [] : [{ label: T.statArmy, value: String(G.peak) }, { label: T.statPicks, value: G.good + "/" + choices() }, { label: T.statBeaten, value: String(G.beaten) }],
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
    drawBanner(c);
    ufx.draw(c);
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
        st = nx ? KINDS[nx.kind].steer(nx) : null;
      return {
        phase: G.phase, t: G.t, scale: v.s, count: G.count, peak: G.peak, good: G.good, goodOwn: G.goodOwn, result: G.result,
        progress: Math.round(G.S * 100) / 100, power: G.power,
        u: G.u, u0: G.drag ? G.drag.u0 : null, pxPerU: R.pxPerU, maxU: maxU(),
        next: nx && { kind: nx.kind, i: nx.i, dt: nx.tArr - G.t, betterU: st.betterU, worseU: st.worseU, avoidable: st.avoidable !== false },
        ending: CFG.parts.payoff,
        cta: PA.toClient(v.w / 2, v.h * 0.76 + 58),
        pill: PA.toClient(v.w - 190 + 87, 127),
      };
    },
  };
  window.__game = game;
  PA.boot(window.GAME_CFG, game);
})();
