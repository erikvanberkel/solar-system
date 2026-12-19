"""Build Earth terrain normals from NOAA ETOPO1 ice-surface elevations.

Usage: python scripts/build-earth-normals.py
Requires NumPy and Pillow. The downloaded grid is cached under .cache/.
"""
from pathlib import Path
from urllib.request import urlretrieve
from zipfile import ZipFile
import math
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / '.cache'
CACHE.mkdir(exist_ok=True)
archive = CACHE / 'etopo-complete.zip'
url = 'https://mirror.pyrocko.org/www.ngdc.noaa.gov/mgg/global/relief/ETOPO1/data/ice_surface/grid_registered/binary/etopo1_ice_g_i2.zip'
if not archive.exists():
    temporary = archive.with_suffix('.part')
    urlretrieve(url, temporary)
    temporary.replace(archive)
grid_path = CACHE / 'etopo1_ice_g_i2.bin'
if not grid_path.exists():
    with ZipFile(archive) as z, z.open(grid_path.name) as src, grid_path.open('wb') as out:
        import shutil
        shutil.copyfileobj(src, out)

# Grid-registered, little-endian metres, north to south, -180 to +180.
grid = np.memmap(grid_path, dtype='<i2', mode='r', shape=(10801, 21601))
EXAGGERATION = 12.0
RADIUS_M = 6371000.0

for width, folder in [(2048, '2k'), (8192, '8k')]:
    height = width // 2
    x = (np.arange(width) + 0.5) * 21600 / width
    x0 = x.astype(int)
    fx = x - x0
    def row(y):
        sy = min(10800, max(0, (y + 0.5) * 10800 / height))
        y0 = int(sy)
        fy = sy - y0
        y1 = min(10800, y0 + 1)
        a = np.maximum(0, grid[y0, x0].astype(float)) * (1-fx) + np.maximum(0, grid[y0, x0+1].astype(float)) * fx
        b = np.maximum(0, grid[y1, x0].astype(float)) * (1-fx) + np.maximum(0, grid[y1, x0+1].astype(float)) * fx
        return a * (1-fy) + b * fy
    pixels = np.empty((height, width, 3), dtype=np.uint8)
    north, current = row(0), row(0)
    for y in range(height):
        south = row(min(height - 1, y + 1))
        lat = (0.5 - (y + 0.5) / height) * math.pi
        east_m = 2 * math.pi * RADIUS_M * max(0.01, math.cos(lat)) / width
        north_m = math.pi * RADIUS_M / height
        east = (np.roll(current, -1) - np.roll(current, 1)) / (2 * east_m)
        up = (north - south) / ((1 if y in (0, height-1) else 2) * north_m)
        nx, ny = -EXAGGERATION * east, -EXAGGERATION * up
        norm = np.sqrt(nx*nx + ny*ny + 1)
        pixels[y, :, 0] = np.clip(np.rint(127.5 + 127.5 * nx / norm), 0, 255)
        pixels[y, :, 1] = np.clip(np.rint(127.5 + 127.5 * ny / norm), 0, 255)
        pixels[y, :, 2] = np.clip(np.rint(127.5 + 127.5 / norm), 0, 255)
        north, current = current, south
    target = ROOT / 'textures' / folder / f'{folder}_earth_terrain_normal.jpg'
    Image.fromarray(pixels).save(target, quality=97, subsampling=0)
    print(target)
