"""Merge Inter 4.1 and Noto Sans Arabic 2.013 into one font file per face.

resvg cannot fall back from one font file to another inside a label, so a label
like "API v2 <Arabic>" needs one file that has both scripts (export spike,
spikes/export/REPORT.md). The metric tables are built from these same files.

Noto Sans Arabic (1000 units per em) is rescaled to Inter's 2048, then merged
after Inter, so Inter keeps every code point both fonts have (space, digits,
Latin punctuation). These files are no longer the default face: they stand
behind Fustat for Greek, Cyrillic and the symbols Fustat lacks (see
scripts/text/build-fonts.ts), and exports draw those from them.

Needs Python 3 and fontTools 4.60.1, pinned:

    python3 -m venv .venv
    .venv/bin/pip install fonttools==4.60.1
    .venv/bin/python -I scripts/text/merge-fonts.py    (from packages/core)

Reads fonts/.cache/src (sh scripts/text/fetch-fonts.sh), writes
fonts/InterArabic-<Face>.ttf. The output is byte-reproducible: timestamps are
taken from Inter's head table, not the clock.
"""
import os
import shutil
import sys

import fontTools
from fontTools.merge import Merger
from fontTools.ttLib import TTFont
from fontTools.ttLib.scaleUpem import scale_upem

if fontTools.version != "4.60.1":
    sys.exit(f"fontTools 4.60.1 is required, found {fontTools.version}")

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
SRC = os.path.join(ROOT, "fonts", ".cache", "src")
TMP = os.path.join(ROOT, "fonts", ".cache")
OUT = os.path.join(ROOT, "fonts")

FAMILY = "Inter Arabic"
# (face file suffix, Inter face, Noto Sans Arabic face)
FACES = [
    ("Regular", "Regular", "Regular"),
    ("Medium", "Medium", "Medium"),
    ("SemiBold", "SemiBold", "SemiBold"),
    ("Bold", "Bold", "Bold"),
]

for face, inter_face, arabic_face in FACES:
    inter_path = os.path.join(SRC, f"Inter-{inter_face}.ttf")
    inter = TTFont(inter_path)
    stamp = (inter["head"].created, inter["head"].modified)
    arabic = TTFont(os.path.join(SRC, f"NotoSansArabic-{arabic_face}.ttf"))
    scale_upem(arabic, inter["head"].unitsPerEm)
    scaled = os.path.join(TMP, f".arabic-{face}-scaled.ttf")
    arabic.save(scaled)
    merged = Merger().merge([inter_path, scaled])
    os.remove(scaled)
    for rec in merged["name"].names:
        if rec.nameID in (1, 16):
            rec.string = FAMILY
        elif rec.nameID == 4:
            rec.string = f"{FAMILY} {face}"
        elif rec.nameID == 6:
            rec.string = f"InterArabic-{face}"
        elif rec.nameID == 3:
            rec.string = f"4.1;2.013;InterArabic-{face}"
    merged["head"].created, merged["head"].modified = stamp
    merged.recalcTimestamp = False
    out = os.path.join(OUT, f"InterArabic-{face}.ttf")
    merged.save(out)
    print(out, os.path.getsize(out), file=sys.stderr)

# The licences travel with the merged files (OFL 1.1, section 2).
for name in ("Inter-OFL.txt", "NotoSansArabic-OFL.txt"):
    shutil.copyfile(os.path.join(SRC, name), os.path.join(OUT, name))
