// Jupiter's moon Io: its volcanoes, their plumes and their hot lava. Pure logic.
import { bodyDirection, seededRandom, tilted, grainArrays } from './plume.js';

const DEG = Math.PI / 180;
export const GM_KM3_S2 = 5959.9;
const RADIUS_KM = 1821.6;
// Semi-axes along the body frame's x (toward Jupiter), y (pole) and z, km.
const AXES_KM = [1829.4, 1815.7, 1819.4];

/**
 * Volcanic centres, at the places the IAU gazetteer gives them: latitude and
 * WEST longitude, degrees. `glowKm` is the size of the patch of hot lava drawn.
 * `plume`, where there is one, is { heightKm, strength 0…1 }: a typical height
 * from spacecraft pictures (rounded, and for the smaller ones rough). Eruptions
 * on Io come and go; the app shows this set at every date.
 */
export const VOLCANOES = [
  { name: 'Loki Patera', lat: 13.01, lonW: 308.79, glowKm: 110, plume: { heightKm: 150, strength: 0.3 } },
  { name: 'Pele', lat: -18.71, lonW: 255.28, glowKm: 45, plume: { heightKm: 300, strength: 0.55 } },
  { name: 'Prometheus', lat: -1.52, lonW: 153.94, glowKm: 50, plume: { heightKm: 80, strength: 1 } },
  { name: 'Tvashtar Paterae', lat: 62.76, lonW: 123.53, glowKm: 70, plume: { heightKm: 330, strength: 0.65 } },
  { name: 'Amirani', lat: 25.02, lonW: 115.18, glowKm: 60, plume: { heightKm: 90, strength: 0.7 } },
  { name: 'Masubi', lat: -50.29, lonW: 57.3, glowKm: 40, plume: { heightKm: 100, strength: 0.55 } },
  { name: 'Marduk Fluctus', lat: -26.8, lonW: 211.33, glowKm: 40, plume: { heightKm: 70, strength: 0.5 } },
  { name: 'Zamama', lat: 18.7, lonW: 172.29, glowKm: 40, plume: { heightKm: 80, strength: 0.5 } },
  { name: 'Culann Patera', lat: -19.88, lonW: 160.11, glowKm: 40, plume: { heightKm: 60, strength: 0.4 } },
  { name: 'Volund', lat: 29.33, lonW: 171.75, glowKm: 35, plume: { heightKm: 60, strength: 0.4 } },
  { name: 'Pillan Patera', lat: -12.3, lonW: 243.29, glowKm: 50 },
  { name: 'Surt', lat: 45.37, lonW: 337.21, glowKm: 55 },
  { name: 'Thor', lat: 39.2, lonW: 133.12, glowKm: 40 },
  { name: 'Ra Patera', lat: -8.59, lonW: 324.82, glowKm: 35 },
  { name: 'Kanehekili Fluctus', lat: -17.18, lonW: 33.37, glowKm: 45 },
  { name: 'Janus Patera', lat: -4.56, lonW: 39.02, glowKm: 35 },
  { name: 'Maui Patera', lat: 16.61, lonW: 124.23, glowKm: 30 },
  { name: 'Zal Patera', lat: 40.14, lonW: 74.46, glowKm: 40 },
  { name: 'Isum Patera', lat: 29.86, lonW: 208.53, glowKm: 40 },
];

/** A volcano's direction from Io's centre, in the body frame. */
export const volcanoDirection = (v) => bodyDirection(v.lat, 360 - v.lonW);

/** Speed (km/s) that carries a grain thrown straight up to heightKm. */
export function launchSpeed(heightKm) {
  return Math.sqrt(2 * GM_KM3_S2 * (1 / RADIUS_KM - 1 / (RADIUS_KM + heightKm)));
}

const WIDEST = 50 * DEG; // from straight up

/**
 * The grains of every plume (see grainArrays). Each volcano throws them all at
 * nearly one speed in a wide cone, so their arcs outline an umbrella, as Io's
 * plumes do; a few straight up make the central column.
 */
export function plumeGrains({ perPlume = 2600, seed = 5 } = {}) {
  const random = seededRandom(seed);
  const erupting = VOLCANOES.filter((v) => v.plume);
  const grains = grainArrays(erupting.length * perPlume, GM_KM3_S2, random);
  for (const volcano of erupting) {
    const up = volcanoDirection(volcano);
    const from = up.map((x, k) => x * AXES_KM[k]);
    const speed = launchSpeed(volcano.plume.heightKm);
    for (let i = 0; i < perPlume; i++) {
      const column = random() < 0.15;
      const angle = (column ? 0.15 : 1) * WIDEST * Math.sqrt(random());
      const v = speed * (column ? 0.5 + 0.5 * random() : 0.95 + 0.07 * random());
      grains.add(from, tilted(up, angle, 2 * Math.PI * random()).map((x) => x * v), volcano.plume.strength);
    }
  }
  return grains.done();
}
