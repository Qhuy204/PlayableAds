/* Lane battle preset: pick a card, drop it on your half; units walk their lane and fight on their own; take the
 * opponent's towers. A level is data: config.json (window.PRESET_CONFIG, merged over DEFAULTS below: objects merge,
 * arrays replace). Two cameras: "top" (a portrait arena, two lanes joined by bridges over a river) and "side" (one
 * lane, tug of war). Never autoplay: before the first touch the battle clock is held and nothing moves; the hand
 * drags the first good card to its spot and the opponent's half flashes red. Nothing is ever played for the player.
 * Endings: the opponent's main tower falls (big win), the bell at rules.battleSeconds (a lead wins, level or behind
 * is a near-fail), 10 s of idle while the player is the hold-up (PA.idleHold keeps the timeout at zero otherwise).
 *
 * Replaceable parts (config.parts names one of each; a project adds its own in src/parts.js as
 * window.PRESET_PARTS = {move: {zigzag: function (u, dt, api) {...}}}):
 *   input     pickAndDrop   {down, move, up, hint}: tap a card then the field, or drag it; also tapToSpawn
 *   move      laneWalk      (unit, dt, api): walk the lane, cross at the nearest bridge; also straight (side view)
 *   opponent  script        {init(api), update(dt, api)}: the config's script, never plays for the player
 *   payoff    towerDown     (api, tower): slow motion, debris, shake, score tick, the main tower wakes
 *   win       towersOrBell  (api) -> null | {result: 'win' | 'close', why}; also mainOnly
 * Units: a prep_assets sheet with u (back, the player's) and d (front, the opponent's) rows through PA.actor and
 * its step; or stills {images: {u, d}} with the leg swap below (motion.legSwap: {hip, lift}).
 * Runs on runtime/runtime.js (window.PA).
 */
