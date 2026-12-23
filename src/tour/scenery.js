/**
 * What a tour needs only while it plays, and what takes too much memory to keep:
 * made each time it plays and freed after. `load()` → Promise of anything with
 * `objects`, what of it goes into the world (see createWorld's addObject), and `release()`.
 */
export function createScenery({ world, load }) {
  let made = null;
  let loading = null;
  let wanted = false;

  async function fetchIt() {
    try {
      const next = await load();
      if (!wanted) {
        next.release(); // closed meanwhile
        return;
      }
      made = next;
      for (const object of made.objects) world.addObject(object);
    } finally {
      loading = null;
    }
  }

  return {
    /** What `load` gave, while the tour plays. */
    get now() {
      return made;
    },
    /** For the tour's `prepare`: closed and played again meanwhile, it waits for the same load. */
    async prepare() {
      wanted = true;
      if (made) return;
      loading ??= fetchIt();
      await loading;
    },
    /** When the tour ends, or is closed before it began: also frees what is still on its way, once it arrives. */
    drop() {
      wanted = false;
      if (!made) return;
      for (const { id } of made.objects) world.removeObject(id);
      made.release();
      made = null;
    },
  };
}
