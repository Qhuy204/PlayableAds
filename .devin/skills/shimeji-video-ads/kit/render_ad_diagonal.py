from __future__ import annotations
import os

import math
import shutil
import sys
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

import swing
import bubble_text


PROJECT = Path(__file__).resolve().parent
ROOT = Path(__file__).resolve().parents[2]
OUT = PROJECT / "dist"
TMP = OUT / "diagonal-work"
W, H, FPS = 720, 1280, 30
# Timeline matches the reference video (25.8 s): intro 0-11.1, feature demo 11.1-15.6, end card 15.6-25.8.
INTRO_S, MID_S, OUTRO_S = 11.1, float(os.environ.get("MID_LEN", 4.5)), 10.2
MID_SLOW = 1.0  # feature clip plays at its natural speed
MID_OUT_S = MID_S * MID_SLOW
MID_START = float(os.environ.get("MID_START", 12.2))
MID_SRC = os.environ.get("MID_SRC")
BASE_AUDIO = PROJECT / "dist" / "dubbed" / "base_EN.mp4"  # English re-voice of the source narration
SOURCE = PROJECT / "assets" / "ref" / "emoji-battery-source.mp4"
MOCKUP = PROJECT / "assets" / "ref" / "mockup.png"
BACKGROUND = PROJECT / "assets" / "winter-shimeji-world.png"
FONT = PROJECT / "assets" / "fonts" / "arialbd.ttf"
VARIANT = os.environ.get("VARIANT")
VCFG = None
if VARIANT:
    import json as _json
    VCFG = _json.load(open(PROJECT / "gen" / "v" / "variants.json", encoding="utf-8"))[VARIANT]
    BACKGROUND = PROJECT / VCFG["bg"]
    TMP = OUT / f"diagonal-work-{VARIANT}"
BATTERY_SOURCE_POINT = (735, 114)
PHONE_CROP = (0, 13, 851, 1834)
PHONE_HEIGHT = 2050
PHONE_ANGLE = -12.0
ICON_TARGET = (445, 550)  # where the battery badge sits in the reference frame
PHONE_CENTER = (200, 840)
SWING_RADIUS = 42
BATTERY_TETHER_Y = 30
SWING_SEGMENT_S = 1.5
BATTERY_ART = [
    PROJECT / "assets" / "Festive 100% Christmas Battery-1.png",
    PROJECT / "assets" / "Festive Christmas Battery Badge-2.png",
    PROJECT / "assets" / "Festive Christmas Battery Sticker-3.png",
]


# GPU encode (AMD AMF) by default; set GPU=0 for CPU libx264.
VENC = (["-c:v", "h264_amf", "-quality", "quality", "-rc", "cqp", "-qp_i", "16", "-qp_p", "16", "-qp_b", "16"]
        if os.environ.get("GPU", "1") != "0" else ["-c:v", "libx264", "-preset", "veryfast", "-crf", "16"])

# Final encode targets < 15 MB for ~26 s: ~4 Mbit/s average.
FINALENC = (["-c:v", "h264_amf", "-quality", "quality", "-rc", "vbr_peak", "-b:v", "4M", "-maxrate", "6M", "-bufsize", "8M"]
            if os.environ.get("GPU", "1") != "0" else ["-c:v", "libx264", "-preset", "medium", "-b:v", "4M", "-maxrate", "6M", "-bufsize", "8M"])

def run(args: list[str]) -> None:
    subprocess.run(args, check=True)


def ffmpeg(*args: str) -> None:
    run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args])


def alpha_crop(path: Path, height: int) -> Image.Image:
    im = Image.open(path).convert("RGBA")
    box = im.getchannel("A").getbbox()
    if box:
        im = im.crop(box)
    width = round(im.width * height / im.height)
    return im.resize((width, height), Image.Resampling.LANCZOS)


def load_battery_badges() -> list[Image.Image]:
    result = []
    for path in BATTERY_ART:
        im = Image.open(path).convert("RGBA")
        box = im.getchannel("A").getbbox()
        if box:
            im = im.crop(box)
        result.append(im)
    return result


