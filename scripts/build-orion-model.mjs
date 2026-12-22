// Builds a simple Orion spacecraft as it flew on Artemis I, from its published
// dimensions, into models/orion.json and models/orion.bin (the format
// loadSpacecraftModel reads). There is no NASA model of it to convert.
// Usage: node scripts/build-orion-model.mjs
//
// The crew module: 5.0 m across at the heat shield, 3.3 m tall, its side
// sloping in at 32.5°. Under it the crew module adapter narrows to the
// European Service Module, 4.1 m across, with the main engine below. Four
// solar array wings of three panels each spread in an X, 19 m tip to tip.
import { createModel } from './lib/model-file.mjs';

const AROUND = 48; // segments round the axis

const materials = [
  { name: 'crew module', color: [0.84, 0.84, 0.82], metalness: 0.1, roughness: 0.6 },
  { name: 'service module', color: [0.72, 0.72, 0.7], metalness: 0.3, roughness: 0.5 },
  { name: 'solar arrays', color: [0.09, 0.13, 0.27], metalness: 0.4, roughness: 0.35 },
  { name: 'engine', color: [0.22, 0.22, 0.22], metalness: 0.6, roughness: 0.4 },
];

// The outline turned round the axis (+Y toward the nose), bottom to top: [radius, height] in metres, by material.
const PROFILE = [
  [3, [[0.55, -4.75], [0.22, -3.75], [0.3, -3.6]]], // main engine
  [1, [[0.3, -3.6], [2.05, -3.6], [2.05, -0.75], [2.51, -0.05]]], // service module, adapter
  [0, [[2.51, -0.05], [2.51, 0], [0.95, 2.45], [0.75, 2.6], [0.75, 3.2], [0, 3.25]]], // crew module
];
const WING_Y = -2.7; // the wings' height on the service module
const PANELS = [[2.35, 4.65], [4.75, 7.05], [7.15, 9.45]]; // each panel's span out from the axis, m
const PANEL_WIDTH = 2.0;
const PANEL_THICKNESS = 0.04;

const model = createModel(materials);
model.revolve(PROFILE, AROUND);

/** A box from its centre, its three half-sizes along unit axes u, v, w. */
function box(material, c, axes) {
  for (const [i, j, k] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) {
    for (const sign of [1, -1]) {
      const [n, hn] = axes[i], [a, ha] = axes[j], [b, hb] = axes[k];
      const at = (sa, sb) => [0, 1, 2].map((q) => c[q] + sign * hn * n[q] + sa * ha * a[q] + sb * hb * b[q]);
      const nn = n.map((x) => sign * x);
      const q = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)].map((p) => model.vertex(p, nn));
      model.byMaterial[material].push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  }
}
for (let w = 0; w < 4; w++) {
  const a = Math.PI / 4 + (w * Math.PI) / 2;
  const out = [Math.cos(a), 0, Math.sin(a)], side = [-Math.sin(a), 0, Math.cos(a)], up = [0, 1, 0];
  const along = (r) => [r * out[0], WING_Y, r * out[2]];
  box(1, along(2.2), [[out, 0.17], [side, 0.12], [up, 0.12]]); // the wing's root on the service module
  for (const [from, to] of PANELS) {
    box(2, along((from + to) / 2), [[out, (to - from) / 2], [side, PANEL_WIDTH / 2], [up, PANEL_THICKNESS / 2]]);
  }
}

const { vertexCount, triangleCount, radius, bytes } = await model.write('orion', {
  source: 'built by scripts/build-orion-model.mjs from Orion\'s published dimensions',
  units: 'metres; +Y toward the crew module\'s nose, the solar array wings in an X across it',
  yMin: -4.75,
  yMax: 3.25,
});
console.log(`${vertexCount} vertices, ${triangleCount} triangles, radius ${radius.toFixed(1)} m, ${(bytes / 1024) | 0} KB`);
