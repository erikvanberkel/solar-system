import { createPlanetMoonView } from './planetMoon.js';
import { createPlumes } from './plumes.js';
import { plumeGrains, plumeActivity, GM_KM3_S2 } from '../astro/enceladus.js';

// Brighter than life, so the dark side can be made out.
const SATURNSHINE = { color: '#ffe6b8', strength: 0.09 };

// Thin streams of ice that spread and fade as they climb.
const PLUMES = {
  gm: GM_KM3_S2, radiusKm: 250, color: '#bddbff', brightness: 0.09,
  widthKm: 1.3, spread: 0.05, thinning: 0.8, fadeHeightKm: 260,
  flightRate: 150,
};

/** Enceladus: bright ice, with the jets at its south pole. */
export function createEnceladusView(body, store) {
  return createPlanetMoonView(body, store, {
    shine: SATURNSHINE,
    activity: createPlumes(plumeGrains(), PLUMES),
    strength: plumeActivity,
  });
}
