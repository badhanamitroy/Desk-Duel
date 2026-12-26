"""Bundle the game and all art into one offline HTML file."""
from pathlib import Path
import base64
import json

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
WOOD = HERE / "backgrounds/wood.png"
PENS = [
    ("The Common Pen", "The_Common_Pen"),
    ("Iron Pen", "Iron_Pen"),
    ("All Time Glossy", "All_Time_Glossy"),
    ("Black Pen-Thor", "Black_Pen-Thor"),
    ("Econo Pen-Point", "Econo_Pen-Point"),
    ("Pen of Steel", "Pen_of_Steel"),
    ("Good Luck Mecha", "good_luck_Mecha"),
]


def data_uri(path):
    return "data:image/png;base64," + base64.b64encode(path.read_bytes()).decode("ascii")


assets = {
    "wood": data_uri(WOOD),
    "logo": "data:image/webp;base64," + base64.b64encode(
        (HERE / "assets/desk_duel_logo_web.webp").read_bytes()
    ).decode("ascii"),
    "rooms": {
        key: "data:image/jpeg;base64," + base64.b64encode(
            (HERE / "backgrounds" / (key + ".jpg")).read_bytes()
        ).decode("ascii") for key in ("art", "physics")
    },
    "pens": [{"name": name, "src": data_uri(HERE / "sprites" / (file + ".png"))}
             for name, file in PENS],
}
developer = HERE / "assets/Badhan Roy.png"
if developer.exists():
    assets["developerPhoto"] = data_uri(developer)
html = (HERE / "index.template.html").read_text(encoding="utf-8")
html = html.replace("__DESK_FAVICON__", data_uri(HERE / "assets/desk_duel_favicon.png"))
html = html.replace("/*__ASSETS__*/", "window.DESK_ASSETS=" + json.dumps(assets) + ";")
html = html.replace("/*__CAMPAIGN__*/", (HERE / "campaign.js").read_text(encoding="utf-8"))
html = html.replace("/*__GAME__*/", (HERE / "game.js").read_text(encoding="utf-8"))
out = HERE.parent / "DeskDuel.html"
out.write_text(html, encoding="utf-8")
print(out, out.stat().st_size, "bytes")
