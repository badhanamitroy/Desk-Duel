"""Create web assets from the supplied logo. Requires Pillow."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageOps

ASSETS = Path(__file__).resolve().parent / "assets"
logo = Image.open(ASSETS / "desk_duel_Logo.png").convert("RGBA")

web_logo = logo.copy()
web_logo.thumbnail((960, 640), Image.Resampling.LANCZOS)
web_logo.save(ASSETS / "desk_duel_logo_web.webp", "WEBP", quality=94, method=6)

# Use the crossed pens and burst for the small, square browser icon.
sx, sy = logo.width / 1536, logo.height / 1024
emblem = logo.crop(tuple(round(v * scale) for v, scale in
                        zip((340, 0, 1190, 590), (sx, sy, sx, sy))))
emblem = ImageOps.contain(emblem, (232, 232), Image.Resampling.LANCZOS)
icon = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
draw = ImageDraw.Draw(icon)
draw.rounded_rectangle((2, 2, 253, 253), radius=48, fill="#fff8e8",
                       outline="#17324d", width=9)
icon.alpha_composite(emblem, ((256 - emblem.width) // 2, (256 - emblem.height) // 2))
for size, name in ((64, "desk_duel_favicon.png"), (180, "apple-touch-icon.png")):
    icon.resize((size, size), Image.Resampling.LANCZOS).save(ASSETS / name, optimize=True)
icon.save(ASSETS / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
