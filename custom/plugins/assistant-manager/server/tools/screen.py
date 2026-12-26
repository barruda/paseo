#!/usr/bin/env python3
"""Crops the dual-monitor screenshot into tiles plus an overview for the local vision model.

Usage: python3 screen.py <in.png> <out-prefix> <main|second|all>
Writes JPEGs (overview first, then tiles left to right, top to bottom) and prints
one written path per line.
"""

import sys

from PIL import Image

FULL_SIZE = (2560, 3040)
MAIN = (0, 0, 2560, 1440)
SECOND = (0, 1440, 2560, 3040)
MONITORS = {"main": [MAIN], "second": [SECOND], "all": [MAIN, SECOND]}
# A small overlap so text sitting on a tile edge is not cut in half.
OVERLAP = 40
OVERVIEW_WIDTH = 1280
JPEG_QUALITY = 85


def tile_boxes(box):
    """The 2x2 grid covering `box`, with adjacent tiles overlapping slightly."""
    x0, y0, x1, y1 = box
    w, h = x1 - x0, y1 - y0
    columns = [(x0, min(x1, x0 + w // 2 + OVERLAP)), (x0 + w // 2, x1)]
    rows = [(y0, min(y1, y0 + h // 2 + OVERLAP)), (y0 + h // 2, y1)]
    for top, bottom in rows:
        for left, right in columns:
            yield (left, top, right, bottom)


def union_box(boxes):
    return (
        min(box[0] for box in boxes),
        min(box[1] for box in boxes),
        max(box[2] for box in boxes),
        max(box[3] for box in boxes),
    )


def main():
    if len(sys.argv) != 4:
        print("usage: screen.py <in.png> <out-prefix> <main|second|all>", file=sys.stderr)
        return 2
    in_path, prefix, monitor = sys.argv[1], sys.argv[2], sys.argv[3]
    img = Image.open(in_path).convert("RGB")  # The capture has an alpha channel.
    if img.size != FULL_SIZE or monitor not in MONITORS:
        # Any other picture is one monitor of its own.
        boxes = [(0, 0, img.width, img.height)]
    else:
        boxes = MONITORS[monitor]

    overview = img.crop(union_box(boxes))
    width = min(OVERVIEW_WIDTH, overview.width)
    height = round(overview.height * width / overview.width)
    overview = overview.resize((width, height))
    out = f"{prefix}-overview.jpg"
    overview.save(out, "JPEG", quality=JPEG_QUALITY)
    print(out)

    index = 0
    for box in boxes:
        for tile in tile_boxes(box):
            out = f"{prefix}-tile-{index}.jpg"
            img.crop(tile).save(out, "JPEG", quality=JPEG_QUALITY)
            print(out)
            index += 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
