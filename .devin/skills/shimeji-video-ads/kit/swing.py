"""Continuous pendulum swing for the intro.

One analytic rope angle drives every frame, so there is no per-segment reset.
The shimeji grips the rope with its raised fist; the body trails the rope through
a damped follower, which gives the "weight hanging from one hand" feel.
Characters swap only at the left apex (zero angular velocity), with a short crossfade.
"""
from __future__ import annotations

import math
from pathlib import Path

from PIL import Image, ImageDraw

SS = 4  # supersampling for the swing layer
PERIOD = 1.85  # seconds per full swing (left apex -> right apex -> left apex)
CENTER_DEG = -26.0
AMP_DEG = 24.0
ROPE_LEN = 80.0
SPRITE_H = 150  # final px, bbox height; roughly the battery badge size
FADE_HALF = 0.034  # crossfade half-width around each swap, seconds
ALIGN = 0.7  # how much the sprite rotates to line the arm up with the rope

# Fist centre in each source PNG (1254 px square), measured on the artwork.
SPRITES = {
    "swing-miku.png": {"fist": (318, 238)},
    "swing-rin.png": {"fist": (317, 235)},
    "swing-kaito.png": {"fist": (307, 245)},
}


def rope_angle(t: float) -> float:
    """Radians, 0 = straight down, negative = viewer's left."""
    return math.radians(CENTER_DEG - AMP_DEG * math.cos(2 * math.pi * t / PERIOD))


def body_angles(duration: float, fps: int) -> list[float]:
    """Damped follower of the rope angle, integrated deterministically (semi-implicit Euler)."""
    wn = 2 * math.pi / PERIOD * 1.9
    zeta = 0.33
    sub = 16
    dt = 1.0 / (fps * sub)
    phi, vel = rope_angle(0.0), 0.0
    out = []
    for f in range(int(round(duration * fps)) + 1):
        out.append(phi)
        for s in range(sub):
            t = f / fps + s * dt
            acc = -2 * zeta * wn * vel - wn * wn * (phi - rope_angle(t))
            vel += acc * dt
            phi += vel * dt
    return out


class Sprite:
    def __init__(self, path: Path, fist: tuple[float, float]):
        im = Image.open(path).convert("RGBA")
        box = im.getchannel("A").getbbox()
        k = SPRITE_H * SS / (box[3] - box[1])
        self.k = k
        self.im = im.resize((round(im.width * k), round(im.height * k)), Image.Resampling.LANCZOS)
        self.fist = (fist[0] * k, fist[1] * k)
        # Centroid of opaque pixels = where the weight hangs.
        a = im.getchannel("A").point(lambda p: 255 if p > 128 else 0)
        px = a.load()
        sx = sy = n = 0
        step = 6
        for y in range(0, im.height, step):
            for x in range(0, im.width, step):
                if px[x, y]:
                    sx += x
                    sy += y
                    n += 1
        cx, cy = sx / n, sy / n
        self.beta = math.atan2(cx - fist[0], cy - fist[1])  # fist->body angle from straight down
        # Square canvas with the fist at its centre, so rotation pivots on the hand.
        self.half = int(max(self.im.width, self.im.height) * 1.05)
        self.pad = Image.new("RGBA", (self.half * 2, self.half * 2), (0, 0, 0, 0))
        self.pad.alpha_composite(self.im, (round(self.half - self.fist[0]), round(self.half - self.fist[1])))

    def rotated(self, alpha: float) -> Image.Image:
        return self.pad.rotate(math.degrees(alpha), resample=Image.Resampling.BICUBIC)


