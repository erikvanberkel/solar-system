// Builds a simple Titan IIIE-Centaur, the rocket that launched both Voyagers,
// from its published dimensions: models/titan.* (the core and the Centaur under
// its shroud) and models/titan-booster.* (one of the two solid boosters, which
// fall away on their own). There is no NASA model of it to convert.
// Usage: node scripts/build-titan-model.mjs
//
// From NASA's Historical Data Book (SP-4012, table 1.35) and "Titan/Centaur,
// NASA's newest launch vehicle" (TM X-68249, 1973): 48.8 m tall; the core 3.05 m
// across; each booster 25.9 m long and 3.05 m across; the shroud 17.7 m long and
// 4.27 m across, tapering to the 3.05 m stage below.
import { createModel } from './lib/model-file.mjs';

const AROUND = 48; // segments round the axis
const R = 1.525; // the core's and a booster's radius, m
const SHROUD_R = 2.135;

const materials = [
  { name: 'white', color: [0.9, 0.9, 0.88], metalness: 0.05, roughness: 0.6 },
  { name: 'bare metal', color: [0.62, 0.63, 0.64], metalness: 0.4, roughness: 0.5 },
  { name: 'black', color: [0.05, 0.05, 0.055], metalness: 0.1, roughness: 0.7 },
  { name: 'nozzles', color: [0.2, 0.18, 0.17], metalness: 0.5, roughness: 0.6 },
];
const WHITE = 0, METAL = 1, BLACK = 2, NOZZLE = 3;

/** A box from its centre and its three half-sizes along x, y and z. */
function box(model, material, c, half) {
  for (const [i, j, k] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) {
    for (const sign of [1, -1]) {
      const at = (a, b) => {
        const p = [...c];
        p[i] += sign * half[i];
        p[j] += a * half[j];
        p[k] += b * half[k];
        return p;
      };
      const n = [0, 0, 0];
      n[i] = sign;
      const q = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)].map((p) => model.vertex(p, n));
      model.byMaterial[material].push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  }
}

/** The same outline, moved sideways: for engines set off the axis. */
function revolveAt(model, material, outline, [dx, dz]) {
  for (let s = 1; s < outline.length; s++) {
    const [r1, y1] = outline[s - 1], [r2, y2] = outline[s];
    const nr = y2 - y1, ny = -(r2 - r1);
    const ring = (r, y) => Array.from({ length: 25 }, (_, k) => {
      const a = (2 * Math.PI * k) / 24;
      return model.vertex([dx + r * Math.cos(a), y, dz + r * Math.sin(a)], [nr * Math.cos(a), ny, nr * Math.sin(a)]);
    });
    const lo = ring(r1, y1), hi = ring(r2, y2);
    for (let k = 0; k < 24; k++) model.byMaterial[material].push(lo[k], hi[k], lo[k + 1], lo[k + 1], hi[k], hi[k + 1]);
  }
}

// Heights are from the foot of the boosters' nozzles.
const core = createModel(materials);
core.revolve([
  [METAL, [[0, 3.1], [R, 3.1], [R, 9.2]]], // stage I: fuel tank ...
  [WHITE, [[R, 9.2], [R, 9.9]]],
  [METAL, [[R, 9.9], [R, 16.8]]],
  [WHITE, [[R, 16.8], [R, 17.4]]],
  [METAL, [[R, 17.4], [R, 23.4]]], // ... and oxidiser tank
  [BLACK, [[R, 23.4], [R, 24.3]]], // the joint between the stages
  [METAL, [[R, 24.3], [R, 30.4]]], // stage II
  [WHITE, [[R, 30.4], [R, 31.1], [SHROUD_R, 32.4], [SHROUD_R, 40.6]]], // the shroud round the Centaur ...
  [BLACK, [[SHROUD_R, 40.6], [SHROUD_R, 40.85]]],
  [WHITE, [[SHROUD_R, 40.85], [SHROUD_R, 43.6], [1.35, 46.6], [0.62, 48.3], [0.35, 48.68], [0, 48.8]]], // ... and Voyager
], AROUND);
for (const dz of [-0.75, 0.75]) revolveAt(core, NOZZLE, [[0.62, 0.9], [0.5, 1.6], [0.28, 2.4], [0.3, 3.1]], [0, dz]); // stage I's two engines
for (const side of [1, -1]) box(core, WHITE, [0, 16.5, side * (R + 0.12)], [0.16, 12.6, 0.14]); // cable ducts up the core
const coreInfo = await core.write('titan', {
  source: 'built by scripts/build-titan-model.mjs from the Titan IIIE-Centaur\'s published dimensions',
  units: 'metres; +Y toward the nose, the boosters to go along +X and -X',
  yMin: 0,
  yMax: 48.8,
});

const booster = createModel(materials);
booster.revolve([
  [NOZZLE, [[1.42, 0], [0.98, 1.5], [0.72, 2.3]]],
  [WHITE, [[R, 2.0], [R, 6.4]]],
  [METAL, [[R, 6.4], [R, 6.62]]], // the joints between its five segments
  [WHITE, [[R, 6.62], [R, 9.9]]],
  [METAL, [[R, 9.9], [R, 10.12]]],
  [WHITE, [[R, 10.12], [R, 13.4]]],
  [METAL, [[R, 13.4], [R, 13.62]]],
  [WHITE, [[R, 13.62], [R, 16.9]]],
  [METAL, [[R, 16.9], [R, 17.12]]],
  [WHITE, [[R, 17.12], [R, 20.4]]],
  [METAL, [[R, 20.4], [R, 20.62]]],
  [WHITE, [[R, 20.62], [R, 22.9], [0.95, 24.9], [0.42, 25.7], [0, 25.9]]],
  [BLACK, [[0.72, 2.3], [R, 2.0]]],
], AROUND);
// The tank of fluid that steers its exhaust, along its outer side.
revolveAt(booster, WHITE, [[0, 3.6], [0.35, 3.9], [0.53, 4.3], [0.53, 10.2], [0.3, 10.7], [0, 10.85]], [R + 0.45, 0]);
const boosterInfo = await booster.write('titan-booster', {
  source: 'built by scripts/build-titan-model.mjs from the Titan IIIE-Centaur\'s published dimensions',
  units: 'metres; +Y toward the nose, +X away from the core',
  yMin: 0,
  yMax: 25.9,
});
for (const [name, i] of [['titan', coreInfo], ['titan-booster', boosterInfo]]) {
  console.log(`${name}: ${i.vertexCount} vertices, ${i.triangleCount} triangles, radius ${i.radius.toFixed(1)} m, ${(i.bytes / 1024) | 0} KB`);
}
