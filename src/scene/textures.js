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
