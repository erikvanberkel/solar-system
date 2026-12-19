"""Build 4K and 8K Mars normals from NASA MOLA MEGDR 32 px/degree.

Run with NumPy and Pillow installed. Source is cached in .cache/relief/.
"""
from pathlib import Path
from urllib.request import urlretrieve
import math
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
cache = ROOT / '.cache' / 'relief'
cache.mkdir(parents=True, exist_ok=True)
source = cache / 'mars_megt32.img'
url = 'https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg032/megt90n000fb.img'
if not source.exists():
    temporary = source.with_suffix('.part')
    urlretrieve(url, temporary)
    temporary.replace(source)

# MOLA topography is big-endian signed metres, north to south, east from 0°.
grid = np.memmap(source, dtype='>i2', mode='r', shape=(5760, 11520))
radius = 3396000.0
for width in (4096, 8192):
    height = width // 2
    x = ((np.arange(width) + 0.5) * 11520 / width + 5760 - 0.5) % 11520
    x0 = x.astype(int)
    x1 = (x0 + 1) % 11520
    fx = x - x0
    def row(y):
        sy = min(5759, max(0, (y + 0.5) * 5760 / height - 0.5))
        y0 = int(sy)
        fy = sy - y0
        def sample(r):
            return grid[r, x0].astype(float) * (1-fx) + grid[r, x1].astype(float) * fx
        return sample(y0) * (1-fy) + sample(min(5759, y0 + 1)) * fy
    pixels = np.empty((height, width, 3), dtype=np.uint8)
    north, current = row(0), row(0)
    for y in range(height):
        south = row(min(height - 1, y + 1))
        lat = (0.5 - (y + 0.5) / height) * math.pi
        dx = 2 * math.pi * radius * max(0.01, math.cos(lat)) / width
        dy = math.pi * radius / height
        nx = -4 * (np.roll(current, -1) - np.roll(current, 1)) / (2 * dx)
        ny = -4 * (north - south) / ((1 if y in (0, height-1) else 2) * dy)
        norm = np.sqrt(nx*nx + ny*ny + 1)
        for channel, component in enumerate((nx, ny, np.ones(width))):
            pixels[y, :, channel] = np.clip(np.rint(127.5 + 127.5 * component / norm), 0, 255)
        north, current = current, south
    target = ROOT / 'textures' / '8k' / f'{width//1024}k_mars_normal_mola.jpg'
    Image.fromarray(pixels).save(target, quality=97, subsampling=0)
    print(target)
