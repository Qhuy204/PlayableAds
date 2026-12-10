"""QA policies for the tower defense preset (read by the skill's scripts/qa.py and scripts/tune.py).

Config-independent: both bots read only the game's qa() snapshot. `best` is the step the hint would point at
(the config's bestOrder, or the order computed from path coverage); `pads` carry level, cost, afford and pathPos
(0 = next to the entry, 1 = next to the goal).

active: a keen player. It taps the hint's step as soon as it can pay for it (after 0.4 s), and taps the pad it is
    saving for every 1.6 s (shows NEED n).
fail:   a careless player. It builds the pad nearest the entry it can afford, twice, never upgrades, then pokes empty
    ground every 2 s (so it never idles out). It must lose, narrowly once tune.py has run.
"""
# one memory per policy: tune.py plays both side by side
_mem = {"active": {"run": None}, "fail": {"run": None}}
CARELESS_BUILDS = 2


def _fresh(who, t):
    # qa.py reuses this module for every run: reset the memory when a new run starts (the clock went back)
    st = _mem[who]
    if st["run"] is None or t < st["run"]:
        st.update(last=-9.0, builds=0)
    st["run"] = t
    return st


def _tap(st, p, t):
    st["last"] = t
    return {"click": (p["x"], p["y"])}


def active(s, t):
    st = _fresh("active", t)
    if s["phase"] not in ("play", "boss"):
        return None
    b = s.get("best")
    if not b:
        return None
    if b["afford"] and t - st["last"] > 0.4:
        return _tap(st, b, t)
    if not b["afford"] and t - st["last"] > 1.6:
        return _tap(st, b, t)
    return None


def fail(s, t):
    st = _fresh("fail", t)
    if s["phase"] not in ("play", "boss") or t < 1.0:
        return None
    if st["builds"] < CARELESS_BUILDS and t - st["last"] > 1.5:
        free = [p for p in s["pads"] if p["level"] == 0 and p["afford"]]
        if free:
            st["builds"] += 1
            return _tap(st, min(free, key=lambda p: p["pathPos"]), t)
    if t - st["last"] > 2.0:
        return _tap(st, s["ground"], t)
    return None


STORYBOARD = [
    ("1-hook", {"time": 0.6}),
    ("2-first-build", {"event": "build", "nth": 0, "delay": 0.6}),
    ("3-upgrade", {"event": "upgrade", "nth": 0, "delay": 0.15}),
    ("4-wave-2", {"event": "wave", "data": {"n": 2}, "delay": 3.0}),
    ("4b-tower-angles", {"snap": lambda s: s.get("t", 0) > 6 and s.get("shots", 0) > 0 and len(s.get("cannons") or []) >= 2
                         and any(c["up"] for c in s["cannons"]) and any(not c["up"] for c in s["cannons"])}),
    ("5-boss", {"event": "boss", "delay": 1.0}),
    ("6-boss-fight", {"event": "boss", "delay": 9.0}),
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
