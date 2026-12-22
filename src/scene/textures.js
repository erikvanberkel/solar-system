import * as THREE from 'three';
import { createQueue } from './queue.js';
import { FULL_SIZE } from './textureSwitcher.js';

// Data maps are sampled as raw values; everything else is colour (sRGB).
const LINEAR = /normal|specular|clouds/;
// The maps every body starts with.
const START_MAP = /^2k\//;

/**
 * Loads, caches and releases textures by path relative to textures/. Images are
 * decoded off the main thread (ImageBitmap), so even 8K maps don't freeze the view.
 * `maxSize` is the largest map to load: the graphics chip's limit, or the lower
 * `maxTextureSize` given for a device short of memory. There the start maps are
 * shrunk to `startTextureSize` across, unless FULL_SIZE is added to their path,
 * and `loadsAtOnce` limits how many pictures are unpacked at a time.
 */
export function createTextureStore(renderer, { maxTextureSize = Infinity, startTextureSize = Infinity, loadsAtOnce = Infinity, ultra = false } = {}) {
  const shrinks = Number.isFinite(startTextureSize);
  const options = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  const loaderFor = (width) => new THREE.ImageBitmapLoader().setOptions(
    Number.isFinite(width) ? { ...options, resizeWidth: width, resizeQuality: 'high' } : options,
  );
  const queue = createQueue(loadsAtOnce);
  const cache = new Map();
  const pending = new Map();
  const anisotropy = renderer.capabilities.getMaxAnisotropy();

  /** Loads a map, shrunk to `width` across if that is given. */
  function loadOne(path, { width = START_MAP.test(path) && !path.endsWith(FULL_SIZE) ? startTextureSize : Infinity } = {}) {
    if (cache.has(path)) return Promise.resolve(cache.get(path));
    if (pending.has(path)) return pending.get(path);
    const p = queue(() => loaderFor(width).loadAsync(`textures/${path.replace(FULL_SIZE, '')}`)).then((bitmap) => {
      const tex = new THREE.Texture(bitmap);
      tex.flipY = false; // already flipped while decoding
      tex.needsUpdate = true;
      // Once on the graphics chip the unpacked picture is not needed, and it is as large again.
      tex.onUpdate = () => bitmap.close();
      tex.colorSpace = LINEAR.test(path) ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      tex.anisotropy = anisotropy;
      // The clouds drift round the globe, so their shadows are looked up across the map's edge.
      if (/clouds/.test(path)) tex.wrapS = THREE.RepeatWrapping;
      cache.set(path, tex);
      pending.delete(path);
      return tex;
    }, (err) => {
      pending.delete(path);
      throw err;
    });
    pending.set(path, p);
    return p;
  }

  async function loadAll(paths, onProgress) {
    let done = 0;
    await Promise.all(
      paths.map((p) =>
        loadOne(p).then((t) => {
          onProgress?.(++done, paths.length);
          return t;
        }),
      ),
    );
  }

  function get(path) {
    const tex = cache.get(path);
    if (!tex) throw new Error(`texture not loaded: ${path}`);
    return tex;
  }

  function release(path) {
    const tex = cache.get(path);
    if (!tex) return;
    tex.dispose();
    tex.source.data?.close?.();
    cache.delete(path);
  }

  /** Uploads a texture to the GPU on its own animation frame (spreads the cost). */
  async function upload(tex) {
    await new Promise((r) => requestAnimationFrame(r));
    renderer.initTexture(tex);
  }

  const maxSize = Math.min(maxTextureSize, renderer.capabilities.maxTextureSize);
  /** Whether there is memory for the largest maps, and for what else is drawn finer where there is. */
  const roomy = maxSize >= 8192;
  return { loadAll, loadOne, get, release, upload, maxSize, roomy, shrinks, ultra };
}

