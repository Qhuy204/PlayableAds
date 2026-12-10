/* Match-3 preset: swap two neighbouring pieces to line up 3 or more of a kind; matches clear, the board falls and
 * refills, cascades chain, specials and their combos blast. A level is data: config.json (window.PRESET_CONFIG,
 * merged over DEFAULTS below: objects merge, arrays replace).
 * Never autoplay: before the first touch the clock is held, every piece breathes, the opening swap's two pieces glow
 * and the hand loops that drag. Nothing swaps for the player. Endings: the goals (win), out of moves (an honest
 * near-fail: "1 more move would do it" only when the solver finds that move), rules.timeCap after the first touch,
 * and 10 s without input (straight to the end card when untouched).
 *
 * Replaceable parts (config.parts names one of each; a project adds its own in src/parts.js as
 * window.PRESET_PARTS = {swap: {anyMatch: function (B, a, b, api) {...}}}):
 *   input    dragOrTap  {down, move, up (x, y, api), hint(api) -> {from, to} | null}: drag a piece onto a neighbour,
 *                       or tap two neighbours
 *   swap     adjacent   (B, a, b, api) -> bool: the swap may happen (it makes a match, or moves a colour bomb, or
 *                       swaps two specials); an illegal swap slides back and costs nothing
 *   match    lines      (B, api) -> [{k, cells, runs: [{dir, cells}]}]: runs of 3+, crossing runs in one group
 *   gravity  fall       (B, ctx, api) -> {fall: [{id, to}], spawn: [{id, p, x, n, to}]}: pieces drop (diagonally
 *                       round fixed cells), api.newPiece(B, x) enters at the top of a column
 *   specials classic    {make(group, swapCells, api) -> {sp, at} | null, fire(B, i, sp, api) -> {cells, k},
 *                       combo(B, a, b, api) -> {kind, cells, fires} | null}: 4 in a line = row / col, L or T = bomb,
 *                       5 = colour bomb; special + special combos
 *   payoff   rainbow    (info, api): the signature moment (a colour bomb or a combo, or one swap clearing a lot)
 *   win      goals      (api) -> null | {result: 'win' | 'close', why}
 * The logic is pure on a board model B, so the solver clones it and plays every valid swap ahead, cascades and refill
 * included (the refill is seeded: a clone repeats it exactly). The game resolves a swap at once and replays its event
 * log as tweens. Pieces, blockers, items and the colour bomb are stills; every motion is a tween (no sheets).
 * Runs on runtime/runtime.js (window.PA).
 */
