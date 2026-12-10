/* Tower defense preset: tap a pad to build or upgrade, towers fire on their own, a boss settles it.
 * A level is data: config.json (window.PRESET_CONFIG, merged over DEFAULTS below: objects merge, arrays replace).
 * Never autoplay: before the first touch the clock is held, the first wave marches in place, the next good pad
 * glows and the hand loops a tap on it. Nothing builds or upgrades for the player. Three endings: the boss
 * (goal), rules.timeCap after the first touch, 10 s without input (straight to the end card when untouched).
 *
 * Replaceable parts (config.parts names one of each; a project adds its own in src/parts.js as
 * window.PRESET_PARTS = {move: {zigzag: function (e, dt, api) {...}}}):
 *   input   tapPads        onDown(x, y, api), hint(api) -> {x, y} | null
 *   move    followPath     (enemy, dt, api): advance one enemy along its route
 *   spawn   waves          {init(api), update(dt, api)}: preplaced units, waves, the boss
 *   payoff  bossDown       (api): the signature moment when the boss falls
 *   win     bossOrHearts   (api) -> null | {result: 'win' | 'close', why}; also "survive" (no boss)
 * Sprites: every unit, tower, goal and helper is a still (plain tweens, or PA.actor procedural motion through a
 * one-cell sheet built here). A unit type may name a prep_assets "sheets" entry instead: {sheet: "crab"}.
 * Runs on runtime/runtime.js (window.PA).
 */
