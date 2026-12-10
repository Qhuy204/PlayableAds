"""QA policies for the match-3 preset (read by the skill's scripts/qa.py and scripts/tune.py).

Config-independent: both bots read only the game's qa() snapshot. `hint` is the swap the hand points at (the
solver's best, the level script's opening first); `options` are every valid swap with its solver score, its top row
and `good` (score >= goodShare x the hint's, the game's own test for a good move). Coordinates are client px.

active: a keen player. It drags the hint's piece onto its neighbour 1.0 s after the board settles (a human pause).
fail:   a careless player. It taps two pieces (the tap-tap input) 0.45 s after the board settles: any valid swap that
    is not a good one, picked by a fixed stride through the list (anywhere on the board, blind to the goal). It plays
    every move, so it ends out of moves, one swap short once tune.py has run.
"""
THINK = {"active": 1.0, "fail": 0.45}
# one memory per policy: tune.py plays both side by side
_mem = {"active": {"run": None}, "fail": {"run": None}}


def _fresh(who, t):
    # qa.py reuses this module for every run: reset the memory when a new run starts (the clock went back)
    st = _mem[who]
    if st["run"] is None or t < st["run"]:
        st.update(ready=None, pend=None, last=-9.0)
    st["run"] = t
    return st


def _settled(st, s, t, who):
    """True once the board has been still for the policy's think time (the clock is real time)."""
    if s["phase"] != "play" or s["busy"]:
        st["ready"] = None
        return False
    if st["ready"] is None:
        st["ready"] = t
    return t >= 0.8 and t - st["ready"] >= THINK[who]


def active(s, t):
    st = _fresh("active", t)
    if not _settled(st, s, t, "active") or not s.get("hint"):
        return None
    st["ready"] = None
    h = s["hint"]
    return {"drag": ((h["from"]["x"], h["from"]["y"]), (h["to"]["x"], h["to"]["y"]))}


def fail(s, t):
    st = _fresh("fail", t)
    if st["pend"] is not None and s["phase"] == "play" and not s["busy"]:
        # the second tap of a tap-tap swap
        if t - st["last"] < 0.2:
            return None
        p, st["pend"], st["last"], st["ready"] = st["pend"], None, t, None
        return {"click": p}
    if not _settled(st, s, t, "fail"):
        return None
    opts = [o for o in s.get("options") or [] if not o["good"]]
    if not opts:
        opts = sorted(s.get("options") or [], key=lambda o: o["score"])[:1]
    if not opts:
        return None
    opts.sort(key=lambda o: (o["row"], o["from"]["x"]))
    o = opts[(s["swaps"] * 5 + 3) % len(opts)]
    st["pend"], st["last"], st["ready"] = (o["to"]["x"], o["to"]["y"]), t, None
    return {"click": (o["from"]["x"], o["from"]["y"])}


STORYBOARD = [
    ("1-hook", {"time": 0.6}),
    ("2-first-swap", {"event": "swap", "nth": 0, "delay": 0.3}),
    ("3-first-special", {"event": "special", "nth": 0, "delay": 0.25}),
    ("4-cascade", {"event": "cascade", "nth": 0, "delay": 0.5}),
    ("5-payoff", {"event": "payoff", "nth": 0, "delay": 0.35}),
    ("6-low-moves", {"event": "lowMoves", "nth": 0, "delay": 0.3}),
    ("7-result", {"event": "result", "delay": 0.8}),
    ("8-end-card", {"event": "endcard", "delay": 1.0}),
]
STORYBOARD_IDLE = [
    ("0-hook-untouched", {"time": 0.6}),
    ("9-idle-waiting", {"time": 6.0}),
    ("10-idle-end-card", {"event": "endcard", "delay": 1.0}),
]
COMPARE = {
    # "1-hook": "analysis/frames/key_0.5.png",
}
CTA_WAIT = "endcard"