def phone_composite(center: tuple[int, int], height: int = PHONE_HEIGHT, angle: float = PHONE_ANGLE, battery_index: int = 2, battery_badges: list[Image.Image] | None = None) -> tuple[Image.Image, tuple[float, float]]:
    src = Image.open(MOCKUP).convert("RGBA").crop(PHONE_CROP)
    # Replace the old iPhone battery glyph with the supplied holiday battery artwork.
    badge = (battery_badges or load_battery_badges())[battery_index]
    badge_w = 115
    badge = badge.resize((badge_w, round(badge.height * badge_w / badge.width)), Image.Resampling.LANCZOS)
    src.alpha_composite(badge, (round(BATTERY_SOURCE_POINT[0] - badge.width / 2), round(BATTERY_SOURCE_POINT[1] - PHONE_CROP[1] - badge.height / 2)))
    scale = height / src.height
    scaled = src.resize((round(src.width * scale), height), Image.Resampling.LANCZOS)
    rotated = scaled.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)

    a = rotated.getchannel("A")
    shadow = Image.new("RGBA", rotated.size, (15, 12, 38, 0))
    shadow.putalpha(a.filter(ImageFilter.GaussianBlur(24)).point(lambda p: round(p * 0.68)))
    layer = Image.new("RGBA", (rotated.width + 50, rotated.height + 70), (0, 0, 0, 0))
    layer.alpha_composite(shadow, (25, 38))
    layer.alpha_composite(rotated, (25, 20))

    # Transform the exact battery point using a one-pixel marker, so the shimeji lands on the icon.
    marker = Image.new("RGBA", scaled.size, (0, 0, 0, 0))
    mx = round(BATTERY_SOURCE_POINT[0] * scale)
    my = round((BATTERY_SOURCE_POINT[1] - PHONE_CROP[1]) * scale)
    md = ImageDraw.Draw(marker)
    md.ellipse((mx - 5, my - 5, mx + 5, my + 5), fill=(255, 255, 255, 255))
    marker = marker.rotate(angle, resample=Image.Resampling.NEAREST, expand=True)
    mb = marker.getchannel("A").getbbox()
    icon_local = ((mb[0] + mb[2]) / 2 + 25, (mb[1] + mb[3]) / 2 + 20)
    x = center[0] - layer.width // 2
    y = center[1] - layer.height // 2
    return layer, (x + icon_local[0], y + icon_local[1])


def fit_bg(zoom: float = 1.0, fx: float = 0.5, fy: float = 0.5) -> Image.Image:
    bg = Image.open(BACKGROUND).convert("RGB")
    scale = max(W / bg.width, H / bg.height) * zoom
    bg = bg.resize((round(bg.width * scale), round(bg.height * scale)), Image.Resampling.LANCZOS)
    x, y = round((bg.width - W) * fx), round((bg.height - H) * fy)
    return bg.crop((x, y, x + W, y + H)).convert("RGBA")


def cubic(a: tuple[float, float], b: tuple[float, float], c: tuple[float, float], d: tuple[float, float], u: float) -> tuple[float, float]:
    v = 1 - u
    return (
        v**3 * a[0] + 3 * v**2 * u * b[0] + 3 * v * u**2 * c[0] + u**3 * d[0],
        v**3 * a[1] + 3 * v**2 * u * b[1] + 3 * v * u**2 * c[1] + u**3 * d[1],
    )


def tangent(a: tuple[float, float], b: tuple[float, float], c: tuple[float, float], d: tuple[float, float], u: float) -> tuple[float, float]:
    v = 1 - u
    return (
        3 * v * v * (b[0] - a[0]) + 6 * v * u * (c[0] - b[0]) + 3 * u * u * (d[0] - c[0]),
        3 * v * v * (b[1] - a[1]) + 6 * v * u * (c[1] - b[1]) + 3 * u * u * (d[1] - c[1]),
    )


def resize_actor(actor: Image.Image, height: int) -> Image.Image:
    width = max(1, round(actor.width * height / actor.height))
    return actor.resize((width, height), Image.Resampling.LANCZOS)


