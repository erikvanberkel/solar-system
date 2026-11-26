import * as THREE from 'three';

// Data maps are sampled as raw values; everything else is colour (sRGB).
const LINEAR = /normal|specular|clouds/;

/** Loads, caches and releases textures by path relative to textures/. */
export function createTextureStore(renderer) {
  const loader = new THREE.TextureLoader();
  const cache = new Map();
  const pending = new Map();
  const anisotropy = renderer.capabilities.getMaxAnisotropy();

  function loadOne(path) {
    if (cache.has(path)) return Promise.resolve(cache.get(path));
    if (pending.has(path)) return pending.get(path);
    const p = loader.loadAsync(`textures/${path}`).then((tex) => {
      tex.colorSpace = LINEAR.test(path) ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      tex.anisotropy = anisotropy;
      cache.set(path, tex);
      pending.delete(path);
      return tex;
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
    cache.delete(path);
  }

  return { loadAll, loadOne, get, release, maxSize: renderer.capabilities.maxTextureSize };
}

/**
 * Switches a body's texture slots between the 2K set and the high-resolution
 * set. Each slot is { set: { lo, hi? }, apply(texture) }. High-resolution maps
 * are swapped in only once all of them have loaded, and released when the
 * body goes back to 'lo'. Maps larger than the GPU supports are skipped.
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
