"""Compress the merged fonts to WOFF2 for pages, which `fonts.css` serves.

The TTFs in fonts/ stay the source: the metric tables, the HarfBuzz checks and
the raster export read them. Browsers get the same fonts as WOFF2, glyph for
glyph, so what the page draws is what the tables measured.

Needs Python 3 with fontTools 4.60.1 and brotli 1.2.1, pinned so the output
is byte-reproducible:

    python3 -m venv .venv
    .venv/bin/pip install fonttools==4.60.1 brotli==1.2.1
    .venv/bin/python -I scripts/text/compress-fonts.py    (from packages/core)

Reads fonts/InterArabic-<Face>.ttf, writes fonts/InterArabic-<Face>.woff2.
"""
import os
import sys

import brotli
import fontTools
from fontTools.ttLib import TTFont

if fontTools.version != "4.60.1":
    sys.exit(f"fontTools 4.60.1 is required, found {fontTools.version}")
if brotli.__version__ != "1.2.1":
    sys.exit(f"brotli 1.2.1 is required, found {brotli.__version__}")

FONTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "fonts")
FACES = ["Regular", "Medium", "SemiBold", "Bold", "Italic"]

for face in FACES:
    src = os.path.join(FONTS, f"InterArabic-{face}.ttf")
    out = os.path.join(FONTS, f"InterArabic-{face}.woff2")
    # Keep the TTF's own modified date, so the output does not change with
    # the clock.
    font = TTFont(src, recalcTimestamp=False)
    font.flavor = "woff2"
    font.save(out, reorderTables=True)
    print(f"{os.path.basename(out)}: {os.path.getsize(src)} -> {os.path.getsize(out)} bytes")
