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
import { createModel } from './lib/model-file.mjs';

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

const model = createModel(materials);
model.revolve(PROFILE, AROUND);

const { vertexCount, triangleCount, radius } = await model.write('cruise', {
  source: 'built by scripts/build-cruise-model.mjs from the published dimensions of the Mars Science Laboratory cruise stage and aeroshell',
  units: 'metres; +Y toward the cruise stage, the heat shield below',
  yMin: -0.8,
  yMax: 2.45,
});
console.log(`cruise: ${vertexCount} vertices, ${triangleCount} triangles, radius ${radius.toFixed(2)} m`);
