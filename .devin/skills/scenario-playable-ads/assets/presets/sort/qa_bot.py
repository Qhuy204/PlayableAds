"""QA policies for the sort puzzle preset (read by the skill's scripts/qa.py and scripts/tune.py).

Config-independent: both bots read only the game's qa() snapshot. `hint` is the solver's next move (the move the
hand points at), `tap` the container to tap next with tap-tap input (the hint's source, or the best target for the
lifted run), `options` every legal move with the solver's distance to sorted after it, `containers` the client
centres. With drag input (`input` == "drag") a move is one drag from the source to the target.

active: a keen player. It plays the hint, one tap every GAP s. It wins with moves to spare.
fail:   a careless player. It plays the hint too, except for its first WASTE moves on every level with a move
    limit or a timer (`limited`): there it makes a sideways move as soon as one exists (legal, not the hint, the solver's distance
    unchanged when it can, never closer, never straight back). It needs the optimum + WASTE moves, so with MOVES = optimum +
    difficulty.spare it ends WASTE - spare moves short; tune.py moves spare until that is one move.
"""
GAP = 0.9  # seconds between a player's taps (a quick but human pace, as in the source build)
WASTE = 3
_mem = {"active": {"run": None}, "fail": {"run": None}}


def _fresh(who, t):
    # qa.py reuses this module for every run: reset the memory when a new run starts (the clock went back)
    st = _mem[who]
    if st["run"] is None or t < st["run"]:
        st.update(last=-9.0, plan=None, level=-1, wasted=0, prev=None)
    st["run"] = t
    return st


def _ready(s, st, t):
    return s["phase"] == "play" and not s["busy"] and t - st["last"] >= GAP


def _play(s, st, t, move):
    """One input toward `move` (from, to): a drag, or the next tap of a tap-tap."""
    st["last"] = t
    c = s["containers"]
    if s["input"] == "drag":
        st["plan"] = None
        a, b = c[move[0]], c[move[1]]
        return {"drag": ((a["x"], a["y"]), (b["x"], b["y"]))}
    if s["sel"] < 0:
        st["plan"] = move
        return {"click": (c[move[0]]["x"], c[move[0]]["y"])}
    tgt = move[1] if move[0] == s["sel"] else s["sel"]  # the planned target, or put the lifted run back
    st["plan"] = None
    return {"click": (c[tgt]["x"], c[tgt]["y"])}


def active(s, t):
    st = _fresh("active", t)
    if not _ready(s, st, t):
        return None
    if s["input"] != "drag" and s["sel"] >= 0:
        if s["tap"] is None or s["tap"] < 0:
            return None
        st["last"] = t
        c = s["containers"][s["tap"]]
        return {"click": (c["x"], c["y"])}
    h = s.get("hint")
    return _play(s, st, t, (h["from"], h["to"])) if h else None


def _waste(s, st):
    h = s.get("hint")
    hint = (h["from"], h["to"]) if h else None
    back = (st["prev"][1], st["prev"][0]) if st["prev"] else None
    if s.get("dist") is None:
        return hint
    # a waste never brings the board closer (another optimal move is not careless)
    opts = [o for o in (s.get("options") or []) if (o["from"], o["to"]) not in (hint, back) and s["dist"] <= o["dist"] < 99]
    if not opts:
        return hint
    side = [o for o in opts if o["dist"] == s["dist"]]
    o = (side or sorted(opts, key=lambda o: o["dist"]))[0]
    return (o["from"], o["to"])


def fail(s, t):
    st = _fresh("fail", t)
    if not _ready(s, st, t):
        return None
    if s["level"] != st["level"]:
        st.update(level=s["level"], wasted=0, prev=None, plan=None)
    if s["input"] != "drag" and s["sel"] >= 0:
        return _play(s, st, t, st["plan"] or (s["sel"], s["sel"]))
    h = s.get("hint")
    move = (h["from"], h["to"]) if h else None
    if s["limited"] and st["wasted"] < WASTE:
        w = _waste(s, st)  # the hint when no move wastes (every move is optimal): it wastes later
        if w != move:
            st["wasted"] += 1
        move = w
    if not move:
        return None
    st["prev"] = move
    return _play(s, st, t, move)


STORYBOARD = [
    ("1-hook", {"time": 0.6}),
    ("2-first-move", {"event": "move", "nth": 0, "delay": 0.25}),
    ("3-first-complete", {"event": "complete", "nth": 0, "delay": 0.35}),
    ("4-next-level", {"event": "level", "data": {"n": 1}, "delay": 1.2}),
    ("5-mid-level", {"event": "complete", "nth": 4, "delay": 0.3}),
    ("6-last-move", {"event": "lastMove", "delay": 0.6}),
    ("7-result", {"event": "result", "delay": 0.8}),
    ("8-end-card", {"event": "endcard", "delay": 1.0}),
]
STORYBOARD_IDLE = [
    ("idle-1-hook-0.1s", {"time": 0.1}),
    ("idle-2-hook-1.5s", {"time": 1.5}),
    ("idle-3-waiting-6s", {"time": 6.0}),
    ("idle-4-end-card", {"event": "endcard", "delay": 1.0}),
]
COMPARE = {
    # "1-hook": "intake/screenshot.png",
}
CTA_WAIT = "endcard"