(function () {
  "use strict";
  const D = PA.draw;

  // ---------- config: every tunable, overridden by config.json ----------
  const DEFAULTS = {
    seed: 7, // the level's random offsets come from this seed, so tuning and QA runs repeat
    world: { w: 720, h: 1280, plate: "bg", cropY: 0.75, ellipse: 0.8 }, // plate units; ranges are ellipses (camera)
    rules: {
      timeCap: 46, // seconds of play after the first touch
      startCoins: 100,
      hearts: 20,
      reward: 8, // coins per kill (enemy types may set their own)
      upgradeCost: 60, // default; a tower may set upgrade: n or [n per level]
      hitRadius: 78, // tap distance to a pad, logical px
      endHold: 2.3, // seconds the result shows before the end card
      bossSlowAt: 170, // px from the goal: 0.6x slow motion for the boss's last stretch
    },
    // difficulty multipliers (scripts/tune.py writes good and careless)
    difficulty: {
      waveHp: 1, // every wave's HP
      speed: 1, // every enemy's speed
      good: 1.0, // boss HP = simulated damage x good, for a player with >= goodMoves own good moves
      careless: 1.4, // ... x careless otherwise (untouched, one tap, random taps)
      goodMoves: 3, // taps that did what the hint would have pointed at
    },
    parts: { input: "tapPads", move: "followPath", spawn: "waves", payoff: "bossDown", win: "bossOrHearts" },
    // paths: [{id, points: [[x, y], ...]}], traced on the plate; the first point is the entry, the last the goal
    paths: [],
    goal: { x: 360, y: 1040, h: 176, image: "goal" },
    // helper: optional defender at the goal, {x, y, h, image, imageSad, attack: {range, rate, dmg, kind}};
    //   attack: null (or rate 0) is a passive helper that only stands there and reacts (happy, sad)
    helper: null,
    // pads: [{x, y, tower, prebuilt}]: one fixed tower type per pad, shown as a ghost
    pads: [],
    // towers: id -> {cost, upgrade, attack: single | splash | slow | chain | beam, air (default true),
    //   levels: [{range, rate, dmg, targets, splash, splashDmg, slow, slowT, jumps, jumpRange, falloff}],
    //   sprite: {images: [per level], h: [per level], up: [per level], muzzle, muzzleUp, flip (default true), tint},
    //   shot: {color, size, dur, arc}}
    towers: {},
    // enemies: id -> {hp, speed, size, armour, flying, splits: {into, count}, boss, reward, damage,
    //   sprite: {image | images: [2 frames] | sheet, tint, faces: r | d, motion: {step, bob, tilt, squash, shadow}}}
    enemies: {},
    // preplaced: [{enemy, count, from, spacing, hp, path}]: on the path at frame 0. `from` is the front unit's distance
    //   along the path in px; the rest queue behind it, `spacing` apart, toward the entry. Leave `from` out to start the
    //   queue at the entry: from = (count - 1) x spacing
    preplaced: [],
    waves: [], // [{at, enemy, count, gap, hp, path, wave}]: path = id | "alternate" | "all"; entries sharing a wave number mix types
    boss: null, // {enemy, at, path, minHp}: HP = max(minHp, simulated damage) x good | careless
    bestOrder: null, // [["build", pad], ["up", pad], ...] for the hint; null = computed from path coverage
    text: {
      hook: "HOLD THE BASE!",
      tapToBuild: "TAP TO BUILD",
      wave: "WAVE",
      finalWave: "FINAL WAVE!",
      bossWarn: "BOSS!",
      bossName: "BOSS",
      win: "BASE HELD!",
      close: "SO CLOSE!",
      timeUp: "TIME'S UP!",
      timeout: "TIME OUT!",
      need: "NEED",
      levelUp: "LEVEL 2!",
      units: "ENEMIES",
      leaked: "THEY GOT THROUGH",
      statKills: "DEFEATED",
      statHearts: "HEARTS",
      statTowers: "TOWERS",
    },
    colors: { panel: "rgba(19,36,77,0.88)", panelEdge: "#8fe7ff", hook: ["#ffb13d", "#ff6a3c"], range: "#ffffff" },
    hud: { coin: "coin", heart: "heart" },
    endcard: { logo: "logo", hero: "helper", heroLose: "helperSad" },
    sounds: {}, // name -> token; the engine plays shot, pop, build, upgrade, boss, hit, win, close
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
    ELL = CFG.world.ellipse;
  const SPARK = ["#ffffff", "#ffe66b", "#ffd23a", "#9ff3ff", "#ff9ad0"];
  const SOFT = ["#e9fbff", "#b8f1ff", "#7fe0ff", "#ffffff"];
  let rand = Math.random;
  function seed(s) {
    rand = function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- paths ----------
  function buildRoute(id, P) {
    const pts = [];
    const pt = function (i) {
      return P[Math.max(0, Math.min(P.length - 1, i))];
    };
    for (let i = 0; i < P.length - 1; i++) {
      const p0 = pt(i - 1),
        p1 = pt(i),
        p2 = pt(i + 1),
        p3 = pt(i + 2);
      for (let k = 0; k < 8; k++) {
        const t = k / 8,
          t2 = t * t,
          t3 = t2 * t;
        const f = function (a, b, c, d) {
          return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        };
        pts.push({ x: f(p0[0], p1[0], p2[0], p3[0]), y: f(p0[1], p1[1], p2[1], p3[1]), d: 0 });
      }
    }
    pts.push({ x: P[P.length - 1][0], y: P[P.length - 1][1], d: 0 });
    for (let i = 1; i < pts.length; i++)
      pts[i].d = pts[i - 1].d + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    return { id: id, pts: pts, len: pts[pts.length - 1].d };
  }
  const ROUTES = {},
    AIR = {};
  CFG.paths.forEach(function (p) {
    ROUTES[p.id] = buildRoute(p.id, p.points);
    // flyers cross straight from the entry to the goal
    AIR[p.id] = buildRoute(p.id + ":air", [p.points[0], p.points[p.points.length - 1]]);
  });
  const PATH_IDS = CFG.paths.map(function (p) {
    return p.id;
  });
  // waves are numbered 1..N; entries without a number are their own wave, in order
  const WAVE_NO = CFG.waves.map(function (w, i) {
    return w.wave || i + 1;
  });
  const N_WAVES = Math.max.apply(null, [1].concat(WAVE_NO));
  function at(route, d) {
    const P = route.pts;
    d = Math.max(0, Math.min(route.len, d));
    let lo = 0,
      hi = P.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (P[m].d <= d) lo = m;
      else hi = m;
    }
    const a = P[lo],
      b = P[hi],
      t = (d - a.d) / (b.d - a.d || 1);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, dx: b.x - a.x, dy: b.y - a.y };
  }
  function lvl(tw) {
    const L = CFG.towers[tw.type].levels;
    return L[Math.min(L.length, Math.max(1, tw.level)) - 1];
  }
  function inRange(tw, x, y, range) {
    const r = range != null ? range : lvl(tw).range,
      dx = x - tw.x,
      dy = (y - tw.y) / ELL;
    return dx * dx + dy * dy <= r * r;
  }
  // how far along any path a pad sits (0 = entry, 1 = goal): used by the careless bot and the computed hint order
  function padPathPos(p) {
    let best = 1e9,
      pos = 0;
    PATH_IDS.forEach(function (id) {
      const r = ROUTES[id];
      for (const q of r.pts) {
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < best) {
          best = d;
          pos = q.d / r.len;
        }
      }
    });
    return pos;
  }

  // ---------- view mapping (cover-scale the plate, keep the goal in view) ----------
  const V = { k: 1, ox: 0, oy: 0 };
  function layout() {
    const v = PA.view,
      W = CFG.world;
    V.k = Math.max(v.w / W.w, v.h / W.h);
    V.ox = (v.w - W.w * V.k) / 2;
    V.oy = -(W.h * V.k - v.h) * W.cropY;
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

  // ---------- bodies: a still, two stills, or a sheet, all through PA.actor ----------
  window.PA_SHEETS = window.PA_SHEETS || {};
  const tinted = {};
  function tintImg(name, tint) {
    const key = name + "~" + tint;
    if (tinted[key]) return key;
    const im = PA.img[name],
      cv = document.createElement("canvas");
    cv.width = im.width;
    cv.height = im.height;
    const c = cv.getContext("2d");
    c.drawImage(im, 0, 0);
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
    if (o.flip) c.scale(-1, 1);
    if (o.sx || o.sy) c.scale(o.sx || 1, o.sy || 1);
    if (o.alpha != null) c.globalAlpha = o.alpha;
    c.drawImage(im, -w / 2, -h, w, h);
    if (o.tint) {
      c.globalCompositeOperation = "lighter"; // hit flash: brighten only the sprite's own pixels
      c.globalAlpha = Math.min(1, o.tint) * 0.7;
      c.drawImage(im, -w / 2, -h, w, h);
    }
    c.restore();
  }

  let G;
  const wfx = PA.makeFx(),
    ufx = PA.makeFx();
  const PARTS = { input: {}, move: {}, spawn: {}, payoff: {}, win: {} };
  let P = {}; // the chosen parts

  // ---------- enemies ----------
  function makeEnemy(type, pathId, d, hp) {
    const E = CFG.enemies[type];
    if (!E) throw new Error("no enemy type " + type);
    const route = (E.flying ? AIR : ROUTES)[pathId] || ROUTES[PATH_IDS[0]];
    const h = (hp == null ? E.hp : hp) * (E.boss ? 1 : DIFF.waveHp);
    const e = { type: type, E: E, route: route, d: d, off: E.boss ? 0 : (rand() - 0.5) * 18, hp: h, max: h,
      slow: 0, slowK: 1, hitT: 0, dead: false, x: 0, y: 0, vx: 0, vy: 0, boss: !!E.boss };
    e.body = makeBody(E.sprite, E.size || 60, rand() * 4);
    place(e);
    return e;
  }
  function place(e) {
    const p = at(e.route, Math.max(0, e.d)),
      n = Math.hypot(p.dx, p.dy) || 1;
    e.tx = p.dx / n;
    e.ty = p.dy / n;
    e.x = p.x - e.ty * e.off;
    e.y = p.y + e.tx * e.off;
  }
  function addEnemy(type, pathId, d, hp) {
    const e = makeEnemy(type, pathId, d, hp);
    G.enemies.push(e);
    return e;
  }
  function kill(e) {
    e.dead = true;
    if (e.boss) return;
    G.kills++;
    G.coins += e.E.reward == null ? R.reward : e.E.reward;
    wfx.burst(e.x, e.y - 22, { n: 10, colors: SOFT, speed: 260, life: 0.6, size: 11, shape: "circle", lift: 120 });
    wfx.burst(e.x, e.y - 22, { n: 6, colors: SPARK, speed: 300, life: 0.45, size: 11, shape: "spark", additive: true });
    const v = toView(e.x, e.y - 20);
    G.flyers.push({ t: 0, sx: v.x, sy: v.y });
    PA.audio.play("pop", 0.55, 0.9 + rand() * 0.35);
    if (e.E.splits && !G.wipe)
      for (let i = 0; i < e.E.splits.count; i++) {
        const k = addEnemy(e.E.splits.into, e.route.id.split(":")[0], e.d - 8 - i * 14);
        k.off = (i - (e.E.splits.count - 1) / 2) * 16;
      }
  }
  function armour(e, dmg) {
    const a = e.E.armour || 0;
    return a ? Math.max(dmg * 0.2, dmg - a) : dmg;
  }
  function damage(e, dmg) {
    if (e.dead) return;
    if (e.boss && G.phase !== "boss") return;
    e.hp -= armour(e, dmg);
    e.hitT = 0.1;
    if (e.boss && rand() < 0.5)
      wfx.text(e.x + (rand() - 0.5) * 80, e.y - (e.E.size || 170) * 0.9, String(Math.round(dmg * 25 + rand() * 9)), { size: 30 });
    if (e.hp <= 0) {
      if (e.boss) api.bossDefeated();
      else kill(e);
    }
  }

  // ---------- towers ----------
  function helperAttacks() {
    const A = CFG.helper && CFG.helper.attack;
    return !!(A && A.rate > 0 && A.range > 0);
  }
  function towerDef(tw) {
    const A = CFG.helper && (CFG.helper.attack || { range: 0, rate: 0, dmg: 0 });
    return tw.helper ? { attack: A.kind || "single", air: true, levels: [A], shot: CFG.helper.shot || {} } : CFG.towers[tw.type];
  }
  function stats(tw) {
    return tw.helper ? CFG.helper.attack || { range: 0, rate: 0, dmg: 0 } : lvl(tw);
  }
  function canHit(tw, e) {
    return !(e.E.flying && towerDef(tw).air === false);
  }
  function targets(tw) {
    const L = stats(tw),
      out = [];
    const b = G.boss;
    if (b && !b.dead && b.d > 0 && G.phase === "boss" && canHit(tw, b) && inRange(tw, b.x, b.y, L.range)) out.push(b); // the boss first
    const rest = G.enemies
      .filter(function (e) {
        return !e.dead && !e.boss && e.d > 10 && canHit(tw, e) && inRange(tw, e.x, e.y, L.range);
      })
      .sort(function (a, c) {
        return c.d / c.route.len - a.d / a.route.len; // furthest along first
      });
    if (towerDef(tw).attack === "slow")
      rest.sort(function (a, c) {
        return (a.slow > 0) - (c.slow > 0) || c.d / c.route.len - a.d / a.route.len;
      });
    return out.concat(rest);
  }
  function muzzle(tw) {
    if (tw.helper) return { x: tw.x - 30, y: tw.y - CFG.helper.h * 0.55 };
    const S = CFG.towers[tw.type].sprite || {},
      L = tw.level - 1,
      h = (S.h || [100])[Math.min(L, (S.h || [100]).length - 1)];
    const m = (tw.up && S.muzzleUp ? S.muzzleUp : S.muzzle || [])[L];
    if (!m) return { x: tw.x, y: tw.y - h * 0.55 };
    const im = PA.img[towerImg(tw)],
      w = im && im.width ? (h * im.width) / im.height : h;
    return { x: tw.x + (m[0] - 0.5) * w * (tw.flip < 0 ? -1 : 1), y: tw.y + 16 - h + m[1] * h };
  }
  function towerImg(tw) {
    const S = CFG.towers[tw.type].sprite || {},
      L = tw.level - 1;
    const list = tw.up && S.up ? S.up : S.images;
    return imgName(list[Math.min(L, list.length - 1)], S.tint);
  }
  function fire(tw) {
    const Td = towerDef(tw),
      L = stats(tw),
      list = targets(tw);
    if (!list.length) return false;
    const t0 = list[0];
    tw.flip = t0.x < tw.x ? -1 : 1;
    if (!tw.helper && (CFG.towers[tw.type].sprite || {}).up) {
      const dy = t0.y - (t0.boss ? 60 : 20) - tw.y; // up view when the target is clearly above (hysteresis)
      if (!tw.up && dy < -30) tw.up = true;
      else if (tw.up && dy > -10) tw.up = false;
    }
    tw.kick = 0.16;
    const top = muzzle(tw),
      kind = Td.attack;
    if (kind === "chain") {
      let cur = t0,
        dmg = L.dmg,
        from = top;
      const hit = [];
      for (let j = 0; j <= (L.jumps || 2) && cur; j++) {
        hit.push(cur);
        G.bolts.push({ x1: from.x, y1: from.y, x2: cur.x, y2: cur.y - 24, t: 0.16, color: (Td.shot || {}).color || "#bfe9ff" });
        damage(cur, dmg);
        dmg *= L.falloff == null ? 0.7 : L.falloff;
        from = { x: cur.x, y: cur.y - 24 };
        const c0 = cur;
        cur = G.enemies
          .filter(function (e) {
            return !e.dead && hit.indexOf(e) < 0 && Math.hypot(e.x - c0.x, e.y - c0.y) < (L.jumpRange || 120);
          })
          .sort(function (a, c) {
            return Math.hypot(a.x - c0.x, a.y - c0.y) - Math.hypot(c.x - c0.x, c.y - c0.y);
          })[0];
      }
    } else {
      const n = kind === "single" ? L.targets || 1 : 1,
        sh = Td.shot || {};
      for (let i = 0; i < Math.min(n, list.length); i++)
        G.shots.push({ kind: kind, x: top.x, y: top.y, sx: top.x, sy: top.y, tgt: list[i], t: 0, dur: sh.dur || 0.3,
          arc: sh.arc == null ? (kind === "splash" ? 70 : 0) : sh.arc, size: (sh.size || 10) * (tw.level > 1 ? 1.25 : 1),
          color: sh.color || (kind === "slow" ? "rgba(200,245,255,0.6)" : kind === "splash" ? "#ff9a3c" : "#ffffff"), L: L });
    }
    PA.audio.play("shot", (Td.shot || {}).vol || 0.25, (Td.shot || {}).pitch || 1);
    return true;
  }
  function land(s) {
    const e = s.tgt,
      L = s.L;
    if (s.kind === "splash") {
      wfx.burst(s.x, s.y, { n: 8, colors: [s.color, "#ffd23a", "#fff"], speed: 220, life: 0.35, size: 10, shape: "spark", additive: true });
      for (const o of G.enemies)
        if (o !== e && !o.dead && !o.boss && Math.hypot(o.x - s.x, (o.y - s.y) / ELL) < (L.splash || 46)) damage(o, L.dmg * (L.splashDmg == null ? 0.5 : L.splashDmg));
    } else if (s.kind === "slow") {
      wfx.burst(s.x, s.y, { n: 6, colors: SOFT, speed: 140, life: 0.4, size: 9, shape: "circle" });
      if (!e.dead) {
        e.slow = L.slowT || 1.5;
        e.slowK = L.slow || 0.5;
      }
    }
    damage(e, L.dmg);
  }
  function beams(dt) {
    for (const tw of activeTowers()) {
      if (towerDef(tw).attack !== "beam") continue;
      const L = stats(tw);
      if (tw.beam && (tw.beam.dead || !inRange(tw, tw.beam.x, tw.beam.y, L.range))) tw.beam = null;
      if (!tw.beam) tw.beam = targets(tw)[0] || null;
      if (!tw.beam) continue;
      tw.flip = tw.beam.x < tw.x ? -1 : 1;
      damage(tw.beam, L.dmg * L.rate * dt);
      tw.beamSnd = (tw.beamSnd || 0) - dt;
      if (tw.beamSnd <= 0) {
        tw.beamSnd = 0.5;
        PA.audio.play("shot", 0.15, 1.6);
      }
    }
  }
  function activeTowers() {
    const l = G.pads.filter(function (p) {
      return p.level > 0;
    });
    if (G.helper) l.push(G.helper);
    return l;
  }

  // ---------- economy and hint ----------
  function upCost(p) {
    const Td = CFG.towers[p.type],
      u = Td.upgrade == null ? R.upgradeCost : Td.upgrade;
    return Array.isArray(u) ? u[p.level - 1] : u;
  }
  function nextCost(p) {
    const n = CFG.towers[p.type].levels.length;
    return p.level === 0 ? CFG.towers[p.type].cost : p.level < n ? upCost(p) : Infinity;
  }
  // a hint step is done once its pad reaches the step's level (build = 1, each "up" one more)
  function done(a) {
    return G.pads[a.pad].level >= a.level;
  }
  // the order a good player builds in: config.bestOrder, or pads by how much of the late path they cover
  function computeBest() {
    if (CFG.bestOrder) return levels(CFG.bestOrder);
    const score = CFG.pads.map(function (p, i) {
      const Td = CFG.towers[p.tower],
        r = Td.levels[0].range;
      let s = 0;
      PATH_IDS.forEach(function (id) {
        const route = ROUTES[id];
        for (const q of route.pts) {
          const dx = q.x - p.x,
            dy = (q.y - p.y) / ELL;
          if (dx * dx + dy * dy <= r * r) s += 0.5 + q.d / route.len;
        }
      });
      return { i: i, s: s * (Td.levels[0].dmg * Td.levels[0].rate + 0.5) / Math.sqrt(Td.cost) };
    }).sort(function (a, b) {
      return b.s - a.s;
    });
    const out = [];
    score.forEach(function (q, k) {
      if (!CFG.pads[q.i].prebuilt) out.push(["build", q.i]);
      if (k === 1) out.push(["up", score[0].i]);
    });
    score.forEach(function (q) {
      if (CFG.towers[CFG.pads[q.i].tower].levels.length > 1 && !out.some(function (a) { return a[0] === "up" && a[1] === q.i; }))
        for (let k = 1; k < CFG.towers[CFG.pads[q.i].tower].levels.length; k++) out.push(["up", q.i]);
    });
    return levels(out);
  }
  function levels(list) {
    const lv = CFG.pads.map(function (p) {
      return p.prebuilt ? 1 : 0;
    });
    return list
      .map(function (a) {
        const i = a[1];
        lv[i] = a[0] === "build" ? 1 : lv[i] + 1;
        return { kind: a[0], pad: i, level: lv[i] };
      })
      .filter(function (a) {
        return a.level <= CFG.towers[CFG.pads[a.pad].tower].levels.length && !(a.kind === "build" && CFG.pads[a.pad].prebuilt);
      });
  }
  let BEST = [];
  function bestAction() {
    for (const a of BEST) if (!done(a)) return a;
    return null;
  }
  function playing() {
    return G.phase === "play" || G.phase === "boss";
  }
  function act(p) {
    if (!playing()) return false;
    const cost = nextCost(p);
    if (!isFinite(cost)) return false;
    if (G.coins < cost) {
      wfx.text(p.x, p.y - 70, T.need + " " + cost, { size: 30, color: "#ffd0e4" });
      p.kick = 0.25;
      return false;
    }
    const b = bestAction();
    if (b && b.pad === p.i && b.level === p.level + 1) G.goodMoves++; // the move the hint wanted
    G.coins -= cost;
    G.manual++;
    ufx.text(PA.view.w / 2 + 20, 104, "-" + cost, { size: 34, color: "#ffe66b", rise: 30 });
    if (p.level === 0) {
      p.level = 1;
      G.built++;
      p.pop = 0;
      p.cd = 0.25;
      PA.tween(p, { pop: 1 }, 0.45, { ease: "outBack" });
      wfx.burst(p.x, p.y - 30, { n: 22, colors: SPARK, speed: 360, life: 0.7, size: 12, shape: "spark" });
      PA.audio.play("build", 0.9);
      PA.emit("build", { pad: p.i, type: p.type });
    } else {
      p.level++;
      p.flash = 1;
      p.pop = 0.6;
      p.cd = Math.min(p.cd, 0.2);
      PA.tween(p, { pop: 1 }, 0.5, { ease: "outElastic" });
      PA.tween(p, { flash: 0 }, 0.7);
      wfx.burst(p.x, p.y - 50, { n: 28, colors: ["#ffe66b", "#ffd23a", "#fff6c2", "#ffffff"], speed: 420, life: 0.8, size: 13, shape: "spark", additive: true });
      wfx.text(p.x, p.y - 120, T.levelUp, { size: 40, color: "#ffe66b", life: 0.9 });
      PA.audio.play("upgrade", 0.85);
      PA.emit("upgrade", { pad: p.i, type: p.type, level: p.level });
    }
    p.ring = 1;
    PA.tween(p, { ring: 0 }, 1.4);
    PA.audio.duck(0.12, 0.7);
    return true;
  }

  // ---------- boss ----------
  // walk the boss down its route past today's towers: the damage it would take sets its HP (honest by construction)
  function simulateBoss(E, route) {
    const towers = activeTowers();
    let d = 0,
      total = 0,
      slowT = 0,
      slowK = 1;
    const dt = 0.05,
      e = { E: E };
    while (d < route.len) {
      const p = at(route, d);
      for (const tw of towers) {
        const L = stats(tw),
          Td = towerDef(tw);
        if ((E.flying && Td.air === false) || !inRange(tw, p.x, p.y - 40, L.range)) continue;
        total += armour(e, L.dmg) * L.rate * dt;
        if (Td.attack === "slow") {
          slowT = L.slowT || 1.5;
          slowK = L.slow || 0.5;
        }
      }
      d += E.speed * DIFF.speed * (slowT > 0 ? slowK : 1) * dt;
      slowT -= dt;
    }
    return total;
  }

  // ---------- results ----------
  function bossPct() {
    const b = G.boss;
    return b && !b.dead ? Math.max(1, Math.ceil((b.hp / b.max) * 100)) : null;
  }
  // margin for tune.py: > 0 a win (share of the boss's route left), < 0 a loss (share of boss HP left)
  function margin(kind) {
    const b = G.boss;
    if (kind === "win") return b ? Math.round(((b.route.len - b.d) / b.route.len) * 1000) / 1000 : G.hearts / R.hearts;
    return b ? -Math.round((Math.max(0, b.hp) / b.max) * 1000) / 1000 : -1;
  }
  function finish(kind, why) {
    if (G.over) return;
    G.over = true;
    G.phase = "result";
    G.result = kind;
    const pct = bossPct();
    G.banner = { text: kind === "win" ? T.win : T.close, color: kind === "win" ? "#ffe14d" : "#ff8ac8", s: 0 };
    G.sub = kind === "win" ? G.hearts + (G.hearts === 1 ? " HEART" : " HEARTS") + " LEFT"
      : why === "hearts" ? T.leaked : T.bossName + " HAD " + pct + "% HP LEFT";
    PA.tween(G.banner, { s: 1 }, 0.5, { ease: "outBack", real: true });
    PA.setTimeScale(0.35, 0.15);
    PA.after(0.9, function () { PA.setTimeScale(1, 0.3); }, true);
    PA.audio.duck(0.12, R.endHold);
    PA.audio.play(kind === "win" ? "win" : "close", 1);
    PA.emit("result", { result: kind, why: why, hearts: G.hearts, kills: G.kills, bossPct: pct, margin: margin(kind),
      goodMoves: G.goodMoves, time: Math.round(G.t * 10) / 10 });
    PA.after(R.endHold, endCard, true);
  }
  function stopLine(text, sub, why) {
    G.over = true;
    G.phase = "result";
    G.result = "close";
    G.banner = { text: text, color: "#ffe14d", s: 0 };
    G.sub = sub;
    PA.tween(G.banner, { s: 1 }, 0.3, { ease: "outBack", real: true });
    PA.emit("result", { result: "close", why: why, hearts: G.hearts, kills: G.kills, bossPct: bossPct(), margin: margin("close"), goodMoves: G.goodMoves });
    PA.after(why === "idle" ? 1.4 : 2.0, endCard, true);
  }
  function endCard() {
    G.phase = "end";
    G.banner = null;
    PA.audio.musicTo(0.25, 0.6);
    PA.emit("endcard", { result: G.result });
  }

  // ---------- the default parts ----------
  // input: tap a pad (its disc and the tower on it); the hint points at the next good build or upgrade
  PARTS.input.tapPads = {
    down: function (x, y) {
      const w = toWorld(x, y);
      let best = null,
        bd = 1e9;
      for (const p of G.pads) {
        const d = Math.hypot(w.x - p.x, (w.y - (p.y - 30)) / 1.6);
        if (d < R.hitRadius && d < bd) {
          bd = d;
          best = p;
        }
      }
      if (best) act(best);
    },
    hint: function () {
      const a = bestAction();
      if (!a) return null;
      const p = G.pads[a.pad];
      if (G.started && G.coins < nextCost(p)) return null;
      return toView(p.x, p.y - (a.kind === "up" ? 70 : 30));
    },
  };
  // move: along the route at the type's speed, slowed by slow towers
  PARTS.move.followPath = function (e, dt) {
    e.slow -= dt;
    e.hitT -= dt;
    const sp = e.E.speed * DIFF.speed * (e.slow > 0 ? e.slowK : 1);
    e.d += sp * dt;
    place(e);
    e.vx = e.tx * sp;
    e.vy = e.ty * sp;
  };
  // spawn: preplaced units (waiting on the path at frame 0), timed waves, the boss
  PARTS.spawn.waves = {
    init: function () {
      CFG.preplaced.forEach(function (g) {
        const gap = g.spacing || 60,
          from = g.from != null ? g.from : (g.count - 1) * gap;
        for (let i = 0; i < g.count; i++) addEnemy(g.enemy, g.path || PATH_IDS[i % PATH_IDS.length], Math.max(0, from - i * gap), g.hp);
      });
      let n = 0;
      CFG.waves.forEach(function (w, i) {
        const wi = WAVE_NO[i] - 1;
        for (let k = 0; k < w.count; k++) {
          const path = w.path === "alternate" ? PATH_IDS[n % PATH_IDS.length] : w.path === "all" ? null : w.path || PATH_IDS[0];
          if (path === null) PATH_IDS.forEach(function (id) { G.spawns.push({ t: w.at + k * w.gap, enemy: w.enemy, hp: w.hp, wave: wi, path: id }); });
          else G.spawns.push({ t: w.at + k * w.gap, enemy: w.enemy, hp: w.hp, wave: wi, path: path });
          n++;
        }
      });
      G.spawns.sort(function (a, b) { return a.t - b.t; });
    },
    update: function () {
      while (G.spawns.length && G.spawns[0].t <= G.t) {
        const s = G.spawns.shift();
        if (s.wave > G.wave) {
          G.wave = s.wave;
          const last = s.wave === N_WAVES - 1;
          showBanner(last ? T.finalWave : T.wave + " " + (s.wave + 1) + "/" + N_WAVES, last ? "#ffb13d" : "#ffffff");
          PA.emit("wave", { n: s.wave + 1 });
        }
        addEnemy(s.enemy, s.path, -20, s.hp);
      }
      const B = CFG.boss;
      if (B && !G.boss && G.t >= B.at && G.phase === "play") api.spawnBoss();
    },
  };
  // payoff: the boss falls: flash, sparkle burst, every enemy pops, slow motion (finish)
  PARTS.payoff.bossDown = function () {
    const b = G.boss;
    PA.shake(16, 0.5);
    PA.flash("#fff", 0.6, 0.4);
    if (b) {
      wfx.burst(b.x, b.y - 60, { n: 40, colors: SPARK, speed: 620, life: 1.1, size: 16, shape: "spark", additive: true });
      wfx.burst(b.x, b.y - 60, { n: 30, colors: SOFT.concat(["#ffd23a"]), speed: 480, life: 1.0, size: 15, shape: "circle", lift: 160 });
    }
    G.wipe = true; // no splits from the wipe
    for (const e of G.enemies) if (!e.dead && !e.boss) kill(e);
    PA.emit("payoff", { kills: G.kills });
  };
  // win: the boss dies (win), reaches the goal or the hearts run out (close)
  PARTS.win.bossOrHearts = function () {
    const b = G.boss;
    if (b && b.dead) return { result: "win", why: "boss" };
    if (b && b.d >= b.route.len) return { result: "close", why: "boss" };
    if (G.hearts <= 0) return { result: "close", why: "hearts" };
    return null;
  };
  // win (no boss): every wave spawned and cleared with hearts left
  PARTS.win.survive = function () {
    if (G.hearts <= 0) return { result: "close", why: "hearts" };
    if (!G.spawns.length && !G.enemies.some(function (e) { return !e.dead; })) return { result: "win", why: "cleared" };
    return null;
  };

  // what a part may use
  const api = {
    get G() { return G; },
    CFG: CFG, ROUTES: ROUTES, at: at, place: place, rand: function () { return rand(); },
    addEnemy: addEnemy, damage: damage, kill: kill, act: act, finish: finish, toView: toView, toWorld: toWorld,
    bestAction: bestAction, nextCost: nextCost, fx: wfx, ufx: ufx,
    spawnBoss: function () {
      const B = CFG.boss,
        E = CFG.enemies[B.enemy],
        pathId = B.path || PATH_IDS[0];
      const route = (E.flying ? AIR : ROUTES)[pathId];
      const sim = simulateBoss(E, route),
        f = G.goodMoves >= DIFF.goodMoves ? DIFF.good : DIFF.careless;
      // the floor comes before the multiplier, so tune.py's knob still moves a boss that met almost no towers
      const hp = Math.round(Math.max(B.minHp == null ? 21 : B.minHp, sim) * f);
      G.boss = addEnemy(B.enemy, pathId, -30, hp);
      G.phase = "boss";
      G.warn = { t: 0 };
      PA.after(1.6, function () { G.warn = null; });
      PA.shake(14, 0.6);
      PA.audio.play("boss", 1);
      PA.audio.duck(0.12, 1.6);
      PA.emit("boss", { hp: hp, sim: Math.round(sim), f: f, goodMoves: G.goodMoves });
    },
    bossDefeated: function () {
      const b = G.boss;
      b.dead = true;
      b.hp = 0;
      PA.emit("bossDown", { left: Math.round(b.route.len - b.d) });
      G.coins += 50;
      P.payoff(api);
    },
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
    G = {
      t: 0, phase: "play", wave: 0, coins: R.startCoins, hearts: R.hearts, kills: 0, built: 0, manual: 0, goodMoves: 0,
      pads: CFG.pads.map(function (p, i) {
        return { i: i, x: p.x, y: p.y, type: p.tower, level: p.prebuilt ? 1 : 0, cd: 0.3 + i * 0.1, pop: p.prebuilt ? 1 : 0,
          kick: 0, flip: 1, flash: 0, ring: 0, up: false, pathPos: padPathPos(p) };
      }),
      helper: CFG.helper ? { helper: true, x: CFG.helper.x - 20, y: CFG.helper.y, level: 1, cd: 0.5, kick: 0, flip: -1 } : null,
      enemies: [], shots: [], bolts: [], flyers: [], spawns: [], boss: null, banner: null, sub: null, warn: null,
      hookA: 1, hudA: 0, result: null, started: false, over: false, slowmo: false, goalHit: 0, sad: 0,
    };
    G.built = G.pads.filter(function (p) { return p.level > 0; }).length;
    wfx.parts.length = wfx.texts.length = 0;
    ufx.parts.length = ufx.texts.length = 0;
    PA.setTimeScale(1);
    P.spawn.init(api);
    PA.resetEndCard();
  }
  function start() {
    G.started = true;
    PA.tween(G, { hookA: 0 }, 0.4, { delay: 0.3, real: true });
    PA.tween(G, { hudA: 1 }, 0.4, { real: true });
    PA.emit("play");
  }

  // ---------- update ----------
  function update(dt, rdt) {
    layout();
    ufx.update(rdt);
    for (const f of G.flyers) f.t += rdt;
    G.flyers = G.flyers.filter(function (f) { return f.t < 0.6; });
    if (G.phase === "end") {
      wfx.update(dt);
      return;
    }
    if (PA.idle().timeout && playing()) {
      // untouched: straight to the end card; after a start, one honest line first
      if (!G.started) {
        G.result = null;
        endCard();
      } else stopLine(T.timeout, T.wave + " " + (G.wave + 1) + "/" + N_WAVES + ", " + G.kills + " " + T.units, "idle");
      return;
    }
    if (!G.started) {
      // waiting, alive: the first wave marches in place; nothing walks, nothing fires
      for (const e of G.enemies) {
        place(e);
        e.x += Math.sin(PA.realTime * 7 + e.off) * 6;
        e.body.update(rdt, e.tx * (e.E.speed || 60), e.ty * (e.E.speed || 60));
      }
      wfx.update(rdt);
      return;
    }
    if (G.phase !== "result") {
      if (G.t >= R.timeCap && playing()) {
        const pct = bossPct();
        stopLine(T.timeUp, pct ? T.bossName + " AT " + pct + "% HP" : G.hearts + " HEARTS LEFT", "time");
        return;
      }
      G.t += dt;
    }
    if (G.warn) G.warn.t += rdt;
    G.goalHit = Math.max(0, G.goalHit - dt * 2);
    G.sad = Math.max(0, G.sad - dt);
    if (playing()) P.spawn.update(dt, api);

    for (const e of G.enemies) {
      if (e.dead) continue;
      if (playing()) P.move(e, dt, api);
      e.body.update(dt, e.vx, e.vy);
      if (e.boss && playing() && !G.slowmo && e.d > e.route.len - R.bossSlowAt) {
        G.slowmo = true;
        PA.setTimeScale(0.6, 0.3);
        PA.emit("gateTension");
      }
      if (!e.boss && e.d >= e.route.len && playing()) {
        e.dead = true;
        G.hearts = Math.max(0, G.hearts - (e.E.damage || 1));
        G.goalHit = 1;
        G.sad = 1.2;
        PA.audio.play("hit", 0.6, 1.1);
        wfx.text(CFG.goal.x + 70, CFG.goal.y - 120, "-" + (e.E.damage || 1), { size: 34, color: "#ff6f9a" });
        PA.emit("leak", { hearts: G.hearts });
      }
    }
    G.enemies = G.enemies.filter(function (e) { return !e.dead || e === G.boss; });

    if (playing()) {
      const w = P.win(api);
      if (w) {
        if (w.result === "close" && w.why === "boss") {
          G.goalHit = 1;
          G.sad = 9;
          PA.shake(20, 0.7);
          PA.flash("#ff4d7a", 0.35, 0.5);
          PA.audio.play("hit", 1, 0.7);
        }
        finish(w.result, w.why);
      }
    }
    for (const tw of G.pads.concat(G.helper ? [G.helper] : [])) {
      tw.kick = Math.max(0, tw.kick - dt);
      if ((!tw.helper && tw.level === 0) || (tw.helper && !helperAttacks()) || !playing() || towerDef(tw).attack === "beam") continue;
      tw.cd -= dt;
      if (tw.cd <= 0 && fire(tw)) tw.cd = 1 / stats(tw).rate;
    }
    if (playing()) beams(dt);
    for (const s of G.shots) {
      s.t += dt;
      const p = Math.min(1, s.t / s.dur),
        e = s.tgt;
      const tx = e.x,
        ty = e.y - (e.boss ? 70 : 24) - (e.E.flying ? 50 : 0);
      s.x = s.sx + (tx - s.sx) * p;
      s.y = s.sy + (ty - s.sy) * p - Math.sin(p * Math.PI) * s.arc;
      if (p >= 1) {
        s.done = true;
        if (playing()) land(s);
      }
    }
    G.shots = G.shots.filter(function (s) { return !s.done; });
    for (const b of G.bolts) b.t -= dt;
    G.bolts = G.bolts.filter(function (b) { return b.t > 0; });
    wfx.update(dt);
  }

  // ---------- draw ----------
  function shadow(c, x, y, rx) {
    c.fillStyle = "rgba(10,40,70,0.25)";
    c.beginPath();
    c.ellipse(x, y, rx, rx * 0.36, 0, 0, 7);
    c.fill();
  }
  function hpBar(c, x, y, w, p, col) {
    D.rrect(c, x - w / 2, y, w, 9, 4);
    c.fillStyle = "rgba(19,36,77,0.85)";
    c.fill();
    D.rrect(c, x - w / 2 + 2, y + 2, (w - 4) * Math.max(0, p), 5, 3);
    c.fillStyle = col || "#5be35b";
    c.fill();
  }
  function priceTag(c, x, y, cost, ok) {
    const w = 78,
      h = 32,
      coin = PA.img[CFG.hud.coin];
    D.rrect(c, x - w / 2, y - h / 2, w, h, 16);
    c.fillStyle = ok ? "rgba(19,36,77,0.88)" : "rgba(19,36,77,0.6)";
    c.fill();
    c.strokeStyle = ok ? "#ffffff" : "rgba(255,255,255,0.45)";
    c.lineWidth = 3;
    c.stroke();
    c.globalAlpha = ok ? 1 : 0.6;
    if (coin) c.drawImage(coin, x - w / 2 + 3, y - 13, 26, 26);
    D.text(c, String(cost), x + 12, y + 1, { size: 22, color: ok ? "#fff" : "#c9d4ea", stroke: false });
    c.globalAlpha = 1;
  }
  function drawPads(c) {
    const lead = bestAction(),
      T0 = PA.realTime;
    for (const p of G.pads) {
      const Td = CFG.towers[p.type];
      if (p.ring > 0.01) {
        const r = lvl(p).range;
        c.globalAlpha = p.ring * 0.6;
        c.strokeStyle = CFG.colors.range;
        c.lineWidth = 4;
        c.setLineDash([14, 10]);
        c.beginPath();
        c.ellipse(p.x, p.y, r, r * ELL, 0, 0, 7);
        c.stroke();
        c.setLineDash([]);
        c.globalAlpha = 1;
      }
      if (p.level > 0) continue;
      const ok = G.coins >= Td.cost && playing();
      const isLead = ok && lead && lead.kind === "build" && lead.pad === p.i; // only the next good pad glows
      if (isLead) {
        const pu = 0.5 + 0.5 * Math.sin(T0 * 6 + p.i);
        c.globalAlpha = 0.5 + pu * 0.4;
        c.strokeStyle = "#ffffff";
        c.lineWidth = 5;
        c.beginPath();
        c.ellipse(p.x, p.y - 4, 62 + pu * 8, (62 + pu * 8) * 0.62, 0, 0, 7);
        c.stroke();
        c.globalAlpha = 1;
      }
      still(c, imgName(Td.sprite.images[0], Td.sprite.tint), p.x, p.y + 14, 84, { alpha: ok ? 0.55 : 0.32 });
      if (isLead) {
        const py = p.y - 92 + Math.sin(T0 * 5 + p.i) * 5;
        c.fillStyle = "#fff";
        c.strokeStyle = "rgba(19,36,77,0.5)";
        c.lineWidth = 3;
        c.beginPath();
        c.rect(p.x - 7, py - 20, 14, 40);
        c.rect(p.x - 20, py - 7, 40, 14);
        c.fill();
      }
      priceTag(c, p.x, p.y + 44, Td.cost, ok);
    }
  }
  function drawTower(c, p) {
    const S = CFG.towers[p.type].sprite,
      L = p.level - 1,
      h = S.h[Math.min(L, S.h.length - 1)];
    const k = p.kick > 0 ? p.kick / 0.16 : 0,
      pop = Math.max(0.01, p.pop);
    still(c, towerImg(p), p.x, p.y + 16, h, { flip: p.flip < 0 && S.flip !== false, sx: pop * (1 + k * 0.08), sy: pop * (1 - k * 0.1), tint: p.flash * 0.8 });
    if (p.beam && !p.beam.dead && playing()) {
      const m = muzzle(p);
      c.save();
      c.globalCompositeOperation = "lighter";
      c.strokeStyle = (CFG.towers[p.type].shot || {}).color || "#ff7af0";
      c.lineWidth = 6 + Math.sin(PA.realTime * 40) * 2;
      c.globalAlpha = 0.85;
      c.beginPath();
      c.moveTo(m.x, m.y);
      c.lineTo(p.beam.x, p.beam.y - 24);
      c.stroke();
      c.restore();
    }
    const cost = nextCost(p);
    if (isFinite(cost) && playing() && G.started && G.coins >= cost) {
      const bx = p.x + 46,
        by = p.y - h + 6 + Math.sin(PA.realTime * 6 + p.i) * 4;
      c.fillStyle = "#3fd35c";
      c.strokeStyle = "#fff";
      c.lineWidth = 3;
      c.beginPath();
      c.arc(bx, by, 17, 0, 7);
      c.fill();
      c.stroke();
      c.fillStyle = "#fff";
      c.beginPath();
      c.moveTo(bx, by - 10);
      c.lineTo(bx + 9, by + 1);
      c.lineTo(bx + 4, by + 1);
      c.lineTo(bx + 4, by + 9);
      c.lineTo(bx - 4, by + 9);
      c.lineTo(bx - 4, by + 1);
      c.lineTo(bx - 9, by + 1);
      c.closePath();
      c.fill();
      priceTag(c, p.x, p.y + 44, cost, true);
    }
  }
  function drawEnemy(c, e) {
    const a = Math.min(1, (e.d + 20) / 40),
      size = e.E.size || 60,
      lift = e.E.flying ? 50 : 0;
    if (a <= 0) return;
    shadow(c, e.x, e.y + 2, size * (e.boss ? 0.42 : 0.36));
    e.body.draw(c, e.x, e.y + 4 - lift, { alpha: a });
    if (e.hitT > 0) {
      c.save();
      c.globalCompositeOperation = "lighter";
      e.body.draw(c, e.x, e.y + 4 - lift, { alpha: 0.45 });
      c.restore();
    }
    if (e.slow > 0) {
      c.fillStyle = "rgba(190,245,255,0.3)";
      c.strokeStyle = "rgba(255,255,255,0.85)";
      c.lineWidth = 3;
      c.beginPath();
      c.arc(e.x, e.y - size * 0.45 - lift, size * 0.6, 0, 7);
      c.fill();
      c.stroke();
    }
    if (!e.boss && e.hp < e.max) hpBar(c, e.x, e.y - size - 8 - lift, 40, e.hp / e.max);
  }
  function drawGoal(c) {
    const g = CFG.goal;
    shadow(c, g.x, g.y - 4, g.h * 0.55);
    still(c, g.image, g.x, g.y, g.h, { sx: 1 + G.goalHit * 0.05, sy: 1 - G.goalHit * 0.08, tint: G.goalHit * 0.4 });
    hpBar(c, g.x, g.y - g.h - 18, 120, G.hearts / R.hearts, G.hearts > R.hearts * 0.3 ? "#5be35b" : "#ff5a7a");
  }
  function drawHelper(c) {
    const H = CFG.helper,
      b = G.boss;
    const sad = G.sad > 0 || G.result === "close" || (b && !b.dead && b.d > b.route.len - 260);
    const bob = Math.sin(PA.realTime * (sad ? 9 : 3)) * (sad ? 2 : 5),
      k = G.helper.kick > 0 ? G.helper.kick / 0.16 : 0;
    still(c, sad && H.imageSad ? H.imageSad : H.image, H.x, H.y + bob, H.h, { sx: 1 - k * 0.08, sy: 1 + k * 0.1 });
  }
  function drawShots(c) {
    for (const s of G.shots) {
      if (s.kind === "slow") {
        c.fillStyle = s.color;
        c.strokeStyle = "rgba(255,255,255,0.95)";
        c.lineWidth = 2.5;
        c.beginPath();
        c.arc(s.x, s.y, s.size * 1.3, 0, 7);
        c.fill();
        c.stroke();
      } else if (s.kind === "splash") {
        const g = c.createRadialGradient(s.x - 3, s.y - 3, 1, s.x, s.y, s.size);
        g.addColorStop(0, "#fff3c4");
        g.addColorStop(0.5, s.color);
        g.addColorStop(1, "#ff6a1f");
        c.fillStyle = g;
        c.beginPath();
        c.arc(s.x, s.y, s.size, 0, 7);
        c.fill();
      } else {
        const a = Math.atan2(s.tgt.y - 24 - s.sy, s.tgt.x - s.sx);
        c.save();
        c.translate(s.x, s.y);
        c.rotate(a);
        c.fillStyle = s.color;
        c.strokeStyle = PA.cfg.ink || "#13244d";
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(12, 0);
        c.lineTo(-8, -5);
        c.lineTo(-8, 5);
        c.closePath();
        c.fill();
        c.stroke();
        c.restore();
      }
    }
    for (const b of G.bolts) {
      c.save();
      c.globalCompositeOperation = "lighter";
      c.globalAlpha = Math.min(1, b.t / 0.08);
      c.strokeStyle = b.color;
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(b.x1, b.y1);
      const mx = (b.x1 + b.x2) / 2 + (rand() - 0.5) * 30,
        my = (b.y1 + b.y2) / 2 + (rand() - 0.5) * 30;
      c.lineTo(mx, my);
      c.lineTo(b.x2, b.y2);
      c.stroke();
      c.restore();
    }
  }
  function drawWorld(c) {
    const sh = PA.shakeOffset(),
      W = CFG.world;
    c.save();
    c.translate(V.ox + sh.x, V.oy + sh.y);
    c.scale(V.k, V.k);
    c.drawImage(PA.img[W.plate], 0, 0, W.w, W.h);
    drawPads(c);
    const list = [];
    for (const p of G.pads) if (p.level > 0) list.push({ y: p.y + 10, f: drawTower, o: p });
    for (const e of G.enemies) if (!e.dead) list.push({ y: e.y, f: drawEnemy, o: e });
    list.push({ y: CFG.goal.y, f: drawGoal, o: null });
    if (CFG.helper) list.push({ y: CFG.helper.y, f: drawHelper, o: null });
    list.sort(function (a, b) { return a.y - b.y; });
    for (const it of list) it.f(c, it.o);
    drawShots(c);
    wfx.draw(c);
    c.restore();
  }
  function panel(c, x, y, w, h) {
    D.rrect(c, x, y, w, h, h / 2);
    c.fillStyle = CFG.colors.panel;
    c.fill();
    c.strokeStyle = CFG.colors.panelEdge;
    c.lineWidth = 4;
    c.stroke();
  }
  function drawHud(c) {
    const v = PA.view,
      w = v.w,
      coin = PA.img[CFG.hud.coin],
      heart = PA.img[CFG.hud.heart];
    c.globalAlpha = G.hudA;
    panel(c, 14, 14, 186, 60);
    D.text(c, T.wave + " " + (G.wave + 1) + "/" + N_WAVES, 107, 45, { size: 32 });
    const px = w / 2 - 95;
    panel(c, px, 14, 190, 60);
    if (coin) c.drawImage(coin, px + 4, 18, 52, 52);
    D.text(c, String(G.coins), px + 120, 45, { size: 34 });
    panel(c, w - 164, 14, 150, 60);
    if (heart) c.drawImage(heart, w - 152, 24, 42, 42);
    D.text(c, String(G.hearts), w - 66, 45, { size: 34 });
    c.globalAlpha = 1;
    for (const f of G.flyers) {
      const p = PA.ease.inQuad(Math.min(1, f.t / 0.6));
      const x = f.sx + (px + 30 - f.sx) * p,
        y = f.sy + (44 - f.sy) * p - Math.sin(p * Math.PI) * 60;
      if (coin) c.drawImage(coin, x - 14, y - 14, 28, 28);
    }
    const b = G.boss;
    if (b && G.phase !== "end") {
      const bw = Math.min(460, w - 80),
        bx = w / 2 - bw / 2,
        by = 112;
      D.rrect(c, bx - 12, by - 34, bw + 24, 70, 20);
      c.fillStyle = "rgba(19,36,77,0.7)";
      c.fill();
      D.text(c, T.bossName, w / 2, by - 14, { size: 26, color: "#ffd23a" });
      D.rrect(c, bx, by, bw, 22, 11);
      c.fillStyle = "rgba(15,30,70,0.9)";
      c.fill();
      D.rrect(c, bx + 3, by + 3, ((bw - 6) * Math.max(0, b.hp)) / b.max, 16, 8);
      c.fillStyle = "#ff3b6b";
      c.fill();
    }
    if (G.phase !== "end" && G.phase !== "result") D.ctaPill(c, w / 2 - 120, v.h - 96, 240, 68);
  }
  // a line on a backing plate sized to its text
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
  function drawHook(c) {
    if (G.hookA <= 0.01) return;
    const v = PA.view,
      logo = PA.img[CFG.endcard.logo];
    c.globalAlpha = G.hookA;
    let by = 70;
    if (logo && logo.width) {
      const lw = Math.min(380, v.w * 0.55),
        lh = (lw * logo.height) / logo.width;
      c.drawImage(logo, v.w / 2 - lw / 2, 18 + Math.sin(PA.realTime * 3) * 4, lw, lh);
      by = 30 + lh + 28;
    }
    const bw = 380,
      ps = 1 + Math.sin(PA.realTime * 4) * 0.06;
    c.save();
    c.translate(v.w / 2, by);
    c.scale(ps, ps);
    c.translate(-v.w / 2, -by);
    D.rrect(c, v.w / 2 - bw / 2, by - 30, bw, 60, 26);
    const g = c.createLinearGradient(0, by - 30, 0, by + 30);
    g.addColorStop(0, CFG.colors.hook[0]);
    g.addColorStop(1, CFG.colors.hook[1]);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = PA.cfg.ink || "#13244d";
    c.lineWidth = 5;
    c.stroke();
    D.text(c, T.hook, v.w / 2, by + 2, { size: 36 });
    c.restore();
    c.globalAlpha = 1;
  }
  function drawHint(c) {
    if (!playing()) return;
    if (!G.started) {
      const ts = 1 + Math.sin(PA.realTime * 5) * 0.06;
      c.save();
      c.translate(PA.view.w / 2, PA.view.h - 160);
      c.scale(ts, ts);
      plate(c, 0, 0, T.tapToBuild, 38, "#ffffff");
      c.restore();
    }
    if (!PA.idle().hint) return;
    const at = P.input.hint(api);
    if (at) D.hintHand(c, { x: at.x + 4, y: at.y + 4 }, null, { period: 1.4 });
  }
  function drawOverlays(c) {
    const v = PA.view;
    if (G.warn) {
      const a = 0.5 + 0.5 * Math.sin(G.warn.t * 14);
      c.fillStyle = "rgba(255,60,90," + 0.16 * a + ")";
      c.fillRect(0, 0, v.w, v.h);
      plate(c, v.w / 2, v.h * 0.36, T.bossWarn, 64, "#ff8ac8");
    }
    if (G.banner) {
      const b = G.banner;
      c.save();
      c.translate(v.w / 2, v.h * (b.small ? 0.3 : 0.42));
      c.scale(b.s, b.s);
      plate(c, 0, 0, b.text, b.small ? 56 : 84, b.color);
      if (!b.small && G.sub) plate(c, 0, 92, G.sub, 32, "#ffffff");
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
        title: win ? T.win : G.result ? T.close : T.hook, // untouched viewers get the promise, not a result
        titleColor: win ? "#ffd23a" : G.result ? "#ff8ac8" : "#ffe14d",
        stats: G.started
          ? [{ label: T.statKills, value: String(G.kills) }, { label: T.statHearts, value: String(G.hearts) }, { label: T.statTowers, value: String(G.built) }]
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
    drawOverlays(c);
    ufx.draw(c);
  }

  // ---------- input ----------
  function onDown(x, y) {
    if (!playing()) return;
    if (!G.started) start();
    P.input.down(x, y, api);
  }

  // ---------- boot: pick the parts, merge the project's own ----------
  // only what the recording shows: an enemy type (not the boss) or the helper with no art leaves the level, and the
  // waves run without it (PA.leaveOut; its wave entries spawn nobody, so wave numbers keep their order). The plate,
  // the goal, every pad's tower and the boss are core (PA.coreArt): without them this preset is not the game
  function fitLevel() {
    const spriteOk = function (sp) {
      return !!sp && ((sp.sheet && window.PA_SHEETS[sp.sheet]) || (sp.images || [sp.image]).every(PA.hasArt));
    };
    const missing = function (sp) {
      return sp ? sp.sheet || (sp.images || [sp.image]).filter(function (n) { return !PA.hasArt(n); })[0] : "";
    };
    const boss = CFG.boss && CFG.boss.enemy;
    const core = [[CFG.world.plate, "the map plate"], [CFG.goal.image, "the goal"]];
    const towers = {};
    CFG.pads.forEach(function (p) { towers[p.tower] = 1; });
    Object.keys(towers).forEach(function (t) {
      (CFG.towers[t].sprite.images || []).forEach(function (n) { core.push([n, "the " + t + " tower"]); });
    });
    if (boss && !spriteOk(CFG.enemies[boss].sprite)) core.push([missing(CFG.enemies[boss].sprite), "the boss"]);
    Object.keys(CFG.enemies).forEach(function (t) {
      if (t === boss || spriteOk(CFG.enemies[t].sprite)) return;
      PA.leaveOut("enemy " + t, missing(CFG.enemies[t].sprite));
      CFG.waves.concat(CFG.preplaced).forEach(function (w) { if (w.enemy === t) w.count = 0; });
      Object.keys(CFG.enemies).forEach(function (k) {
        const S = CFG.enemies[k].splits;
        if (S && S.into === t) delete CFG.enemies[k].splits;
      });
    });
    if (CFG.helper && !PA.hasArt(CFG.helper.image)) {
      PA.leaveOut("the helper", CFG.helper.image);
      CFG.helper = null;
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
      BEST = computeBest();
      layout();
      reset();
    },
    resize: layout,
    update: update,
    draw: draw,
    onDown: onDown,
    // QA snapshot: read by qa_bot.py and scripts/tune.py; every target in client px
    qa: function () {
      const v = PA.view,
        b = G.boss,
        a = bestAction();
      const padC = function (p) {
        const q = toClient(p.x, p.y - 30);
        return { i: p.i, type: p.type, level: p.level, max: CFG.towers[p.type].levels.length, cost: nextCost(p),
          afford: G.coins >= nextCost(p), x: q.x, y: q.y, pathPos: Math.round(p.pathPos * 1000) / 1000 };
      };
      return {
        phase: G.phase, t: G.t, progress: G.started ? Math.round(G.t * 100) / 100 : 0, started: G.started,
        wave: G.wave + 1, waves: N_WAVES, coins: G.coins, hearts: G.hearts, kills: G.kills, manual: G.manual,
        goodMoves: G.goodMoves, result: G.result, scale: v.s,
        pads: G.pads.map(padC),
        best: a && Object.assign({ kind: a.kind }, padC(G.pads[a.pad])),
        boss: b && { d: b.d, len: b.route.len, hp: b.hp, max: b.max, dead: b.dead },
        enemies: G.enemies.filter(function (e) { return !e.dead; }).length,
        shots: G.shots.length,
        cannons: G.pads.filter(function (p) { return p.level > 0 && (CFG.towers[p.type].sprite || {}).up; }).map(function (p) { return { i: p.i, up: !!p.up }; }),
        ground: toClient(CFG.ground ? CFG.ground[0] : 60, CFG.ground ? CFG.ground[1] : CFG.world.h * 0.9),
        cta: PA.toClient(v.w / 2, v.h * 0.76 + 58),
      };
    },
  };
  window.__game = game;
  PA.boot(window.GAME_CFG, game);
})();
