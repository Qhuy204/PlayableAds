"""Kawaii glossy bubble text (PIL/numpy port of the HTML/SVG brief): inflated candy letters.

Layers, back to front: soft purple drop shadow, thin lavender outer stroke, thick white outline (embossed),
pastel gradient fill with a dome-shaped bevel (diffuse + specular from a top-left light), curved glossy
crescent highlights along the top rims, a small specular dot on every letter, lavender inner rim.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage as ndi

FONT = str(Path(__file__).parent / "assets" / "Fredoka-Bold.ttf")
SS = 2  # supersampling


def _lerp_stops(v: np.ndarray, stops: list[tuple[float, tuple[int, int, int]]]) -> np.ndarray:
    out = np.zeros(v.shape + (3,))
    xs = [s[0] for s in stops]
    for k in range(3):
        out[..., k] = np.interp(v, xs, [s[1][k] for s in stops])
    return out


def bubble_title(text: str, size: int, stops=None) -> Image.Image:
    stops = stops or [(0.0, (160, 152, 244)), (0.55, (140, 156, 244)), (1.0, (116, 166, 242))]
    S = size * SS
    font = ImageFont.truetype(FONT, S)
    pad = round(S * 0.42)
    w, h = round(font.getlength(text)) + pad * 2, round(S * 1.0) + pad * 2
    c = (w // 2, h // 2)

    def text_mask(grow: float = 0.0, dy: float = 0.0) -> np.ndarray:
        m = Image.new("L", (w, h), 0)
        sw = round(grow)
        ImageDraw.Draw(m).text((c[0], c[1] + dy), text, font=font, fill=255, anchor="mm", stroke_width=sw, stroke_fill=255)
        return np.asarray(m, dtype=np.float32) / 255.0

    glyph = text_mask()
    white = text_mask(S * 0.085)
    lav = text_mask(S * 0.085 + S * 0.03)
    inside = glyph > 0.5

    # ---- dome bevel on the glyph ----
    d = ndi.distance_transform_edt(inside)
    R = S * 0.16
    t = np.clip(d / R, 0, 1)
    height = np.sqrt(1 - (1 - t) ** 2) * R          # circular cross-section: inflated look
    height = ndi.gaussian_filter(height, S * 0.012)
    gy, gx = np.gradient(height)
    n = np.stack([-gx, -gy, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    L = np.array([-0.45, -0.7, 0.55]); L /= np.linalg.norm(L)
    flat = L[2]
    diffuse = np.clip(n @ L, 0, 1)
    Hh = L + np.array([0, 0, 1.0]); Hh /= np.linalg.norm(Hh)
    spec = np.clip(n @ Hh, 0, 1) ** 36

    yv = np.clip((np.arange(h)[:, None] - (c[1] - S * 0.42)) / (S * 0.84), 0, 1) * np.ones((1, w))
    base = _lerp_stops(yv, stops)
    shade = 1.04 + 0.13 * (diffuse - flat)[..., None]
    col = np.clip(base * shade + spec[..., None] * 30, 0, 255)
    # lavender inner rim: darker, more saturated right at the edge
    rim = np.clip(1 - d / (S * 0.05), 0, 1)[..., None] * 0.15
    col = col * (1 - rim) + np.array([120, 96, 220]) * rim

    # ---- glossy crescent highlights: eroded glyph minus itself shifted down = curved rim along the tops ----
    er = ndi.binary_erosion(inside, iterations=max(1, round(S * 0.06)))
    shifted = np.roll(er, round(S * 0.13), axis=0)
    crescent = (er & ~shifted).astype(np.float32)
    crescent = ndi.gaussian_filter(crescent, S * 0.012)
    # keep it to the left/centre of each letter's top (fade to the right) so it reads as a curved glint
    lab, nl = ndi.label(ndi.binary_dilation(inside, iterations=2))
    gloss = np.zeros_like(crescent)
    dots = np.zeros_like(crescent)
    yy, xx = np.mgrid[0:h, 0:w]
    for i in range(1, nl + 1):
        sl = ndi.find_objects((lab == i).astype(int))[0]
        y0, y1, x0, x1 = sl[0].start, sl[0].stop, sl[1].start, sl[1].stop
        if (x1 - x0) < S * 0.12:
            continue
        fx = np.clip(1 - (xx[sl] - x0) / (x1 - x0) * 0.85, 0.15, 1)
        gloss[sl] = crescent[sl] * fx
        cx, cy = x0 + (x1 - x0) * 0.27, y0 + (y1 - y0) * 0.2
        dots += np.exp(-(((xx - cx) / (S * 0.05)) ** 2 + ((yy - cy) / (S * 0.034)) ** 2) * 1.0)
    gloss = np.clip(gloss * 0.28 + np.clip(dots, 0, 1) * 0.45, 0, 1) * inside
    col = col * (1 - gloss[..., None]) + 255 * gloss[..., None]

    # ---- white outline with a soft emboss ----
    wd = ndi.distance_transform_edt(white > 0.5)
    wy = np.clip((np.arange(h)[:, None] - (c[1] - S * 0.6)) / (S * 1.2), 0, 1) * np.ones((1, w))
    wcol = 255 - wy[..., None] * np.array([14, 20, 4])            # white -> faint lavender towards the bottom
    wh = ndi.gaussian_filter(np.minimum(wd, S * 0.085), S * 0.01)
    wgy, wgx = np.gradient(wh)
    emb = np.clip(-(wgy * 0.8 + wgx * 0.5) * 3.0, -0.07, 0.07)    # top-left bevel catches light, bottom-right darkens
    wcol = np.clip(wcol + emb[..., None] * 255 * 0.5, 0, 255)

    # ---- compose ----
    out = np.zeros((h, w, 4), dtype=np.float32)
    # drop shadow
    sh = Image.fromarray((lav * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(S * 0.05))
    sh = np.roll(np.asarray(sh, dtype=np.float32) / 255.0, round(S * 0.06), axis=0)
    out[..., :3] = np.array([128, 88, 205]); out[..., 3] = sh * 0.55
    def over(rgb, a):
        a3 = a[..., None]
        oa = out[..., 3:4]
        na = a3 + oa * (1 - a3)
        out[..., :3] = np.where(na > 0, (rgb * a3 + out[..., :3] * oa * (1 - a3)) / np.maximum(na, 1e-6), 0)
        out[..., 3:4] = na
    over(np.broadcast_to(np.array([168, 140, 240.0]), (h, w, 3)), lav)
    over(wcol, white)
    over(col, glyph)
    out[..., 3] *= 255
    im = Image.fromarray(np.clip(out, 0, 255).astype("uint8"), "RGBA")
    return im.resize((w // SS, h // SS), Image.Resampling.LANCZOS)


if __name__ == "__main__":
    bg = Image.new("RGBA", (760, 330), (226, 208, 244, 255))
    t = bubble_title("Mooshi", 150)
    bg.alpha_composite(t, ((760 - t.width) // 2, (330 - t.height) // 2))
    bg.convert("RGB").save(Path(__file__).parent / "dist" / "qa-bubble.png")
