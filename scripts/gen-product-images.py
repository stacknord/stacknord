# scripts/gen-product-images.py
# Imagen 4 placeholders for products with no StackNord photo.
# Style matches the July ctx-* pass so the catalog looks like one shoot.
# NO brand names in prompts - the safety filter blocks trademarks and the
# error surfaces as a raw KeyError 'bytesBase64Encoded'.
import base64, os, subprocess, sys
import requests

PROJECT = os.environ["GOOGLE_CLOUD_PROJECT"]
LOCATION = os.environ.get("GOOGLE_CLOUD_LOCATION", "us-central1")
MODEL = "imagen-4.0-generate-001"
OUT = os.path.join("public", "assets", "img", "products")
RAW = os.path.join("assets", "genimg")

STYLE = ("Studio product photograph on a clean white background, industrial "
         "material-handling equipment, yellow and blue machine livery, sharp "
         "focus, even soft lighting, full machine in frame, no text, no logos, "
         "no people.")

# v2: tighter style guard (drop hallucinated nameplate/badge stickers) + more
# specific geometry, used for slugs that failed the visual QA pass in
# task-9-report.md (wrong machine type / mangled attachment / fake logo).
STYLE2 = ("Studio product photograph on a plain seamless white background, "
          "industrial material-handling equipment, yellow and blue machine "
          "livery, sharp focus, even soft lighting, full machine in frame, "
          "no text, no logos, no stickers, no decals, no nameplates, no "
          "badges, no people.")

PROMPTS = {
    "self-loading-stacker": "A compact self-loading pallet stacker with a mast and forks. " + STYLE,
    "hydraulic-drum-lifter": "A hydraulic drum lifter for handling a cylindrical steel drum: a vertical lifting mast with two curved metal arms that clamp the drum from opposite sides like a pincer, on a wheeled base. " + STYLE2,
    "scissor-lifter": "A heavy-duty scissor lift platform, scissor mechanism extended, bare unpainted steel guardrail tubing around the platform edge with no colored panels or inserts, wheeled base, completely unbranded with no manufacturer markings, no serial plates, no decals of any kind. " + STYLE2,
    "full-electric-hand-pallet-truck": "A low-profile electric hand pallet truck: two long flat forks close to the floor for sliding under a pallet, small wheels, no vertical mast, a compact battery housing above the forks, and a powered tiller steering handle with a control panel. " + STYLE2,
    "semi-electric-hand-pallet-truck": "A low-profile semi-electric hand pallet truck: two long flat forks close to the floor for sliding under a pallet, small wheels, no vertical mast, a compact battery box above the forks, and a hand-pumped tiller handle for steering. Completely unbranded with no manufacturer markings, no serial plates, no decals of any kind. " + STYLE2,
}

def token() -> str:
    # On Windows, subprocess doesn't do PATHEXT resolution for a bare
    # "gcloud" (it only matches the extensionless bash-script shim, which
    # Windows can't execute) - call the .cmd shim explicitly there.
    gcloud = "gcloud.cmd" if os.name == "nt" else "gcloud"
    return subprocess.check_output(
        [gcloud, "auth", "application-default", "print-access-token"], text=True
    ).strip()

def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(RAW, exist_ok=True)
    url = (f"https://{LOCATION}-aiplatform.googleapis.com/v1/projects/{PROJECT}"
           f"/locations/{LOCATION}/publishers/google/models/{MODEL}:predict")
    hdrs = {"Authorization": f"Bearer {token()}", "Content-Type": "application/json"}
    slugs = sys.argv[1:] or list(PROMPTS.keys())
    for slug in slugs:
        prompt = PROMPTS[slug]
        body = {"instances": [{"prompt": prompt}],
                "parameters": {"sampleCount": 1, "aspectRatio": "1:1"}}
        r = requests.post(url, headers=hdrs, json=body, timeout=300)
        r.raise_for_status()
        preds = r.json().get("predictions") or []
        if not preds or "bytesBase64Encoded" not in preds[0]:
            # Almost always a safety-filter block, not a transport error.
            print(f"NO IMAGE for {slug}: {r.json()}", file=sys.stderr)
            sys.exit(1)
        raw = os.path.join(RAW, f"{slug}.png")
        with open(raw, "wb") as f:
            f.write(base64.b64decode(preds[0]["bytesBase64Encoded"]))
        print("generated", raw)

if __name__ == "__main__":
    main()