def actor_pose(actor: Image.Image, center: tuple[float, float], height: int, angle: float) -> Image.Image:
    im = resize_actor(actor, height)
    return im.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)


def paste_swing(canvas: Image.Image, actor: Image.Image, t: float, delay: float, duration: float, path: tuple[tuple[float, float], ...], h0: int, h1: int, tint: tuple[int, int, int], tether_to: tuple[float, float] | None = None) -> tuple[float, float]:
    a, b, c, d = path
    u = max(0.0, min(1.0, (t - delay) / duration))
    # Ease toward the icon, then add a small settling bounce.
    ue = 1 - (1 - u) ** 1.18
    x, y = cubic(a, b, c, d, ue)
    if u >= 0.9:
        y -= 6 * math.sin((u - 0.9) * math.pi * 10) * (1 - u) / 0.1
    dx, dy = tangent(a, b, c, d, ue)
    angle = max(-32, min(32, -math.degrees(math.atan2(dy, dx)) * 0.35)) * (1 - u * 0.55)
    h = round(h0 + (h1 - h0) * ue)
    im = actor_pose(actor, (x, y), h, angle)

    draw = ImageDraw.Draw(canvas, "RGBA")
    # Two short pastel motion streaks follow each character into the battery icon.
    trail_pts = [cubic(a, b, c, d, max(0.0, ue - j * 0.035)) for j in range(8, 0, -1)]
    if len(trail_pts) > 1:
        draw.line(trail_pts, fill=(*tint, 118), width=6)
        draw.line(trail_pts, fill=(255, 255, 255, 128), width=2)
    if tether_to is not None and u < 0.985:
        # A fine web-like line links the lead anime shimeji to the battery it is swinging toward.
        draw.line((tether_to, (x + im.width * 0.05, y - h * 0.12)), fill=(*tint, 170), width=4)
        draw.line((tether_to, (x + im.width * 0.05, y - h * 0.12)), fill=(255, 255, 255, 210), width=1)
    canvas.alpha_composite(im, (round(x - im.width / 2), round(y - im.height / 2)))
    return x, y


def paste_pendulum(canvas: Image.Image, actor: Image.Image, theta: float, tint: tuple[int, int, int], anchor: tuple[float, float], height: int = 62) -> None:
    ax, ay = anchor
    hand_x = ax + SWING_RADIUS * math.sin(theta)
    hand_y = ay + SWING_RADIUS * math.cos(theta)
    # The generated pose raises its right hand on the viewer's left. Mirror it
    # on the right side of the arc so the gripping hand always faces the rope.
    facing_left = theta > 0
    if facing_left:
        actor = actor.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    tilt = max(-28.0, min(28.0, math.degrees(theta) * 0.46))
    scaled = resize_actor(actor, height)
    grip_x = scaled.width * 0.31 if facing_left else -scaled.width * 0.31
    grip_y = -height * 0.39
    angle = math.radians(tilt)
    rotated_grip_x = math.cos(angle) * grip_x + math.sin(angle) * grip_y
    rotated_grip_y = -math.sin(angle) * grip_x + math.cos(angle) * grip_y
    body_x = hand_x - rotated_grip_x
    body_y = hand_y - rotated_grip_y
    im = actor_pose(actor, (body_x, body_y), height, tilt)
    # Draw the tether to the raised gripping fist on the character.
    d = ImageDraw.Draw(canvas, "RGBA")
    hand = (round(hand_x), round(hand_y))
    d.line((round(ax + 1), round(ay + 2), hand[0] + 1, hand[1] + 2), fill=(53, 47, 69, 185), width=3)
    d.line((round(ax), round(ay), hand[0], hand[1]), fill=(241, 250, 255, 245), width=2)
    d.line((round(ax), round(ay), hand[0], hand[1]), fill=(*tint, 150), width=1)
    d.ellipse((round(ax - 3), round(ay - 3), round(ax + 3), round(ay + 3)), fill=(255, 255, 255, 235))
    canvas.alpha_composite(im, (round(body_x - im.width / 2), round(body_y - im.height / 2)))


