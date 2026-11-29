import { createPlanetMoonView } from './planetMoon.js';
import { createGeysers } from './geysers.js';

const NEPTUNESHINE = { color: '#7d9cff', strength: 0.05 };

/** Triton: pink and grey ice under a thin haze, with its dark geysers. */
export function createTritonView(body, store) {
  return createPlanetMoonView(body, store, { shine: NEPTUNESHINE, activity: createGeysers() });
}
