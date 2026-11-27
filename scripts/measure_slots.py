"""Measure the actual slot-frame positions in the base board art.

The slot frames are light (grayish/whitish) rounded rectangles painted on the
colored bands. For each authored slot region we search a window around it for
the light rectangle and report the centroid delta vs the authored rect.
"""

import json
import os

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BOARD = os.path.join(ROOT, "image_web", "board.jpg")

TOP_AFAV_COUNT = 10
AFAV_Y_OFFSET = 90
AFAV_MIDDLE_ROW_EXTRA_OFFSET = 50
RAW_TOP_SLOTS = [
    [492, 160, 1132, 561],
    [2147, 160, 2787, 561],
    [99, 957, 739, 1358],
    [906, 957, 1546, 1358],
    [1731, 957, 2371, 1358],
    [2539, 957, 3179, 1358],
    [99, 1629, 739, 2030],
    [906, 1629, 1546, 2030],
    [1731, 1629, 2371, 2030],
    [2539, 1629, 3179, 2030],
]

# Bottom grid: left=17 top=2450 cols=4 rows=3 cellW=748 cellH=500 gapX=64
def bottom_slots():
    slots = []
    for row in range(3):
        for col in range(4):
            x1 = 17 + col * (748 + 64)
            y1 = 2450 + row * 500
            slots.append([x1 + 300, y1 + 148, x1 + 300 + 320, y1 + 148 + 280])
    return slots


def authored_slots():
    out = []
    for i, (x1, y1, x2, y2) in enumerate(RAW_TOP_SLOTS):
        off = AFAV_Y_OFFSET + (AFAV_MIDDLE_ROW_EXTRA_OFFSET if 2 <= i <= 5 else 0)
        out.append((x1, y1 + off, x2, y2 + off))
    out += bottom_slots()
    return out


def main():
    manifest = json.load(open(os.path.join(ROOT, "asset_manifest.json")))
    nat = manifest["base_board_natural"]
    with Image.open(BOARD) as im:
        arr = np.asarray(im.convert("RGB")).astype(np.int16)
    scale = arr.shape[1] / nat["width"]
    print("board", arr.shape, "scale", round(scale, 3))

    # lightness/mask: slot frames are pale -> high min channel & low saturation
    mn = arr.min(axis=2)
    mx = arr.max(axis=2)
    light = (mn > 150) & ((mx - mn) < 35)

    for idx, (x1, y1, x2, y2) in enumerate(authored_slots()):
        # window: authored rect expanded by 25%
        w = int((x2 - x1) * 0.25)
        h = int((y2 - y1) * 0.25)
        wx1, wy1 = max(0, int(x1 * scale) - w), max(0, int(y1 * scale) - h)
        wx2, wy2 = min(arr.shape[1], int(x2 * scale) + w), min(arr.shape[0], int(y2 * scale) + h)
        win = light[wy1:wy2, wx1:wx2]
        if win.sum() < 500:
            print(f"slot {idx:2d}: no light pixels in window")
            continue
        ys, xs = np.nonzero(win)
        cx, cy = xs.mean() + wx1, ys.mean() + wy1
        ax = ((x1 + x2) / 2) * scale
        ay = ((y1 + y2) / 2) * scale
        dx, dy = cx - ax, cy - ay
        print(f"slot {idx:2d}: centroid delta dx={dx:+6.1f} dy={dy:+6.1f} px "
              f"(orig-scale dx={dx/scale:+6.1f} dy={dy/scale:+6.1f}) coverage={win.sum()/((x2-x1)*(y2-y1)*scale*scale):.2f}")


if __name__ == "__main__":
    main()
