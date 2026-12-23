/**
 * Pictures of the ground that several places share (see launchSite.js): `load`
 * and `release` are the texture store's, and a picture is released once the last
 * of its users has given it back.
 */
export function createGroundUsers({ load, release }) {
  const users = new Map(); // path → how many
  const giveBack = (path) => {
    const left = users.get(path) - 1;
    if (left > 0) {
      users.set(path, left);
      return;
    }
    users.delete(path);
    release(path);
  };
  return {
    async load(path, options) {
      users.set(path, (users.get(path) ?? 0) + 1);
      try {
        return await load(path, options);
      } catch (err) {
        giveBack(path);
        throw err;
      }
    },
    release: giveBack,
  };
}
