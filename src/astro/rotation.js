// Body orientation from the IAU WGCCRE rotation models: pole direction and
// prime meridian, so axial tilts point the right way and Earth's lit side
// matches the real time of day.
import { equToEcl, eclToScene } from './frames.js';
import { J2000_JD } from './time.js';
import { cross } from './vec3.js';

const DEG = Math.PI / 180;

// α0 (+α̇ per century), δ0 (+δ̇ per century), W0 (+Ẇ per day), degrees.
export const IAU = {
  sun: { ra: [286.13, 0], dec: [63.87, 0], W: [84.176, 14.1844] },
  mercury: { ra: [281.0103, -0.0328], dec: [61.4155, -0.0049], W: [329.5988, 6.1385108] },
  venus: { ra: [272.76, 0], dec: [67.16, 0], W: [160.2, -1.4813688] },
  earth: { ra: [0, -0.641], dec: [90, -0.557], W: [190.147, 360.9856235] },
  mars: { ra: [317.68143, -0.1061], dec: [52.8865, -0.0609], W: [176.63, 350.89198226] },
  jupiter: { ra: [268.056595, -0.006499], dec: [64.495303, 0.002413], W: [284.95, 870.536] },
  saturn: { ra: [40.589, -0.036], dec: [83.537, -0.004], W: [38.9, 810.7939024] },
  uranus: { ra: [257.311, 0], dec: [-15.175, 0], W: [203.81, -501.1600928] },
  neptune: { ra: [299.36, 0], dec: [43.46, 0], W: [249.978, 541.1397757] },
  // IAU's W0 of 200.39 runs 0.4° ahead of JPL Horizons (1979–2027); taken off likewise.
  io: { ra: [268.05, -0.009], dec: [64.5, 0.003], W: [199.99, 203.4889538] },
  // Triton's pole circles widely and its spin runs backwards; the swings are added below.
  // IAU's W0 of 296.53 trails JPL Horizons by 2.75° (1989–2027); added here, as for Io.
  triton: { ra: [299.36, 0], dec: [41.17, 0], W: [299.28, -61.2572637] },
  // IAU's W0 of 6.32 runs 4.35° ahead of JPL Horizons (2014–2027), so it is taken off
  // here: the prime meridian then faces Saturn and the orbit built on it fits.
  enceladus: { ra: [40.66, -0.036], dec: [83.52, -0.004], W: [1.97, 262.7318996] },
  titan: { ra: [39.4827, 0], dec: [83.4279, 0], W: [186.5855, 22.5769768] },
  // Pluto and Charon turn their prime meridians to each other. IAU's W0 (302.695,
  // 122.695) trails JPL Horizons by 1.47° (2006–2026); added here, as for Io.
  pluto: { ra: [132.993, 0], dec: [-6.163, 0], W: [304.165, 56.3625225] },
  charon: { ra: [132.993, 0], dec: [-6.163, 0], W: [124.165, 56.3625225] },
};

/** Pole and prime-meridian unit vectors (ecliptic J2000) of a body at jd. */
export function bodyOrientation(id, jd) {
  const d = jd - J2000_JD;
  const T = d / 36525;
  const p = IAU[id];
  let ra = p.ra[0] + p.ra[1] * T;
  let dec = p.dec[0] + p.dec[1] * T;
  let W = p.W[0] + p.W[1] * d;
  if (id === 'neptune') {
    const N = (357.85 + 52.316 * T) * DEG;
    ra += 0.7 * Math.sin(N);
    dec -= 0.51 * Math.cos(N);
    W -= 0.48 * Math.sin(N);
  }
  if (id === 'io') {
    const J3 = (283.9 + 4850.7 * T) * DEG;
    const J4 = (355.8 + 1191.3 * T) * DEG;
    ra += 0.094 * Math.sin(J3) + 0.024 * Math.sin(J4);
    dec += 0.04 * Math.cos(J3) + 0.011 * Math.cos(J4);
    W -= 0.085 * Math.sin(J3) + 0.022 * Math.sin(J4);
  }
  if (id === 'triton') {
    const N = (177.85 + 52.316 * T) * DEG;
    // Amplitudes (degrees) of the terms in N, 2N, 3N … as the IAU lists them.
    const series = (amplitudes, f) => amplitudes.reduce((sum, a, k) => sum + a * f((k + 1) * N), 0);
    ra += series([-32.35, -6.28, -2.08, -0.74, -0.28, -0.11, -0.07, -0.02, -0.01], Math.sin);
    dec += series([22.55, 2.1, 0.55, 0.16, 0.05, 0.02, 0.01], Math.cos);
    W += series([22.25, 6.73, 2.05, 0.74, 0.28, 0.11, 0.05, 0.02, 0.01], Math.sin);
  }
  const a = ra * DEG, b = dec * DEG, w = (W % 360) * DEG;
  const P = [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)];
  const Q = [-Math.sin(a), Math.cos(a), 0]; // ascending node of the body equator on the ICRF equator
  const PxQ = cross(P, Q);
  const cw = Math.cos(w), sw = Math.sin(w);
  const M = [Q[0] * cw + PxQ[0] * sw, Q[1] * cw + PxQ[1] * sw, Q[2] * cw + PxQ[2] * sw];
  return { pole: equToEcl(P), meridian: equToEcl(M) };
}

/** Tidally locked Moon: prime meridian points at Earth, pole ≈ ecliptic north. */
export function moonOrientation(moonGeoEcl) {
  const [x, y] = moonGeoEcl;
  const l = Math.hypot(x, y);
  return { pole: [0, 0, 1], meridian: [-x / l, -y / l, 0] };
}

/**
 * Scene-frame basis for a body's spin group: local +Y = pole, local +X = prime
 * meridian (texture u = 0.5 of three's SphereGeometry), Z = X × Y.
 */
export function sceneBasis({ pole, meridian }) {
  const y = eclToScene(pole);
  const x = eclToScene(meridian);
  return { x, y, z: cross(x, y) };
}

/** A vector in a body's own frame, in scene coordinates, given the basis of its spin group (as from sceneBasis). */
export const bodyToScene = (v, basis) => [0, 1, 2].map((k) => v[0] * basis.x[k] + v[1] * basis.y[k] + v[2] * basis.z[k]);