(function () {
  "use strict";
  const D = PA.draw;

  // ---------- config: every tunable, overridden by config.json ----------
  const DEFAULTS = {
    seed: 11, // the opening board and every refill come from this seed, so tuning and QA runs repeat
    world: { plate: "bg" },
    view: { top: 250, bottom: 150, side: 22, maxCell: 86 }, // the board fits between the HUD band and the CTA band
    rules: {
      moves: 18, // the move limit (0 = none: the time cap is the only limit)
      timeCap: 45, // seconds of play after the first touch
      endHold: 2.4, // seconds the result shows before the end card
      lowMoves: 3, // "3 MOVES LEFT!" warning
      swapTime: 0.16, // swap slide
      popTime: 0.17, // pop of a cleared piece
      fallTime: 0.045, // seconds per cell of fall (plus 0.12, at most 0.38)
    },
    // difficulty multipliers (scripts/tune.py writes good and careless), higher is harder: the refill's luck and goal
    // bias (see refill) use `good` while at least goodRatio of the player's swaps, this one included, were good
    // (score >= goodShare x the hint's), else `careless`
    difficulty: { good: 1.0, careless: 1.0, goodRatio: 0.5, goodShare: 0.8 },
    parts: { input: "dragOrTap", swap: "adjacent", match: "lines", gravity: "fall", specials: "classic", payoff: "rainbow", win: "goals" },
    // board: cols x rows; mask: rows of '#' (cell) and '.' (hole); holes: [[x, y]]; layout: rows of piece keys
    //   ('?' random, '@' colour bomb, '.' hole) for a hand-written opening (skips the opening search)
    board: { cols: 8, rows: 8, mask: null, holes: [], layout: null },
    // pieces: kinds [{id, key, name, image, color}]; count = how many of them this level uses (the first n)
    pieces: {
      count: 5,
      kinds: [
        { id: "red", key: "R", name: "RED", image: "red", color: "#ff4f6d" },
        { id: "green", key: "G", name: "GREEN", image: "green", color: "#5fdc5a" },
        { id: "blue", key: "B", name: "BLUE", image: "blue", color: "#3fa2ff" },
        { id: "yellow", key: "Y", name: "YELLOW", image: "yellow", color: "#ffd23a" },
        { id: "purple", key: "P", name: "PURPLE", image: "purple", color: "#b06bff" },
        { id: "orange", key: "O", name: "ORANGE", image: "orange", color: "#ff9a3c" },
      ],
    },
    // specials: which ones exist; bombRadius 1 = 3 x 3; comboRadius for bomb + bomb; colorImage = the colour bomb still
    specials: { line: true, bomb: true, color: true, bombRadius: 1, comboRadius: 2, colorImage: "colorBomb" },
    // blockers: [{type: ice | chain | crate | jelly, layers, cells: [[x, y]] | rect: [x0, y0, x1, y1]}]
    //   ice, chain: on a piece, which cannot move; a match or blast through it breaks one layer (the piece stays)
    //   crate: fills a cell; a match next to it or a blast on it breaks a layer. jelly: under a piece; clearing the
    //   piece on it breaks a layer
    blockers: [],
    // items to bring down: {image, name, start: [[x, y]], total}; collected at the bottom of their column, the next
    //   one enters from the top
    items: null,
    // goals, all to be met: {type: collect, kind, n} | {type: clear, blocker} (n = all of them) | {type: score, n} |
    //   {type: items, n}
    goals: [{ type: "collect", kind: "red", n: 30 }],
    // refill: queue = per column, the keys of the first pieces to drop (a scripted cascade); then weighted random
    //   (weights by kind id). luck = the chance a new piece lands in a match (a cascade), x decay per cascade step,
    //   none after maxSteps. goalBias = the weight on the kinds the goals need. Per player, difficulty f sets
    //   luck / f and goalBias / f^2
    refill: { luck: 0.3, decay: 0.55, maxSteps: 8, weights: {}, goalBias: 1, queue: null },
    // payoff: plant a colour-bomb setup (a 5-line one swap away) in the lowest free row; the hint saves it, and any
    //   other colour bomb or combo, for the first `afterSwaps` swaps (counted in swaps, not seconds, so every run
    //   repeats). minClear: after those swaps, one swap clearing this many is the payoff too
    payoff: { plant: true, afterSwaps: 3, minClear: 22 },
    score: { piece: 60, special: 120, hit: 40 },
    text: {
      hook: "SWAP TO MATCH 3!",
      hookGoal: "COLLECT {goal}",
      swipe: "SWIPE TO SWAP",
      moves: "MOVES",
      cascade: ["NICE!", "GREAT!", "AMAZING!", "INCREDIBLE!"],
      special: { row: "LINE!", col: "LINE!", bomb: "BOMB!", color: "RAINBOW!" },
      payoff: "RAINBOW BLAST!",
      shuffle: "NO MOVES: SHUFFLE!",
      lowMoves: "{n} MOVES LEFT!",
      win: "LEVEL CLEAR!",
      soClose: "SO CLOSE!",
      oneMore: "1 MORE MOVE WOULD DO IT!",
      outOfMoves: "OUT OF MOVES!",
      timeUp: "TIME'S UP!",
      timeout: "TIME OUT!",
      left: "LEFT",
      movesLeft: "MOVES LEFT",
      secondsLeft: "S LEFT",
      points: "POINTS",
      promise: "CAN YOU CLEAR IT?",
      promiseSub: "Swap to match 3",
      tease: "LEVEL 2 IS WAITING",
      statGoal: "COLLECTED",
      statMoves: "MOVES LEFT",
      statCascade: "BEST CHAIN",
      blockers: { ice: "ICE", chain: "CHAINS", crate: "CRATES", jelly: "JELLY" },
    },
    colors: {
      panel: "rgba(19,36,77,0.88)",
      panelEdge: "#8fe7ff",
      board: "rgba(16,28,74,0.62)",
      boardEdge: "rgba(255,255,255,0.35)",
      cellA: "rgba(255,255,255,0.14)",
      cellB: "rgba(255,255,255,0.06)",
      hook: ["#ffb13d", "#ff6a3c"],
      glow: "#fff6a8",
    },
    hud: { score: "star" }, // icon of a score goal
    endcard: { logo: "logo", hero: "hero" },
    images: {}, // name -> token
    sounds: {}, // name -> token; the engine plays swap, bad, pop, special, blast, bomb, collect, shuffle, win, close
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
    SC = CFG.score;
  const SPARK = ["#ffffff", "#ffe66b", "#ffd23a", "#9ff3ff", "#ff9ad0"];
  const RAINBOW = ["#ff4f6d", "#ff9a3c", "#ffd23a", "#5fdc5a", "#3fa2ff", "#b06bff", "#ffffff"];

  // ---------- the board's shape (static) ----------
  const COLS = CFG.board.cols,
    ROWS = CFG.board.rows,
    N = COLS * ROWS;
  const MASK = new Array(N).fill(true);
  (CFG.board.mask || []).forEach(function (row, y) {
    for (let x = 0; x < COLS; x++) if ((row[x] || ".") === ".") MASK[y * COLS + x] = false;
  });
  (CFG.board.layout || []).forEach(function (row, y) {
    for (let x = 0; x < COLS; x++) if (row[x] === ".") MASK[y * COLS + x] = false;
  });
  (CFG.board.holes || []).forEach(function (h) {
    MASK[h[1] * COLS + h[0]] = false;
  });
  // the next cell up / down a column, skipping holes (pieces fall through holes); -1 at the end
  const ABOVE = new Array(N).fill(-1),
    BELOW = new Array(N).fill(-1),
    TOP = new Array(COLS).fill(ROWS),
    NB = [];
  for (let x = 0; x < COLS; x++) {
    let last = -1;
    for (let y = 0; y < ROWS; y++) {
      const i = y * COLS + x;
      if (!MASK[i]) continue;
      if (last < 0) TOP[x] = y;
      ABOVE[i] = last;
      if (last >= 0) BELOW[last] = i;
      last = i;
    }
  }
  for (let i = 0; i < N; i++) {
    const x = i % COLS,
      y = (i / COLS) | 0;
    NB[i] = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]
      .filter(function (q) {
        return q[0] >= 0 && q[0] < COLS && q[1] >= 0 && q[1] < ROWS && MASK[q[1] * COLS + q[0]];
      })
      .map(function (q) {
        return q[1] * COLS + q[0];
      });
  }
  function X(i) {
    return i % COLS;
  }
  function Y(i) {
    return (i / COLS) | 0;
  }
  function adjacent(a, b) {
    return a >= 0 && b >= 0 && MASK[a] && MASK[b] && NB[a].indexOf(b) >= 0;
  }
  function neighbour(i, dx, dy) {
    const x = X(i) + dx,
      y = Y(i) + dy;
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS || !MASK[y * COLS + x]) return -1;
    return y * COLS + x;
  }

  // ---------- pieces, goals ----------
  const KINDS = CFG.pieces.kinds.slice(0, CFG.pieces.count || CFG.pieces.kinds.length);
  const K = KINDS.length;
  const KIX = {};
  KINDS.forEach(function (k, i) {
    KIX[k.id] = i;
    if (k.key) KIX["#" + k.key] = i;
  });
  const ITEMS = Object.assign({ image: "item", name: "ITEMS", start: [], total: 0 }, CFG.items || {});
  const GOALS = CFG.goals.map(function (g) {
    const o = Object.assign({}, g);
    if (g.type === "collect") {
      o.k = KIX[g.kind];
      if (o.k == null) throw new Error("goal kind " + g.kind + " is not one of the level's pieces");
    }
    if (g.type === "items" && !ITEMS.total) ITEMS.total = g.n;
    return o;
  });
  const GOAL_K = GOALS.filter(function (g) {
    return g.type === "collect";
  }).map(function (g) {
    return g.k;
  });

  // ---------- board model: pure data, cloned by the solver ----------
  // B.c[i]: a piece {id, k, sp, item} or null (pieces never change: a special is a new piece). k >= 0 a kind,
  // -1 the colour bomb, -2 an item, -3 a new piece not painted yet. lock / crate / jelly: layers per cell.
  function rnd(B) {
    const s = (B.rng = (B.rng + 0x6d2b79f5) | 0);
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function clone(B) {
    return { c: B.c.slice(), lock: B.lock.slice(), lockT: B.lockT, crate: B.crate.slice(), jelly: B.jelly.slice(),
      rng: B.rng, nid: B.nid, score: B.score, got: B.got.slice(), items: Object.assign({}, B.items), q: B.q.slice(),
      reserved: B.reserved, open: B.open };
  }
  function kindAt(B, i) {
    const p = B.c[i];
    return p && p.k >= 0 ? p.k : -1;
  }
  function movable(B, i) {
    return i >= 0 && MASK[i] && !!B.c[i] && !B.lock[i];
  }
  function fixed(B, i) {
    return B.crate[i] > 0 || (!!B.c[i] && B.lock[i] > 0);
  }
  // an empty cell no falling piece can reach straight from above (a crate or a locked piece in the way)
  function blocked(B, i) {
    for (let j = ABOVE[i]; j >= 0; j = ABOVE[j]) {
      if (fixed(B, j)) return true;
      if (B.c[j]) return false;
    }
    return false;
  }
  function runLen(B, i) {
    const k = kindAt(B, i);
    if (k < 0) return 0;
    let best = 0;
    [[1, 0], [0, 1]].forEach(function (d) {
      let n = 1;
      for (const s of [1, -1]) {
        let x = X(i) + d[0] * s,
          y = Y(i) + d[1] * s;
        while (x >= 0 && x < COLS && y >= 0 && y < ROWS && kindAt(B, y * COLS + x) === k) {
          n++;
          x += d[0] * s;
          y += d[1] * s;
        }
      }
      best = Math.max(best, n);
    });
    return best;
  }
  // would kind k at cell i (empty or about to be painted) complete a run of 3?
  function wouldRun(B, i, k) {
    const x = X(i),
      y = Y(i);
    const same = function (xx, yy) {
      return xx >= 0 && xx < COLS && yy >= 0 && yy < ROWS && kindAt(B, yy * COLS + xx) === k;
    };
    const h = (same(x - 1, y) ? (same(x - 2, y) ? 2 : 1) : 0) + (same(x + 1, y) ? (same(x + 2, y) ? 2 : 1) : 0);
    const v = (same(x, y - 1) ? (same(x, y - 2) ? 2 : 1) : 0) + (same(x, y + 1) ? (same(x, y + 2) ? 2 : 1) : 0);
    return h >= 2 || v >= 2;
  }
  function pickNoMatch(B, i, avoid) {
    const ok = [];
    for (let k = 0; k < K; k++) if (k !== avoid && !wouldRun(B, i, k)) ok.push(k);
    const pool = ok.length ? ok : KINDS.map(function (_, k) { return k; });
    return pool[Math.floor(rnd(B) * pool.length)];
  }
  // refill weights: weights by kind id, times the bias on the kinds the goals need right now (the goal kind; the
  // kinds of pieces held in a blocker or next to a crate; the pieces under an item), scaled by r = their share
  function weighted(B, pool, ctx) {
    const W = CFG.refill.weights || {},
      rel = ctx && ctx.bias !== 1 ? relevant(B) : null;
    const w = pool.map(function (k) {
      const base = W[KINDS[k].id] == null ? 1 : W[KINDS[k].id];
      return rel ? base * (1 + (ctx.bias - 1) * rel[k]) : base;
    });
    let r = rnd(B) * w.reduce(function (a, b) { return a + b; }, 0);
    for (let n = 0; n < pool.length; n++) if ((r -= w[n]) <= 0) return pool[n];
    return pool[pool.length - 1];
  }
  function relevant(B) {
    const n = new Array(K).fill(0),
      add = function (i, v) {
        const k = kindAt(B, i);
        if (k >= 0) n[k] += v;
      };
    GOALS.forEach(function (g) {
      if (g.type === "collect") n[g.k] += 4;
      else if (g.type === "clear")
        for (let i = 0; i < N; i++) {
          if (g.blocker === "crate" ? B.crate[i] : g.blocker === "jelly" ? B.jelly[i] : B.lockT[i] === g.blocker && B.lock[i]) {
            if (g.blocker === "crate") NB[i].forEach(function (j) { add(j, 1); });
            else add(i, 1);
          }
        }
      else if (g.type === "items")
        for (let i = 0; i < N; i++) if (B.c[i] && B.c[i].item) for (let j = BELOW[i]; j >= 0; j = BELOW[j]) add(j, 1);
    });
    const top = Math.max.apply(null, n) || 1;
    return n.map(function (v) { return v / top; });
  }
  function cellsOf(spec) {
    if (spec.cells) return spec.cells.map(function (q) { return q[1] * COLS + q[0]; });
    const out = [],
      r = spec.rect || [0, 0, COLS - 1, ROWS - 1];
    for (let y = r[1]; y <= r[3]; y++) for (let x = r[0]; x <= r[2]; x++) out.push(y * COLS + x);
    return out;
  }
  function newBoard(seedV) {
    const z = function () { return new Array(N).fill(0); };
    const B = { c: new Array(N).fill(null), lock: z(), lockT: new Array(N).fill(null), crate: z(), jelly: z(),
      rng: seedV | 0, nid: 1, score: 0, got: new Array(K).fill(0), items: { got: 0, spawned: 0, pending: 0 },
      q: new Array(COLS).fill(0), reserved: null, open: null };
    CFG.blockers.forEach(function (bl) {
      cellsOf(bl).forEach(function (i) {
        if (!MASK[i]) return;
        if (bl.type === "crate") B.crate[i] = bl.layers || 1;
        else if (bl.type === "jelly") B.jelly[i] = bl.layers || 1;
        else {
          B.lock[i] = bl.layers || 1;
          B.lockT[i] = bl.type;
        }
      });
    });
    ITEMS.start.forEach(function (q) {
      const i = q[1] * COLS + q[0];
      if (!MASK[i] || B.crate[i] || B.items.spawned >= ITEMS.total) return;
      B.c[i] = { id: B.nid++, k: -2, item: true };
      B.lock[i] = 0;
      B.items.spawned++;
    });
    const L = CFG.board.layout;
    for (let i = 0; i < N; i++) {
      if (!MASK[i] || B.crate[i] || B.c[i]) continue;
      const ch = L && L[Y(i)] ? L[Y(i)][X(i)] : "?";
      if (ch === "@") B.c[i] = { id: B.nid++, k: -1, sp: "color" };
      else B.c[i] = { id: B.nid++, k: KIX["#" + ch] != null ? KIX["#" + ch] : pickNoMatch(B, i, -1), sp: null };
    }
    return B;
  }
  function reservedId(B, id) {
    return !!(B.reserved && B.reserved.has(id));
  }
  // the payoff's setup: four of a kind in a row with a gap, and the fifth just above the gap (one swap from a colour
  // bomb), in the lowest row where all six cells are free, so cascades above leave it alone
  function plant(B) {
    const free = function (i) {
      return MASK[i] && B.c[i] && B.c[i].k >= 0 && !B.c[i].sp && !B.lock[i] && !B.crate[i];
    };
    for (let y = ROWS - 1; y >= 1; y--)
      for (let x0 = 0; x0 + 4 < COLS; x0++) {
        const row = [0, 1, 2, 3, 4].map(function (d) { return y * COLS + x0 + d; }),
          gap = row[2],
          up = gap - COLS;
        if (!row.every(free) || !free(up)) continue;
        const C = GOAL_K.length ? GOAL_K[0] : Math.floor(rnd(B) * K);
        const set = function (i, k) { B.c[i] = { id: B.nid++, k: k, sp: null }; };
        row.forEach(function (i) { if (i !== gap) set(i, C); });
        set(up, C);
        set(gap, (C + 1 + Math.floor(rnd(B) * (K - 1))) % K);
        B.reserved = new Set(row.concat([up]).map(function (i) { return B.c[i].id; }));
        return true;
      }
    return false;
  }
  // recolour pieces (never the planted ones) until no match stands on the board
  function repair(B) {
    for (let pass = 0; pass < 80; pass++) {
      const gs = P.match(B, api);
      if (!gs.length) return true;
      gs.forEach(function (g) {
        const i = g.cells.find(function (j) { return B.c[j] && !B.c[j].sp && !reservedId(B, B.c[j].id); });
        if (i != null) B.c[i] = { id: B.c[i].id, k: pickNoMatch(B, i, g.k), sp: null };
      });
    }
    return false;
  }
  function goalLeft(B, g) {
    if (g.type === "collect") return Math.max(0, g.n - B.got[g.k]);
    if (g.type === "score") return Math.max(0, g.n - B.score);
    if (g.type === "items") return Math.max(0, g.n - B.items.got);
    if (g.type === "clear") {
      let n = 0;
      for (let i = 0; i < N; i++)
        n += g.blocker === "crate" ? B.crate[i] : g.blocker === "jelly" ? B.jelly[i] : B.lockT[i] === g.blocker ? B.lock[i] : 0;
      return n;
    }
    return 0;
  }
  // how far down the items are (for the solver: moving an item down is progress before it is collected)
  function itemDepth(B) {
    let d = B.items.got * ROWS;
    for (let i = 0; i < N; i++) if (B.c[i] && B.c[i].item) d += Y(i);
    return d;
  }

  // ---------- resolving a swap: clear, fire, make specials, fall, refill, repeat ----------
  function newPiece(B, x) {
    if (B.items.pending > 0) {
      B.items.pending--;
      return { id: B.nid++, k: -2, item: true };
    }
    const Q = CFG.refill.queue;
    if (Q && Q[x] && B.q[x] < Q[x].length) {
      const k = KIX["#" + Q[x][B.q[x]++]];
      if (k != null) return { id: B.nid++, k: k, sp: null };
    }
    return { id: B.nid++, k: -3, sp: null };
  }
  // new pieces get their kind where they landed: with chance `luck` one that completes a match (a cascade), else one
  // that does not, so cascades come from the seeded luck and the player's own swap, never by accident
  function paint(B, ctx) {
    const RF = CFG.refill,
      L = ctx.step > RF.maxSteps ? 0 : Math.min(0.95, ctx.luck) * Math.pow(RF.decay, Math.max(0, ctx.step - 1));
    for (let y = ROWS - 1; y >= 0; y--)
      for (let x = 0; x < COLS; x++) {
        const i = y * COLS + x,
          p = B.c[i];
        if (!p || p.k !== -3) continue;
        const hit = [],
          safe = [];
        for (let k = 0; k < K; k++) (wouldRun(B, i, k) ? hit : safe).push(k);
        p.k = weighted(B, hit.length && rnd(B) < L ? hit : safe.length ? safe : hit, ctx);
      }
  }
  function collectItems(B, ev) {
    let n = 0;
    for (let i = 0; i < N; i++) {
      const p = B.c[i];
      if (!p || !p.item || BELOW[i] >= 0) continue;
      B.c[i] = null;
      B.items.got++;
      n++;
      ev.collect.push({ id: p.id, i: i });
      if (B.items.spawned < ITEMS.total) {
        B.items.spawned++;
        B.items.pending++;
      }
    }
    return n;
  }
  function dist(a, b) {
    return Math.hypot(X(a) - X(b), Y(a) - Y(b));
  }
  function clearStep(B, groups, combo, swapCells, ctx) {
    const step = ctx.step;
    const ev = { step: step, clear: [], fire: [], make: [], hit: [], fall: [], spawn: [], collect: [], score: 0,
      got: new Array(K).fill(0), combo: combo ? combo.kind : null, left: null };
    const mark = new Map(),
      dep = new Map(),
      fireAs = new Map(),
      spent = new Set(),
      makes = [];
    groups.forEach(function (g) {
      const mk = P.specials.make(g, swapCells, api);
      if (mk) makes.push({ at: mk.at, k: mk.sp === "color" ? -1 : g.k, sp: mk.sp, g: g });
      g.cells.forEach(function (i) {
        mark.set(i, "m");
        dep.set(i, 0);
      });
    });
    if (combo) {
      const o = swapCells[1];
      swapCells.forEach(function (i) { spent.add(i); mark.set(i, "b"); dep.set(i, 0); });
      combo.cells.forEach(function (i) {
        if (!mark.has(i)) {
          mark.set(i, "b");
          dep.set(i, 0.1 + dist(i, o) * 0.025);
        }
      });
      (combo.fires || []).forEach(function (f) { fireAs.set(f.i, f.sp); });
      ev.fire.push({ i: o, sp: combo.kind, cells: combo.cells, k: combo.k, d: 0 });
    }
    // specials caught in the clear fire, chain by chain
    const queue = Array.from(mark.keys()),
      fired = new Set();
    while (queue.length) {
      const i = queue.shift(),
        p = B.c[i];
      if (!p || p.item || fired.has(i) || spent.has(i) || B.lock[i] > 0) continue;
      const sp = fireAs.get(i) || p.sp;
      if (!sp) continue;
      fired.add(i);
      const f = P.specials.fire(B, i, sp, api),
        d0 = dep.get(i) || 0;
      ev.fire.push({ i: i, sp: sp, cells: f.cells, k: f.k, d: d0 });
      f.cells.forEach(function (j) {
        if (mark.has(j)) return;
        mark.set(j, "b");
        dep.set(j, d0 + 0.07 + dist(i, j) * 0.025);
        queue.push(j);
      });
    }
    const crates = new Map();
    mark.forEach(function (how, i) {
      if (!MASK[i]) return;
      const d = dep.get(i) || 0;
      if (B.crate[i] > 0) {
        if (how === "b" && !crates.has(i)) crates.set(i, d);
        return;
      }
      if (how === "m")
        NB[i].forEach(function (j) {
          if (B.crate[j] > 0 && !crates.has(j)) crates.set(j, d);
        });
      const p = B.c[i];
      if (!p || p.item) return;
      if (B.lock[i] > 0) {
        B.lock[i]--;
        ev.hit.push({ i: i, what: B.lockT[i], left: B.lock[i], d: d });
        ev.score += SC.hit;
        return;
      }
      B.c[i] = null;
      ev.clear.push({ id: p.id, i: i, k: p.k, sp: p.sp, d: d });
      if (p.k >= 0) ev.got[p.k]++;
      ev.score += SC.piece * step;
      if (B.jelly[i] > 0) {
        B.jelly[i]--;
        ev.hit.push({ i: i, what: "jelly", left: B.jelly[i], d: d });
      }
    });
    crates.forEach(function (d, i) {
      B.crate[i]--;
      ev.hit.push({ i: i, what: "crate", left: B.crate[i], d: d });
      ev.score += SC.hit;
    });
    makes.forEach(function (m) {
      let at = m.at;
      if (B.c[at] || !MASK[at] || B.crate[at])
        at = m.g.cells.find(function (j) { return !B.c[j] && !B.crate[j]; });
      if (at == null) return;
      const np = { id: B.nid++, k: m.k, sp: m.sp };
      B.c[at] = np;
      ev.make.push({ id: np.id, i: at, k: np.k, sp: np.sp });
      ev.score += SC.special;
    });
    B.score += ev.score;
    for (let k = 0; k < K; k++) B.got[k] += ev.got[k];
    return ev;
  }
  function settle(B, ev, ctx) {
    const dest = new Map(),
      born = new Map(),
      at0 = new Map();
    B.c.forEach(function (p, i) { if (p) at0.set(p.id, i); });
    for (let pass = 0; pass < 6; pass++) {
      const g = P.gravity(B, ctx, api);
      g.fall.forEach(function (f) { dest.set(f.id, f.to); });
      g.spawn.forEach(function (s) {
        born.set(s.id, s);
        dest.set(s.id, s.to);
      });
      paint(B, ctx);
      if (!collectItems(B, ev)) break;
    }
    ev.fallN = 0; // the longest fall in cells: the replay waits for it
    dest.forEach(function (to, id) {
      const s = born.get(id);
      if (s) ev.spawn.push({ id: id, p: s.p, x: s.x, n: s.n, to: to });
      else ev.fall.push({ id: id, to: to });
      ev.fallN = Math.max(ev.fallN, s ? Y(to) - (TOP[s.x] - 1 - s.n) : dist(at0.get(id), to));
    });
    ev.left = GOALS.map(function (g) { return goalLeft(B, g); });
  }
  // one swap, played out on B to the end of its cascades; null when the swap is illegal (B unchanged)
  function resolve(B, a, b, ctx) {
    const combo = P.specials.combo(B, a, b, api),
      pa = B.c[a],
      pb = B.c[b];
    B.c[a] = pb;
    B.c[b] = pa;
    let groups = P.match(B, api);
    if (!combo && !groups.length) {
      B.c[a] = pa;
      B.c[b] = pb;
      return null;
    }
    const log = { a: a, b: b, steps: [], combo: combo ? combo.kind : null };
    for (let step = 1; step <= 40; step++) {
      ctx.step = step;
      const ev = clearStep(B, groups, step === 1 ? combo : null, step === 1 ? [a, b] : [], ctx);
      settle(B, ev, ctx);
      log.steps.push(ev);
      groups = P.match(B, api);
      if (!groups.length) break;
    }
    return log;
  }

  // ---------- solver: every valid swap, played ahead and scored ----------
  function listSwaps(B) {
    const out = [];
    for (let i = 0; i < N; i++) {
      if (!movable(B, i)) continue;
      [X(i) + 1 < COLS ? i + 1 : -1, i + COLS < N ? i + COLS : -1].forEach(function (j) {
        if (j >= 0 && P.swap(B, i, j, api)) out.push(orient(B, i, j));
      });
    }
    return out;
  }
  // the hand drags the piece that makes the match (a colour bomb first), so the move reads at a glance
  function orient(B, i, j) {
    const pi = B.c[i],
      pj = B.c[j];
    if (pj.sp === "color" && pi.sp !== "color") return { a: j, b: i };
    if (pi.sp === "color") return { a: i, b: j };
    B.c[i] = pj;
    B.c[j] = pi;
    const mi = runLen(B, j),
      mj = runLen(B, i);
    B.c[i] = pi;
    B.c[j] = pj;
    return mj > mi ? { a: j, b: i } : { a: i, b: j };
  }
  // the refill for a swap by a player with gm good swaps out of sw (this one counted)
  function moveCtx(gm, sw) {
    const f = Math.max(0.05, sw > 0 && gm / sw >= DIFF.goodRatio ? DIFF.good : DIFF.careless);
    return { luck: CFG.refill.luck / f, bias: CFG.refill.goalBias / (f * f), step: 1 };
  }
  function evaluate(B, m, ctx) {
    const S = clone(B),
      log = resolve(S, m.a, m.b, Object.assign({}, ctx));
    if (!log) return null;
    let gain = 0,
      done = true;
    GOALS.forEach(function (g) {
      const l0 = goalLeft(B, g),
        l1 = goalLeft(S, g);
      gain += (l0 - l1) / Math.max(1, g.n);
      if (g.type === "items") gain += (itemDepth(S) - itemDepth(B)) / (ROWS * Math.max(1, g.n)) * 0.5;
      if (l1 > 0) done = false;
    });
    const st = { cleared: 0, made: 0, fired: 0, steps: log.steps.length, big: !!log.combo, touch: false };
    log.steps.forEach(function (ev) {
      st.cleared += ev.clear.length;
      ev.make.forEach(function (mk) {
        st.made += mk.sp === "color" ? 3 : mk.sp === "bomb" ? 1.5 : 1;
        if (mk.sp === "color") st.big = true;
      });
      ev.fire.forEach(function (f) {
        st.fired++;
        if (f.sp === "color") st.big = true;
      });
      if (B.reserved) {
        ev.clear.forEach(function (c) { if (reservedId(B, c.id)) st.touch = true; });
        ev.fall.forEach(function (f) { if (reservedId(B, f.id)) st.touch = true; });
      }
    });
    if (B.reserved && (reservedId(B, B.c[m.a].id) || reservedId(B, B.c[m.b].id))) st.touch = true;
    m.score = (done ? 1000 : 0) + gain * 120 + st.cleared * 0.6 + st.made * 7 + st.fired * 3 + st.steps * 1.5;
    m.win = done;
    m.st = st;
    m.steps = st.steps;
    return m;
  }
  // the hint: the best-scoring swap. For the first payoff.afterSwaps swaps it saves the colour-bomb setup and every
  // combo for the payoff (still a real good move: the next best). The first move is the level script's opening swap.
  function think() {
    const ctx = moveCtx(G.goodMoves + 1, G.swaps + 1);
    G.opts = listSwaps(B)
      .map(function (m) { return evaluate(B, m, ctx); })
      .filter(Boolean);
    let pool = G.opts;
    if (G.swaps < CFG.payoff.afterSwaps && !G.payoffDone) {
      const calm = pool.filter(function (m) { return !m.st.big && !m.st.touch; });
      if (calm.length) pool = calm;
    }
    let best = null;
    pool.forEach(function (m) {
      if (!best || m.score > best.score) best = m;
    });
    if (G.swaps === 0 && B.open) {
      const o = G.opts.find(function (m) { return m.a === B.open.a && m.b === B.open.b; });
      if (o) best = o;
    }
    G.hint = best;
  }
  function oneMoreWins() {
    const ctx = moveCtx(G.goodMoves + 1, G.swaps + 1);
    return listSwaps(B).some(function (m) {
      const e = evaluate(B, m, ctx);
      return e && e.win;
    });
  }
  // a dead board: move the free pieces around (seeded) until a swap exists and nothing matches
  function reshuffle(B) {
    const cells = [],
      pieces = [];
    for (let i = 0; i < N; i++)
      if (movable(B, i) && !B.c[i].item) {
        cells.push(i);
        pieces.push(B.c[i]);
      }
    for (let tries = 0; tries < 120; tries++) {
      for (let n = pieces.length - 1; n > 0; n--) {
        const j = Math.floor(rnd(B) * (n + 1)),
          t = pieces[n];
        pieces[n] = pieces[j];
        pieces[j] = t;
      }
      cells.forEach(function (i, n) { B.c[i] = pieces[n]; });
      if (tries > 60) cells.forEach(function (i) { if (!B.c[i].sp) B.c[i] = { id: B.c[i].id, k: pickNoMatch(B, i, -1), sp: null }; });
      if (!P.match(B, api).length && listSwaps(B).length) break;
    }
    return cells.map(function (i) { return { id: B.c[i].id, to: i }; });
  }
  function buildOpening() {
    let fallback = null;
    const free = function (B, m) {
      return !reservedId(B, B.c[m.a].id) && !reservedId(B, B.c[m.b].id);
    };
    for (let s = 0; s < 400; s++) {
      const B = newBoard(Math.imul(CFG.seed + 1, 2654435761) + s * 40503);
      if (!CFG.board.layout && CFG.payoff.plant) plant(B);
      if (!repair(B)) continue;
      const opts = listSwaps(B).filter(function (m) { return free(B, m); });
      if (!opts.length) continue;
      if (!fallback) fallback = B;
      if (CFG.board.layout) return B; // a written board is used as it is
      // the level script: the first good swap makes a special at once (a line or a bomb), whatever the refill does
      const open = opts.find(function (m) {
        const S = clone(B);
        const pa = S.c[m.a];
        S.c[m.a] = S.c[m.b];
        S.c[m.b] = pa;
        return P.match(S, api).some(function (g) {
          const mk = P.specials.make(g, [m.a, m.b], api);
          return mk && mk.sp !== "color" && !g.cells.some(function (j) { return reservedId(S, S.c[j].id); });
        });
      });
      if (open && opts.length >= 3) {
        B.open = { a: open.a, b: open.b };
        return B;
      }
    }
    return fallback || newBoard(CFG.seed);
  }

  // ---------- the default parts ----------
  const PARTS = { input: {}, swap: {}, match: {}, gravity: {}, specials: {}, payoff: {}, win: {} };
  let P = {};
  PARTS.input.dragOrTap = {
    down: function (x, y, api) {
      const G = api.G,
        i = api.cellAt(x, y);
      if (i < 0 || !api.movable(i)) {
        G.sel = -1;
        return;
      }
      if (G.sel >= 0 && G.sel !== i && api.adjacent(G.sel, i)) {
        const a = G.sel;
        G.sel = -1;
        api.trySwap(a, i);
        return;
      }
      G.drag = { i: i, x: x, y: y, was: G.sel === i };
      api.select(i);
    },
    move: function (x, y, api) {
      const G = api.G,
        d = G.drag;
      if (!d) return;
      const dx = x - d.x,
        dy = y - d.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < api.L.cell * 0.36) return;
      G.drag = null;
      G.sel = -1;
      const hz = Math.abs(dx) > Math.abs(dy),
        j = api.neighbour(d.i, hz ? Math.sign(dx) : 0, hz ? 0 : Math.sign(dy));
      if (j >= 0) api.trySwap(d.i, j);
    },
    up: function (x, y, api) {
      const G = api.G;
      if (G.drag && G.drag.was) G.sel = -1; // a second tap on the lifted piece puts it down
      G.drag = null;
    },
    hint: function (api) {
      const h = api.G.hint;
      return h ? { from: api.center(h.a), to: api.center(h.b) } : null;
    },
  };
  PARTS.swap.adjacent = function (B, a, b, api) {
    if (!adjacent(a, b) || !movable(B, a) || !movable(B, b)) return false;
    if (B.c[a].item && B.c[b].item) return false;
    if (P.specials.combo(B, a, b, api)) return true;
    const pa = B.c[a];
    B.c[a] = B.c[b];
    B.c[b] = pa;
    const ok = runLen(B, a) >= 3 || runLen(B, b) >= 3;
    B.c[b] = B.c[a];
    B.c[a] = pa;
    return ok;
  };
  PARTS.match.lines = function (B) {
    const runs = [];
    const scan = function (len, other, at) {
      for (let o = 0; o < other; o++) {
        let s = 0;
        while (s < len) {
          const k = kindAt(B, at(s, o));
          let e = s;
          if (k >= 0) while (e + 1 < len && kindAt(B, at(e + 1, o)) === k) e++;
          if (k >= 0 && e - s >= 2) {
            const cells = [];
            for (let q = s; q <= e; q++) cells.push(at(q, o));
            runs.push({ dir: len === COLS && at(1, 0) === 1 ? "h" : "v", k: k, cells: cells });
          }
          s = e + 1;
        }
      }
    };
    scan(COLS, ROWS, function (s, o) { return o * COLS + s; });
    scan(ROWS, COLS, function (s, o) { return s * COLS + o; });
    // crossing runs (L, T, +) are one group
    const root = runs.map(function (_, n) { return n; }),
      owner = {};
    const find = function (n) {
      while (root[n] !== n) n = root[n] = root[root[n]];
      return n;
    };
    runs.forEach(function (r, n) {
      r.cells.forEach(function (i) {
        if (owner[i] != null) root[find(owner[i])] = find(n);
        owner[i] = n;
      });
    });
    const groups = {};
    runs.forEach(function (r, n) {
      const g = (groups[find(n)] = groups[find(n)] || { k: r.k, cells: [], runs: [] });
      g.runs.push(r);
      r.cells.forEach(function (i) { if (g.cells.indexOf(i) < 0) g.cells.push(i); });
    });
    return Object.keys(groups).map(function (k) { return groups[k]; });
  };
  PARTS.gravity.fall = function (B, ctx, api) {
    const out = { fall: [], spawn: [] },
      born = new Array(COLS).fill(0);
    for (let tick = 0; tick < ROWS * 4; tick++) {
      let moved = false;
      for (let y = ROWS - 1; y >= 0; y--)
        for (let x = 0; x < COLS; x++) {
          const i = y * COLS + x;
          if (!MASK[i] || B.c[i] || B.crate[i]) continue;
          const up = ABOVE[i];
          if (up < 0) {
            const p = api.newPiece(B, x);
            B.c[i] = p;
            out.spawn.push({ id: p.id, p: p, x: x, n: born[x]++, to: i });
            moved = true;
            continue;
          }
          if (B.c[up] && !fixed(B, up)) {
            const p = B.c[up];
            B.c[i] = p;
            B.c[up] = null;
            out.fall.push({ id: p.id, to: i });
            moved = true;
            continue;
          }
          if (!blocked(B, i) || y === 0) continue;
          // nothing can come straight down: slide in from the upper left or right
          for (const dx of [-1, 1]) {
            if (x + dx < 0 || x + dx >= COLS) continue;
            const j = i - COLS + dx;
            if (!MASK[j] || !B.c[j] || fixed(B, j)) continue;
            const bj = BELOW[j];
            if (bj >= 0 && !B.c[bj] && !B.crate[bj]) continue; // it falls straight down instead
            const p = B.c[j];
            B.c[i] = p;
            B.c[j] = null;
            out.fall.push({ id: p.id, to: i });
            moved = true;
            break;
          }
        }
      if (!moved) break;
    }
    return out;
  };
  function line(y) {
    const o = [];
    for (let x = 0; x < COLS; x++) if (MASK[y * COLS + x]) o.push(y * COLS + x);
    return o;
  }
  function column(x) {
    const o = [];
    for (let y = 0; y < ROWS; y++) if (MASK[y * COLS + x]) o.push(y * COLS + x);
    return o;
  }
  function square(i, r) {
    const o = [];
    for (let y = Y(i) - r; y <= Y(i) + r; y++)
      for (let x = X(i) - r; x <= X(i) + r; x++)
        if (x >= 0 && x < COLS && y >= 0 && y < ROWS && MASK[y * COLS + x]) o.push(y * COLS + x);
    return o;
  }
  function ofKind(B, k) {
    const o = [];
    for (let i = 0; i < N; i++) if (kindAt(B, i) === k) o.push(i);
    return o;
  }
  PARTS.specials.classic = {
    // 5 in a line: colour bomb; crossing lines (L, T, +): bomb; 4 in a line: a line blast along that line
    make: function (g, swapCells) {
      const S = CFG.specials;
      let long = g.runs[0],
        h = false,
        v = false;
      g.runs.forEach(function (r) {
        if (r.cells.length > long.cells.length) long = r;
        if (r.dir === "h") h = true;
        else v = true;
      });
      const n = long.cells.length;
      let sp = null;
      if (n >= 5 && S.color) sp = "color";
      else if (h && v && S.bomb) sp = "bomb";
      else if (n >= 4 && S.line) sp = long.dir === "h" ? "row" : "col";
      if (!sp) return null;
      let at = -1;
      for (let s = swapCells.length - 1; s >= 0; s--)
        if (g.cells.indexOf(swapCells[s]) >= 0) {
          at = swapCells[s];
          break;
        }
      if (at < 0 && sp === "bomb")
        at = g.cells.find(function (i) {
          return g.runs.filter(function (r) { return r.cells.indexOf(i) >= 0; }).length > 1;
        });
      if (at == null || at < 0) at = long.cells[Math.floor((n - 1) / 2)];
      return { sp: sp, at: at };
    },
    fire: function (B, i, sp) {
      if (sp === "row") return { cells: line(Y(i)) };
      if (sp === "col") return { cells: column(X(i)) };
      if (sp === "bomb") return { cells: square(i, CFG.specials.bombRadius) };
      // a colour bomb caught in a blast takes the most common kind
      const n = new Array(K).fill(0);
      for (let j = 0; j < N; j++) if (kindAt(B, j) >= 0) n[kindAt(B, j)]++;
      const k = n.indexOf(Math.max.apply(null, n));
      return { cells: ofKind(B, k).concat([i]), k: k };
    },
    combo: function (B, a, b) {
      const pa = B.c[a],
        pb = B.c[b];
      if (!pa || !pb || pa.item || pb.item) return null;
      const A = pa.sp,
        Bs = pb.sp;
      if (A === "color" || Bs === "color") {
        const other = A === "color" ? pb : pa;
        if (other.sp === "color") {
          const all = [];
          for (let i = 0; i < N; i++) if (MASK[i]) all.push(i);
          return { kind: "color+color", cells: all, fires: [] };
        }
        const k = other.k,
          cells = ofKind(B, k);
        if (!other.sp) return { kind: "color", cells: cells, fires: [], k: k };
        return { kind: other.sp === "bomb" ? "color+bomb" : "color+line", cells: cells, k: k,
          fires: cells.map(function (i) {
            return { i: i, sp: other.sp === "bomb" ? "bomb" : (X(i) + Y(i)) % 2 ? "row" : "col" };
          }) };
      }
      if (!A || !Bs) return null;
      const la = A !== "bomb",
        lb = Bs !== "bomb";
      let cells = [];
      if (la && lb) cells = line(Y(b)).concat(column(X(b)));
      else if (la || lb)
        for (let d = -1; d <= 1; d++) {
          if (Y(b) + d >= 0 && Y(b) + d < ROWS) cells = cells.concat(line(Y(b) + d));
          if (X(b) + d >= 0 && X(b) + d < COLS) cells = cells.concat(column(X(b) + d));
        }
      else cells = square(b, CFG.specials.comboRadius);
      return { kind: la && lb ? "line+line" : la || lb ? "line+bomb" : "bomb+bomb", cells: cells, fires: [] };
    },
  };
  PARTS.payoff.rainbow = function (info, api) {
    PA.flash("#ffffff", 0.55, 0.4);
    PA.shake(16, 0.6);
    PA.audio.duck(0.12, 1.8);
    PA.audio.play("bomb", 1);
    api.banner(T.payoff, "#ffe14d");
    const c = api.center(info.at);
    for (let n = 0; n < 3; n++)
      api.later(n * 0.18, function () {
        api.fx.burst(c.x, c.y, { n: 34, colors: RAINBOW, speed: 760, life: 1.0, size: 15, gravity: 600, lift: 220 });
      });
    PA.setTimeScale(0.55, 0.1);
    PA.after(0.9, function () { PA.setTimeScale(1, 0.3); }, true);
  };
  PARTS.win.goals = function (api) {
    if (api.goalsLeft().every(function (n) { return n <= 0; })) return { result: "win", why: "goals" };
    if (R.moves > 0 && api.G.movesLeft <= 0) return { result: "close", why: "moves" };
    return null;
  };

  // ---------- view ----------
  const L = { cell: 80, x: 0, y: 0, w: 0, h: 0 };
  function layout() {
    const v = PA.view,
      W = CFG.view;
    L.cell = Math.min(W.maxCell, (v.w - 2 * W.side) / COLS, (v.h - W.top - W.bottom) / ROWS);
    L.w = L.cell * COLS;
    L.h = L.cell * ROWS;
    L.x = (v.w - L.w) / 2;
    L.y = W.top + (v.h - W.top - W.bottom - L.h) / 2;
  }
  function center(i) {
    return { x: L.x + (X(i) + 0.5) * L.cell, y: L.y + (Y(i) + 0.5) * L.cell };
  }
  function cellAt(x, y) {
    const cx = Math.floor((x - L.x) / L.cell),
      cy = Math.floor((y - L.y) / L.cell);
    if (cx < 0 || cx >= COLS || cy < 0 || cy >= ROWS || !MASK[cy * COLS + cx]) return -1;
    return cy * COLS + cx;
  }

  let OPEN, B, G, VP, VB;
  const fx = PA.makeFx(),
    ufx = PA.makeFx();
  function later(sec, fn, real) {
    const gen = G.gen;
    PA.after(sec, function () {
      if (G.gen === gen) fn();
    }, real);
  }
  function vis(p, i) {
    return { id: p.id, p: p, x: X(i), y: Y(i), s: 1, a: 1, land: 0, kick: 0, dying: false, born: 0, ph: (p.id * 1.7) % 6.3 };
  }
  function syncVis() {
    const seen = new Set();
    B.c.forEach(function (p, i) {
      if (!p) return;
      seen.add(p.id);
      let vp = VP.get(p.id);
      if (!vp) VP.set(p.id, (vp = vis(p, i)));
      vp.p = p;
      if (!vp.dying && (Math.abs(vp.x - X(i)) > 0.01 || Math.abs(vp.y - Y(i)) > 0.01)) {
        PA.killTweens(vp, "x");
        PA.killTweens(vp, "y");
        PA.tween(vp, { x: X(i), y: Y(i) }, 0.15);
      }
    });
    VP.forEach(function (vp, id) {
      if (!seen.has(id) && !vp.dying) VP.delete(id);
    });
  }
  function copyBlockers() {
    VB = { lock: B.lock.slice(), crate: B.crate.slice(), jelly: B.jelly.slice() };
  }
  function playing() {
    return G.phase === "play";
  }
  function goalsLeft() {
    return GOALS.map(function (g) { return goalLeft(B, g); });
  }
  function goalName(g, n) {
    if (g.type === "collect") return n + " " + KINDS[g.k].name;
    if (g.type === "clear") return n + " " + (T.blockers[g.blocker] || g.blocker.toUpperCase());
    if (g.type === "score") return n + " " + T.points;
    return n + " " + ITEMS.name;
  }
  function leftText(left) {
    return GOALS.map(function (g, n) { return left[n] > 0 ? goalName(g, left[n]) : null; })
      .filter(Boolean)
      .join(" + ");
  }
  function showBanner(text, color) {
    G.banner = { text: text, color: color, s: 0, small: true };
    PA.tween(G.banner, { s: 1 }, 0.35, { ease: "outBack", real: true });
    const bn = G.banner;
    PA.after(1.5, function () { if (G.banner === bn) G.banner = null; }, true);
  }

  // ---------- playing a swap ----------
  function slide(vp, to, dur) {
    PA.killTweens(vp, "x");
    PA.killTweens(vp, "y");
    PA.tween(vp, { x: X(to), y: Y(to) }, dur, { ease: "inOutQuad" });
  }
  function select(i) {
    G.sel = i;
    const vp = VP.get(B.c[i].id);
    if (vp) {
      vp.kick = 1;
      PA.tween(vp, { kick: 0 }, 0.25);
    }
  }
  function trySwap(a, b) {
    if (G.busy || G.over || !playing()) return;
    G.sel = -1;
    if (!adjacent(a, b) || !movable(B, a) || !movable(B, b)) return;
    const va = VP.get(B.c[a].id),
      vb = VP.get(B.c[b].id);
    G.busy = true;
    slide(va, b, R.swapTime);
    slide(vb, a, R.swapTime);
    PA.audio.play("swap", 0.55);
    if (!P.swap(B, a, b, api)) {
      // illegal: slide back with a wobble, costs nothing
      later(R.swapTime, function () {
        slide(va, a, R.swapTime);
        slide(vb, b, R.swapTime);
        PA.audio.play("bad", 0.6);
        va.kick = vb.kick = 1;
        PA.tween(va, { kick: 0 }, 0.35);
        PA.tween(vb, { kick: 0 }, 0.35);
      });
      later(R.swapTime * 2 + 0.05, function () { G.busy = false; });
      PA.emit("badSwap", { a: a, b: b });
      return;
    }
    const mv = G.opts.find(function (m) { return (m.a === a && m.b === b) || (m.a === b && m.b === a); });
    const good = !!(mv && G.hint && mv.score >= DIFF.goodShare * G.hint.score);
    if (good) G.goodMoves++;
    G.movesLeft--;
    G.swaps++;
    G.hint = null;
    G.callout = null;
    const log = resolve(B, a, b, moveCtx(G.goodMoves, G.swaps));
    G.bestSteps = Math.max(G.bestSteps, log.steps.length);
    PA.emit("swap", { n: G.swaps, good: good, steps: log.steps.length, combo: log.combo, movesLeft: G.movesLeft, goodMoves: G.goodMoves });
    if (log.steps.length >= 3) PA.emit("cascade", { steps: log.steps.length });
    if (R.moves > 0 && G.movesLeft === R.lowMoves) {
      later(0.4, function () {
        showBanner(T.lowMoves.replace("{n}", R.lowMoves), "#ff8ac8");
        PA.emit("lowMoves", { movesLeft: G.movesLeft });
      });
    }
    replay(log, R.swapTime);
  }
  function clearDur(ev) {
    let d = 0;
    ev.clear.forEach(function (c) { d = Math.max(d, c.d); });
    ev.hit.forEach(function (h) { d = Math.max(d, h.d); });
    return R.popTime + d + (ev.fire.length ? 0.1 : 0) + (ev.combo ? 0.25 : 0);
  }
  function fallDur(n) {
    return Math.min(0.38, 0.12 + R.fallTime * n);
  }
  function replay(log, t) {
    let total = 0,
      payAt = -1;
    log.steps.forEach(function (ev, n) {
      total += ev.clear.length;
      if (payAt < 0 && (ev.combo || ev.fire.some(function (f) { return f.sp === "color"; }) ||
        (G.swaps > CFG.payoff.afterSwaps && total >= CFG.payoff.minClear))) payAt = n;
    });
    log.steps.forEach(function (ev, n) {
      later(t, function () {
        showClear(ev, log);
        if (n === payAt && !G.payoffDone) {
          G.payoffDone = true;
          G.payoffT = Math.round(G.t * 10) / 10;
          const f = ev.fire[0];
          P.payoff({ at: f ? f.i : log.b, cleared: total, combo: log.combo }, api);
          PA.emit("payoff", { cleared: total, combo: log.combo, t: G.payoffT });
        }
      });
      t += clearDur(ev);
      later(t, function () { showFall(ev); });
      t += fallDur(ev.fallN) + 0.06;
    });
    later(t, settled);
  }
  function beam(kind, i, d, k, to) {
    G.beams.push({ kind: kind, i: i, t: -d, life: kind === "bolt" ? 0.45 : 0.4, k: k, to: to });
  }
  function showClear(ev, log) {
    const color = ev.combo || ev.fire.some(function (f) { return f.sp === "color"; });
    if (color) PA.audio.play("bomb", 1);
    else if (ev.fire.length) PA.audio.play("blast", 0.8);
    else PA.audio.play("pop", 0.7, Math.min(1.6, 1 + 0.08 * (ev.step - 1))); // one sound per cascade step
    if (ev.fire.length) PA.audio.duck(0.25, 0.6);
    ev.fire.forEach(function (f) {
      if (f.sp === "row" || f.sp === "line+line" || f.sp === "line+bomb") beam("row", f.i, f.d);
      if (f.sp === "col" || f.sp === "line+line" || f.sp === "line+bomb") beam("col", f.i, f.d);
      if (f.sp === "bomb" || f.sp === "bomb+bomb" || f.sp === "line+bomb") beam("ring", f.i, f.d, f.sp === "bomb" ? CFG.specials.bombRadius : 2);
      if (f.sp === "color" || f.sp.indexOf("color") === 0)
        f.cells.forEach(function (j, n) {
          if (n < 40) beam("bolt", f.i, f.d + n * 0.012, f.k, j);
        });
    });
    let sx = 0,
      sy = 0;
    ev.clear.forEach(function (c) {
      const vp = VP.get(c.id),
        q = center(c.i);
      sx += q.x;
      sy += q.y;
      if (!vp) return;
      vp.dying = true;
      later(c.d, function () {
        PA.tween(vp, { s: 1.25 }, 0.07, {
          done: function () {
            PA.tween(vp, { s: 0, a: 0 }, R.popTime, { done: function () { if (VP.get(c.id) === vp) VP.delete(c.id); } });
          },
        });
        const col = c.k >= 0 ? KINDS[c.k].color : "#ffffff";
        fx.burst(q.x, q.y, { n: 7, colors: [col, "#ffffff", col], speed: 300, life: 0.45, size: 10, shape: "circle" });
      });
    });
    ev.hit.forEach(function (h) {
      later(h.d + 0.05, function () {
        const q = center(h.i),
          arr = h.what === "crate" ? VB.crate : h.what === "jelly" ? VB.jelly : VB.lock;
        arr[h.i] = h.left;
        fx.burst(q.x, q.y, { n: 9, colors: h.what === "crate" ? ["#c58b4a", "#8a5a2b", "#f2d39b"] : h.what === "jelly" ? ["#ff9ad0", "#ffd0ea"] : ["#e9fbff", "#b8f1ff", "#ffffff"], speed: 340, life: 0.5, size: 10 });
      });
    });
    ev.make.forEach(function (m) {
      later(R.popTime * 0.7, function () {
        const vp = vis({ id: m.id, k: m.k, sp: m.sp }, m.i);
        vp.s = 0;
        vp.born = 1;
        VP.set(m.id, vp);
        PA.tween(vp, { s: 1 }, 0.32, { ease: "outBack" });
        PA.tween(vp, { born: 0 }, 0.9);
        const q = center(m.i);
        fx.burst(q.x, q.y, { n: 16, colors: m.sp === "color" ? RAINBOW : SPARK, speed: 380, life: 0.6, size: 11, shape: "spark", additive: true });
        ufx.text(q.x, q.y - L.cell * 0.6, T.special[m.sp] || "", { size: 34, color: "#ffe66b", life: 0.8 });
        PA.audio.play("special", 0.8);
        PA.emit("special", { sp: m.sp, step: ev.step });
      });
    });
    if (ev.clear.length) {
      ufx.text(sx / ev.clear.length, sy / ev.clear.length, "+" + ev.score, { size: 30, color: "#ffffff", life: 0.7 });
      GOALS.forEach(function (g, n) {
        if (g.type !== "collect") return;
        ev.clear.filter(function (c) { return c.k === g.k; }).slice(0, 6).forEach(function (c, m) {
          const q = center(c.i);
          G.flyers.push({ t: -c.d - m * 0.03, sx: q.x, sy: q.y, goal: n, img: KINDS[g.k].image });
        });
      });
    }
    if (ev.step >= 2 && T.cascade.length) {
      G.callout = { text: T.cascade[Math.min(ev.step - 2, T.cascade.length - 1)], t: 0 };
      PA.tween(G.callout, { t: 1 }, 0.9, { done: function () { G.callout = null; } });
    }
    later(clearDur(ev) - 0.05, function () { G.shown = ev.left; });
  }
  function showFall(ev) {
    ev.spawn.forEach(function (s) {
      const vp = vis(s.p, s.to);
      vp.y = TOP[s.x] - 1 - s.n;
      VP.set(s.id, vp);
      fallTo(vp, s.to);
    });
    ev.fall.forEach(function (f) {
      const vp = VP.get(f.id);
      if (vp) fallTo(vp, f.to);
    });
    ev.collect.forEach(function (c) {
      const vp = VP.get(c.id);
      later(fallDur(6) * 0.6, function () {
        if (vp) {
          vp.dying = true;
          PA.tween(vp, { s: 1.4, a: 0 }, 0.35, { done: function () { VP.delete(c.id); } });
        }
        const q = center(c.i);
        const gn = GOALS.findIndex(function (g) { return g.type === "items"; });
        if (gn >= 0) G.flyers.push({ t: 0, sx: q.x, sy: q.y, goal: gn, img: ITEMS.image });
        fx.burst(q.x, q.y, { n: 20, colors: SPARK, speed: 420, life: 0.7, size: 12, shape: "spark", additive: true });
        PA.audio.play("collect", 0.9);
        PA.emit("collect", { left: G.shown[gn] });
      });
    });
  }
  function fallTo(vp, to) {
    const n = Math.hypot(X(to) - vp.x, Y(to) - vp.y);
    PA.killTweens(vp, "x");
    PA.killTweens(vp, "y");
    PA.tween(vp, { x: X(to), y: Y(to) }, fallDur(n), {
      ease: "inQuad",
      done: function () {
        vp.land = 1; // a small bounce on landing
        PA.tween(vp, { land: 0 }, 0.24, { ease: "linear" });
      },
    });
  }
  function settled() {
    syncVis();
    copyBlockers();
    G.shown = goalsLeft();
    const res = P.win(api);
    if (res) return finish(res.result, res.why);
    if (G.t >= R.timeCap) return finish("close", "time");
    if (!listSwaps(B).length) return shuffle();
    think();
    G.busy = false;
  }
  function shuffle() {
    G.shuffles++;
    const moves = reshuffle(B),
      mid = { x: (COLS - 1) / 2, y: (ROWS - 1) / 2 };
    showBanner(T.shuffle, "#9ff3ff");
    PA.audio.play("shuffle", 0.8);
    PA.emit("shuffle", { n: G.shuffles });
    moves.forEach(function (m, n) {
      const vp = VP.get(m.id);
      if (!vp) return;
      vp.p = B.c[m.to];
      PA.killTweens(vp, "x");
      PA.killTweens(vp, "y");
      PA.tween(vp, { x: mid.x + (vp.x - mid.x) * 0.25, y: mid.y + (vp.y - mid.y) * 0.25 }, 0.3, { ease: "inQuad" });
      later(0.32 + n * 0.006, function () { PA.tween(vp, { x: X(m.to), y: Y(m.to) }, 0.38, { ease: "outBack" }); });
    });
    later(0.95, settled);
  }

  // ---------- results ----------
  // margin for tune.py: > 0 a win (share of the moves, or of the time, left), < 0 a loss (share of the goals left)
  function margin(kind) {
    if (kind === "win") return Math.round((R.moves > 0 ? G.movesLeft / R.moves : Math.max(0, R.timeCap - G.t) / R.timeCap) * 1000) / 1000;
    let s = 0;
    GOALS.forEach(function (g) { s += goalLeft(B, g) / Math.max(1, g.n); });
    return -Math.round((s / GOALS.length) * 1000) / 1000;
  }
  function finish(kind, why) {
    if (G.over) return;
    G.over = true;
    G.busy = false;
    G.phase = "result";
    G.result = kind;
    G.hint = null;
    G.callout = null;
    const left = goalsLeft();
    let head,
      sub,
      oneMore = false;
    if (kind === "win") {
      head = T.win;
      sub = R.moves > 0 ? G.movesLeft + " " + T.movesLeft : Math.max(0, Math.ceil(R.timeCap - G.t)) + T.secondsLeft;
    } else {
      oneMore = oneMoreWins(); // honest: the solver found the swap that would have finished it
      head = oneMore ? T.soClose : why === "time" ? T.timeUp : T.outOfMoves;
      sub = oneMore ? T.oneMore : leftText(left) + " " + T.left;
    }
    G.banner = { text: head, color: kind === "win" ? "#ffe14d" : "#ff8ac8", s: 0 };
    G.endHead = head;
    G.sub = sub;
    PA.tween(G.banner, { s: 1 }, 0.5, { ease: "outBack", real: true });
    PA.audio.duck(0.12, R.endHold);
    PA.audio.play(kind === "win" ? "win" : "close", 1);
    if (kind === "win")
      for (let n = 0; n < 4; n++)
        later(n * 0.25, function () {
          fx.burst(PA.view.w / 2, PA.view.h * 0.3, { n: 40, colors: RAINBOW, speed: 800, gravity: 700, lift: 200, life: 1.4, size: 16 });
        }, true);
    PA.emit("result", { result: kind, why: why, margin: margin(kind), left: leftText(left), oneMore: oneMore,
      movesLeft: G.movesLeft, swaps: G.swaps, goodMoves: G.goodMoves, payoffAt: G.payoffT, time: Math.round(G.t * 10) / 10 });
    later(R.endHold, endCard, true);
  }
  function stopLine() {
    G.over = true;
    G.phase = "result";
    G.result = "close";
    G.hint = null;
    G.banner = { text: T.timeout, color: "#ffe14d", s: 0 };
    G.endHead = T.timeout;
    G.sub = leftText(goalsLeft()) + " " + T.left;
    PA.tween(G.banner, { s: 1 }, 0.3, { ease: "outBack", real: true });
    PA.emit("result", { result: "close", why: "idle", margin: margin("close"), movesLeft: G.movesLeft, swaps: G.swaps, goodMoves: G.goodMoves });
    later(1.4, endCard, true);
  }
  function endCard() {
    G.phase = "end";
    G.banner = null;
    PA.audio.musicTo(0.25, 0.6);
    PA.emit("endcard", { result: G.result });
  }

  // what a part may use
  const api = {
    get G() { return G; },
    get B() { return B; },
    CFG: CFG, L: L, COLS: COLS, ROWS: ROWS, MASK: MASK, KINDS: KINDS, ABOVE: ABOVE, BELOW: BELOW,
    rnd: rnd, clone: clone, kindAt: kindAt, runLen: runLen, fixed: fixed, blocked: blocked, newPiece: newPiece,
    adjacent: adjacent, neighbour: neighbour, center: center, cellAt: cellAt,
    movable: function (i) { return movable(B, i); },
    trySwap: trySwap, select: select, goalsLeft: goalsLeft, banner: showBanner, later: later, fx: fx, ufx: ufx,
    finish: finish, think: think,
  };

  // ---------- reset, start ----------
  function reset() {
    B = clone(OPEN);
    G = {
      gen: G ? G.gen + 1 : 1, t: 0, phase: "play", started: false, over: false, busy: false, movesLeft: R.moves,
      swaps: 0, goodMoves: 0, sel: -1, drag: null, hint: null, opts: [], shown: null, beams: [], flyers: [],
      hookA: 0, hookS: 0.6, hudA: 0, banner: null, sub: null, callout: null, result: null, payoffDone: false,
      payoffT: null, bestSteps: 0, shuffles: 0,
    };
    VP = new Map();
    syncVis();
    copyBlockers();
    G.shown = goalsLeft();
    fx.parts.length = fx.texts.length = 0;
    ufx.parts.length = ufx.texts.length = 0;
    PA.setTimeScale(1);
    think();
    PA.tween(G, { hookA: 1, hookS: 1 }, 0.45, { ease: "outBack", delay: 0.1, real: true });
    PA.resetEndCard();
  }
  function start() {
    G.started = true;
    PA.tween(G, { hookA: 0 }, 0.35, { real: true });
    PA.tween(G, { hudA: 1 }, 0.4, { real: true });
    PA.emit("play");
  }

  // ---------- update ----------
  function update(dt, rdt) {
    layout();
    fx.update(dt);
    ufx.update(rdt);
    G.beams.forEach(function (b) { b.t += dt; });
    G.beams = G.beams.filter(function (b) { return b.t < b.life; });
    G.flyers.forEach(function (f) { f.t += rdt; });
    G.flyers = G.flyers.filter(function (f) { return f.t < 0.6; });
    if (G.phase !== "play") return;
    PA.idleHold(G.busy); // a cascade playing out is not the player's idle time
    if (PA.idle().timeout && !G.busy) {
      // untouched: straight to the end card; after a start, one honest line first
      if (!G.started) {
        G.result = null;
        endCard();
      } else stopLine();
      return;
    }
    if (!G.started) return; // the clock is held until the first touch
    G.t += dt;
    if (G.t >= R.timeCap && !G.busy) finish("close", "time");
  }

  // ---------- draw ----------
  function rr(c, x, y, w, h, r) {
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function fit(c, name, x, y, size, o) {
    const im = PA.img[name];
    if (!im || !im.width) return false;
    o = o || {};
    const k = size / Math.max(im.width, im.height),
      w = im.width * k,
      h = im.height * k;
    c.save();
    if (o.alpha != null) c.globalAlpha *= o.alpha;
    c.translate(x, y);
    if (o.rot) c.rotate(o.rot);
    c.scale(o.sx || 1, o.sy || 1);
    c.drawImage(im, -w / 2, o.base ? -h : -h / 2, w, h);
    c.restore();
    return true;
  }
  function drawBg(c) {
    const v = PA.view,
      bg = PA.img[CFG.world.plate],
      sh = PA.shakeOffset();
    if (!bg || !bg.width) return;
    const s = Math.max(v.w / bg.width, v.h / bg.height);
    c.drawImage(bg, (v.w - bg.width * s) / 2 + sh.x, (v.h - bg.height * s) / 2 + sh.y, bg.width * s, bg.height * s);
  }
  function drawBoard(c) {
    const s = L.cell,
      C = CFG.colors;
    // the frame follows the mask: one rounded square per cell, filled as one path so overlaps do not darken
    c.beginPath();
    for (let i = 0; i < N; i++) if (MASK[i]) rr(c, L.x + X(i) * s - 9, L.y + Y(i) * s - 9, s + 18, s + 18, 18);
    c.fillStyle = C.board;
    c.fill();
    for (let i = 0; i < N; i++) {
      if (!MASK[i]) continue;
      c.beginPath();
      rr(c, L.x + X(i) * s + 2, L.y + Y(i) * s + 2, s - 4, s - 4, 10);
      c.fillStyle = (X(i) + Y(i)) % 2 ? C.cellA : C.cellB;
      c.fill();
      const q = center(i);
      if (VB.jelly[i] > 0) fit(c, "jelly", q.x, q.y, s * 0.96, { alpha: 0.6 + 0.2 * (VB.jelly[i] - 1) });
      if (VB.crate[i] > 0) {
        fit(c, "crate", q.x, q.y, s * 0.94);
        if (VB.crate[i] > 1) {
          c.fillStyle = "rgba(60,30,10,0.28)";
          c.fillRect(q.x - s * 0.42, q.y - s * 0.08, s * 0.84, s * 0.16);
        }
      }
    }
  }
  function pieceImg(p) {
    if (p.item) return ITEMS.image;
    if (p.sp === "color") return CFG.specials.colorImage;
    return p.k >= 0 ? KINDS[p.k].image : null;
  }
  function drawSpecial(c, p, x, y, d) {
    const t = PA.realTime;
    c.save();
    c.globalCompositeOperation = "lighter"; // the special glow
    const g = c.createRadialGradient(x, y, d * 0.1, x, y, d * 0.75);
    g.addColorStop(0, "rgba(255,255,255," + ((p.sp === "color" ? 0.12 : 0.28) + Math.sin(t * 6) * 0.1) + ")");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.fillRect(x - d, y - d, d * 2, d * 2);
    c.restore();
    if (p.sp === "row" || p.sp === "col") {
      c.save();
      c.translate(x, y);
      if (p.sp === "col") c.rotate(Math.PI / 2);
      c.fillStyle = "rgba(255,255,255,0.85)";
      c.strokeStyle = PA.cfg.ink || "#13244d";
      c.lineWidth = 2;
      [-0.16, 0.16].forEach(function (o) {
        c.beginPath();
        rr(c, -d * 0.36, o * d - d * 0.045, d * 0.72, d * 0.09, d * 0.04);
        c.fill();
        c.stroke();
      });
      const a = d * (0.44 + Math.sin(t * 8) * 0.03);
      [-1, 1].forEach(function (sgn) {
        c.beginPath();
        c.moveTo(sgn * a, 0);
        c.lineTo(sgn * (a - d * 0.14), -d * 0.12);
        c.lineTo(sgn * (a - d * 0.14), d * 0.12);
        c.closePath();
        c.fill();
        c.stroke();
      });
      c.restore();
    } else if (p.sp === "bomb") {
      c.save();
      c.strokeStyle = "rgba(255,255,255,0.9)";
      c.lineWidth = 4;
      c.beginPath();
      c.arc(x, y, d * (0.36 + Math.sin(t * 7) * 0.04), 0, 7);
      c.stroke();
      c.fillStyle = "#ffffff";
      for (let n = 0; n < 4; n++) {
        const a = t * 2 + (n * Math.PI) / 2;
        c.beginPath();
        c.arc(x + Math.cos(a) * d * 0.42, y + Math.sin(a) * d * 0.42, d * 0.05, 0, 7);
        c.fill();
      }
      c.restore();
    }
  }
  function boardClip(c) {
    c.beginPath();
    for (let x = 0; x < COLS; x++) if (TOP[x] < ROWS) c.rect(L.x + x * L.cell - 4, L.y + TOP[x] * L.cell - 4, L.cell + 8, (ROWS - TOP[x]) * L.cell + 8);
    c.clip();
  }
  function drawPieces(c) {
    const s = L.cell,
      waiting = !G.started,
      h = G.hint && !G.busy && (waiting || PA.idle().hint) && playing() ? G.hint : null,
      t = PA.realTime;
    c.save();
    boardClip(c);
    if (h) {
      // the hinted pair glows under the pieces
      [h.a, h.b].forEach(function (i) {
        const q = center(i);
        c.save();
        c.globalAlpha = 0.4 + Math.sin(t * 7) * 0.2;
        c.fillStyle = CFG.colors.glow;
        c.beginPath();
        c.arc(q.x, q.y, s * 0.55, 0, 7);
        c.fill();
        c.restore();
      });
    }
    const list = Array.from(VP.values()).sort(function (a, b) { return a.y - b.y || a.dying - b.dying; });
    list.forEach(function (vp) {
      const p = vp.p,
        name = pieceImg(p);
      if (!name || vp.a <= 0.01) return;
      let x = L.x + (vp.x + 0.5) * s,
        y = L.y + (vp.y + 0.5) * s;
      let k = vp.s * (waiting ? 1 + Math.sin(t * 2.4 + vp.ph) * 0.035 : 1);
      if (G.sel >= 0 && B.c[G.sel] && B.c[G.sel].id === vp.id) k *= 1.12 + Math.sin(t * 9) * 0.03;
      if (h && (B.c[h.a] === p || B.c[h.b] === p)) {
        // the two hinted pieces lean toward each other
        const o = B.c[h.a] === p ? h.b : h.a,
          me = B.c[h.a] === p ? h.a : h.b,
          w = Math.sin(t * 6) * 0.07 * s;
        x += Math.sign(X(o) - X(me)) * w;
        y += Math.sign(Y(o) - Y(me)) * w;
        k *= 1.06;
      }
      if (vp.kick) x += Math.sin(vp.kick * 18) * vp.kick * s * 0.08;
      const d = s * 0.86 * k,
        q = Math.sin(vp.land * Math.PI) * 0.14;
      c.save();
      c.globalAlpha = vp.a;
      fit(c, name, x, y + d / 2, d, { base: true, sx: 1 + q, sy: 1 - q, rot: p.sp === "color" ? t * 1.5 : 0 });
      c.restore();
      if (p.sp && vp.a > 0.5) drawSpecial(c, p, x, y, d);
      if (vp.born > 0) {
        c.save();
        c.globalAlpha = vp.born;
        c.strokeStyle = "#fff6a8";
        c.lineWidth = 6;
        c.beginPath();
        c.arc(x, y, d * (0.9 - vp.born * 0.4), 0, 7);
        c.stroke();
        c.restore();
      }
    });
    c.restore();
    // locks sit on top of their pieces
    for (let i = 0; i < N; i++) {
      if (!VB.lock[i]) continue;
      const q = center(i),
        name = B.lockT[i] === "chain" ? "chain" : "ice";
      fit(c, name, q.x, q.y, s * 0.98, { alpha: name === "ice" ? 0.6 + 0.2 * (VB.lock[i] - 1) : 1 });
      if (VB.lock[i] > 1) D.text(c, String(VB.lock[i]), q.x + s * 0.3, q.y - s * 0.3, { size: 22 });
    }
  }
  function drawBeams(c) {
    const s = L.cell;
    c.save();
    c.globalCompositeOperation = "lighter";
    G.beams.forEach(function (b) {
      if (b.t < 0) return;
      const k = b.t / b.life,
        a = 1 - k,
        q = center(b.i);
      if (b.kind === "row" || b.kind === "col") {
        const th = s * 0.7 * (1 - k * 0.7);
        const g = b.kind === "row" ? c.createLinearGradient(0, q.y - th / 2, 0, q.y + th / 2) : c.createLinearGradient(q.x - th / 2, 0, q.x + th / 2, 0);
        g.addColorStop(0, "rgba(255,240,160,0)");
        g.addColorStop(0.5, "rgba(255,255,255," + a + ")");
        g.addColorStop(1, "rgba(255,240,160,0)");
        c.fillStyle = g;
        if (b.kind === "row") c.fillRect(L.x - 10, q.y - th / 2, L.w + 20, th);
        else c.fillRect(q.x - th / 2, L.y - 10, th, L.h + 20);
      } else if (b.kind === "ring") {
        c.strokeStyle = "rgba(255,230,140," + a + ")";
        c.lineWidth = 14 * a + 2;
        c.beginPath();
        c.arc(q.x, q.y, s * (0.5 + (b.k + 0.6) * k), 0, 7);
        c.stroke();
      } else if (b.kind === "bolt") {
        const e = center(b.to);
        c.strokeStyle = b.k != null && KINDS[b.k] ? KINDS[b.k].color : "#ffffff";
        c.globalAlpha = a;
        c.lineWidth = 5;
        c.beginPath();
        c.moveTo(q.x, q.y);
        for (let n = 1; n < 5; n++) {
          const f = n / 5;
          c.lineTo(q.x + (e.x - q.x) * f + Math.sin(b.t * 60 + n) * 10, q.y + (e.y - q.y) * f + Math.cos(b.t * 50 + n) * 10);
        }
        c.lineTo(e.x, e.y);
        c.stroke();
        c.globalAlpha = 1;
      }
    });
    c.restore();
  }
  function panel(c, x, y, w, h) {
    c.beginPath();
    rr(c, x, y, w, h, Math.min(24, h / 2));
    c.fillStyle = CFG.colors.panel;
    c.fill();
    c.strokeStyle = CFG.colors.panelEdge;
    c.lineWidth = 4;
    c.stroke();
  }
  function goalIcon(g) {
    if (g.type === "collect") return KINDS[g.k].image;
    if (g.type === "clear") return g.blocker;
    if (g.type === "items") return ITEMS.image;
    return CFG.hud.score;
  }
  // where each goal sits in the HUD (the flyers aim there)
  function goalSlot(n) {
    const v = PA.view,
      x0 = 196,
      w = v.w - x0 - 14,
      gw = w / GOALS.length;
    return { x: x0 + gw * (n + 0.5) - 30, y: 62 };
  }
  function drawHud(c) {
    const v = PA.view;
    c.save();
    c.globalAlpha = G.hudA;
    panel(c, 14, 14, 170, 96);
    if (R.moves > 0) {
      D.text(c, T.moves, 99, 38, { size: 22, color: "#9fe6ff", stroke: false });
      D.text(c, String(G.movesLeft), 99, 78, { size: 48, color: G.movesLeft <= R.lowMoves ? "#ff8ac8" : "#ffffff" });
    }
    const left = Math.max(0, Math.ceil(R.timeCap - G.t));
    if (R.moves > 0) {
      panel(c, 44, 116, 110, 40);
      D.text(c, "0:" + String(left).padStart(2, "0"), 99, 137, { size: 26, color: left <= 10 ? "#ff8ac8" : "#ffffff" });
    }
    else D.text(c, "0:" + String(left).padStart(2, "0"), 99, 62, { size: 46, color: left <= 10 ? "#ff8ac8" : "#ffffff" });
    panel(c, 196, 14, v.w - 210, 96);
    GOALS.forEach(function (g, n) {
      const q = goalSlot(n),
        lft = G.shown ? G.shown[n] : 0;
      fit(c, goalIcon(g), q.x, q.y, 58);
      if (lft > 0) D.text(c, String(lft), q.x + 62, q.y + 2, { size: 38 });
      else {
        c.strokeStyle = "#7cff6b";
        c.lineWidth = 9;
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(q.x + 44, q.y);
        c.lineTo(q.x + 58, q.y + 14);
        c.lineTo(q.x + 84, q.y - 16);
        c.stroke();
      }
    });
    c.restore();
    G.flyers.forEach(function (f) {
      if (f.t < 0) return;
      const p = PA.ease.inQuad(Math.min(1, f.t / 0.6)),
        q = goalSlot(f.goal);
      fit(c, f.img, f.sx + (q.x - f.sx) * p, f.sy + (q.y - f.sy) * p - Math.sin(p * Math.PI) * 80, 46 * (1 - p * 0.3));
    });
    if (G.phase === "play") D.ctaPill(c, v.w / 2 - 120, v.h - 96, 240, 68);
  }
  function plate(c, x, y, str, size, color) {
    c.font = D.font(size);
    const w = c.measureText(str).width + size * 1.1,
      h = size * 1.45;
    c.beginPath();
    rr(c, x - w / 2, y - h / 2, w, h, h / 2.4);
    c.fillStyle = "rgba(19,36,77,0.8)";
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
    c.save();
    c.globalAlpha = Math.min(1, G.hookA);
    c.translate(v.w / 2, 0);
    c.scale(G.hookS, G.hookS);
    c.translate(-v.w / 2, 0);
    let by = 70;
    if (logo && logo.width) {
      const lh = Math.min(112, (380 * logo.height) / logo.width),
        lw = (lh * logo.width) / logo.height;
      c.drawImage(logo, v.w / 2 - lw / 2, 14 + Math.sin(PA.realTime * 3) * 4, lw, lh);
      by = 14 + lh + 38;
    }
    const ps = 1 + Math.sin(PA.realTime * 4) * 0.05,
      bw = 440;
    c.save();
    c.translate(v.w / 2, by);
    c.scale(ps, ps);
    c.beginPath();
    rr(c, -bw / 2, -32, bw, 64, 28);
    const g = c.createLinearGradient(0, -32, 0, 32);
    g.addColorStop(0, CFG.colors.hook[0]);
    g.addColorStop(1, CFG.colors.hook[1]);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = PA.cfg.ink || "#13244d";
    c.lineWidth = 5;
    c.stroke();
    D.text(c, T.hook, 0, 2, { size: 38 });
    c.restore();
    const gl = T.hookGoal.replace("{goal}", goalName(GOALS[0], GOALS[0].n));
    plate(c, v.w / 2, by + 62, gl, 30, "#ffffff");
    c.restore();
  }
  function drawHint(c) {
    if (!playing() || G.busy) return;
    if (!G.started) {
      const ts = 1 + Math.sin(PA.realTime * 5) * 0.05;
      c.save();
      c.translate(PA.view.w / 2, Math.min(PA.view.h - 150, L.y + L.h + 44));
      c.scale(ts, ts);
      plate(c, 0, 0, T.swipe, 32, "#ffffff");
      c.restore();
    }
    if (!PA.idle().hint) return;
    const h = P.input.hint(api);
    if (h) D.hintHand(c, h.from, h.to, { period: 1.5 });
  }
  function drawOverlays(c) {
    const v = PA.view;
    if (G.callout) {
      const k = G.callout.t,
        s = k < 0.2 ? PA.ease.outBack(k / 0.2) : 1;
      c.save();
      c.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
      c.translate(v.w / 2, L.y + L.h * 0.45);
      c.scale(s, s);
      D.text(c, G.callout.text, 0, 0, { size: 64, color: "#ffe66b" });
      c.restore();
    }
    if (G.banner) {
      const b = G.banner;
      c.save();
      c.translate(v.w / 2, b.small ? 186 : v.h * 0.2);
      c.scale(b.s, b.s);
      plate(c, 0, 0, b.text, b.small ? 46 : 76, b.color);
      if (!b.small && G.sub) plate(c, 0, 88, G.sub, 30, "#ffffff");
      c.restore();
    }
  }
  function draw(c) {
    drawBg(c);
    if (G.phase === "end") {
      const win = G.result === "win",
        E = CFG.endcard,
        g0 = GOALS[0];
      PA.drawEndCard(c, {
        logo: E.logo,
        hero: PA.img[E.hero] ? E.hero : null,
        art: PA.img[E.hero] ? null : function (cc, s) {
          // no hero art: a little pyramid of the level's pieces
          for (let n = 0; n < Math.min(6, K); n++) {
            const r = n < 3 ? 0 : n < 5 ? 1 : 2,
              col = n < 3 ? n : n < 5 ? n - 3 : 0,
              cnt = 3 - r;
            fit(cc, KINDS[n].image, s.x + s.w / 2 + (col - (cnt - 1) / 2) * 96, s.y + s.h - 50 - r * 82 + Math.sin(PA.realTime * 3 + n) * 6, 90);
          }
        },
        title: win ? T.win : G.result ? (G.endHead || T.soClose) : T.promise, // untouched viewers get the promise
        titleColor: win ? "#ffd23a" : G.result ? "#ff8ac8" : "#ffe14d",
        tagline: G.started ? T.tease : T.promiseSub,
        stats: G.started
          ? [{ label: g0.type === "collect" ? T.statGoal : g0.type === "clear" ? T.blockers[g0.blocker] || "" : g0.type === "items" ? ITEMS.name : T.points,
              value: (g0.n - (G.shown ? G.shown[0] : 0)) + "/" + g0.n },
            R.moves > 0 ? { label: T.statMoves, value: String(G.movesLeft) } : { label: T.secondsLeft.trim(), value: String(Math.max(0, Math.ceil(R.timeCap - G.t))) },
            { label: T.statCascade, value: "x" + G.bestSteps }]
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
    const sh = PA.shakeOffset();
    c.save();
    c.translate(sh.x, sh.y);
    drawBoard(c);
    drawPieces(c);
    drawBeams(c);
    fx.draw(c);
    c.restore();
    drawHud(c);
    drawHook(c);
    drawHint(c);
    drawOverlays(c);
    ufx.draw(c);
  }

  // ---------- input ----------
  function onDown(x, y) {
    if (!playing() || G.over) return;
    if (!G.started) start();
    if (G.busy) return;
    P.input.down(x, y, api);
  }
  function onMove(x, y) {
    if (!playing() || G.over || G.busy) return;
    if (P.input.move) P.input.move(x, y, api);
  }
  function onUp(x, y) {
    if (P.input.up) P.input.up(x, y, api);
  }

  // ---------- boot: pick the parts, merge the project's own ----------
  // only what the recording shows: a blocker type or the bring-down items with no art leave the level, with the goals
  // that ask for them (PA.leaveOut); the board plays on without them. The plate, the level's pieces and, when colour
  // bombs exist, the colour bomb are core (PA.coreArt): without them this preset is not the game
  function fitLevel() {
    const gone = {};
    CFG.blockers = CFG.blockers.filter(function (bl) {
      if (PA.hasArt(bl.type)) return true;
      if (!gone[bl.type]) PA.leaveOut("the " + bl.type + " blocker", bl.type);
      gone[bl.type] = 1;
      return false;
    });
    if (ITEMS.total && !PA.hasArt(ITEMS.image)) {
      PA.leaveOut("the " + ITEMS.name.toLowerCase() + " to bring down", ITEMS.image);
      ITEMS.total = 0;
      gone.items = 1;
    }
    for (let i = GOALS.length - 1; i >= 0; i--)
      if ((GOALS[i].type === "clear" && gone[GOALS[i].blocker]) || (GOALS[i].type === "items" && gone.items)) GOALS.splice(i, 1);
    const core = [[CFG.world.plate, "the plate"]];
    KINDS.forEach(function (k) { core.push([k.image, "the " + k.name.toLowerCase() + " piece"]); });
    if (CFG.specials.color) core.push([CFG.specials.colorImage, "the colour bomb"]);
    if (!GOALS.length) core.push(["", "a goal the level can show"]);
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
      OPEN = buildOpening();
      GOALS.forEach(function (g) {
        if (g.type === "clear" && !g.n) g.n = goalLeft(OPEN, g);
      });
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
      const cl = function (i) {
        const q = center(i);
        return PA.toClient(q.x, q.y);
      };
      return {
        phase: G.phase, t: G.t, started: G.started, busy: G.busy || G.over,
        progress: G.started ? Math.round(G.t * 100) / 100 + G.swaps : 0,
        movesLeft: G.movesLeft, moves: R.moves, swaps: G.swaps, goodMoves: G.goodMoves, result: G.result, scale: v.s,
        sel: G.sel, payoffAt: G.payoffT, shuffles: G.shuffles, bestSteps: G.bestSteps,
        goals: GOALS.map(function (g) { return { type: g.type, left: goalLeft(B, g), n: g.n }; }),
        hint: h && { a: h.a, b: h.b, from: cl(h.a), to: cl(h.b), score: Math.round(h.score * 10) / 10 },
        options: G.opts.map(function (m) {
          return { a: m.a, b: m.b, from: cl(m.a), to: cl(m.b), score: Math.round(m.score * 10) / 10,
            row: Math.min(Y(m.a), Y(m.b)), good: !!h && m.score >= DIFF.goodShare * h.score };
        }),
        empty: PA.toClient(v.w / 2, Math.min(v.h - 130, L.y + L.h + 40)),
        cta: PA.toClient(v.w / 2, v.h * 0.76 + 58),
      };
    },
    // for checks: force a dead board and play the shuffle
    shuffle: function () {
      if (!G.busy && playing()) {
        G.busy = true;
        shuffle();
      }
    },
  };
  window.__game = game;
  PA.boot(window.GAME_CFG, game);
})();
