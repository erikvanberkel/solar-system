import * as THREE from 'three';

// Data maps are sampled as raw values; everything else is colour (sRGB).
const LINEAR = /normal|specular|clouds/;

/**
 * Loads, caches and releases textures by path relative to textures/. Images are
 * decoded off the main thread (ImageBitmap), so even 8K maps don't freeze the view.
 * `maxSize` is the largest map to load: the graphics chip's limit, or the lower
 * `maxTextureSize` given for a device short of memory.
 */
export function createTextureStore(renderer, { maxTextureSize = Infinity } = {}) {
  const loader = new THREE.ImageBitmapLoader();
  loader.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const cache = new Map();
  const pending = new Map();
  const anisotropy = renderer.capabilities.getMaxAnisotropy();

  function loadOne(path) {
    if (cache.has(path)) return Promise.resolve(cache.get(path));
    if (pending.has(path)) return pending.get(path);
    const p = loader.loadAsync(`textures/${path}`).then((bitmap) => {
      const tex = new THREE.Texture(bitmap);
      tex.flipY = false; // already flipped while decoding
      tex.needsUpdate = true;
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
  return { loadAll, loadOne, get, release, upload, maxSize };
}

/**
 * Switches a body's texture slots between the 2K set and the high-resolution
 * set. Each slot is { set: { lo, hi? }, apply(texture) }. High-resolution maps
 * are swapped in only once all of them have loaded, and released when the
 * body goes back to 'lo'. Maps larger than the store's maxSize are skipped.
 */
export function createTextureSwitcher(store, slots) {
  let wanted = 'lo';
  const fits = (path) => store.maxSize >= (path.includes('/4k_') ? 4096 : 8192);
  return async function setTextureSet(set) {
    wanted = set;
    const hiSlots = slots.filter((s) => s.set.hi && fits(s.set.hi));
    if (hiSlots.length === 0) return;
    if (set === 'hi') {
      const textures = await Promise.all(hiSlots.map((s) => store.loadOne(s.set.hi)));
      // Upload one map per frame before swapping, then swap all at once.
      for (const tex of new Set(textures)) {
        if (wanted !== 'hi') break;
        await store.upload(tex);
      }
      if (wanted !== 'hi') {
        for (const s of hiSlots) store.release(s.set.hi);
        return;
      }
      hiSlots.forEach((s, i) => s.apply(textures[i]));
    } else {
      for (const s of hiSlots) s.apply(store.get(s.set.lo));
      for (const s of hiSlots) store.release(s.set.hi);
    }
  };
}
