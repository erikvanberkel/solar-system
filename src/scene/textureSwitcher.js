/** Added to a start map's path: that map at its full size, where the start maps are shrunk. */
export const FULL_SIZE = '#full';

/** Select the largest available map supported by the device. */
function bestPath(set, store) {
  const larger = [store.ultra && set.ultra, set.hi, set.medium].find((path) => {
    if (!path) return false;
    const width = path.includes('/16k_') ? 16384 : path.includes('/4k_') ? 4096 : 8192;
    return store.maxSize >= width;
  });
  return larger ?? (store.shrinks ? set.lo + FULL_SIZE : undefined);
}

/** Switch slots together, keeping only one load or release operation in flight. */
export function createTextureSwitcher(store, slots) {
  const selected = slots.map((slot) => ({ ...slot, path: bestPath(slot.set, store) })).filter((slot) => slot.path);
  const paths = [...new Set(selected.map((slot) => slot.path))];
  let wanted = 'lo';
  let active = 'lo';
  let running = null;

  function start() {
    running = reconcile().then(() => {
      running = null;
      // A request may arrive between reconcile finishing and this callback.
      if (active !== wanted) return start();
    }, (error) => {
      running = null;
      throw error;
    });
    return running;
  }

  async function reconcile() {
    while (active !== wanted) {
      if (wanted === 'lo') {
        for (const slot of selected) slot.apply(store.get(slot.set.lo));
        for (const path of paths) store.release(path);
        active = 'lo';
        continue;
      }
      // Wait for every load to settle before releasing partial results on failure.
      const results = await Promise.allSettled(paths.map((path) => store.loadOne(path)));
      try {
        const failure = results.find((result) => result.status === 'rejected');
        if (failure) throw failure.reason;
        const textures = new Map(paths.map((path, i) => [path, results[i].value]));
        for (const texture of textures.values()) {
          if (wanted !== 'hi') break;
          await store.upload(texture);
        }
        if (wanted !== 'hi') {
          for (const path of paths) store.release(path);
          continue;
        }
        for (const slot of selected) slot.apply(textures.get(slot.path));
        active = 'hi';
      } catch (error) {
        for (const path of paths) store.release(path);
        wanted = 'lo';
        throw error;
      }
    }
  }

  return function setTextureSet(set) {
    wanted = set;
    if (!selected.length) return Promise.resolve();
    return running ?? start();
  };
}
