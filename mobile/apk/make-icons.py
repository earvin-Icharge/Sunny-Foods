#!/usr/bin/env python3
"""Makes the Android app icons (and the website's home-screen icons) from the Sunny Foods logo.

The sun from public/logo.png sits on white; a coloured band at the bottom names the app,
so the three apps are easy to tell apart on a phone.

Run from the project root:  python3 mobile/apk/make-icons.py
Writes:
  mobile/apk/icons/<app>/mipmap-*/ic_launcher*.png   (copied into the APK by build-one.sh)
  mobile/apk/icons/<app>.png                         (512 px preview)
  public/icons/icon-*.png, public/icons/maskable-*.png, public/icons/app-<app>.png, src/app/favicon.ico
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
LOGO = ROOT / "public" / "logo.png"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
EMBLEM_BOX = (129, 0, 1105, 365)  # the sun above the words in logo.png

APPS = {
    "staff": ("STAFF", (19, 35, 24)),     # logo's dark green
    "order": ("ORDER", (184, 28, 33)),    # Sunny red
    "agent": ("AGENT", (59, 47, 47)),     # brown
}
LEGACY = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
FOREGROUND = {k: v * 108 // 48 for k, v in LEGACY.items()}  # 108 dp canvas
SS = 4  # draw large, then shrink, for smooth edges

emblem = Image.open(LOGO).convert("RGBA").crop(EMBLEM_BOX)


def paste_emblem(img: Image.Image, cx: float, cy: float, width: float) -> None:
    h = width * emblem.height / emblem.width
    e = emblem.resize((round(width), round(h)), Image.LANCZOS)
    img.alpha_composite(e, (round(cx - width / 2), round(cy - h / 2)))


def label(draw: ImageDraw.ImageDraw, text: str, cx: float, cy: float, max_w: float, max_h: float) -> None:
    size = int(max_h)
    while size > 4:
        f = ImageFont.truetype(FONT, size)
        l, t, r, b = draw.textbbox((0, 0), text, font=f)
        if r - l <= max_w and b - t <= max_h:
            break
        size -= 1
    draw.text((cx - (r - l) / 2 - l, cy - (b - t) / 2 - t), text, font=f, fill="white")


def full_icon(size: int, text: str, color, round_mask: bool) -> Image.Image:
    """Legacy launcher icon: white tile, sun, coloured name band."""
    S = size * SS
    img = Image.new("RGBA", (S, S), "white")
    d = ImageDraw.Draw(img)
    band = S * 0.66
    d.rectangle((0, band, S, S), fill=color)
    paste_emblem(img, S / 2, S * 0.38, S * 0.80)
    if round_mask:  # keep the name clear of the circle's edge
        label(d, text, S / 2, band + (S - band) * 0.40, S * 0.54, (S - band) * 0.40)
    else:
        label(d, text, S / 2, (band + S) / 2, S * 0.70, (S - band) * 0.52)
    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    if round_mask:
        md.ellipse((0, 0, S - 1, S - 1), fill=255)
    else:
        md.rounded_rectangle((0, 0, S - 1, S - 1), radius=S * 0.18, fill=255)
    img.putalpha(mask)
    return img.resize((size, size), Image.LANCZOS)


def foreground(size: int, text: str, color) -> Image.Image:
    """Adaptive icon front layer (108 dp). Keeps sun and name inside the 66 dp safe circle."""
    S = size * SS
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    band = S * 0.615
    d.rectangle((0, band, S, S), fill=color)
    paste_emblem(img, S / 2, S * 0.455, S * 0.56)
    label(d, text, S / 2, S * 0.685, S * 0.40, S * 0.085)
    return img.resize((size, size), Image.LANCZOS)


def web_icon(size: int, maskable: bool) -> Image.Image:
    S = size * SS
    img = Image.new("RGBA", (S, S), "white")
    paste_emblem(img, S / 2, S / 2, S * (0.62 if maskable else 0.86))
    if not maskable:
        mask = Image.new("L", (S, S), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, S - 1, S - 1), radius=S * 0.18, fill=255)
        img.putalpha(mask)
    return img.resize((size, size), Image.LANCZOS)


for app, (text, color) in APPS.items():
    base = ROOT / "mobile" / "apk" / "icons" / app
    for dens, px in LEGACY.items():
        out = base / f"mipmap-{dens}"
        out.mkdir(parents=True, exist_ok=True)
        full_icon(px, text, color, False).save(out / "ic_launcher.png")
        full_icon(px, text, color, True).save(out / "ic_launcher_round.png")
        foreground(FOREGROUND[dens], text, color).save(out / "ic_launcher_foreground.png")
    full_icon(512, text, color, False).convert("RGB").save(base.parent / f"{app}.png")
    full_icon(192, text, color, False).save(ROOT / "public" / "icons" / f"app-{app}.png")  # download page

icons = ROOT / "public" / "icons"
for px in (192, 512):
    web_icon(px, False).save(icons / f"icon-{px}.png")
    web_icon(px, True).convert("RGB").save(icons / f"maskable-{px}.png")
web_icon(256, False).save(ROOT / "src" / "app" / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
print("Icons written.")
