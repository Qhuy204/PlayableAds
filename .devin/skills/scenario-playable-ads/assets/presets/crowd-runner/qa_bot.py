"""QA policies for the crowd runner preset (read by the skill's scripts/qa.py and scripts/tune.py).

Config-independent: both bots read only the game's qa() snapshot. `next` is the next gate or obstacle with the lane
to steer to (`betterU`: the best option, or the safe side of an obstacle) and the lane a careless player drifts into
(`worseU`). Steering is a relative horizontal drag: while the finger is down the crowd sits at
u0 + finger_dx / pxPerU. qa.py drags from a fixed origin by move * 70 logical px, so
move_x = (target - u0) * pxPerU / 70 puts the crowd on the target lane.

active: steers to every next.betterU (the first swipe starts the run).
fail:   steers to every next.worseU: the worse gate, into every obstacle. It must lose, narrowly.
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
    ("2-gate-2", {"event": "gateNear", "nth": 1, "delay": 0.45}),
    ("3-obstacle", {"event": "obstacle", "nth": 0, "delay": -0.4}),
    ("4-third-pick", {"event": "gate", "nth": 2, "delay": -0.4}),
    ("5-reveal", {"event": "reveal", "delay": 0.7}),
    ("6-ending", {"event": "clash", "delay": 1.2}),
    ("7-result", {"event": "result", "delay": 1.0}),
    ("8-end-card", {"event": "endcard", "delay": 1.0}),
]
STORYBOARD_IDLE = [
    ("9-idle-hook", {"time": 0.6}),
    ("10-idle-wait-6s", {"time": 6.0}),
    ("11-idle-endcard", {"event": "endcard", "delay": 0.6}),
]
COMPARE = {
    # "1-hook": "intake/screenshot.png",
}
CTA_WAIT = "endcard"
