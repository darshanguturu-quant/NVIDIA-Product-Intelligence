"""Crop the transparent margins of a captured poster, scale to <=1400 px wide and write public/chip-poster.webp (+ print its size)."""
import sys
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGBA")
bbox = im.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
pad = 24
im = im.crop((max(0, bbox[0] - pad), max(0, bbox[1] - pad), min(im.width, bbox[2] + pad), min(im.height, bbox[3] + pad)))
if im.width > 1400: im = im.resize((1400, round(im.height * 1400 / im.width)), Image.LANCZOS)
im.save(dst, "WEBP", quality=88, method=6)
print("poster", im.size, dst)
