// Builds the craft that carried Curiosity and Perseverance to Mars, from its
// published dimensions, into models/cruise.json and models/cruise.bin (the
// format loadSpacecraftModel reads). Both rovers flew the same design, and
// there is no NASA model of it to convert.
// Usage: node scripts/build-cruise-model.mjs
//
// The aeroshell is 4.5 m across: a heat shield, a blunt cone of 70° from its
// axis, under a backshell that narrows toward the top. On the backshell sits
// the cruise stage, a ring 4 m across with solar cells on its upper face. The
// rover and its descent stage rode folded up inside, and are not modelled.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'models');
const AROUND = 64; // segments round the axis

const materials = [
  { name: 'heat shield', color: [0.5, 0.36, 0.24], metalness: 0.0, roughness: 0.9 },
  { name: 'backshell', color: [0.8, 0.8, 0.78], metalness: 0.2, roughness: 0.6 },
  { name: 'cruise stage', color: [0.7, 0.7, 0.68], metalness: 0.4, roughness: 0.5 },
  { name: 'solar cells', color: [0.08, 0.11, 0.26], metalness: 0.4, roughness: 0.35 },
];

// The outline turned round the axis (+Y toward the cruise stage), bottom to top: [radius, height] in metres, by material.
const PROFILE = [
  [0, [[0, -0.8], [0.6, -0.66], [2.25, -0.06], [2.25, 0]]], // heat shield: a rounded nose, then the 70° cone
  [1, [[2.25, 0], [2.25, 0.12], [1.05, 1.75], [1.05, 1.95]]], // backshell
  [2, [[1.05, 1.95], [2.0, 1.95], [2.0, 2.3]]], // cruise stage: its underside and rim
  [3, [[2.0, 2.3], [0.7, 2.3]]], // the solar cells on its upper face
  [2, [[0.7, 2.3], [0.7, 2.45], [0, 2.45]]], // the hub in the middle
];

const positions = [], normals = [], byMaterial = materials.map(() => []);
const vertex = (p, n) => {
  positions.push(...p);
  const l = Math.hypot(...n);
  normals.push(...n.map((x) => Math.round((127 * x) / l)));
  return positions.length / 3 - 1;
};

// Surfaces of revolution: each segment of the outline gets its own rings, so edges stay sharp.
for (const [material, outline] of PROFILE) {
  for (let s = 1; s < outline.length; s++) {
    const [r1, y1] = outline[s - 1], [r2, y2] = outline[s];
    const nr = y2 - y1, ny = -(r2 - r1); // outward, as the outline climbs with the axis on its left
    const ring = (r, y) => Array.from({ length: AROUND + 1 }, (_, k) => {
      const a = (2 * Math.PI * k) / AROUND;
      return vertex([r * Math.cos(a), y, r * Math.sin(a)], [nr * Math.cos(a), ny, nr * Math.sin(a)]);
    });
    const lo = ring(r1, y1), hi = ring(r2, y2);
    for (let k = 0; k < AROUND; k++) byMaterial[material].push(lo[k], hi[k], lo[k + 1], lo[k + 1], hi[k], hi[k + 1]);
  }
}

// Centred on the middle of its length.
const [yMin, yMax] = [-0.8, 2.45];
for (let i = 1; i < positions.length; i += 3) positions[i] -= (yMin + yMax) / 2;

const indices = [];
const groups = byMaterial.map((list, material) => {
  const start = indices.length;
  indices.push(...list);
  return { start, count: list.length, material };
});
const vertexCount = positions.length / 3;
const pad = (bytes) => (4 - (bytes % 4)) % 4;
const posBytes = Buffer.from(new Float32Array(positions).buffer);
const norBytes = Buffer.concat([Buffer.from(new Int8Array(normals).buffer), Buffer.alloc(pad(normals.length))]);
const idxBytes = Buffer.from(new Uint32Array(indices).buffer);
let radius = 0;
for (let i = 0; i < positions.length; i += 3) radius = Math.max(radius, Math.hypot(positions[i], positions[i + 1], positions[i + 2]));

await mkdir(OUT, { recursive: true });
await writeFile(join(OUT, 'cruise.bin'), Buffer.concat([posBytes, norBytes, idxBytes]));
await writeFile(join(OUT, 'cruise.json'), `${JSON.stringify({
  source: 'built by scripts/build-cruise-model.mjs from the published dimensions of the Mars Science Laboratory cruise stage and aeroshell',
  units: 'metres; +Y toward the cruise stage, the heat shield below',
  radiusM: Number(radius.toFixed(2)),
  vertexCount,
  indexCount: indices.length,
  // Layout of cruise.bin: Float32 positions, Int8 normals (×127, padded to 4 bytes), Uint32 indices.
  normalsOffset: posBytes.length,
  indicesOffset: posBytes.length + norBytes.length,
  materials,
  groups,
}, null, 1)}\n`);
console.log(`cruise: ${vertexCount} vertices, ${indices.length / 3} triangles, radius ${radius.toFixed(2)} m`);
