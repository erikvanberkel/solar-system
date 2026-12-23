"""Cuts the two pictures of the galaxy M100 for Discovery's guided tour out of the
one NASA and STScI published side by side in January 1994: as Hubble's first
camera saw it on 27 November 1993, and its second, with corrected optics, on
31 December 1993. The first is turned, moved and sized to lie exactly over the second.
Usage: python cut-m100.py <the picture.jpg> <textures/tour folder>   (needs Pillow)
Source: https://science.nasa.gov/asset/hubble/m100-galactic-nucleus/ and STScI-1994-01."""
import sys
from math import cos, radians, sin
from pathlib import Path
from PIL import Image

SIZE = 503
SCALE, TURN, DX, DY = 1.0325, -0.75, -3.75, -15.875  # found by matching the two (they then agree to 97 %)

pair = Image.open(sys.argv[1]).convert('RGB')
out = Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
before = pair.crop((19, 224, 522, 727))
after = pair.crop((544, 224, 1045, 725)).resize((SIZE, SIZE), Image.LANCZOS)
c, a, b = SIZE / 2, cos(radians(TURN)) / SCALE, sin(radians(TURN)) / SCALE
before = before.transform((SIZE, SIZE), Image.AFFINE, (a, b, c - a * (c + DX) - b * (c + DY), -b, a, c + b * (c + DX) - a * (c + DY)), Image.BICUBIC)
for name, picture in (('m100-before', before), ('m100-after', after)):
    picture.resize((1024, 1024), Image.LANCZOS).save(out / f'{name}.jpg', quality=88)
    print(f'{name}.jpg', (out / f'{name}.jpg').stat().st_size // 1024, 'KB')
