#!/usr/bin/env python3
"""One-off: draw the PNG app icons (needs Pillow). Output is committed, so this rarely needs re-running."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / "icons"
OUT.mkdir(exist_ok=True)


def font(size):
    for name in ("arialbd.ttf", "Arial Bold.ttf", "DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


def icon(px):
    s = 4  # supersample
    n = px * s
    im = Image.new("RGB", (n, n), "#101216")
    d = ImageDraw.Draw(im)
    # finish-line stripe
    d.rectangle([0, int(n * .64), n, int(n * .72)], fill="#c8102e")
    d.text((n / 2, n * .40), "BCN", font=font(int(n * .30)), fill="#ffffff", anchor="mm")
    d.text((n / 2, n * .84), "26.2", font=font(int(n * .15)), fill="#e6bd3c", anchor="mm")
    return im.resize((px, px), Image.LANCZOS)


for size, name in ((192, "icon-192.png"), (512, "icon-512.png"), (180, "apple-touch-icon.png")):
    icon(size).save(OUT / name, optimize=True)
print("icons written to", OUT)
