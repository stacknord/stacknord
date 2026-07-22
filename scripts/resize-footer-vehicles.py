"""
Resize client's product photos to small footer-animation-sized webp images.
These replace the animated vehicles in the footer strip (~80px tall).
"""
from PIL import Image
import os

SRC_DIR = r"C:\Users\Pramukh\Workspace\Clients\mitul\Assets\STACKNORD\cars"
OUT_DIR = r"C:\Users\Pramukh\Workspace\Clients\mitul\stacknord\public\assets\img"

# Target height for footer animation (matches existing vehicles)
TARGET_HEIGHT = 100  # px, slightly bigger than the 76-84px current ones for clarity

files = {
    "01.png": "footer-stacker-blue.webp",   # replaces truck-3 (forklift), faces LEFT
    "02.png": "footer-stacker-yellow.webp",  # replaces truck-2 (walkie stacker), faces RIGHT
}

for src_name, out_name in files.items():
    src_path = os.path.join(SRC_DIR, src_name)
    out_path = os.path.join(OUT_DIR, out_name)
    
    img = Image.open(src_path).convert("RGBA")
    
    # Get bounding box of non-transparent pixels (crop whitespace)
    bbox = img.getbbox()
    if bbox:
        img = img.crop(bbox)
    
    # Resize to target height, preserving aspect ratio
    w, h = img.size
    new_w = int(w * TARGET_HEIGHT / h)
    img = img.resize((new_w, TARGET_HEIGHT), Image.LANCZOS)
    
    # Save as webp with transparency
    img.save(out_path, "WEBP", quality=90)
    print(f"  {src_name} ({w}x{h}) -> {out_name} ({new_w}x{TARGET_HEIGHT})")

print("\nDone! Files saved to:", OUT_DIR)