(function () {
  "use strict";
  const D = PA.draw;

  // ---------- config: every tunable, overridden by config.json ----------
  const DEFAULTS = {
    seed: 7,
    world: { w: 720, h: 1280, plate: "bg", camera: "top", cropY: 0.6, unitScale: 1, laneAt: 0.56 }, // laneAt: side view, where the lane sits on screen
    // field: the playable rectangle; the player's half (playerMinY on top, playerMaxX on side); river and bridges
    field: { x0: 40, x1: 680, y0: 100, y1: 1060, playerMinY: 630, playerMaxX: 300, river: null, bridges: [] },
    lanes: [], // [{id, x}] (top) or [{id, y}] (side)
    rules: {
      battleSeconds: 50, // real seconds after the first touch
      doubleAt: 20, // seconds left when energy regen doubles
      energy: { start: 7, max: 10, regen: 1.0 },
      endHold: 2.5, // seconds the result shows before the end card
    },
    idle: { holdWhileBusy: true, fullAt: "costliest" }, // fullAt: "max" or "costliest" (card in hand)
    parts: { input: "pickAndDrop", move: "laneWalk", opponent: "script", payoff: "towerDown", win: "towersOrBell" },
    // towers: id -> {side, kind: side | main, x, y, lane, hp, dmg, rate (s between shots), range, r, h, sleeps, image, rubble}
    towers: {},
    main: { hpAt: "wake", minHp: 1000, maxHp: 4000, floor: 0.35 }, // floor: the player's main never drops below this share
    // cards: id -> {name, cost, card, unit | spell; unit: hp, dmg, rate (s between hits), range, speed, target (any |
    //   building), count, splash, proj, r, h, sprite; spell: dmg, towerDmg, radius, flight, image}
    cards: {},
    deck: [],
    // opponent: {script: [{when, card, lane, at, delay, why}], maxTowersTaken, energyShare (its income as a share of
    //   the player's), energyMax (its cap, starting full; default the player's), hp (its units' HP factor)}
    opponent: { script: [], maxTowersTaken: 1, energyShare: 0.6, energyMax: 0, hp: 1 },
    difficulty: { good: 1.0, careless: 1.4, goodMoves: 3, towerHp: 1.0 },
    bestPlan: null, // [{card, lane, at} | {answer: lane, card, at, alt: {card, at}}]
    win: { bigWin: "mainDown", leadAtBell: "win" },
    text: {
      hook: "TAKE DOWN THEIR TOWERS!",
      double: "x2 ENERGY!",
      counter: "PERFECT DEFENCE!",
      towerDown: "TOWER DOWN!",
      bigWin: "ALL TOWERS DOWN!",
      leadWin: "YOU WIN {taken}-{lost}!",
      close: "SO CLOSE!",
      closeLine: "{taken}-{lost}",
      mainLine: "Main tower at {pct}%",
      mainTower: "MAIN TOWER",
      need: "NEED {n}",
      next: "NEXT",
      timeout: "TIME OUT!",
      endTagline: "Build your deck, take every tower",
      stats: ["TOWERS", "CARDS", "DAMAGE"],
    },
    colors: {
      player: "#46a6ff", opponent: "#ff4a4a", redHalf: "rgba(255,40,40,0.22)", ink: "#13244d",
      panel: "rgba(19,36,77,0.88)", panelEdge: "#8fe7ff", hook: ["#ffb13d", "#ff6a3c"], energy: "#d65cff", tray: "rgba(14,24,56,0.92)",
    },
    hud: { energy: "energy", score: "score" },
    endcard: { logo: "logo", hero: null, heroLose: null },
    images: {},
    sounds: {}, // the engine plays pick, drop, hit, arrow, blast, towerHit, towerFall, score, double, win, close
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
    OPP = CFG.opponent,
    COL = CFG.colors,
    W = CFG.world,
    F = CFG.field;
  const SIDE = W.camera === "side";
  const RIVER = !SIDE && F.river ? F.river : null;
  const US = W.unitScale || 1;
  const SPARK = ["#ffffff", "#ffe66b", "#ffd23a", "#9ff3ff", "#ff9ad0"];
  const DUST = ["#d9c7a3", "#bfa77f", "#f2e6c9", "#8f7a5a"];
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
  function card(id) {
    const C = CFG.cards[id];
    if (!C) throw new Error("no card " + id);
    return C;
  }

  // ---------- geometry: halves, lanes, bridges ----------
  const MID = SIDE ? (F.x0 + F.x1) / 2 : RIVER ? RIVER.y : (F.y0 + F.y1) / 2;
  function laneOf(x, y) {
    let best = CFG.lanes[0],
      bd = 1e9;
    for (const l of CFG.lanes) {
      const d = SIDE ? Math.abs((l.y || 0) - y) : Math.abs((l.x || 0) - x);
      if (d < bd) {
        bd = d;
        best = l;
      }
    }
    return best;
  }
  function laneById(id) {
    return CFG.lanes.find(function (l) { return l.id === id; }) || CFG.lanes[0];
  }
  function bridgeNear(x) {
    let best = x,
      bd = 1e9;
    for (const b of F.bridges || []) if (Math.abs(b - x) < bd) { bd = Math.abs(b - x); best = b; }
    return best;
  }
  // the player's half (drops) and "our half" (threats)
  function inField(x, y) {
    return x >= F.x0 && x <= F.x1 && y >= F.y0 && y <= F.y1;
  }
  function myHalf(x, y) {
    return inField(x, y) && (SIDE ? x <= F.playerMaxX : y >= F.playerMinY);
  }
  function ourSide(u) {
    return SIDE ? u.x < MID : u.y > MID;
  }
  // a fallen opponent side tower opens its pocket on their half: from the tower's line to the river, on its lane's side
  function pockets() {
    if (SIDE) return [];
    return G.towers
      .filter(function (t) { return t.side === "opponent" && t.kind === "side" && !t.alive; })
      .map(function (t) {
        const cx = (F.x0 + F.x1) / 2,
          left = t.x < cx;
        return { x0: left ? F.x0 : cx + 20, x1: left ? cx - 20 : F.x1, y0: t.y - 70, y1: F.playerMinY, tower: t };
      });
  }
  function canDrop(C, x, y) {
    if (C.spell) return inField(x, y);
    if (myHalf(x, y)) return true;
    return pockets().some(function (p) { return x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1; });
  }
  function clampMine(p) {
    if (SIDE) return { x: Math.max(F.x0 + 20, Math.min(F.playerMaxX - 10, p.x)), y: p.y };
    return { x: Math.max(F.x0 + 16, Math.min(F.x1 - 16, p.x)), y: Math.max(F.playerMinY + 14, Math.min(F.y1 - 30, p.y)) };
  }
  // the player's own bridge head of a lane (top) or the spot in front of the base (side)
  function bridgeHead(lane) {
    if (SIDE) {
      const b = myMain();
      return { x: Math.min(F.playerMaxX - 10, (b ? b.x + b.r : F.x0) + 40), y: lane.y };
    }
    return { x: bridgeNear(lane.x), y: F.playerMinY + 26 };
  }
  // the next point toward (tx, ty): cross the river at the nearest bridge
  function waypoint(u, tx, ty) {
    if (!RIVER) return { x: tx, y: ty };
    const lo = RIVER.y - RIVER.half - 12,
      hi = RIVER.y + RIVER.half + 12;
    const tBelow = ty > RIVER.y;
    const uBelow = u.y > hi ? true : u.y < lo ? false : null;
    if (uBelow === tBelow) return { x: tx, y: ty };
    const bx = bridgeNear(u.x);
    if (uBelow === null) return { x: bx, y: tBelow ? hi + 6 : lo - 6 };
    if (Math.abs(u.x - bx) > 4) return { x: bx, y: uBelow ? hi : lo };
    return { x: bx, y: tBelow ? hi + 6 : lo - 6 };
  }
  // walking distance, for the honest main-tower HP
  function pathLen(x, y, tx, ty) {
    let d = 0,
      p = { x: x, y: y };
    for (let i = 0; i < 6; i++) {
      const w = waypoint(p, tx, ty);
      d += Math.hypot(w.x - p.x, w.y - p.y);
      p = w;
      if (w.x === tx && w.y === ty) break;
    }
    return d;
  }

  // ---------- view mapping: fit the width; the tray sits under the field ----------
  const TRAY_H = 214;
  const V = { k: 1, ox: 0, oy: 0 };
  const L = { slots: [], next: null, bar: null, trayY: 0 };
  function layout() {
    const v = PA.view;
    V.k = v.w / W.w;
    V.ox = 0;
    const trayY = v.h - TRAY_H;
    if (SIDE) V.oy = Math.min(trayY - F.y1 * V.k + 30, v.h * W.laneAt - (CFG.lanes[0] ? CFG.lanes[0].y : W.h / 2) * V.k);
    else V.oy = Math.max(Math.min(0, v.h - W.h * V.k), trayY - F.y1 * V.k - 6) * (1 - 0) + 0;
    if (!SIDE && W.h * V.k + V.oy < trayY) V.oy = trayY - W.h * V.k; // never a gap between the plate and the tray
    L.trayY = trayY;
    L.bar = { x: 128, y: trayY + 14, w: v.w - 146, h: 30 };
    L.next = { x: 14, y: trayY + 66, w: 100, h: 128 };
    const x0 = 128,
      gap = 8,
      sw = (v.w - x0 - 14 - gap * 3) / 4;
    L.slots = [0, 1, 2, 3].map(function (i) {
      return { x: x0 + i * (sw + gap), y: trayY + 56, w: sw, h: TRAY_H - 66 };
    });
  }
  function toView(x, y) {
    return { x: V.ox + x * V.k, y: V.oy + y * V.k };
  }
  function toWorld(x, y) {
    return { x: (x - V.ox) / V.k, y: (y - V.oy) / V.k };
  }
  function toClient(x, y) {
    const q = toView(x, y);
    return PA.toClient(q.x, q.y);
  }

  // ---------- bodies: a sheet through PA.actor, or a still with the leg swap ----------
  window.PA_SHEETS = window.PA_SHEETS || {};
  // the still is split at the hip line; the left and right halves of the leg band lift in turn, on a cycle driven by
  // distance walked; the body above the hip bobs at twice the rate; no tilt
  function legSwapBody(names, o) {
    const ls = o.legSwap || {};
    const hip = ls.hip == null ? 0.7 : ls.hip,
      lift = (ls.lift == null ? 2.5 : ls.lift) * US,
      bob = (o.bob == null ? 1 : o.bob) * US;
    const stride = (o.step || Math.max(10, o.size * 0.2)) * US;
    const b = { dist: (o.phase || 0) * stride, speed: 0, view: "u" };
    b.update = function (dt, vx, vy, view) {
      b.speed = Math.hypot(vx || 0, vy || 0);
      b.dist += b.speed * dt;
      if (view) b.view = view;
    };
    b.draw = function (c, x, y, d) {
      d = d || {};
      // side view without its own stills: r falls back to the back still, l to the r still mirrored, then the front
      let name = names[b.view],
        flip = false;
      if (!name && b.view === "r") name = names.u || names.d;
      if (!name && b.view === "l") {
        name = names.r || names.d || names.u;
        flip = !!names.r;
      }
      if (!name) name = names.u || names.d;
      const im = PA.img[name];
      if (!im || !im.width) return;
      const h = o.size * (d.scale || 1),
        w = (h * im.width) / im.height;
      const ph = (b.dist / stride) * Math.PI,
        s = Math.sin(ph),
        moving = b.speed > 8;
      const lL = moving ? lift * Math.max(0, s) : 0,
        lR = moving ? lift * Math.max(0, -s) : 0,
        by = moving ? bob * Math.abs(s) : 0;
      const iw = im.width,
        ih = im.height,
        hy = Math.round(ih * hip);
      c.save();
      c.globalAlpha = d.alpha == null ? 1 : d.alpha;
      c.translate(x, y);
      if (flip) c.scale(-1, 1);
      if (d.sx || d.sy) c.scale(d.sx || 1, d.sy || 1);
      // legs first (each half lifts on its turn), then the body over the hip line
      const legTop = -h + h * hip;
      c.drawImage(im, 0, hy, iw / 2, ih - hy, -w / 2, legTop - lL, w / 2, h * (1 - hip));
      c.drawImage(im, iw / 2, hy, iw / 2, ih - hy, 0, legTop - lR, w / 2, h * (1 - hip));
      c.drawImage(im, 0, 0, iw, hy + 1, -w / 2, -h - by, w, h * hip + h / ih);
      c.restore();
    };
    return b;
  }
  function actorBody(sheet, o) {
    const a = PA.actor(sheet, Object.assign({}, o, { size: o.size, step: (o.step || 14) * US, bob: (o.bob || 0) * US, tilt: 0 }));
    return {
      update: function (dt, vx, vy, view) {
        // the view comes from the side, not the heading: the player's units always show their backs (u), the
        // opponent's their fronts (d); on the side camera r and l
        const sp = Math.hypot(vx || 0, vy || 0),
          dir = { u: [0, -1], d: [0, 1], r: [1, 0], l: [-1, 0] }[view || "u"];
        a.update(dt, dir[0] * sp, dir[1] * sp);
      },
      draw: function (c, x, y, d) {
        d = d || {};
        a.draw(c, x, y, { alpha: d.alpha, scale: d.scale });
      },
    };
  }
  function makeBody(C, side, phase) {
    const sp = C.sprite || {},
      m = Object.assign({ size: (C.h || 60) * US, phase: phase || 0 }, sp.motion || {});
    if (sp.sheet && window.PA_SHEETS[sp.sheet]) return actorBody(sp.sheet, m);
    // without the sheet: its stills (<sheet>Back, <sheet>Front) or the config's images, with the leg swap
    const names = Object.assign({}, sp.sheet ? { u: sp.sheet + "Back", d: sp.sheet + "Front" } : {}, sp.images || {});
    if (sp.image) names.u = names.u || sp.image;
    return legSwapBody(names, m);
  }
  function still(c, name, x, y, h, o) {
    o = o || {};
    const im = PA.img[name];
    if (!im || !im.width) return;
    const w = (h * im.width) / im.height;
    c.save();
    c.translate(x, y);
    if (o.flip) c.scale(-1, 1);
    if (o.sx || o.sy) c.scale(o.sx || 1, o.sy || 1);
    if (o.alpha != null) c.globalAlpha = o.alpha;
    c.drawImage(im, -w / 2, -h, w, h);
    if (o.tint) {
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = Math.min(1, o.tint) * 0.7;
      c.drawImage(im, -w / 2, -h, w, h);
    }
    c.restore();
  }

  let G;
  const wfx = PA.makeFx(),
    ufx = PA.makeFx();
  const PARTS = { input: {}, move: {}, opponent: {}, payoff: {}, win: {} };
  let P = {};

  // ---------- towers ----------
  function myMain() {
    return G && G.towers.find(function (t) { return t.side === "player" && t.kind === "main"; });
  }
  function oppMain() {
    return G && G.towers.find(function (t) { return t.side === "opponent" && t.kind === "main"; });
  }
  function makeTowers() {
    return Object.keys(CFG.towers)
      .filter(function (id) { return CFG.towers[id]; })
      .map(function (id) {
        const t = CFG.towers[id],
          hp = Math.round(t.hp * (t.kind === "side" ? DIFF.towerHp : 1));
        return { id: id, side: t.side, kind: t.kind, x: t.x, y: t.y, lane: t.lane, r: t.r || 40, h: t.h || (t.r || 40) * 2.6,
          hp: hp, max: hp, dmg: t.dmg, rate: t.rate, range: t.range, image: t.image, rubble: t.rubble,
          awake: !t.sleeps, alive: true, cd: 0.6, hitT: 0, kick: 0, hpSet: CFG.main.hpAt === "fixed" || t.side !== "opponent" || t.kind !== "main",
          isTower: true, shown: hp };
      });
  }
  function wake(tw) {
    if (tw.awake || !tw.alive) return;
    tw.awake = true;
    tw.cd = 0.5;
    if (tw.side === "opponent" && tw.kind === "main" && CFG.main.hpAt === "wake") setMainHp(tw);
    wfx.text(tw.x, tw.y - tw.h - 30, "!", { size: 60, color: "#ffe14d" });
    PA.emit("wake", { id: tw.id, hp: tw.hp });
  }
  function hurtTower(tw, dmg, by) {
    if (!tw.alive || G.over) return;
    if (!tw.awake) wake(tw);
    if (tw.side === "opponent" && tw.kind === "main" && !tw.hpSet) setMainHp(tw);
    // the ad is about the player's push: the opponent never takes the main tower, and at most maxTowersTaken side towers
    let floor = 0;
    if (tw.side === "player") {
      if (tw.kind === "main") floor = tw.max * CFG.main.floor;
      else if (G.lost >= OPP.maxTowersTaken) floor = Math.max(1, tw.max * 0.08);
    }
    const before = tw.hp;
    tw.hp = Math.max(floor, tw.hp - dmg);
    const dealt = before - tw.hp;
    if (by === "player") G.dmg += dealt;
    tw.hitT = 0.12;
    if (dealt > 0 && rand() < 0.6)
      wfx.text(tw.x + (rand() - 0.5) * 40, !SIDE && tw.side === "opponent" ? tw.y - tw.h * 0.4 : tw.y - tw.h - 8, "-" + Math.round(dealt), { size: 26, color: by === "player" ? "#ffffff" : "#ffd0d0" });
    PA.audio.play("towerHit", 0.35, 0.9 + rand() * 0.2);
    if (tw.hp <= 0) towerDown(tw);
  }
  function towerDown(tw) {
    tw.alive = false;
    tw.hp = 0;
    if (tw.side === "opponent") G.taken++;
    else G.lost++;
    wfx.burst(tw.x, tw.y - tw.h * 0.5, { n: 26, colors: DUST, speed: 380, life: 0.9, size: 14, shape: "circle", lift: 120 });
    PA.audio.play("towerFall", 0.9);
    PA.emit("towerDown", { id: tw.id, side: tw.side, kind: tw.kind, taken: G.taken, lost: G.lost, t: Math.round(G.t * 10) / 10 });
    // a fallen side tower wakes that side's main tower
    G.towers.forEach(function (o) {
      if (o.side === tw.side && o.kind === "main" && o.alive && o !== tw) wake(o);
    });
    if (tw.side === "opponent") P.payoff(api, tw);
    else {
      PA.shake(10, 0.4);
      PA.flash("#ff4a4a", 0.25, 0.4);
    }
  }
  function towerFire(tw, dt) {
    if (!tw.alive || !tw.awake) return;
    tw.cd -= dt;
    tw.kick = Math.max(0, tw.kick - dt);
    if (tw.cd > 0) return;
    let best = null,
      bd = 1e9;
    for (const u of G.units) {
      if (u.dead || u.side === tw.side || u.deploy > 0) continue;
      const d = Math.hypot(u.x - tw.x, u.y - tw.y);
      if (d <= tw.range + u.r && d < bd) { bd = d; best = u; }
    }
    if (!best) return;
    tw.cd = tw.rate;
    tw.kick = 0.15;
    G.shots.push({ kind: "arrow", x: tw.x, y: tw.y - tw.h * 0.75, tgt: best, dmg: tw.dmg, speed: 760, side: tw.side });
    PA.audio.play("arrow", 0.18, 1.1);
  }

  // ---------- the opponent's main tower: HP set honestly ----------
  // simulate the player's units on the field plus the energy income until the bell, spent the way the hint spends it
  // (the best push card in hand, dropped in the pocket or at the bridge), against this tower alone: the damage D they
  // would deal sets HP = clamp(D x f) with f = difficulty.good for a player who made goodMoves hinted drops, else careless
  function simulateMain(tw) {
    const left = Math.max(1, R.battleSeconds - G.t);
    const lane = pushLane();
    const spot = pushSpot(lane);
    const sim = [];
    const tdps = tw.dmg / tw.rate;
    for (const u of G.units) {
      if (u.dead || u.side !== "player") continue;
      sim.push({ hp: u.hp, dps: u.C.dmg / u.C.rate, arrive: Math.max(0, u.deploy) + pathLen(u.x, u.y, tw.x, tw.y) / u.C.speed });
    }
    let energy = G.energy,
      hand = G.hand.slice(),
      next = G.next,
      queue = G.queue.slice(),
      D0 = 0;
    const dt = 0.1;
    for (let t = 0; t < left; t += dt) {
      const dbl = R.battleSeconds - G.t - t <= R.doubleAt;
      energy = Math.min(R.energy.max, energy + R.energy.regen * (dbl ? 2 : 1) * dt);
      const pick = bestPush(hand, tw);
      if (pick && energy >= card(pick).cost) {
        const C = card(pick);
        energy -= C.cost;
        if (C.spell) D0 += C.towerDmg || 0;
        else
          for (let k = 0; k < (C.count || 1); k++)
            sim.push({ hp: C.hp, dps: C.dmg / C.rate, arrive: t + 0.45 + pathLen(spot.x, spot.y, tw.x, tw.y) / C.speed });
        const i = hand.indexOf(pick);
        hand[i] = next;
        queue.push(pick);
        next = queue.shift();
      }
      // the tower fires at the first unit that arrived; every arrived unit hits the tower
      let focus = null;
      for (const s of sim) if (s.hp > 0 && s.arrive <= t && (!focus || s.arrive < focus.arrive)) focus = s;
      if (focus) focus.hp -= tdps * dt;
      for (const s of sim) if (s.hp > 0 && s.arrive <= t) D0 += s.dps * dt;
    }
    return D0;
  }
  function setMainHp(tw) {
    if (tw.hpSet) return;
    tw.hpSet = true;
    const sim = simulateMain(tw),
      f = G.goodMoves >= DIFF.goodMoves ? DIFF.good : DIFF.careless;
    const hp = Math.round(Math.max(CFG.main.minHp, Math.min(CFG.main.maxHp, sim * f)));
    tw.hp = tw.max = tw.shown = hp;
    PA.emit("mainHp", { hp: hp, sim: Math.round(sim), f: f, goodMoves: G.goodMoves, t: Math.round(G.t * 10) / 10 });
  }

  // ---------- units ----------
  function spawn(id, side, x, y, o) {
    o = o || {};
    const C = card(id),
      n = C.count || 1,
      out = [];
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + 0.6,
        rr = n > 1 ? 18 * US : 0;
      const hp = C.hp * (side === "opponent" ? OPP.hp : 1);
      const u = { id: id, C: C, side: side, x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr * (SIDE ? 0.4 : 1), hp: hp, max: hp,
        r: (C.r || 16) * US, lane: o.lane || laneOf(x, y).id, tgt: null, retarget: 0, cd: 0.4, deploy: 0.45, drop: 1, squash: 0,
        lunge: 0, lungeX: 0, lungeY: 0, hitT: 0, vx: 0, vy: 0, dead: false, label: k === 0 && side === "player" ? 1.3 : 0,
        crossed: false };
      u.body = makeBody(C, side, rand() * 2);
      PA.tween(u, { drop: 0 }, 0.35, { ease: "inQuad" });
      PA.after(0.35, function () {
        u.squash = 1;
        wfx.burst(u.x, u.y, { n: 6, colors: DUST, speed: 140, life: 0.4, size: 9, shape: "circle" });
      });
      G.units.push(u);
      out.push(u);
    }
    return out;
  }
  function hurtUnit(u, dmg) {
    if (u.dead) return;
    u.hp -= dmg;
    u.hitT = 0.1;
    if (u.hp <= 0) {
      u.dead = true;
      wfx.burst(u.x, u.y - u.C.h * US * 0.4, { n: 10, colors: SPARK, speed: 240, life: 0.5, size: 10, shape: "spark", additive: true });
      PA.emit("unitDown", { id: u.id, side: u.side });
    }
  }
  function foeUnits(u) {
    return G.units.filter(function (o) { return !o.dead && o.side !== u.side && o.deploy <= 0; });
  }
  // a building targeter goes for its lane's side tower, then the main tower; anything else also fights units in sight
  function laneBuilding(u) {
    const foes = G.towers.filter(function (t) { return t.alive && t.side !== u.side; });
    if (!foes.length) return null;
    if (!SIDE) {
      const st = foes.find(function (t) { return t.kind === "side" && t.lane === u.lane; });
      if (st) return st;
      const mn = foes.find(function (t) { return t.kind === "main"; });
      if (mn) return mn;
    }
    return foes.sort(function (a, b) { return Math.hypot(a.x - u.x, a.y - u.y) - Math.hypot(b.x - u.x, b.y - u.y); })[0];
  }
  function pickTarget(u) {
    if (u.C.target !== "building") {
      const sight = Math.max(u.C.range, 30) + 150;
      let best = null,
        bd = 1e9;
      for (const o of foeUnits(u)) {
        const d = Math.hypot(o.x - u.x, o.y - u.y) - o.r;
        if (d < sight && d < bd) { bd = d; best = o; }
      }
      if (best) return best;
    }
    return laneBuilding(u);
  }
  function valid(t) {
    return t && (t.isTower ? t.alive : !t.dead);
  }
  function attack(u, t) {
    const C = u.C;
    u.lunge = 1;
    const n = Math.hypot(t.x - u.x, t.y - u.y) || 1;
    u.lungeX = (t.x - u.x) / n;
    u.lungeY = (t.y - u.y) / n;
    if (C.proj) {
      G.shots.push({ kind: C.proj, x: u.x, y: u.y - C.h * US * 0.6, tgt: t, dmg: C.dmg, speed: 620, side: u.side, splash: C.splash });
      PA.audio.play("arrow", 0.2, 1.3);
    } else {
      strike(t, C.dmg, u.side, C.splash, t.x, t.y);
      PA.audio.play("hit", 0.3, 0.9 + rand() * 0.3);
    }
  }
  function strike(t, dmg, side, splash, x, y) {
    if (t.isTower) hurtTower(t, dmg, side);
    else hurtUnit(t, dmg);
    if (splash)
      for (const o of G.units)
        if (!o.dead && o.side !== side && o !== t && Math.hypot(o.x - x, o.y - y) < splash) hurtUnit(o, dmg);
  }
  function unitUpdate(u, dt) {
    u.hitT -= dt;
    u.lunge = Math.max(0, u.lunge - dt * 5);
    u.squash = Math.max(0, u.squash - dt * 4);
    u.label = Math.max(0, u.label - dt);
    if (u.deploy > 0) {
      u.deploy -= dt;
      u.vx = u.vy = 0;
      return;
    }
    u.retarget -= dt;
    if (!valid(u.tgt) || u.retarget <= 0) {
      u.tgt = pickTarget(u);
      u.retarget = 0.25;
    }
    const t = u.tgt;
    if (!t) {
      u.vx = u.vy = 0;
      return;
    }
    const reach = u.C.range + (t.r || 0) + u.r * 0.5;
    if (Math.hypot(t.x - u.x, t.y - u.y) <= reach) {
      u.vx = u.vy = 0;
      u.cd -= dt;
      if (u.cd <= 0) {
        attack(u, t);
        u.cd = u.C.rate;
      }
      return;
    }
    u.cd = Math.max(u.cd, 0.25);
    P.move(u, dt, api);
    if (!u.crossed && u.side === "player" && !ourSide(u)) {
      u.crossed = true;
      PA.emit("cross", { id: u.id, lane: u.lane, building: u.C.target === "building" });
    }
  }
  // keep units of one side from stacking on one spot
  function separate() {
    const us = G.units;
    for (let i = 0; i < us.length; i++)
      for (let j = i + 1; j < us.length; j++) {
        const a = us[i],
          b = us[j];
        if (a.dead || b.dead || a.side !== b.side) continue;
        const dx = b.x - a.x,
          dy = b.y - a.y,
          d = Math.hypot(dx, dy) || 0.01,
          m = (a.r + b.r) * 0.7;
        if (d < m) {
          const k = (m - d) / 2;
          a.x -= (dx / d) * k;
          a.y -= (dy / d) * k * (SIDE ? 0.3 : 1);
          b.x += (dx / d) * k;
          b.y += (dy / d) * k * (SIDE ? 0.3 : 1);
        }
      }
  }

  // ---------- spells ----------
  function castSpell(id, side, x, y) {
    const C = card(id),
      from = side === "player" ? myMain() || { x: W.w / 2, y: F.y1, h: 0 } : oppMain() || { x: W.w / 2, y: F.y0, h: 0 };
    G.spells.push({ id: id, C: C, side: side, x0: from.x, y0: from.y - (from.h || 0) * 0.8, x: x, y: y, t: 0, dur: C.flight || 0.5 });
  }
  function landSpell(s) {
    const C = s.C;
    for (const u of G.units) if (!u.dead && u.side !== s.side && Math.hypot(u.x - s.x, u.y - s.y) < (C.radius || 80) + u.r) hurtUnit(u, C.dmg);
    for (const t of G.towers) if (t.alive && t.side !== s.side && Math.hypot(t.x - s.x, t.y - s.y) < (C.radius || 80) + t.r) hurtTower(t, C.towerDmg || 0, s.side);
    G.rings.push({ x: s.x, y: s.y, r: C.radius || 80, t: 0 });
    wfx.burst(s.x, s.y, { n: 26, colors: ["#fff3c4", "#ffb13d", "#ff6a1f", "#ffffff"], speed: 420, life: 0.6, size: 13, shape: "spark", additive: true });
    PA.shake(8, 0.3);
    PA.audio.play("blast", 0.8);
  }

  // ---------- cards, energy, the hand ----------
  function costliest() {
    return Math.max.apply(null, G.hand.map(function (c) { return card(c).cost; }));
  }
  function play(slot, x, y) {
    const id = G.hand[slot],
      C = card(id);
    if (!playing()) return false;
    if (G.energy < C.cost) {
      needText(slot, C.cost);
      return false;
    }
    if (!canDrop(C, x, y)) {
      G.redFlash = 1;
      return false;
    }
    const h = G.hint;
    const good = !!(h && h.card === id && Math.hypot(h.x - x, h.y - y) < 150 * (SIDE ? 2 : 1));
    if (good) G.goodMoves++;
    advancePlan(id);
    if (G.threat) G.threat.answered = true;
    G.energy -= C.cost;
    G.cards++;
    G.hand[slot] = G.next;
    G.queue.push(id);
    G.next = G.queue.shift();
    G.slotPop[slot] = 1;
    PA.tween(G.slotPop, (function () { const o = {}; o[slot] = 0; return o; })(), 0.35, { ease: "outBack", real: true });
    if (C.spell) castSpell(id, "player", x, y);
    else spawn(id, "player", x, y);
    PA.audio.play("drop", 0.7);
    PA.emit("drop", { card: id, x: Math.round(x), y: Math.round(y), lane: laneOf(x, y).id, good: good, t: Math.round(G.t * 10) / 10 });
    return true;
  }
  function needText(slot, cost) {
    const s = L.slots[slot];
    ufx.text(s.x + s.w / 2, s.y - 20, fmt(T.need, { n: cost }), { size: 30, color: "#ffd0e4" });
    G.barPulse = 1;
  }

  // ---------- the hint: always a move ----------
  // bestPlan steps first (answers when their lane is threatened), then by rule: answer a threat on our half, else push
  // the weakest lane (the pocket once a side tower is down), else save for the push card (the hand on the card, the
  // energy bar pulsing up to its cost). Never a "hold".
  // a threat is an opponent unit that is pushing: on our half, or already heading for one of our buildings (so the
  // answer can meet the support before it crosses)
  function threats() {
    return G.units.filter(function (u) {
      return !u.dead && u.side === "opponent" && u.deploy <= 0 && (ourSide(u) || (u.tgt && u.tgt.isTower));
    });
  }
  function laneThreat(lane) {
    return threats().filter(function (u) { return SIDE || laneOf(u.x, u.y).id === lane; });
  }
  function pushLane() {
    if (SIDE) return CFG.lanes[0];
    const down = G.towers.find(function (t) { return t.side === "opponent" && t.kind === "side" && !t.alive; });
    if (down) return laneById(down.lane);
    let best = null,
      br = 2;
    for (const t of G.towers)
      if (t.side === "opponent" && t.kind === "side" && t.alive && t.hp / t.max < br) { br = t.hp / t.max; best = t; }
    return best ? laneById(best.lane) : CFG.lanes[0];
  }
  function pushSpot(lane) {
    const pk = pockets().find(function (p) { return p.tower.lane === lane.id; });
    if (pk) {
      const m = oppMain() || pk.tower;
      return { x: pk.tower.x + (m.x - pk.tower.x) * 0.3, y: pk.tower.y + 20 };
    }
    return bridgeHead(lane);
  }
  function unitScore(C) {
    return ((C.target === "building" ? 2 : 1) * (C.dmg / C.rate) * (C.count || 1)) + C.hp * (C.count || 1) / 30;
  }
  function bestPush(hand, main) {
    let best = null,
      bs = -1;
    for (const id of hand) {
      const C = card(id);
      if (C.spell) {
        // a spell is a push card only as the finisher on an awake main tower
        if (main && main.awake && main.hpSet && main.hp <= (C.towerDmg || 0) && bs < 1e6) { best = id; bs = 1e6; }
        continue;
      }
      const s = unitScore(C);
      if (s > bs) { bs = s; best = id; }
    }
    return best;
  }
  function bestCluster(units, radius) {
    let best = null,
      bn = -1;
    for (const a of units) {
      let n = 0,
        sx = 0,
        sy = 0;
      for (const b of units)
        if (Math.hypot(a.x - b.x, a.y - b.y) < radius) {
          const w = b.C.target === "building" ? 0.6 : 1; // the support behind the tank first
          n += w;
          sx += b.x * w;
          sy += b.y * w;
        }
      if (n > bn) { bn = n; best = { x: sx / n, y: sy / n, n: n }; }
    }
    return best;
  }
  function behindLead(lane) {
    let lead = null;
    for (const u of G.units)
      if (!u.dead && u.side === "player" && (SIDE || u.lane === lane.id) && (!lead || u.hp > lead.hp)) lead = u;
    if (!lead || !ourSide(lead)) return bridgeHead(lane);
    return clampMine(SIDE ? { x: lead.x - 70 * US, y: lead.y } : { x: lead.x, y: lead.y + 70 });
  }
  function resolveAt(at, id, laneId, threat) {
    const lane = laneById(laneId || (threat && threat[0] ? laneOf(threat[0].x, threat[0].y).id : pushLane().id));
    const C = card(id);
    if (Array.isArray(at)) return { x: at[0], y: at[1] };
    if (at === "pocket") return pushSpot(lane);
    if (at === "behindTank" || at === "behind") return behindLead(lane);
    if (at === "supportCluster" || at === "threat") {
      const list = threat && threat.length ? threat : laneThreat(lane.id);
      const cl = list.length ? bestCluster(list, C.radius || C.splash || 80) : null;
      if (!cl) return bridgeHead(lane);
      if (C.spell) return { x: cl.x, y: cl.y };
      // a unit answer lands between the threat and our tower
      const mine = G.towers.filter(function (t) { return t.alive && t.side === "player"; })
        .sort(function (a, b) { return Math.hypot(a.x - cl.x, a.y - cl.y) - Math.hypot(b.x - cl.x, b.y - cl.y); })[0];
      return clampMine(mine ? { x: cl.x + (mine.x - cl.x) * 0.45, y: cl.y + (mine.y - cl.y) * 0.45 } : cl);
    }
    if (at === "base") return bridgeHead(lane);
    return bridgeHead(lane);
  }
  function advancePlan(id) {
    const plan = CFG.bestPlan || [];
    // an answer step is done when its card (or alt) is played while its lane is threatened
    for (const s of plan) {
      if (!s.answer || G.planDone[plan.indexOf(s)]) continue;
      if ((s.card === id || (s.alt && s.alt.card === id)) && laneThreat(s.answer).length) {
        G.planDone[plan.indexOf(s)] = true;
        return;
      }
    }
    for (let i = 0; i < plan.length; i++) {
      if (plan[i].answer || G.planDone[i]) continue;
      if (plan[i].card === id) G.planDone[i] = true;
      return; // only the next push step
    }
  }
  function slotOf(id) {
    return G.hand.indexOf(id);
  }
  function computeHint() {
    const plan = CFG.bestPlan || [];
    let pick = null;
    // 1. an answer step for a threatened lane
    for (let i = 0; i < plan.length && !pick; i++) {
      const s = plan[i];
      if (!s.answer || G.planDone[i]) continue;
      const th = laneThreat(s.answer);
      if (!th.length) continue;
      if (slotOf(s.card) >= 0) pick = { card: s.card, at: resolveAt(s.at, s.card, s.answer, th) };
      else if (s.alt && slotOf(s.alt.card) >= 0) pick = { card: s.alt.card, at: resolveAt(s.alt.at, s.alt.card, s.answer, th) };
    }
    // 2. the next push step whose card is in hand (a step whose card left the hand is skipped); an answer step
    // still waiting for its push keeps its cost in reserve, so the push step shows "save for it" until both fit
    let reserve = 0;
    if (!pick && !threats().length)
      for (let i = 0; i < plan.length; i++) {
        const s = plan[i];
        if (G.planDone[i]) continue;
        if (s.answer) {
          const ids = [s.card].concat(s.alt ? [s.alt.card] : []).filter(function (id) { return slotOf(id) >= 0; });
          if (ids.length) reserve = Math.max(reserve, Math.min.apply(null, ids.map(function (id) { return card(id).cost; })));
          continue;
        }
        if (slotOf(s.card) < 0) {
          G.planDone[i] = true;
          continue;
        }
        pick = { card: s.card, at: resolveAt(s.at, s.card, s.lane) };
        break;
      }
    if (!pick) reserve = 0;
    // 3. by rule
    if (!pick) {
      const th = threats();
      if (th.length) {
        const spell = G.hand.find(function (id) { return card(id).spell; });
        const cl = spell ? bestCluster(th, card(spell).radius || 80) : null;
        const def = G.hand.filter(function (id) { return !card(id).spell && card(id).target !== "building"; })
          .sort(function (a, b) { return unitScore(card(b)) - unitScore(card(a)); })[0];
        if (spell && cl && cl.n >= 1.6) pick = { card: spell, at: { x: cl.x, y: cl.y } };
        else if (def) pick = { card: def, at: resolveAt("threat", def, null, th) };
        else if (spell) pick = { card: spell, at: { x: th[0].x, y: th[0].y } };
      }
      if (!pick) {
        const lane = pushLane(),
          main = oppMain(),
          id = bestPush(G.hand, main);
        if (id && card(id).spell) pick = { card: id, at: { x: main.x, y: main.y } };
        else if (id) pick = { card: id, at: pockets().length ? pushSpot(lane) : behindLead(lane) };
        else {
          // only spells in hand: the weakest opponent tower
          const tw = G.towers.filter(function (t) { return t.alive && t.side === "opponent"; }).sort(function (a, b) { return a.hp - b.hp; })[0];
          pick = { card: G.hand[0], at: tw ? { x: tw.x, y: tw.y } : bridgeHead(lane) };
        }
      }
    }
    const C = card(pick.card);
    if (!C.spell) pick.at = canDrop(C, pick.at.x, pick.at.y) ? pick.at : clampMine(pick.at);
    pick.slot = slotOf(pick.card);
    pick.cost = C.cost;
    pick.need = C.cost + reserve;
    pick.afford = G.energy >= pick.need;
    pick.tap = !!(P.input.tapSpawns && !C.spell);
    pick.x = pick.at.x;
    pick.y = pick.at.y;
    return pick;
  }

  // ---------- results ----------
  function mainPct() {
    const m = oppMain();
    return m ? Math.max(m.alive ? 1 : 0, Math.ceil((m.hp / m.max) * 100)) : 0;
  }
  // margin for tune.py: > 0 a win (share of the clock left when the main tower fell; 0 for a lead at the bell),
  // < 0 a near-fail (share of the main tower's HP left)
  function margin(kind, why) {
    const m = oppMain();
    if (kind === "win") return why === "mainDown" ? Math.round(((R.battleSeconds - G.t) / R.battleSeconds) * 1000) / 1000 : 0;
    return m && m.hpSet ? -Math.round((Math.max(0, m.hp) / m.max) * 1000) / 1000 : -1;
  }
  function finish(kind, why) {
    if (G.over) return;
    G.over = true;
    G.phase = "result";
    G.result = kind;
    G.why = why;
    const pct = mainPct(),
      o = { taken: G.taken, lost: G.lost, pct: pct };
    if (kind === "win" && why === "mainDown") {
      G.banner = { text: T.bigWin, color: "#ffe14d", s: 0 };
      G.sub = null;
    } else if (kind === "win") {
      G.banner = { text: fmt(T.leadWin, o), color: "#ffe14d", s: 0 };
      G.sub = fmt(T.mainLine, o);
    } else {
      G.banner = { text: T.close, color: "#ff8ac8", s: 0 };
      G.sub = fmt(T.closeLine, o) + "   " + fmt(T.mainLine, o);
    }
    PA.tween(G.banner, { s: 1 }, 0.5, { ease: "outBack", real: true });
    PA.setTimeScale(0.35, 0.15);
    PA.after(0.9, function () { PA.setTimeScale(1, 0.3); }, true);
    PA.audio.duck(0.12, R.endHold);
    PA.audio.play(kind === "win" ? "win" : "close", 1);
    PA.emit("result", { result: kind, why: why, taken: G.taken, lost: G.lost, mainPct: pct, margin: margin(kind, why),
      goodMoves: G.goodMoves, cards: G.cards, time: Math.round(G.t * 10) / 10 });
    PA.after(R.endHold, endCard, true);
  }
  function stopLine(text, sub, why) {
    G.over = true;
    G.phase = "result";
    G.result = "close";
    G.why = why;
    G.banner = { text: text, color: "#ffe14d", s: 0 };
    G.sub = sub;
    PA.tween(G.banner, { s: 1 }, 0.3, { ease: "outBack", real: true });
    PA.emit("result", { result: "close", why: why, taken: G.taken, lost: G.lost, mainPct: mainPct(), margin: margin("close", why), goodMoves: G.goodMoves });
    PA.after(why === "idle" ? 1.4 : 2.0, endCard, true);
  }
  function endCard() {
    G.phase = "end";
    G.banner = null;
    PA.audio.musicTo(0.25, 0.6);
    PA.emit("endcard", { result: G.result });
  }
  function playing() {
    return G.phase === "play";
  }

  // ---------- the default parts ----------
  function slotAt(x, y) {
    for (let i = 0; i < L.slots.length; i++) {
      const s = L.slots[i];
      if (x >= s.x && x <= s.x + s.w && y >= s.y - 10 && y <= s.y + s.h) return i;
    }
    return -1;
  }
  // input: tap a card, then the field; or drag the card onto the field. A grey card shows NEED n.
  PARTS.input.pickAndDrop = {
    down: function (x, y) {
      const i = slotAt(x, y);
      if (i >= 0) {
        if (G.energy < card(G.hand[i]).cost) {
          needText(i, card(G.hand[i]).cost);
          G.sel = -1;
          return;
        }
        G.sel = i;
        G.drag = { x: x, y: y, sx: x, sy: y, moved: false };
        PA.audio.play("pick", 0.5);
        return;
      }
      if (G.sel >= 0 && y < L.trayY) {
        const w = toWorld(x, y);
        if (play(G.sel, w.x, w.y)) G.sel = -1;
      }
    },
    move: function (x, y) {
      if (!G.drag) return;
      G.drag.x = x;
      G.drag.y = y;
      if (Math.hypot(x - G.drag.sx, y - G.drag.sy) > 14) G.drag.moved = true;
    },
    up: function (x, y) {
      const d = G.drag;
      G.drag = null;
      if (!d || !d.moved || G.sel < 0) return;
      if (y >= L.trayY) {
        G.sel = -1;
        return;
      }
      const w = toWorld(x, y);
      if (play(G.sel, w.x, w.y)) G.sel = -1;
    },
  };
  // input (tug of war): a tap on a unit card spawns it at the base; a spell is picked, then dropped on the field
  PARTS.input.tapToSpawn = {
    tapSpawns: true,
    down: function (x, y, api) {
      const i = slotAt(x, y);
      if (i >= 0) {
        const C = card(G.hand[i]);
        if (G.energy < C.cost) {
          needText(i, C.cost);
          return;
        }
        if (C.spell) {
          G.sel = i;
          G.drag = { x: x, y: y, sx: x, sy: y, moved: false };
          PA.audio.play("pick", 0.5);
          return;
        }
        const b = bridgeHead(CFG.lanes[0]);
        play(i, b.x, b.y + (rand() - 0.5) * 10);
        return;
      }
      if (G.sel >= 0 && y < L.trayY) {
        const w = toWorld(x, y);
        if (play(G.sel, w.x, w.y)) G.sel = -1;
      }
    },
    move: PARTS.input.pickAndDrop.move,
    up: PARTS.input.pickAndDrop.up,
  };
  // move: walk toward the target, crossing the river at the nearest bridge
  PARTS.move.laneWalk = function (u, dt) {
    const t = u.tgt,
      w = waypoint(u, t.x, t.y);
    const dx = w.x - u.x,
      dy = w.y - u.y,
      d = Math.hypot(dx, dy) || 1,
      sp = u.C.speed,
      st = Math.min(d, sp * dt);
    u.x += (dx / d) * st;
    u.y += (dy / d) * st;
    u.vx = (dx / d) * sp;
    u.vy = (dy / d) * sp;
  };
  // move (side view): along the lane toward the target, drifting back to the lane's line
  PARTS.move.straight = function (u, dt) {
    const t = u.tgt,
      lane = CFG.lanes[0],
      sp = u.C.speed;
    const dir = t.x > u.x ? 1 : -1;
    u.x += dir * sp * dt;
    u.y += ((lane ? lane.y : u.y) + (t.isTower ? 0 : t.y - (lane ? lane.y : u.y)) * 0.5 - u.y) * Math.min(1, dt * 3);
    u.vx = dir * sp;
    u.vy = 0;
  };
  // opponent: the config's script. Entries fire in order of readiness, paid from the opponent's own energy
  // (energyShare of the player's income, starting full); answers react once to the player's push in a lane
  PARTS.opponent.script = {
    init: function () {
      G.oe = OPP.energyMax || R.energy.max;
      G.script = (OPP.script || []).map(function (s) {
        return { s: s, ready: false, at: 0, fired: false, who: null };
      });
      G.oqueue = [];
    },
    update: function (dt) {
      const dbl = R.battleSeconds - G.t <= R.doubleAt;
      G.oe = Math.min(OPP.energyMax || R.energy.max, G.oe + R.energy.regen * (OPP.energyShare == null ? 1 : OPP.energyShare) * (dbl ? 2 : 1) * dt);
      for (const e of G.script) {
        if (e.ready || e.fired) continue;
        const w = e.s.when || {};
        let ok = true,
          who = null;
        if (w.t != null && G.t < w.t) ok = false;
        if (ok && (w.answer || w.playerCrossed)) {
          const ln = w.answer || w.playerCrossed;
          who = G.units.find(function (u) { return !u.dead && u.side === "player" && u.crossed && (SIDE || u.lane === ln); });
          if (!who) ok = false;
        }
        if (ok && w.playerBuildingTargeterOver) {
          who = G.units.find(function (u) { return !u.dead && u.side === "player" && u.C.target === "building" && !ourSide(u); });
          if (!who) ok = false;
        }
        if (ok && w.towerDown) {
          if (!G.towers.some(function (t) { return t.side === w.towerDown && !t.alive; })) ok = false;
        }
        if (ok) {
          e.ready = true;
          e.who = who;
          e.at = G.t + (e.s.delay != null ? e.s.delay : w.delay || 0);
          G.oqueue.push(e);
        }
      }
      // the head of the queue plays when its time comes and the opponent can pay; the rest wait their turn
      while (G.oqueue.length) {
        const e = G.oqueue[0];
        if (G.t < e.at || G.oe < card(e.s.card).cost) break;
        G.oqueue.shift();
        e.fired = true;
        G.oe -= card(e.s.card).cost;
        const p = oppSpot(e);
        if (card(e.s.card).spell) castSpell(e.s.card, "opponent", p.x, p.y);
        else spawn(e.s.card, "opponent", p.x, p.y, { lane: e.s.lane || laneOf(p.x, p.y).id });
        PA.emit("oppPlay", { card: e.s.card, why: e.s.why, x: Math.round(p.x), y: Math.round(p.y), t: Math.round(G.t * 10) / 10 });
      }
    },
  };
  function oppSpot(e) {
    const at = e.s.at,
      lane = e.s.lane ? laneById(e.s.lane) : null;
    if (Array.isArray(at)) return { x: at[0], y: at[1] };
    const m = oppMain();
    if (at === "inFrontOfIt" && e.who) return SIDE ? { x: e.who.x + 80 * US, y: e.who.y } : { x: e.who.x, y: e.who.y - 80 };
    if (at === "beforeMain" && m) {
      const down = G.towers.find(function (t) { return t.side === "opponent" && t.kind === "side" && !t.alive; });
      return { x: m.x + (down ? Math.sign(down.x - m.x) * 60 : 0), y: m.y + m.r + 50 };
    }
    if (at === "base" || at === "bridge") {
      if (SIDE) return { x: (m ? m.x - m.r : F.x1) - 40, y: (lane || CFG.lanes[0]).y };
      return { x: bridgeNear((lane || CFG.lanes[0]).x), y: (RIVER ? RIVER.y - RIVER.half - 40 : MID - 40) };
    }
    return m ? { x: m.x, y: m.y + m.r + 50 } : { x: W.w / 2, y: F.y0 + 80 };
  }
  // payoff: an opponent tower falls: slow motion, debris, shake, ducked music, the score ticks, TOWER DOWN!
  PARTS.payoff.towerDown = function (api, tw) {
    PA.setTimeScale(0.3, 0.1);
    PA.after(0.7, function () { PA.setTimeScale(1, 0.3); }, true);
    PA.shake(16, 0.5);
    PA.flash("#fff", 0.5, 0.35);
    wfx.burst(tw.x, tw.y - tw.h * 0.5, { n: 40, colors: SPARK, speed: 600, life: 1.0, size: 15, shape: "spark", additive: true });
    wfx.burst(tw.x, tw.y - tw.h * 0.4, { n: 30, colors: DUST, speed: 460, life: 1.1, size: 16, shape: "circle", lift: 180 });
    PA.audio.duck(0.15, 1.2);
    PA.audio.play("score", 0.9);
    const v = toView(tw.x, tw.y - tw.h * 0.6);
    G.flyers.push({ t: 0, sx: v.x, sy: v.y });
    if (tw.kind !== "main") showBanner(T.towerDown, "#ffe14d");
  };
  // win: the opponent's main tower falls (every tower pops: big win); at the bell a lead wins, level or behind is close
  PARTS.win.towersOrBell = function () {
    const m = oppMain();
    if (m && !m.alive) return { result: "win", why: "mainDown" };
    if (G.t >= R.battleSeconds) {
      const lead = G.taken > G.lost;
      return { result: lead && CFG.win.leadAtBell === "win" ? "win" : "close", why: "bell" };
    }
    return null;
  };
  // win: only the main tower counts
  PARTS.win.mainOnly = function () {
    const m = oppMain();
    if (m && !m.alive) return { result: "win", why: "mainDown" };
    if (G.t >= R.battleSeconds) return { result: "close", why: "bell" };
    return null;
  };

  const api = {
    get G() { return G; },
    CFG: CFG, rand: function () { return rand(); }, spawn: spawn, castSpell: castSpell, hurtUnit: hurtUnit, hurtTower: hurtTower,
    play: play, finish: finish, toView: toView, toWorld: toWorld, waypoint: waypoint, laneOf: laneOf, canDrop: canDrop,
    oppMain: oppMain, myMain: myMain, fx: wfx, ufx: ufx, hint: function () { return G.hint; },
  };

  function showBanner(text, color) {
    G.banner = { text: text, color: color, s: 0, small: true };
    PA.tween(G.banner, { s: 1 }, 0.4, { ease: "outBack", real: true });
    const bn = G.banner;
    PA.after(1.6, function () { if (G.banner === bn) G.banner = null; }, true);
  }

  // ---------- reset, start ----------
  function reset() {
    seed(CFG.seed);
    const deck = CFG.deck.slice();
    G = {
      t: 0, phase: "play", started: false, over: false, result: null, why: null,
      energy: R.energy.start, oe: 0, double: false,
      hand: deck.slice(0, 4), next: deck[4] || deck[0], queue: deck.slice(5),
      towers: makeTowers(), units: [], shots: [], spells: [], rings: [], flyers: [],
      taken: 0, lost: 0, dmg: 0, cards: 0, goodMoves: 0, planDone: {},
      sel: -1, drag: null, hint: null, threat: null, banner: null, sub: null,
      hookA: 1, hudA: 0, redFlash: 0, barPulse: 0, slotPop: {}, script: [], oqueue: [],
    };
    wfx.parts.length = wfx.texts.length = 0;
    ufx.parts.length = ufx.texts.length = 0;
    PA.setTimeScale(1);
    P.opponent.init(api);
    G.hint = computeHint();
    PA.resetEndCard();
  }
  function start() {
    G.started = true;
    PA.tween(G, { hookA: 0 }, 0.4, { delay: 0.2, real: true });
    PA.tween(G, { hudA: 1 }, 0.4, { real: true });
    PA.emit("play");
  }

  // ---------- update ----------
  function busy() {
    // the idle timer counts only while the player is the hold-up: energy at fullAt and none of their units alive
    if (!CFG.idle.holdWhileBusy) return false;
    const full = CFG.idle.fullAt === "max" ? R.energy.max : costliest();
    const mine = G.units.some(function (u) { return !u.dead && u.side === "player"; });
    return G.energy < full || mine;
  }
  function update(dt, rdt) {
    layout();
    ufx.update(rdt);
    for (const f of G.flyers) f.t += rdt;
    G.flyers = G.flyers.filter(function (f) { return f.t < 0.7; });
    G.redFlash = Math.max(0, G.redFlash - rdt * 2);
    G.barPulse = Math.max(0, G.barPulse - rdt);
    PA.idleHold(G.started && playing() && busy());
    if (G.phase === "end") {
      wfx.update(dt);
      return;
    }
    if (PA.idle().timeout && playing()) {
      if (!G.started) {
        G.result = null;
        endCard();
      } else stopLine(T.timeout, fmt(T.closeLine, { taken: G.taken, lost: G.lost }) + "   " + fmt(T.mainLine, { pct: mainPct() }), "idle");
      return;
    }
    if (!G.started) {
      // waiting: the clock is held, both sides frozen; the hint and the red half loop
      G.hint = computeHint();
      wfx.update(rdt);
      return;
    }
    if (playing()) {
      G.t += dt;
      const dbl = R.battleSeconds - G.t <= R.doubleAt;
      if (dbl && !G.double) {
        G.double = true;
        showBanner(T.double, "#e7a1ff");
        PA.audio.play("double", 0.8);
        PA.emit("double", { t: Math.round(G.t * 10) / 10 });
      }
      G.energy = Math.min(R.energy.max, G.energy + R.energy.regen * (dbl ? 2 : 1) * dt);
      P.opponent.update(dt, api);
      for (const u of G.units) if (!u.dead) unitUpdate(u, dt);
      separate();
      for (const tw of G.towers) towerFire(tw, dt);
      // firstCross: the main tower's HP is set when the player's first unit crosses the middle
      const m = oppMain();
      if (m && !m.hpSet && CFG.main.hpAt === "firstCross" && G.units.some(function (u) { return u.side === "player" && u.crossed; })) setMainHp(m);
      trackThreat();
    }
    for (const u of G.units) {
      const view = SIDE ? (u.side === "player" ? "r" : "l") : u.side === "player" ? "u" : "d";
      u.body.update(dt, u.vx, u.vy, view);
    }
    for (const s of G.shots) {
      const t = s.tgt;
      if (!valid(t)) { s.done = true; continue; }
      const ty = t.isTower ? t.y - t.h * 0.45 : t.y - t.C.h * US * 0.4;
      const dx = t.x - s.x,
        dy = ty - s.y,
        d = Math.hypot(dx, dy),
        st = s.speed * dt;
      if (d <= st + 6) {
        s.done = true;
        if (playing()) strike(t, s.dmg, s.side, s.splash, t.x, t.y);
      } else {
        s.x += (dx / d) * st;
        s.y += (dy / d) * st;
        s.a = Math.atan2(dy, dx);
      }
    }
    G.shots = G.shots.filter(function (s) { return !s.done; });
    for (const s of G.spells) {
      s.t += dt;
      if (s.t >= s.dur && !s.done) {
        s.done = true;
        if (playing()) landSpell(s);
      }
    }
    G.spells = G.spells.filter(function (s) { return !s.done; });
    for (const r of G.rings) r.t += dt;
    G.rings = G.rings.filter(function (r) { return r.t < 0.5; });
    G.units = G.units.filter(function (u) { return !u.dead; });
    for (const tw of G.towers) {
      tw.hitT = Math.max(0, tw.hitT - dt);
      tw.shown += (tw.hp - tw.shown) * Math.min(1, dt * 10);
    }
    if (playing()) {
      G.hint = computeHint();
      const w = P.win(api);
      if (w) {
        if (w.why === "mainDown") bigWin();
        finish(w.result, w.why);
      }
    }
    wfx.update(dt);
  }
  // PERFECT DEFENCE!: the opponent's push on our half is cleared after the player answered it, without losing a tower
  function trackThreat() {
    const th = threats().length;
    if (th && !G.threat) G.threat = { lost: G.lost, answered: false };
    if (!th && G.threat) {
      if (G.threat.answered && G.lost === G.threat.lost) {
        showBanner(T.counter, "#7dffb0");
        PA.audio.play("score", 0.7, 1.2);
        PA.emit("defence", { t: Math.round(G.t * 10) / 10 });
      }
      G.threat = null;
    }
  }
  function bigWin() {
    // every opponent tower pops
    for (const t of G.towers)
      if (t.side === "opponent" && t.alive) {
        t.alive = false;
        t.hp = 0;
        G.taken++;
        wfx.burst(t.x, t.y - t.h * 0.5, { n: 30, colors: SPARK, speed: 520, life: 1.0, size: 14, shape: "spark", additive: true });
      }
    for (const u of G.units) if (u.side === "opponent") hurtUnit(u, 1e9);
    PA.flash("#fff", 0.7, 0.5);
  }

  // ---------- draw ----------
  function hpBar(c, x, y, w, p, col, hh) {
    hh = hh || 9;
    D.rrect(c, x - w / 2, y, w, hh, hh / 2);
    c.fillStyle = "rgba(19,36,77,0.85)";
    c.fill();
    D.rrect(c, x - w / 2 + 2, y + 2, (w - 4) * Math.max(0, Math.min(1, p)), hh - 4, (hh - 4) / 2);
    c.fillStyle = col;
    c.fill();
  }
  function sideCol(side) {
    return side === "player" ? COL.player : COL.opponent;
  }
  function drawRedHalf(c, a) {
    if (a <= 0.01) return;
    c.save();
    c.globalAlpha = Math.min(1, a);
    c.fillStyle = COL.redHalf;
    c.beginPath();
    if (SIDE) c.rect(F.playerMaxX, F.y0, F.x1 - F.playerMaxX, F.y1 - F.y0);
    else {
      c.rect(F.x0, F.y0, F.x1 - F.x0, F.playerMinY - F.y0);
      for (const p of pockets()) {
        // holes (opposite winding) where a fallen tower opened the pocket
        c.moveTo(p.x0, p.y0);
        c.lineTo(p.x0, p.y1);
        c.lineTo(p.x1, p.y1);
        c.lineTo(p.x1, p.y0);
        c.closePath();
      }
    }
    c.fill("evenodd");
    if (a > 1) {
      // above 1: a second coat
      c.globalAlpha = Math.min(1, a - 1);
      c.fill("evenodd");
    }
    c.restore();
  }
  function drawTower(c, tw) {
    const k = tw.kick > 0 ? tw.kick / 0.15 : 0;
    c.fillStyle = "rgba(10,30,50,0.25)";
    c.beginPath();
    c.ellipse(tw.x, tw.y + 4, tw.r * 1.1, tw.r * 0.42, 0, 0, 7);
    c.fill();
    if (!tw.alive) {
      still(c, tw.rubble, tw.x, tw.y + tw.r * 0.35, tw.h * 0.5);
      return;
    }
    still(c, tw.image, tw.x, tw.y + tw.r * 0.35, tw.h, { sx: 1 + k * 0.04, sy: 1 - k * 0.05, tint: tw.hitT > 0 ? 0.6 : 0 });
    if (!tw.awake) {
      const zt = PA.realTime * 1.5;
      D.text(c, "z", tw.x + tw.r * 0.6 + Math.sin(zt) * 4, tw.y - tw.h - 4 - (zt % 1) * 14, { size: 22, color: "#ffffff" });
    }
    // no number before the battle, nor on a main tower whose honest HP is not set yet
    if (!G.started || !tw.hpSet) return;
    // on the arena the opponent's towers stand under the HUD: their bars go under the base
    const big = tw.kind === "main",
      bw = tw.r * (big ? 2.8 : 2.2),
      under = !SIDE && tw.side === "opponent",
      by = under ? tw.y + tw.r * 0.55 + 4 : tw.y - tw.h - 22;
    hpBar(c, tw.x, by, bw, tw.shown / tw.max, sideCol(tw.side), big ? 16 : 12);
    D.text(c, String(Math.ceil(tw.shown)), tw.x, under ? by + (big ? 30 : 26) : by - 12, { size: big ? 26 : 22, color: "#fff" });
  }
  function drawUnit(c, u) {
    const C = u.C,
      h = C.h * US,
      a = u.lunge > 0 ? Math.sin(u.lunge * Math.PI) * 10 * US : 0;
    const x = u.x + u.lungeX * a,
      y = u.y + u.lungeY * a - u.drop * 80 * US;
    // a ring under the unit in its side's colour: both sides share one body
    c.save();
    c.globalAlpha = 0.85 * (1 - u.drop);
    c.strokeStyle = sideCol(u.side);
    c.fillStyle = "rgba(10,30,50,0.22)";
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(u.x, u.y + 2, u.r * 1.05, u.r * 0.42, 0, 0, 7);
    c.fill();
    c.stroke();
    c.restore();
    const sq = u.squash * 0.18;
    u.body.draw(c, x, y + 2, { sx: 1 + sq, sy: 1 - sq });
    if (u.hitT > 0) {
      c.save();
      c.globalCompositeOperation = "lighter";
      u.body.draw(c, x, y + 2, { alpha: 0.45, sx: 1 + sq, sy: 1 - sq });
      c.restore();
    }
    if (u.hp < u.max) hpBar(c, u.x, y - h - 10, Math.max(30, u.r * 2), u.hp / u.max, sideCol(u.side));
    if (u.label > 0) {
      c.save();
      c.globalAlpha = Math.min(1, u.label * 2);
      plate(c, u.x, y - h - 30, C.name, 22, "#ffffff");
      c.restore();
    }
  }
  function drawShots(c) {
    for (const s of G.shots) {
      c.save();
      c.translate(s.x, s.y);
      c.rotate(s.a || 0);
      if (s.kind === "arrow") {
        c.strokeStyle = "#5a3a1a";
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(-14, 0);
        c.lineTo(10, 0);
        c.stroke();
        c.fillStyle = "#e9eef5";
        c.beginPath();
        c.moveTo(14, 0);
        c.lineTo(7, -4);
        c.lineTo(7, 4);
        c.closePath();
        c.fill();
      } else {
        const g = c.createRadialGradient(0, 0, 1, 0, 0, 9);
        g.addColorStop(0, "#fff3c4");
        g.addColorStop(1, s.side === "player" ? COL.player : COL.opponent);
        c.fillStyle = g;
        c.beginPath();
        c.arc(0, 0, 8, 0, 7);
        c.fill();
      }
      c.restore();
    }
    for (const s of G.spells) {
      const p = Math.min(1, s.t / s.dur),
        x = s.x0 + (s.x - s.x0) * p,
        y = s.y0 + (s.y - s.y0) * p - Math.sin(p * Math.PI) * 160;
      // the target ring while it flies
      c.save();
      c.globalAlpha = 0.5;
      c.strokeStyle = "#ffffff";
      c.lineWidth = 3;
      c.setLineDash([10, 8]);
      c.beginPath();
      c.ellipse(s.x, s.y, s.C.radius || 80, (s.C.radius || 80) * (SIDE ? 0.35 : 0.8), 0, 0, 7);
      c.stroke();
      c.restore();
      if (s.C.image && PA.img[s.C.image]) still(c, s.C.image, x, y + 30, 60);
      else {
        c.fillStyle = "#ff8a1f";
        c.beginPath();
        c.arc(x, y, 18, 0, 7);
        c.fill();
      }
    }
    for (const r of G.rings) {
      const p = r.t / 0.5;
      c.save();
      c.globalAlpha = 1 - p;
      c.strokeStyle = "#ffd23a";
      c.lineWidth = 8 * (1 - p) + 2;
      c.beginPath();
      c.ellipse(r.x, r.y, r.r * (0.4 + p * 0.7), r.r * (0.4 + p * 0.7) * (SIDE ? 0.35 : 0.8), 0, 0, 7);
      c.stroke();
      c.restore();
    }
  }
  function drawWorld(c) {
    const sh = PA.shakeOffset(),
      v = PA.view,
      im = PA.img[W.plate];
    // above and below the plate: its edge rows stretched (sky, ground), so tall screens never show a bare band
    if (im && im.width) {
      if (V.oy > 0) c.drawImage(im, 0, 0, im.width, 2, 0, 0, v.w, V.oy + 2);
      const bot = V.oy + W.h * V.k;
      if (bot < v.h) c.drawImage(im, 0, im.height - 2, im.width, 2, 0, bot - 2, v.w, v.h - bot + 2);
    }
    c.save();
    c.translate(V.ox + sh.x, V.oy + sh.y);
    c.scale(V.k, V.k);
    if (im && im.width) c.drawImage(im, 0, 0, W.w, W.h);
    // the red half: while a unit card is held, and flashing before the first touch
    const held = G.sel >= 0 && !card(G.hand[G.sel]).spell;
    // before the first touch the red half blinks (a 1 s cycle, strong enough to read as motion on a still screen)
    const pre = !G.started && playing() ? 1.8 * (0.5 + 0.5 * Math.cos(PA.realTime * Math.PI * 2)) : 0;
    drawRedHalf(c, Math.max(held ? 1 : 0, pre, G.redFlash));
    const list = [];
    for (const t of G.towers) list.push({ y: t.y, f: drawTower, o: t });
    for (const u of G.units) list.push({ y: u.y, f: drawUnit, o: u });
    list.sort(function (a, b) { return a.y - b.y; });
    for (const it of list) it.f(c, it.o);
    drawShots(c);
    wfx.draw(c);
    // the drop preview under a dragged card
    if (G.drag && G.drag.moved && G.sel >= 0 && G.drag.y < L.trayY) {
      const w = toWorld(G.drag.x, G.drag.y),
        C = card(G.hand[G.sel]),
        ok = canDrop(C, w.x, w.y);
      c.save();
      c.globalAlpha = 0.6;
      c.strokeStyle = ok ? "#ffffff" : "#ff4a4a";
      c.lineWidth = 4;
      c.beginPath();
      const rr = C.spell ? C.radius || 80 : 34;
      c.ellipse(w.x, w.y, rr, rr * (SIDE ? 0.35 : 0.8), 0, 0, 7);
      c.stroke();
      c.restore();
    }
    c.restore();
  }
  function panel(c, x, y, w, h) {
    D.rrect(c, x, y, w, h, h / 2);
    c.fillStyle = COL.panel;
    c.fill();
    c.strokeStyle = COL.panelEdge;
    c.lineWidth = 4;
    c.stroke();
  }
  function plate(c, x, y, str, size, color) {
    c.font = D.font(size);
    const w = c.measureText(str).width + size * 1.1,
      h = size * 1.45;
    D.rrect(c, x - w / 2, y - h / 2, w, h, h / 2.4);
    c.fillStyle = "rgba(19,36,77,0.78)";
    c.fill();
    c.strokeStyle = "rgba(255,255,255,0.7)";
    c.lineWidth = 4;
    c.stroke();
    D.text(c, str, x, y + size * 0.04, { size: size, color: color });
  }
  function drawHud(c) {
    const v = PA.view,
      w = v.w;
    c.globalAlpha = G.hudA;
    // score: towers taken - lost
    panel(c, 14, 14, 176, 60);
    const sc = PA.img[CFG.hud.score];
    if (sc && sc.width) c.drawImage(sc, 22, 20, 48, 48);
    D.text(c, String(G.taken), 100, 45, { size: 34, color: "#bfe3ff" });
    D.text(c, "-", 128, 45, { size: 30 });
    D.text(c, String(G.lost), 156, 45, { size: 34, color: "#ffc0c0" });
    // the clock, real seconds
    const left = Math.max(0, R.battleSeconds - G.t),
      red = left <= 10 && G.started;
    const mm = Math.floor(Math.ceil(left) / 60),
      ss = Math.ceil(left) % 60;
    panel(c, w / 2 - 80, 14, 160, 60);
    D.text(c, mm + ":" + (ss < 10 ? "0" : "") + ss, w / 2, 45, { size: 36, color: red ? "#ff6a6a" : "#ffffff" });
    if (G.double) {
      D.rrect(c, w / 2 + 52, 6, 50, 30, 12);
      c.fillStyle = "#b44dff";
      c.fill();
      D.text(c, "x2", w / 2 + 77, 22, { size: 20 });
    }
    c.globalAlpha = 1;
    for (const f of G.flyers) {
      const p = PA.ease.inQuad(Math.min(1, f.t / 0.7));
      const x = f.sx + (46 - f.sx) * p,
        y = f.sy + (44 - f.sy) * p - Math.sin(p * Math.PI) * 60;
      if (sc && sc.width) c.drawImage(sc, x - 18, y - 18, 36, 36);
    }
    // side view: the opponent's base bar under the HUD (on the arena it sits on the tower itself)
    const m = oppMain();
    if (SIDE && m && m.hpSet && m.alive && G.phase !== "end") {
      const bw = Math.min(420, w - 120),
        bx = w / 2 - bw / 2,
        by = 104;
      D.rrect(c, bx - 12, by - 30, bw + 24, 60, 18);
      c.fillStyle = "rgba(19,36,77,0.7)";
      c.fill();
      D.text(c, T.mainTower + "  " + Math.ceil(m.shown), w / 2, by - 12, { size: 22, color: "#ffd23a" });
      hpBar(c, w / 2, by + 4, bw, m.shown / m.max, COL.opponent, 18);
    }
    if (G.phase === "play") D.ctaPill(c, w - 200, 16, 186, 56);
  }
  function drawCard(c, id, x, y, w, h, o) {
    o = o || {};
    const C = card(id),
      ok = o.afford !== false;
    c.save();
    if (o.lift) c.translate(0, -o.lift);
    D.rrect(c, x, y, w, h, 14);
    c.fillStyle = ok ? "#2a4a8f" : "#3a4256";
    c.fill();
    c.lineWidth = o.sel ? 6 : 3;
    c.strokeStyle = o.sel ? "#ffe14d" : "rgba(255,255,255,0.75)";
    c.stroke();
    const im = PA.img[C.card];
    if (im && im.width) {
      const s = Math.min((w - 10) / im.width, (h - 10) / im.height);
      c.globalAlpha = ok ? 1 : 0.45;
      c.drawImage(im, x + w / 2 - (im.width * s) / 2, y + h / 2 - (im.height * s) / 2, im.width * s, im.height * s);
      c.globalAlpha = 1;
    }
    if (!ok) {
      D.rrect(c, x, y, w, h, 14);
      c.fillStyle = "rgba(40,44,60,0.45)";
      c.fill();
    }
    // the cost badge is code: an energy drop with the number
    const bx = x + 18,
      by = y + 18,
      r = o.small ? 14 : 19;
    c.fillStyle = ok ? COL.energy : "#7a7f8c";
    c.strokeStyle = "#fff";
    c.lineWidth = 3;
    c.beginPath();
    c.arc(bx, by, r, 0, 7);
    c.fill();
    c.stroke();
    D.text(c, String(C.cost), bx, by + 1, { size: o.small ? 18 : 24 });
    if (!o.small) D.text(c, C.name, x + w / 2, y + h - 16, { size: 20, color: ok ? "#fff" : "#c9cfdc" });
    c.restore();
  }
  function drawTray(c) {
    const v = PA.view;
    c.fillStyle = COL.tray;
    c.fillRect(0, L.trayY, v.w, v.h - L.trayY);
    c.fillStyle = "rgba(255,255,255,0.18)";
    c.fillRect(0, L.trayY, v.w, 3);
    // energy bar: one segment per point
    const b = L.bar,
      n = R.energy.max,
      e = G.energy;
    const ic = PA.img[CFG.hud.energy];
    if (ic && ic.width) c.drawImage(ic, b.x - 54, b.y - 10, 50, 50);
    D.rrect(c, b.x, b.y, b.w, b.h, b.h / 2);
    c.fillStyle = "rgba(5,10,30,0.8)";
    c.fill();
    const fw = (b.w - 6) * Math.min(1, e / n);
    if (fw > 1) {
      D.rrect(c, b.x + 3, b.y + 3, fw, b.h - 6, (b.h - 6) / 2);
      c.fillStyle = COL.energy;
      c.fill();
    }
    c.strokeStyle = "rgba(255,255,255,0.35)";
    c.lineWidth = 2;
    for (let i = 1; i < n; i++) {
      const x = b.x + 3 + ((b.w - 6) * i) / n;
      c.beginPath();
      c.moveTo(x, b.y + 4);
      c.lineTo(x, b.y + b.h - 4);
      c.stroke();
    }
    D.text(c, String(Math.floor(e)), b.x - 30, b.y + b.h / 2 + 1, { size: 26 });
    // the hint pulses the bar up to the cost of the card it points at
    const h = G.hint;
    if (h && !h.afford && G.started && playing()) {
      const x = b.x + 3 + ((b.w - 6) * Math.min(n, h.need)) / n,
        a = 0.5 + 0.5 * Math.sin(PA.realTime * 8);
      c.save();
      c.globalAlpha = 0.35 + 0.4 * a + G.barPulse * 0.3;
      D.rrect(c, b.x + 3 + fw, b.y + 3, Math.max(0, x - (b.x + 3 + fw)), b.h - 6, (b.h - 6) / 2);
      c.fillStyle = "#ffffff";
      c.fill();
      c.restore();
      c.strokeStyle = "#ffe14d";
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(x, b.y - 4);
      c.lineTo(x, b.y + b.h + 4);
      c.stroke();
    }
    // next card
    const nx = L.next;
    D.text(c, T.next, nx.x + nx.w / 2, nx.y - 14, { size: 18, color: "#c9d4ea", stroke: false });
    drawCard(c, G.next, nx.x + 10, nx.y + 10, nx.w - 20, nx.h - 30, { small: true, afford: G.energy >= card(G.next).cost });
    // the hand
    G.hand.forEach(function (id, i) {
      const s = L.slots[i];
      if (G.drag && G.drag.moved && G.sel === i) {
        c.globalAlpha = 0.35;
        drawCard(c, id, s.x, s.y, s.w, s.h, { afford: G.energy >= card(id).cost });
        c.globalAlpha = 1;
        return;
      }
      const pop = G.slotPop[i] || 0;
      drawCard(c, id, s.x, s.y + pop * 40, s.w, s.h, { afford: G.energy >= card(id).cost, sel: G.sel === i, lift: G.sel === i ? 16 : 0 });
    });
    if (G.drag && G.drag.moved && G.sel >= 0) {
      const s = L.slots[G.sel];
      c.globalAlpha = 0.85;
      drawCard(c, G.hand[G.sel], G.drag.x - s.w * 0.35, G.drag.y - s.h * 0.35, s.w * 0.7, s.h * 0.7, { small: true });
      c.globalAlpha = 1;
    }
  }
  function drawHook(c) {
    if (G.hookA <= 0.01) return;
    const v = PA.view,
      logo = PA.img[CFG.endcard.logo];
    c.globalAlpha = G.hookA;
    let by = 120;
    if (logo && logo.width) {
      const lw = Math.min(340, v.w * 0.5),
        lh = (lw * logo.height) / logo.width;
      c.drawImage(logo, v.w / 2 - lw / 2, 18 + Math.sin(PA.realTime * 3) * 4, lw, lh);
      by = 30 + lh + 30;
    }
    c.font = D.font(36);
    const bw = Math.min(v.w - 40, c.measureText(T.hook).width + 60),
      ps = 1 + Math.sin(PA.realTime * 4) * 0.06;
    c.save();
    c.translate(v.w / 2, by);
    c.scale(ps, ps);
    c.translate(-v.w / 2, -by);
    D.rrect(c, v.w / 2 - bw / 2, by - 30, bw, 60, 26);
    const g = c.createLinearGradient(0, by - 30, 0, by + 30);
    g.addColorStop(0, COL.hook[0]);
    g.addColorStop(1, COL.hook[1]);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = PA.cfg.ink || COL.ink;
    c.lineWidth = 5;
    c.stroke();
    D.text(c, T.hook, v.w / 2, by + 2, { size: 36 });
    c.restore();
    c.globalAlpha = 1;
  }
  function drawHint(c) {
    if (!playing()) return;
    if (!PA.idle().hint && G.started) return;
    if (G.drag) return;
    const h = G.hint;
    if (!h || h.slot < 0) return;
    const s = L.slots[h.slot],
      from = { x: s.x + s.w / 2, y: s.y + s.h * 0.45 };
    if (G.started && !h.afford) {
      // save for it: the hand taps the card while the bar pulses up to its cost
      D.hintHand(c, from, null, { period: 1.4 });
      return;
    }
    if (h.tap) {
      D.hintHand(c, from, null, { period: 1.4 });
      return;
    }
    const to = toView(h.x, h.y);
    if (G.sel === h.slot) D.hintHand(c, to, null, { period: 1.4 });
    else D.hintHand(c, from, to, { period: 1.4 });
  }
  function drawOverlays(c) {
    const v = PA.view;
    if (G.banner) {
      const b = G.banner;
      c.save();
      c.translate(v.w / 2, v.h * (b.small ? 0.3 : 0.4));
      c.scale(b.s, b.s);
      plate(c, 0, 0, b.text, b.small ? 52 : 72, b.color);
      if (!b.small && G.sub) plate(c, 0, 84, G.sub, 30, "#ffffff");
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
        hero: !win && G.result && E.heroLose ? E.heroLose : E.hero,
        title: win ? (G.why === "mainDown" ? T.bigWin : fmt(T.leadWin, { taken: G.taken, lost: G.lost })) : G.result ? T.close : T.hook,
        titleColor: win ? "#ffd23a" : G.result ? "#ff8ac8" : "#ffe14d",
        tagline: T.endTagline,
        stats: G.started
          ? [{ label: T.stats[0], value: String(G.taken) }, { label: T.stats[1], value: String(G.cards) }, { label: T.stats[2], value: String(Math.round(G.dmg)) }]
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
    drawTray(c);
    drawHud(c);
    drawHook(c);
    drawHint(c);
    drawOverlays(c);
    ufx.draw(c);
  }

  // ---------- input ----------
  function onDown(x, y) {
    if (!playing()) return;
    if (!G.started) start();
    P.input.down(x, y, api);
  }
  function onMove(x, y) {
    if (playing() && P.input.move) P.input.move(x, y, api);
  }
  function onUp(x, y) {
    if (playing() && P.input.up) P.input.up(x, y, api);
    else G.drag = null;
  }

  // ---------- boot ----------
  // only what the recording shows: a card whose tray image or unit art is missing leaves the level (the deck, the
  // opponent's script and the hint's plan), and the battle runs without it (PA.leaveOut). The plate, every tower and
  // its rubble, and a full hand (4 cards plus the next) are core (PA.coreArt): without them this preset is not the game
  function fitLevel() {
    const artOk = function (C) {
      if (!PA.hasArt(C.card)) return false;
      if (C.spell) return PA.hasArt(C.image);
      const sp = C.sprite || {};
      if (sp.sheet && window.PA_SHEETS[sp.sheet]) return true;
      const names = Object.assign({}, sp.sheet ? { u: sp.sheet + "Back", d: sp.sheet + "Front" } : {}, sp.images || {});
      if (sp.image) names.u = names.u || sp.image;
      return Object.keys(names).length > 0 && Object.keys(names).every(function (k) { return PA.hasArt(names[k]); });
    };
    const gone = {};
    Object.keys(CFG.cards).forEach(function (id) {
      if (artOk(CFG.cards[id])) return;
      gone[id] = 1;
      PA.leaveOut("card " + id, CFG.cards[id].card);
    });
    const core = [[CFG.world.plate, "the arena plate"]];
    Object.keys(CFG.towers).forEach(function (t) {
      const T0 = CFG.towers[t];
      core.push([T0.image, "tower " + t]);
      if (T0.rubble) core.push([T0.rubble, "tower " + t + "'s rubble"]);
    });
    const deck = CFG.deck.filter(function (id) { return !gone[id]; });
    if (deck.length < 5) core.push(["", "a full hand: " + deck.length + " cards with art, the hand needs 5"]);
    else {
      CFG.deck = deck;
      CFG.opponent.script = CFG.opponent.script.filter(function (st) { return !gone[st.card]; });
      if (CFG.bestPlan)
        CFG.bestPlan = CFG.bestPlan.filter(function (st) {
          if (st.alt && gone[st.alt.card]) delete st.alt;
          return !gone[st.card];
        });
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
      layout();
      reset();
    },
    resize: layout,
    update: update,
    draw: draw,
    onDown: onDown,
    onMove: onMove,
    onUp: onUp,
    // QA snapshot: read by qa_bot.py and scripts/tune.py; every target in client px
    qa: function () {
      const v = PA.view,
        h = G.hint;
      const slotC = function (i) {
        const s = L.slots[i];
        return PA.toClient(s.x + s.w / 2, s.y + s.h / 2);
      };
      const count = function (side) {
        return G.units.filter(function (u) { return !u.dead && u.side === side; }).length;
      };
      return {
        phase: G.phase, t: G.t, progress: G.started ? Math.round(G.t * 100) / 100 : 0, started: G.started,
        clock: Math.max(0, R.battleSeconds - G.t), energy: Math.round(G.energy * 100) / 100, double: G.double,
        hand: G.hand.map(function (id, i) {
          const q = slotC(i);
          return { card: id, cost: card(id).cost, spell: !!card(id).spell, afford: G.energy >= card(id).cost, x: q.x, y: q.y };
        }),
        next: G.next,
        towers: G.towers.map(function (t) {
          return { id: t.id, side: t.side, kind: t.kind, hp: Math.round(t.hp), max: t.max, alive: t.alive, awake: t.awake };
        }),
        score: { taken: G.taken, lost: G.lost },
        units: { player: count("player"), opponent: count("opponent") },
        hint: h && h.slot >= 0 ? (function () {
          const s = slotC(h.slot),
            d = toClient(h.x, h.y);
          return { card: h.card, slot: h.slot, cost: h.cost, need: h.need, afford: h.afford, tap: h.tap, sx: s.x, sy: s.y, x: d.x, y: d.y };
        })() : null,
        lanes: CFG.lanes.map(function (l) {
          const p = bridgeHead(l),
            q = toClient(p.x, p.y + (SIDE ? 0 : 60));
          return { id: l.id, x: q.x, y: q.y };
        }),
        goodMoves: G.goodMoves, cards: G.cards, result: G.result, why: G.why, scale: v.s,
        cta: PA.toClient(v.w / 2, v.h * 0.76 + 58),
      };
    },
  };
  window.__game = game;
  PA.boot(window.GAME_CFG, game);
})();
