// What is drawn over the worlds and is no part of them: orbit lines, flight
// paths, routes and their marks. They sit on a camera layer of their own, so the
// cinematic view (Z) can leave them all out at once, and each still decides for
// itself whether it shows (its `visible`), which is as it was when they return.

// Layer 0 is everything else; 1 is what is drawn into a model's shadow picture (modelShadow.js).
const OVERLAY_LAYER = 2;

/** Marks an object, and everything inside it, as an overlay. Returns the object. */
export function asOverlay(object) {
  object.traverse((o) => o.layers.set(OVERLAY_LAYER));
  return object;
}

/** Has the camera draw the overlays, or leave them out. A new camera leaves them out. */
export function showOverlays(camera, on) {
  if (on) camera.layers.enable(OVERLAY_LAYER);
  else camera.layers.disable(OVERLAY_LAYER);
}

/** Whether the camera draws them now: if not, a line need not be worked out. */
export const overlaysShown = (camera) => camera.layers.isEnabled(OVERLAY_LAYER);
