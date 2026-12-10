"""QA policies for the lane shooter preset (read by the skill's scripts/qa.py and scripts/tune.py).

Config-independent: both bots read only the game's qa() snapshot. `next` is the next gate, crate, obstacle or wave
(or the ending) with the lane to steer to (`betterU`: the best panel or crate, the wave to shoot, the safe side of a
wall, in front of the boss) and the lane a careless player drifts into (`worseU`). Steering is a relative horizontal
drag: while the finger is down the squad sits at u0 + finger_dx / pxPerU. qa.py drags from a fixed origin by
move * 70 logical px, so move_x = (target - u0) * pxPerU / 70 puts the squad on the target lane. The bots hold the
finger down, so they never trip the idle timeout.

active: steers to every next.betterU (the first drag starts the run).
fail:   steers to every next.worseU: the worse panel, away from crates and waves, in front of the ending too. It must lose,
        narrowly.
"""


def _steer(s, target):
    target = max(-s["maxU"], min(s["maxU"], target))
    u0 = s["u0"] if s["u0"] is not None else s["u"]
    return {"move": ((target - u0) * s["pxPerU"] / 70.0, 0.0)}


def active(s, t):
    if s["phase"] not in ("play", "wait"):
        return None
    nx = s.get("next")
    return _steer(s, nx["betterU"] if nx else 0)


def fail(s, t):
    if s["phase"] not in ("play", "wait"):
        return None
    nx = s.get("next")
    return _steer(s, nx["worseU"] if nx else 0)


STORYBOARD = [
    ("1-hook", {"time": 1.0}),
    ("2-gate-shot-up", {"event": "gateUp", "nth": 1, "delay": 0.05}),
    ("3-pickup", {"event": "pickup", "nth": 0, "delay": 0.7}),
    ("4-gate-4", {"event": "gate", "nth": 3, "delay": 0.4}),
    ("5-wave", {"event": "wave", "delay": 1.0}),
    ("6-ending", {"event": "boss", "delay": 2.2}),
    ("7-result", {"event": "result", "delay": 1.0}),
    ("8-end-card", {"event": "endcard", "delay": 1.0}),
]
# untouched run: the waiting hook, still waiting at 6 s (nothing has moved), then the 10 s idle timeout to the end card
STORYBOARD_IDLE = [
    ("9-idle-hook", {"time": 0.1}),
    ("10-idle-still-waiting", {"time": 6.0}),
    ("11-idle-endcard", {"event": "endcard", "delay": 1.0}),
]
COMPARE = {
    # "1-hook": "intake/screenshot.png",
}
CTA_WAIT = "endcard"
