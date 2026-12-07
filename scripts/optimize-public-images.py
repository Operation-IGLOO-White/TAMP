#!/usr/bin/env python3
"""Build WebP display assets from original PNGs. Requires Pillow; originals retained."""
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1]
images = list((root / "public/fleet").glob("*.png"))
images.append(root / "public/tamp-logo-transparent.png")
before = after = 0
for source in images:
    target = source.with_suffix(".webp")
    with Image.open(source) as image:
        image.thumbnail((1200, 600) if source.parent.name == "fleet" else (600, 240), Image.Resampling.LANCZOS)
        image.save(target, "WEBP", quality=84, method=6)
    before += source.stat().st_size
    after += target.stat().st_size
print(f"{len(images)} images: {before:,} -> {after:,} bytes ({100 * (1-after/before):.1f}% smaller)")

# The SVG app icon embeds the original full-resolution logo. Keep its layout,
# but embed a display-sized PNG rather than almost a megabyte of source pixels.
import base64
import io
import re
icon = root / "public/tamp-brand-icon.svg"
markup = icon.read_text()
encoded = re.search(r"data:image/png;base64,([^\"]+)", markup)
if encoded:
    with Image.open(io.BytesIO(base64.b64decode(encoded[1]))) as image:
        image.thumbnail((864, 288), Image.Resampling.LANCZOS)
        output = io.BytesIO()
        image.save(output, "PNG", optimize=True)
    markup = markup[:encoded.start(1)] + base64.b64encode(output.getvalue()).decode() + markup[encoded.end(1):]
    icon.write_text(markup)