CAPTION = tuple(VCFG["caption"]) if VCFG else ("VOCALOID: CHRISTMAS", "BATTERY ANIMATION")
CAPTION_FONT = PROJECT / "assets" / "fonts" / "ROCKEB.TTF"  # heavy slab serif, closest installed match to the reference caption


def caption_layer() -> Image.Image:
    """White heavy-serif caption with a red outline and warm glow, centred near y=290 like the reference."""
    size = 54
    font = ImageFont.truetype(str(CAPTION_FONT), size)
    while max(font.getlength(line) for line in CAPTION) > 640:
        size -= 2
        font = ImageFont.truetype(str(CAPTION_FONT), size)
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd, ld = ImageDraw.Draw(glow), ImageDraw.Draw(layer)
    y0 = 262
    for k, line in enumerate(CAPTION):
        y = y0 + k * (size + 6)
        gd.text((W // 2, y), line, font=font, fill=(255, 90, 70, 255), anchor="ma", stroke_width=10, stroke_fill=(255, 90, 70, 255))
        ld.text((W // 2, y + 3), line, font=font, fill=(150, 10, 20, 255), anchor="ma", stroke_width=7, stroke_fill=(150, 10, 20, 255))
        ld.text((W // 2, y), line, font=font, fill=(255, 255, 255, 255), anchor="ma", stroke_width=4, stroke_fill=(214, 24, 36, 255))
        ld.text((W // 2, y), line, font=font, fill=(255, 255, 255, 255), anchor="ma")
    out = glow.filter(ImageFilter.GaussianBlur(7))
    out.alpha_composite(layer)
    return out


def _ease(u: float) -> float:
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)


def _clamp01(x: float) -> float:
    return max(0.0, min(1.0, x))


def _cubic(k: float) -> float:
    return 1 - (1 - k) ** 3


def _back2(k: float, c: float = 1.70158) -> float:
    return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2


def _back(u: float) -> float:
    """Ease-out-back pop, 0..1 with a small overshoot."""
    u = max(0.0, min(1.0, u))
    c = 1.70158
    return 1 + (c + 1) * (u - 1) ** 3 + c * (u - 1) ** 2


GRAD = [  # (time, top rgb, bottom rgb): pink -> lavender -> mint, as in the reference end card
    (0.0, (252, 204, 236), (206, 206, 250)),
    (3.5, (226, 202, 246), (204, 232, 238)),
    (7.0, (196, 236, 176), (176, 240, 204)),
]


def _gradient(t: float) -> Image.Image:
    import numpy as np
    if t <= GRAD[0][0]:
        top, bot = GRAD[0][1], GRAD[0][2]
    elif t >= GRAD[-1][0]:
        top, bot = GRAD[-1][1], GRAD[-1][2]
    else:
        for (t0, a0, b0), (t1, a1, b1) in zip(GRAD, GRAD[1:]):
            if t0 <= t <= t1:
                u = _ease((t - t0) / (t1 - t0))
                top = tuple(a0[i] + (a1[i] - a0[i]) * u for i in range(3))
                bot = tuple(b0[i] + (b1[i] - b0[i]) * u for i in range(3))
                break
    v = np.linspace(0, 1, H)[:, None, None]
    arr = np.array(top)[None, None, :] * (1 - v) + np.array(bot)[None, None, :] * v
    arr = np.repeat(arr, W, axis=1).clip(0, 255).astype("uint8")
    return Image.fromarray(arr, "RGB").convert("RGBA")


class EndCard:
    """Layout and staging follow the reference: icon 30% down, two-line title, Play badge at 70%."""

    ICON = 215
    ICON_CY, TITLE1_CY, TITLE2_CY, BADGE_CY = 387, 595, 705, 951
    BADGE_W = 400

    def __init__(self) -> None:
        icon = Image.open(PROJECT / "assets" / "mooshi-play-icon.png").convert("RGBA").resize((self.ICON * 4, self.ICON * 4), Image.Resampling.LANCZOS)
        mask = Image.new("L", icon.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, icon.width - 1, icon.height - 1), radius=round(icon.width * 0.225), fill=255)
        icon.putalpha(Image.composite(icon.getchannel("A"), Image.new("L", icon.size, 0), mask))
        self.icon = icon.resize((self.ICON, self.ICON), Image.Resampling.LANCZOS)
        shadow = Image.new("RGBA", (self.ICON + 80, self.ICON + 80), (0, 0, 0, 0))
        shadow.paste((60, 40, 110, 90), (40, 48), self.icon.getchannel("A"))
        self.icon_shadow = shadow.filter(ImageFilter.GaussianBlur(14))
        self.title1 = bubble_text.bubble_title("Mooshi", 124)
        self.title2 = self._title("Shimeji Screen Pets", 60, max_w=600, colors=((255, 120, 190), (196, 112, 236)))
        badge = Image.open(PROJECT / "assets" / "google-play-badge.png").convert("RGBA")
        self.badge = badge.resize((self.BADGE_W, round(badge.height * self.BADGE_W / badge.width)), Image.Resampling.LANCZOS)

    @staticmethod
    def _title(text: str, size: int, max_w: int = 600, colors=((110, 150, 255), (176, 112, 240))) -> Image.Image:
        """Bubbly rounded caption like the reference art: vertical pastel gradient, thick white outline, soft lavender shadow."""
        import numpy as np
        font_path = str(PROJECT / "assets" / "fonts" / "ARLRDBD.TTF")
        font = ImageFont.truetype(font_path, size)
        while font.getlength(text) > max_w:
            size -= 2
            font = ImageFont.truetype(font_path, size)
        pad = 44
        w, h = round(font.getlength(text)) + pad * 2, size + pad * 2
        stroke = max(5, size // 9)
        c = (w // 2, h // 2)
        shadow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        ImageDraw.Draw(shadow).text((c[0], c[1] + 5), text, font=font, fill=(150, 110, 215, 150), anchor="mm", stroke_width=stroke + 2, stroke_fill=(150, 110, 215, 150))
        im = shadow.filter(ImageFilter.GaussianBlur(5))
        outline = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        ImageDraw.Draw(outline).text(c, text, font=font, fill=(255, 255, 255, 255), anchor="mm", stroke_width=stroke, stroke_fill=(255, 255, 255, 255))
        im.alpha_composite(outline)
        mask = Image.new("L", (w, h), 0)
        ImageDraw.Draw(mask).text(c, text, font=font, fill=255, anchor="mm")
        v = np.clip((np.arange(h)[:, None] - (c[1] - size * 0.45)) / (size * 0.95), 0, 1)
        grad = np.zeros((h, w, 3))
        for k in range(3):
            grad[..., k] = colors[0][k] + (colors[1][k] - colors[0][k]) * v
        fill = Image.fromarray(grad.astype("uint8"), "RGB").convert("RGBA")
        fill.putalpha(mask)
        im.alpha_composite(fill)
        return im

    @staticmethod
    def _put(canvas: Image.Image, im: Image.Image, cx: float, cy: float, scale: float, alpha: float) -> None:
        if alpha <= 0 or scale <= 0:
            return
        if abs(scale - 1) > 1e-3:
            im = im.resize((max(1, round(im.width * scale)), max(1, round(im.height * scale))), Image.Resampling.LANCZOS)
        if alpha < 1:
            im = im.copy()
            im.putalpha(im.getchannel("A").point(lambda p: round(p * alpha)))
        x, y = round(cx - im.width / 2), round(cy - im.height / 2)
        tmp = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        tmp.paste(im, (x, y))
        canvas.alpha_composite(tmp)

    @staticmethod
    def _put2(canvas: Image.Image, im: Image.Image, cx: float, cy: float, sx: float, sy: float, alpha: float) -> None:
        if alpha <= 0 or sx <= 0 or sy <= 0:
            return
        im = im.resize((max(1, round(im.width * sx)), max(1, round(im.height * sy))), Image.Resampling.LANCZOS)
        if alpha < 1:
            im.putalpha(im.getchannel("A").point(lambda p: round(p * alpha)))
        tmp = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        tmp.paste(im, (round(cx - im.width / 2), round(cy - im.height / 2)))
        canvas.alpha_composite(tmp)

    def frame(self, t: float) -> Image.Image:
        canvas = _gradient(t)
        d = ImageDraw.Draw(canvas, "RGBA")
        for i in range(26):  # soft drifting sparkles
            x = (i * 97 + 31 + t * (6 + i % 4) * 4) % W
            y = (i * 181 + 83 + t * (5 + i % 3) * 5) % H
            r = 2 + i % 3
            d.ellipse((x - r, y - r, x + r, y + r), fill=(255, 255, 255, 80 + (i % 4) * 26))
        s = _back((t - 0.20) / 0.55)
        self._put(canvas, self.icon_shadow, W / 2, self.ICON_CY, s, _ease((t - 0.2) / 0.3))
        self._put(canvas, self.icon, W / 2, self.ICON_CY, s, _ease((t - 0.2) / 0.3))
        # Title: damped-spring bounce (grows past full size, drops back, wobbles and settles), jelly squash/stretch.
        # Line 2 does the same a beat later, unfurling from its middle like the ribbon on the landing-page trailer.
        for img, t0, cy_t, amp in ((self.title1, 0.7, self.TITLE1_CY, 0.12), (self.title2, 1.05, self.TITLE2_CY, 0.16)):
            v = t - t0
            if v <= 0:
                continue
            ease = 1 - math.exp(-5.0 * v) * math.cos(2 * math.pi * 2.1 * v)      # 0 -> overshoot -> 1
            osc = math.exp(-4.5 * v) * math.sin(2 * math.pi * 2.1 * v)           # jelly wobble
            sc = max(0.05, 0.15 + 0.85 * ease)
            pivot_y = self.ICON_CY + self.ICON // 2 + 40
            cy = pivot_y + (cy_t - pivot_y) * min(sc, 1.0) + 34 * math.exp(-6 * v)
            sx, sy = sc * (1 + amp * osc), sc * (1 - amp * osc)
            if img is self.title2:
                sx, sy = sc * (1 + amp * osc), (0.55 + 0.45 * min(1.0, sc)) * (1 - amp * osc)
            self._put2(canvas, img, W / 2, cy, sx, sy, _clamp01(v * 9))
        # Play badge: drops in with a spring bounce, then keeps pulsing (double beat every 1.4 s) with a shine sweep.
        v = t - 1.6
        if v > 0:
            ease = 1 - math.exp(-6.0 * v) * math.cos(2 * math.pi * 2.0 * v)
            dy = 150 * (1 - ease) if v < 1.2 else 0.0
            q = (t - 2.8) % 1.4 if t > 2.8 else -1.0
            pulse = 0.0
            if q >= 0:
                pulse = 0.13 * max(0.0, math.sin(math.pi * q / 0.32)) if q < 0.32 else (0.08 * math.sin(math.pi * (q - 0.4) / 0.32) if 0.4 <= q < 0.72 else 0.0)
            sc = 1.0 + pulse
            bim = self.badge
            if q >= 0 and q < 0.9:  # white shine sweeping across the badge
                import numpy as np
                a = np.array(bim)
                x0 = -0.3 + 1.6 * (q / 0.9)
                xs = np.linspace(0, 1, a.shape[1])[None, :] - 0.2 * np.linspace(0, 1, a.shape[0])[:, None]
                g = np.clip(1 - np.abs(xs - x0) / 0.12, 0, 1) * 0.55 * (a[..., 3] / 255.0)
                a[..., :3] = (a[..., :3] * (1 - g[..., None]) + 255 * g[..., None]).astype('uint8')
                bim = Image.fromarray(a, 'RGBA')
            self._put2(canvas, bim, W / 2, self.BADGE_CY + dy, sc, sc, _clamp01(v * 6))
        # Quick white flash-in so the demo's white swipe lands on the card.
        if t < 0.3:
            fl = Image.new("RGBA", canvas.size, (255, 255, 255, round(255 * (1 - _ease(t / 0.3)))))
            canvas.alpha_composite(fl)
        return canvas


def main() -> None:
    if not SOURCE.exists() or not MOCKUP.exists() or not BACKGROUND.exists():
        raise FileNotFoundError("A supplied source, phone mockup, or generated background is missing.")
    OUT.mkdir(parents=True, exist_ok=True)
    if TMP.exists():
        shutil.rmtree(TMP)
    TMP.mkdir(parents=True)

    bg = fit_bg()
    sprites = ([swing.Sprite(PROJECT / sp["file"], tuple(sp["fist"])) for sp in VCFG["sprites"]] if VCFG
               else [swing.Sprite(PROJECT / "assets" / name, meta["fist"]) for name, meta in swing.SPRITES.items()])
    battery_badges = load_battery_badges()
    probe, probe_icon = phone_composite((0, 0), height=PHONE_HEIGHT, angle=PHONE_ANGLE, battery_index=0, battery_badges=battery_badges)
    center = (round(ICON_TARGET[0] - probe_icon[0]), round(ICON_TARGET[1] - probe_icon[1]))
    phone_variants = [
        phone_composite(center, height=PHONE_HEIGHT, angle=PHONE_ANGLE, battery_index=0, battery_badges=battery_badges)  # one battery icon for the whole video
        for i in range(3)
    ]
    bgs = [fit_bg(1.0, 0.5, 0.5), fit_bg(1.25, 0.8, 0.3), fit_bg(1.25, 0.2, 0.7)]
    # Swap characters / battery art only at the left apex (zero angular velocity), one full period each.
    n_beats = int(INTRO_S // swing.PERIOD) + 1
    swaps = [swing.PERIOD * k for k in range(1, n_beats)]
    body = swing.body_angles(INTRO_S, FPS)
    n_frames = round(INTRO_S * FPS)

    caption = caption_layer()
    for frame in range(n_frames):
        t = frame / FPS
        beat_weights = swing.character_weights(t, n_beats, swaps)
        weights = [sum(w for k, w in enumerate(beat_weights) if k % 3 == i) for i in range(3)]
        beat = max(range(n_beats), key=lambda k: beat_weights[k])
        canvas = bgs[0].copy()  # one fixed background for the whole intro
        # The phone and the rope pivot stay fixed (same as the reference); only the shimeji moves.
        base_phone, base_icon = phone_variants[max(range(3), key=lambda i: weights[i])]
        phone_img = base_phone
        if max(weights) < 1.0:
            hi = sorted(range(3), key=lambda i: -weights[i])[:2]
            phone_img = Image.blend(phone_variants[hi[1]][0], phone_variants[hi[0]][0], weights[hi[0]] / (weights[hi[0]] + weights[hi[1]]))
        canvas.paste(phone_img, (center[0] - phone_img.width // 2, center[1] - phone_img.height // 2), phone_img)
        # Floating snow and tiny holiday glints in front of the phone.
        d = ImageDraw.Draw(canvas, "RGBA")
        for j in range(18):
            x = (j * 113 + frame * (1 + j % 3)) % W
            y = (j * 197 + frame * (2 + j % 2)) % H
            r = 1 + j % 3
            d.ellipse((x - r, y - r, x + r, y + r), fill=(255, 255, 255, 115 + (j % 3) * 35))
        anchor = (base_icon[0], base_icon[1] + BATTERY_TETHER_Y)
        theta = swing.rope_angle(t)
        # Angular acceleration (deg/s^2 scale) for the slight rope bow.
        accel = -(swing.AMP_DEG * (2 * math.pi / swing.PERIOD) ** 2 * math.cos(2 * math.pi * t / swing.PERIOD)) / 400.0
        hx, hy = swing.draw_swing(canvas, anchor, theta, body[frame], [(sprites[i], weights[i]) for i in range(3)], accel)
        for sw in swaps:
            swing.draw_burst(canvas, (hx + 4, hy + 30), (t - sw + 0.03) / 0.30)
        # Slow push-in toward the battery icon across the whole swing section.
        zoom = 1.0 + 0.14 * (t / INTRO_S)
        inv = 1.0 / zoom
        zx, zy = base_icon
        canvas = canvas.transform(canvas.size, Image.Transform.AFFINE, (inv, 0, zx * (1 - inv), 0, inv, zy * (1 - inv)), Image.Resampling.BICUBIC)
        canvas.alpha_composite(caption)
        canvas.convert("RGB").save(TMP / f"intro-{frame:04d}.jpg", quality=95)
    if "--intro-only" in sys.argv:
        print("intro frames:", TMP)
        return

    ffmpeg("-ss", str(MID_START), "-t", str(MID_S), "-i", str(MID_SRC or SOURCE), "-an", "-vf", ("scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1,fps=30" if MID_SRC else "fps=30") if MID_SLOW == 1.0 else f"setpts={MID_SLOW}*PTS,minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:vsbmc=1", *VENC, "-pix_fmt", "yuv420p", str(TMP / "middle.mp4"))

    end = EndCard()
    for frame in range(round(OUTRO_S * FPS)):
        end.frame(frame / FPS).convert("RGB").save(TMP / f"outro-{frame:04d}.jpg", quality=94)

    ffmpeg("-framerate", str(FPS), "-i", str(TMP / "intro-%04d.jpg"), *VENC, "-pix_fmt", "yuv420p", str(TMP / "intro.mp4"))
    ffmpeg("-framerate", str(FPS), "-i", str(TMP / "outro-%04d.jpg"), *VENC, "-pix_fmt", "yuv420p", str(TMP / "outro.mp4"))
    total = INTRO_S + MID_OUT_S + OUTRO_S
    audio = TMP / "music.m4a"
    ffmpeg("-i", str(BASE_AUDIO), "-vn", "-t", str(total), "-c:a", "aac", "-b:a", "128k", str(audio))
    if MID_SRC and os.environ.get("MID_DUB") == "1":  # duck the music under the clip's own (English) voice, place the clip audio at the middle
        mixed = TMP / "audio-mix.m4a"
        d0, d1 = INTRO_S, INTRO_S + MID_OUT_S
        ffmpeg("-i", str(audio), "-ss", str(MID_START), "-t", str(MID_S), "-i", str(MID_SRC),
               "-filter_complex", f"[0:a]volume='if(between(t,{d0},{d1}),0.12,1)':eval=frame[m];[1:a]aresample=44100,volume=1.2,adelay={int(d0*1000)}|{int(d0*1000)}[v];[m][v]amix=inputs=2:duration=first:normalize=0[a]",
               "-map", "[a]", "-c:a", "aac", "-b:a", "128k", str(mixed))
        audio = mixed
    ffmpeg(
        "-i", str(TMP / "intro.mp4"), "-i", str(TMP / "middle.mp4"), "-i", str(TMP / "outro.mp4"), "-i", str(audio),
        "-filter_complex", f"[0:v][1:v][2:v]concat=n=3:v=1:a=0[v];[3:a]atrim=0:{total},asetpts=PTS-STARTPTS,afade=t=in:d=0.15,afade=t=out:st={total-0.25}:d=0.25[a]",
        "-map", "[v]", "-map", "[a]", *FINALENC, "-pix_fmt", "yuv420p", "-r", str(FPS), "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(OUT / (f"mooshi-ad-{VARIANT}.mp4" if VARIANT else "mooshi-xmas-anime-ad-v2.mp4")),
    )
    Image.open(TMP / "intro-0036.jpg").save(OUT / f"preview-swing{VARIANT or ''}.jpg", quality=95)
    if not os.environ.get("KEEP"): shutil.rmtree(TMP, ignore_errors=True)  # no frames kept
    print(OUT / (f"mooshi-ad-{VARIANT}.mp4" if VARIANT else "mooshi-xmas-anime-ad-v2.mp4"))


if __name__ == "__main__":
    main()
