"""Gives NASA's shuttle model the markings Discovery had in 1990.

The model wears those of after 1998: NASA's round emblem on the left wing, the
flag on the right. Until then the left wing had USA over the flag, the right one
NASA's plain letters over the orbiter's name, and the sides no emblem.
Run it once after scripts/convert-shuttle-models.mjs (Pillow needed):

    python scripts/paint-discovery.py models
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

FOLDER = Path(sys.argv[1])
UP = 2  # the wings' picture is made this much larger, for the letters
FINE = 4  # and the letters are drawn this much larger still, then brought down
BLACK, GREY = (28, 28, 30), (112, 113, 116)


def patch(image, box, source):
    """Covers `box` with a piece of clean wing from `source` (left, top)."""
    width, height = box[2] - box[0], box[3] - box[1]
    image.paste(image.crop((source[0], source[1], source[0] + width, source[1] + height)), box[:2])


def letters(text, colour, height):
    font = ImageFont.truetype('arialbd.ttf', int(height * FINE * 1.38))
    left, top, right, bottom = font.getbbox(text)
    image = Image.new('RGBA', (right - left + 8, bottom - top + 8), colour + (0,))
    ImageDraw.Draw(image).text((4 - left, 4 - top), text, font=font, fill=colour + (255,))
    return image


def worm(colour, height):
    """NASA's letters of 1975 to 1992: one round-cornered line each, the A without its bar."""
    h, w = height * FINE, int(height * FINE * 1.02)
    pen, gap = int(h * 0.2), int(h * 0.2)
    image = Image.new('RGBA', (4 * w + 3 * gap + 8, h + 8), colour + (0,))
    draw = ImageDraw.Draw(image)
    e = pen / 2
    # Each letter's line, as shares of its width and height; the corners are rounded by the pen.
    shapes = [
        [(0, 1), (0, 0.16), (0.08, 0.02), (0.2, 0), (0.32, 0.08), (0.68, 0.92), (0.8, 1), (0.92, 0.98), (1, 0.84), (1, 0)],
        [(0, 1), (0.34, 0.12), (0.42, 0.02), (0.5, 0), (0.58, 0.02), (0.66, 0.12), (1, 1)],
        [(0.98, 0), (0.24, 0), (0.08, 0.06), (0, 0.24), (0.08, 0.42), (0.24, 0.5), (0.76, 0.5), (0.92, 0.58), (1, 0.76), (0.92, 0.94), (0.76, 1), (0.02, 1)],
        [(0, 1), (0.34, 0.12), (0.42, 0.02), (0.5, 0), (0.58, 0.02), (0.66, 0.12), (1, 1)],
    ]
    for k, shape in enumerate(shapes):
        x0 = 4 + k * (w + gap)
        at = [(x0 + e + x * (w - pen), 4 + e + y * (h - pen)) for x, y in shape]
        draw.line(at, fill=colour + (255,), width=pen, joint='curve')
    return image


def put(wing, mark, centre):
    """Lays a mark on the wing, its top toward the nose, which is to the right in the picture."""
    small = mark.resize((round(mark.width / FINE), round(mark.height / FINE)), Image.LANCZOS).rotate(-90, expand=True)
    wing.paste(small, (round(centre[0] - small.width / 2), round(centre[1] - small.height / 2)), small)


def main():
    wing = Image.open(FOLDER / 'discovery-wingtop.webp').convert('RGB')
    if wing.width > 640:
        sys.exit('painted already: run scripts/convert-shuttle-models.mjs first')
    wing = wing.resize((wing.width * UP, wing.height * UP), Image.LANCZOS)
    flag = wing.crop((67 * UP, 418 * UP, 103 * UP, 482 * UP))
    patch(wing, (38 * UP, 134 * UP, 98 * UP, 204 * UP), (100 * UP, 128 * UP))
    patch(wing, (64 * UP, 414 * UP, 106 * UP, 485 * UP), (112 * UP, 410 * UP))
    # The left wing is the upper one here.
    wing.paste(flag, (44 * UP, 138 * UP))
    put(wing, letters('USA', BLACK, 24 * UP), (104 * UP, 170 * UP))
    put(wing, worm(GREY, 20 * UP), (108 * UP, 452 * UP))
    put(wing, letters('Discovery', BLACK, 14 * UP), (72 * UP, 452 * UP))
    wing.save(FOLDER / 'discovery-wingtop.webp', quality=88, method=6)

    for side in ('stb', 'prt'):
        path = FOLDER / f'discovery-side-{side}.webp'
        image = Image.open(path).convert('RGB')
        patch(image, (88, 40, 109, 60), (150 if side == 'stb' else 170, 22))
        image.save(path, quality=92, method=6)


if __name__ == '__main__':
    main()