def draw_swing(canvas: Image.Image, anchor: tuple[float, float], theta: float, phi: float, sprites: list[tuple[Sprite, float]], accel: float) -> tuple[float, float]:
    """Draw rope + shimeji(s) on canvas. sprites = [(Sprite, opacity)]. Returns the hand position."""
    ax, ay = anchor
    hx = ax + ROPE_LEN * math.sin(theta)
    hy = ay + ROPE_LEN * math.cos(theta)
    # Layer in final px around the anchor; origin keeps the whole arc inside.
    ox, oy = round(ax) - 300, round(ay) - 60
    lw, lh = 520, 430
    layer = Image.new("RGBA", (lw * SS, lh * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer, "RGBA")

    def L(x: float, y: float) -> tuple[float, float]:
        return ((x - ox) * SS, (y - oy) * SS)

    # Rope bows slightly against the direction of motion (drag), subtle.
    mx, my = (ax + hx) / 2, (ay + hy) / 2
    nx, ny = math.cos(theta), -math.sin(theta)
    bow = max(-6.0, min(6.0, accel * 2.0))
    cx, cy = mx + nx * bow, my + ny * bow
    pts = []
    for i in range(25):
        u = i / 24
        x = (1 - u) ** 2 * ax + 2 * (1 - u) * u * cx + u * u * hx
        y = (1 - u) ** 2 * ay + 2 * (1 - u) * u * cy + u * u * hy
        pts.append(L(x, y))
    d.line([(x + 2.0 * SS, y + 2.2 * SS) for x, y in pts], fill=(52, 40, 74, 150), width=round(4.2 * SS), joint="curve")
    d.line(pts, fill=(255, 255, 255, 255), width=round(3.0 * SS), joint="curve")
    d.line(pts, fill=(255, 205, 224, 200), width=round(1.3 * SS), joint="curve")
    px, py = L(ax, ay)
    d.ellipse((px - 3.6 * SS, py - 3.6 * SS, px + 3.6 * SS, py + 3.6 * SS), fill=(255, 255, 255, 255), outline=(52, 40, 74, 190), width=round(1.2 * SS))

    hxl, hyl = L(hx, hy)
    for spr, opacity in sprites:
        if opacity <= 0:
            continue
        alpha = phi - ALIGN * spr.beta
        im = spr.rotated(alpha)
        if opacity < 1:
            a = im.getchannel("A").point(lambda p, o=opacity: round(p * o))
            im.putalpha(a)
        tmp = Image.new("RGBA", layer.size, (0, 0, 0, 0))
        tmp.paste(im, (round(hxl - spr.half), round(hyl - spr.half)))
        layer.alpha_composite(tmp)

    # Fingers wrap the rope: redraw a short bit of rope over the top of the fist.
    ux, uy = (hx - ax), (hy - ay)
    ln = math.hypot(ux, uy)
    ux, uy = ux / ln, uy / ln
    g0 = L(hx - ux * 5.0, hy - uy * 5.0)
    g1 = L(hx - ux * 0.6, hy - uy * 0.6)
    d2 = ImageDraw.Draw(layer, "RGBA")
    d2.line([g0, g1], fill=(255, 255, 255, 255), width=round(3.0 * SS))
    d2.line([g0, g1], fill=(255, 205, 224, 200), width=round(1.3 * SS))

    small = layer.resize((lw, lh), Image.Resampling.LANCZOS)
    canvas.paste(small, (ox, oy), small)
    return hx, hy


def character_weights(t: float, n: int, swaps: list[float]) -> list[float]:
    """Crossfade weights; swaps = times of switch k -> k+1."""
    w = [0.0] * n
    idx = 0
    for k, s in enumerate(swaps):
        if t >= s + FADE_HALF:
            idx = k + 1
    w[idx] = 1.0
    for k, s in enumerate(swaps):
        if s - FADE_HALF < t < s + FADE_HALF:
            u = (t - (s - FADE_HALF)) / (2 * FADE_HALF)
            u = u * u * (3 - 2 * u)
            w = [0.0] * n
            w[k] = 1 - u
            w[k + 1] = u
    return w


def draw_burst(canvas: Image.Image, center: tuple[float, float], u: float) -> None:
    """Small sparkle puff covering a character swap; u runs 0..1 over the burst."""
    if not 0.0 <= u <= 1.0:
        return
    layer = Image.new("RGBA", (320 * SS, 320 * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer, "RGBA")
    ox, oy = round(center[0]) - 160, round(center[1]) - 160
    fade = 1 - u
    ease = 1 - (1 - u) ** 2
    for i in range(9):
        ang = i / 9 * 2 * math.pi + 0.4
        dist = (26 + 48 * ease) * (0.8 + 0.4 * ((i * 7) % 3) / 2)
        x = (center[0] - ox + math.cos(ang) * dist) * SS
        y = (center[1] - oy + math.sin(ang) * dist) * SS
        r = (5.5 - 3.0 * u) * SS * (0.8 + 0.3 * (i % 3))
        col = (255, 244, 190, round(255 * fade)) if i % 2 else (255, 255, 255, round(255 * fade))
        d.polygon([(x, y - r), (x + r * 0.28, y - r * 0.28), (x + r, y), (x + r * 0.28, y + r * 0.28), (x, y + r), (x - r * 0.28, y + r * 0.28), (x - r, y), (x - r * 0.28, y - r * 0.28)], fill=col)
    small = layer.resize((320, 320), Image.Resampling.LANCZOS)
    canvas.paste(small, (ox, oy), small)
