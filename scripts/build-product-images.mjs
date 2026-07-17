// scripts/build-product-images.mjs
// Real StackNord photos -> web-ready WebP in public/assets/img/products/.
// Static assets (git), NOT R2: `wrangler r2 object put` hangs on this network.
import { execFileSync } from "node:child_process";
import { mkdirSync, existsSync } from "node:fs";
import path from "node:path";

const SRC = String.raw`C:\Users\Pramukh\Workspace\Clients\mitul\Assets\STACKNORD\ALL PRODUCT\drive-download-20260710T054541Z-2-001`;
const OUT = path.join(process.cwd(), "public", "assets", "img", "products");

const MAP = {
  "manual-pallet-truck": ["_DSC4294.png", "_DSC4306.png", "_DSC4312.png", "_DSC4317.png"],
  "manual-pallet-truck-high-capacity": ["_DSC4292-Photoroom.png", "_DSC4302.png", "_DSC4313-Photoroom.png"],
  "manual-stacker": ["_DSC4186-Photoroom.png", "_DSC4194 manual staker.png", "_DSC4202.png", "_DSC4204.png"],
  "manual-stacker-high-capacity": ["_DSC4263-Photoroom.png", "_DSC4266.png", "_DSC4270.png", "_DSC4273.png"],
  "semi-electric-stacker": ["_DSC4232.png", "_DSC4237.png", "_DSC4250.png", "_DSC4256 semi manual stcker-Photoroom.png"],
  "electric-stacker": ["_DSC4208.png", "_DSC4221.png", "_DSC4274.png", "_DSC4228.png", "_DSC4246.png"],
  "stand-on-electric-stacker": ["_DSC4218 electric staker.png"],
};

mkdirSync(OUT, { recursive: true });
const py = `
import sys, os
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src)
if im.mode == "RGBA":
    bg = Image.new("RGB", im.size, (255, 255, 255))
    bg.paste(im, mask=im.split()[3])
    im = bg
else:
    im = im.convert("RGB")
im.thumbnail((1200, 1200), Image.LANCZOS)
q = 82
while True:
    im.save(out, "WEBP", quality=q, method=6)
    if os.path.getsize(out) <= 256000 or q <= 60:
        break
    q -= 6
print(os.path.getsize(out))
`;

for (const [slug, files] of Object.entries(MAP)) {
  files.forEach((f, i) => {
    const src = path.join(SRC, f);
    if (!existsSync(src)) throw new Error(`missing source: ${src}`);
    const dst = path.join(OUT, `${slug}-${i + 1}.webp`);
    const bytes = execFileSync("python", ["-c", py, src, dst]).toString().trim();
    console.log(`${slug}-${i + 1}.webp  ${bytes} bytes`);
  });
}
