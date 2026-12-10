"""QA policies for the survivor preset (read by the skill's scripts/qa.py and scripts/tune.py).

Config-independent: both bots read only the game's qa() snapshot. `open` is the open floor spot the hint points at
(farthest from enemies, clear of the boss and its charge lane); `cards` are the card centres while a level-up is
open and `best` the card the hand points at; `nova` is the payoff button while it waits; `input` names the input
part (tapToMove: taps; dragToSteer: a held virtual stick).

active: a keen player. It takes the hinted card, taps the payoff as soon as it shows, and walks to the open spot
    (a tap every 0.35 s, or the stick held toward it), which also dodges the boss's charge.
fail:   a careless player. It takes the first card, taps the payoff, then stands still (taps its own spot every
    0.5 s, so it never idles out) and walks into the boss when there is one. It must lose, narrowly once tune.py
    has run.
"""
import math

_mem = {"active": {"run": None}, "fail": {"run": None}}


def _fresh(who, t):
    # qa.py reuses this module for every run: reset the memory when a new run starts (the clock went back)
    st = _mem[who]
    if st["run"] is None or t < st["run"]:
        st.update(last=-9.0, pick=-9.0)
    st["run"] = t
    return st


def _menus(s, st, t, card):
    """Card picks and the payoff button: the same for both bots, apart from which card."""
    if s.get("cards") and all(s["cards"]) and t - st["pick"] > 0.4:
        st["pick"] = t
        c = s["cards"][card(s)]
        return {"click": (c["x"], c["y"])}
    if s.get("nova") and t - st["pick"] > 0.4:
        st["pick"] = t
        return {"click": (s["nova"]["x"], s["nova"]["y"])}
    return None


def _toward(s, x, y):
    h = s["hero"]
    dx, dy = x - h["sx"], y - h["sy"]
    d = math.hypot(dx, dy)
    return (dx / d, dy / d) if d > 4 else (0.0, 0.0)


def active(s, t):
    st = _fresh("active", t)
    m = _menus(s, st, t, lambda s: s.get("best") or 0)
    if m or s["phase"] not in ("play", "pre", "ending", "nova"):
        return m
    o = s.get("open")
    if not o:
        return None
    if s.get("input") == "dragToSteer":
        return {"move": _toward(s, o["x"], o["y"])}
    if t - st["last"] > 0.35:
        st["last"] = t
        return {"click": (o["x"], o["y"])}
    return None


def fail(s, t):
    st = _fresh("fail", t)
    m = _menus(s, st, t, lambda s: 0)
    if m or s["phase"] not in ("play", "pre", "ending", "nova") or t < 0.5:
        return m
    b, h = s.get("boss"), s["hero"]
    drag = s.get("input") == "dragToSteer"
    if b and b["state"] != "enter":
        if drag:
            return {"move": _toward(s, b["sx"], b["sy"])}
        if t - st["last"] > 0.3:
            st["last"] = t
            return {"click": (b["sx"], b["sy"])}  # walks straight into the boss
        return None
    if drag:
        return {"move": (0.0, 0.0)}  # holds the stick still
    if t - st["last"] > 0.5:
        st["last"] = t
        return {"click": (h["sx"], h["sy"] + 20)}  # keeps touching, stands still
    return None


STORYBOARD = [
    ("1-hook", {"time": 0.6}),
    ("2-core-loop", {"time": 5.0}),
    ("3-level-up", {"event": "levelup", "delay": 1.0}),
    ("4-power-spike", {"event": "pick", "nth": 0, "delay": 4.0}),
    ("5-level-up-2", {"event": "levelup", "nth": 1, "delay": 1.0}),
    ("6-payoff", {"event": "nova", "delay": 0.3}),
    ("7-ending", {"event": "ending", "delay": 3.5}),
    ("8-result", {"event": "result", "delay": 0.8}),
    ("9-end-card", {"event": "endcard", "delay": 1.0}),
]
STORYBOARD_IDLE = [
    ("0-hook-untouched", {"time": 0.6}),
    ("10-idle-waiting", {"time": 6.0}),
    ("11-idle-end-card", {"event": "endcard", "delay": 1.0}),
]
COMPARE = {
    # "2-core-loop": "analysis/frames/key_2.0.png",
}
CTA_WAIT = "endcard"
