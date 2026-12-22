"""Bundle the daily workspace as one offline HTML file. No server or external assets."""
from pathlib import Path
from base64 import b64encode
from hashlib import sha256
import argparse

ROOT = Path(__file__).resolve().parents[1]
UI = ROOT / "skills" / "redraw-in-layers" / "assets" / "editor"


SCRIPTS = ("daily-art.js", "daily-coast.js", "daily-media.js", "daily-layout.js", "daily-space.js", "daily-compose.js", "daily-matter.js",
           "daily-review-core.js", "daily-review.js", "daily.js")


def build(destination: Path):
    page = (UI / "daily.html").read_text(encoding="utf-8")
    css = (UI / "daily.css").read_text(encoding="utf-8")
    js = "\n".join((UI / f).read_text(encoding="utf-8") for f in SCRIPTS)
    svg = b64encode((ROOT / "examples" / "travel-cat" / "artwork.svg").read_bytes()).decode()
    terrace = b64encode((ROOT / "examples" / "sea-breeze" / "artwork.svg").read_bytes()).decode()
    embedded = {"sample": svg, "terrace": terrace}
    for key, file in (("winter", "first-snow.svg"), ("print", "paper.svg"),
                      ("valley", "valley.png"), ("kitten", "kitten.png")):
        embedded[key] = b64encode((UI / "winter" / file).read_bytes()).decode()
    digest = b64encode(sha256(js.encode("utf-8")).digest()).decode()
    page = page.replace("script-src 'self'", f"script-src 'sha256-{digest}'").replace("connect-src 'self'", "connect-src 'none'")
    page = page.replace('<link rel="stylesheet" href="daily.css">', f"<style>{css}</style>")
    assets = " ".join(f'data-{key}="{value}"' for key, value in embedded.items())
    page = page.replace("<body>", f'<body {assets}>')
    for helper in SCRIPTS[:-1]:
        page = page.replace(f'<script src="{helper}"></script>', "")
    page = page.replace('<script src="daily.js"></script>', f"<script>{js}</script>")
    destination.parent.mkdir(exist_ok=True, parents=True)
    destination.write_bytes(page.encode("utf-8"))
    print(destination.resolve())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path, nargs="?", default=ROOT / "output" / "daily" / "日常画室.html")
    build(parser.parse_args().destination)
