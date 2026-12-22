// How much the machine can be asked to draw. Pure logic.

// Tablets and phones: Safari and Chrome there close or blank a page that takes
// too much memory. An 8192-pixel map alone takes 128 MB unpacked, and as much
// again or more on the graphics side, so they stop at 4096. The maps of every body,
// loaded at the start, are shrunk to 1024 there (`startTextureSize`), and only the
// body in focus gets larger ones; and no more than two pictures are unpacked at
// a time (`loadsAtOnce`). The picture is also
// drawn at no more than 1.5 pixels per point, and without the smoothing of
// edges and lines (`smoothing`: samples taken per pixel), which takes four times
// the memory for the picture itself.
const LIGHT = { maxTextureSize: 4096, startTextureSize: 1024, loadsAtOnce: 2, maxPixelRatio: 1.5, smoothing: 0 };
const FULL = { maxTextureSize: Infinity, startTextureSize: Infinity, loadsAtOnce: Infinity, maxPixelRatio: 2, smoothing: 4 };

/**
 * Limits for this device, from `navigator` (userAgent, maxTouchPoints) and the
 * page address' query string: `?lite` or `?full` overrides the guess.
 */
export function deviceLimits({ userAgent, maxTouchPoints = 0 }, query = '') {
  const params = new URLSearchParams(query);
  if (params.has('lite')) return LIGHT;
  if (params.has('full')) return FULL;
  // An iPad calls itself a Mac, but no Mac has a touch screen.
  const handheld = /iPad|iPhone|iPod|Android/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  return handheld ? LIGHT : FULL;
}
