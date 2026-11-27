"""Build web-optimized assets for the Age of Innovation randomizer.

Reads the original screenshots under image/ and emits:
  image_web/board.jpg            base board, max 2000 px wide
  image_web/cards/<cat>/<name>.jpg   medium-size card art (max 480 px wide), used for board compositing + lightbox
  image_web/thumbs/<cat>/<name>.jpg  small thumbnails (max 220 px wide), used in the setup grid
  asset_manifest.json            slash-path manifest referencing the web assets

Run from the repo root:  python scripts/build_web_assets.py
Requires: Pillow.
"""

import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_IMAGE = os.path.join(ROOT, "image")
OUT_IMAGE = os.path.join(ROOT, "image_web")

CATEGORIES = ["afav", "fav", "bookAction", "fraction", "SH", "spawn", "bon"]

BASE_BOARD_SRC = os.path.join(SRC_IMAGE, "randomizer_fav_afav", "downloaded_image.jpg")
BOARD_MAX_W = 2000
CARD_MAX_W = 480
THUMB_MAX_W = 260
QUALITY = 82


def convert_one(args):
    src, dst, max_w, force = args
    # skip only if the destination is newer than the source (edited sources rebuild)
    if not force and os.path.exists(dst) and os.path.getmtime(dst) >= os.path.getmtime(src):
        return dst, "cached"
    with Image.open(src) as im:
        if im.mode not in ("RGB", "L"):
            im = im.convert("RGB")
        if im.width > max_w:
            h = round(im.height * max_w / im.width)
            im = im.resize((max_w, h), Image.Resampling.LANCZOS)
        im.save(dst, "JPEG", quality=QUALITY, optimize=True)
    return dst, "built"


def card_files(category):
    d = os.path.join(SRC_IMAGE, category)
    return sorted(
        f for f in os.listdir(d)
        if f.lower().endswith((".png", ".jpg", ".jpeg"))
    )


def main():
    force = "--force" in sys.argv[1:]
    jobs = []
    board_dst = os.path.join(OUT_IMAGE, "board.jpg")
    jobs.append((BASE_BOARD_SRC, board_dst, BOARD_MAX_W, force))

    manifest = {
        "base_board": "image_web/board.jpg",
        "base_board_natural": None,  # filled below; slot coords are authored against it
        "categories": {},
    }

    for cat in CATEGORIES:
        entries = []
        for fname in card_files(cat):
            stem = os.path.splitext(fname)[0]
            card_dst = os.path.join(OUT_IMAGE, "cards", cat, stem + ".jpg")
            thumb_dst = os.path.join(OUT_IMAGE, "thumbs", cat, stem + ".jpg")
            jobs.append((os.path.join(SRC_IMAGE, cat, fname), card_dst, CARD_MAX_W, force))
            jobs.append((os.path.join(SRC_IMAGE, cat, fname), thumb_dst, THUMB_MAX_W, force))
            entries.append({
                "id": f"{cat}/{stem}",
                "card": f"image_web/cards/{cat}/{stem}.jpg",
                "thumb": f"image_web/thumbs/{cat}/{stem}.jpg",
            })
        manifest["categories"][cat] = entries

    with Image.open(BASE_BOARD_SRC) as im:
        manifest["base_board_natural"] = {"width": im.width, "height": im.height}

    for d in (os.path.join(OUT_IMAGE, "cards"), os.path.join(OUT_IMAGE, "thumbs")):
        os.makedirs(d, exist_ok=True)
    for cat in CATEGORIES:
        os.makedirs(os.path.join(OUT_IMAGE, "cards", cat), exist_ok=True)
        os.makedirs(os.path.join(OUT_IMAGE, "thumbs", cat), exist_ok=True)

    built = cached = 0
    with ProcessPoolExecutor() as pool:
        for _dst, status in pool.map(convert_one, jobs):
            if status == "built":
                built += 1
            else:
                cached += 1

    with open(os.path.join(ROOT, "asset_manifest.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2)

    total = 0
    for dirpath, _dirs, files in os.walk(OUT_IMAGE):
        for f in files:
            total += os.path.getsize(os.path.join(dirpath, f))
    print(f"jobs: {built} built, {cached} cached; image_web total {total/1e6:.1f} MB")


if __name__ == "__main__":
    sys.exit(main())
