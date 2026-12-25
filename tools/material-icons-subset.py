# /// script
# requires-python = ">=3.10"
# dependencies = ["fonttools==4.60.1", "brotli==1.1.0"]
# ///
import hashlib
import io
import re
import string
import urllib.request
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
FONT_DIR = ROOT / "public/fonts"
INDEX = ROOT / "src/index.html"
STYLESHEET_URL = "https://fonts.googleapis.com/icon?family=Material+Icons"
WOFF2_USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"
ICON_NAME_CHARACTERS = string.ascii_lowercase + string.digits + "_"


def download(url):
    request = urllib.request.Request(url, headers={"User-Agent": WOFF2_USER_AGENT})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def ligature_glyphs(font):
    character_of = {glyph: chr(code) for code, glyph in font.getBestCmap().items()}
    glyphs = {}
    for lookup in font["GSUB"].table.LookupList.Lookup:
        for table in lookup.SubTable:
            table = getattr(table, "ExtSubTable", table)
            for first, ligatures in getattr(table, "ligatures", {}).items():
                for ligature in ligatures:
                    name = "".join(character_of[part] for part in [first, *ligature.Component])
                    glyphs[name] = ligature.LigGlyph
    return glyphs


def words_in_source():
    files = [p for p in (ROOT / "src").rglob("*") if p.suffix in {".ts", ".html"} and ".spec." not in p.name]
    return {word for file in files for word in re.findall(r"[a-z0-9_]+", file.read_text("utf-8"))}


font_url = re.search(r"https://fonts\.gstatic\.com/[^)]+\.woff2", download(STYLESHEET_URL).decode()).group()
font = TTFont(io.BytesIO(download(font_url)), recalcTimestamp=False)
glyphs = ligature_glyphs(font)
names = sorted(words_in_source() & glyphs.keys())

options = subset.Options(flavor="woff2", layout_closure=False)
subsetter = subset.Subsetter(options)
subsetter.populate(glyphs=[glyphs[name] for name in names], text=ICON_NAME_CHARACTERS)
subsetter.subset(font)
font.flavor = "woff2"
output = io.BytesIO()
font.save(output)

file_name = f"material-icons-{hashlib.sha256(output.getvalue()).hexdigest()[:8]}.woff2"
for stale in FONT_DIR.glob("material-icons-*.woff2"):
    stale.unlink()
(FONT_DIR / file_name).write_bytes(output.getvalue())
INDEX.write_text(re.sub(r"material-icons-[0-9a-f]{8}\.woff2", file_name, INDEX.read_text("utf-8")), "utf-8")
print(f"{font_url}\n{file_name}：{len(names)} 個圖示，{len(output.getvalue())} bytes")
