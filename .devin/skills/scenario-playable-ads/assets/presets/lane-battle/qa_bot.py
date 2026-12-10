"""QA policies for the lane battle preset (read by the skill's scripts/qa.py and scripts/tune.py).

Config-independent: both bots read only the game's qa() snapshot. `hint` is the move the hand points at: the card
(`slot`, client `sx`/`sy`), the drop spot (client `x`/`y`), whether it is affordable, and `tap` (tug of war: a tap on
the card spawns the unit at the base). `hand` lists the cards with cost and afford; `lanes` gives each lane's drop
spot on the player's half.

active: a keen player. It plays the hint's card at the hint's spot as soon as it is affordable, with a 0.4 s
    reaction (a drag from the card to the spot, or a tap on the card for tapToSpawn).
fail:   a careless player. It drops the cheapest affordable card in the first lane every 4 s and never answers the
    opponent's push. It must not win; tune.py keeps the main tower above 20% for it.
touch_once_then_idle (qa.py's own run): one tap, then nothing; the idle timer runs once energy is full and no unit
    of the player's is alive.
"""
_mem = {"active": {"run": None}, "fail": {"run": None}}


def _fresh(who, t):
    # qa.py reuses this module for every run: reset the memory when a new run starts (the clock went back)
    st = _mem[who]
    if st["run"] is None or t < st["run"]:
        st.update(last=-9.0, seen=None)
    st["run"] = t
    return st


def _drop(st, sx, sy, x, y, t, tap=False):
    st["last"] = t
    if tap:
        return {"click": (sx, sy)}
    return {"drag": ((sx, sy), (x, y))}


def active(s, t):
    st = _fresh("active", t)
    if s["phase"] != "play":
        return None
    h = s.get("hint")
    if not h or not h["afford"]:
        st["seen"] = None
        return None
    # react 0.4 s after the move became playable
    key = (h["card"], h["slot"])
    if st["seen"] is None or st["seen"][0] != key:
        st["seen"] = (key, t)
        return None
    if t - st["seen"][1] < 0.4 or t - st["last"] < 0.4:
        return None
    st["seen"] = None
    return _drop(st, h["sx"], h["sy"], h["x"], h["y"], t, h.get("tap"))


def fail(s, t):
    st = _fresh("fail", t)
    if s["phase"] != "play" or t < 1.0 or t - st["last"] < 4.0:
        return None
    ok = [c for c in s["hand"] if c["afford"]]
    if not ok:
        return None
    c = min(ok, key=lambda c: c["cost"])
    lane = s["lanes"][0]
    tap = bool(s.get("hint") and s["hint"].get("tap")) and not c["spell"]
    return _drop(st, c["x"], c["y"], lane["x"], lane["y"], t, tap)


STORYBOARD = [
    ("1-hook", {"time": 0.6}),
    ("2-first-drop", {"event": "drop", "nth": 0, "delay": 1.2}),
    ("3-opponent-push", {"event": "oppPlay", "data": {"why": "push"}, "delay": 2.0}),
    ("4-the-answer", {"event": "drop", "nth": 1, "delay": 0.7}),
    ("5-first-tower-down", {"event": "towerDown", "data": {"side": "opponent"}, "delay": 0.4}),
    ("6-x2-energy", {"event": "double", "delay": 0.3}),
    ("7-main-push", {"event": "double", "delay": 8.0}),
    ("8-result", {"event": "result", "delay": 0.8}),
    ("9-end-card", {"event": "endcard", "delay": 1.0}),
]
STORYBOARD_IDLE = [
    ("0-hook-untouched", {"time": 0.6}),
    ("10-idle-waiting", {"time": 6.0}),
    ("11-idle-end-card", {"event": "endcard", "delay": 1.0}),
]
COMPARE = {
    # "1-hook": "analysis/frames/key_0.5.png",
}
CTA_WAIT = "endcard"
