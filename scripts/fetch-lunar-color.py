"""Build lunar color maps from NASA's CGI Moon Kit. Requires Pillow.

Run with python scripts/fetch-lunar-color.py. Downloads are cached in .cache.
"""
from pathlib import Path
from urllib.request import urlretrieve
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / '.cache' / 'lunar-color'
SOURCE = 'https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004700/a004720/lroc_color_16bit_srgb_16k.tif'
CACHE.mkdir(parents=True, exist_ok=True)
source = CACHE / 'lroc_color_16bit_srgb_16k.tif'
if not source.exists():
    temporary = source.with_suffix('.part')
    urlretrieve(SOURCE, temporary)
    temporary.replace(source)

# The source is too large for Pillow's default decompression-bomb threshold.
Image.MAX_IMAGE_PIXELS = 16384 * 8192
with Image.open(source) as image:
    if image.size != (16384, 8192):
        raise ValueError(f'Unexpected source dimensions: {image.size}')
    # Pillow converts the source to 8-bit RGB for browser JPEG textures.
    rgb = image.convert('RGB')
    for width, folder in [(8192, '8k'), (16384, '16k')]:
        target = ROOT / 'textures' / folder / f'{folder}_moon_lroc.jpg'
        target.parent.mkdir(parents=True, exist_ok=True)
        resized = rgb if width == rgb.width else rgb.resize((width, width // 2), Image.Resampling.LANCZOS)
        resized.save(target, quality=94, subsampling=0, optimize=True)
        print(target)
