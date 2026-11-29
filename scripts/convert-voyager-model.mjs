// Converts NASA's Voyager model (Draco-compressed glTF) into the plain binary
// the app loads, so the app needs no glTF or Draco loader at runtime.
// One-off dev tool with its own dependencies; from a scratch folder run
//   npm i @gltf-transform/core @gltf-transform/extensions draco3dgltf
//   node convert-voyager-model.mjs "Voyager Probe (A).glb" <project>/models
// Source: https://github.com/nasa/NASA-3D-Resources → 3D Models/Voyager Probe (A)
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { KHRDracoMeshCompression } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';

const [input, outDir] = process.argv.slice(2);
const DISH_DIAMETER_M = 3.66;

const io = new NodeIO()
  .registerExtensions([KHRDracoMeshCompression])
  .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
const doc = await io.read(input);

// The dish is 0.1 model units across, opening toward +Y; rescale to metres.
const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
const dish = prims.find((p) => p.getMaterial().getName() === 'VoyagerDish').getAttribute('POSITION');
const scale = DISH_DIAMETER_M / (dish.getMax([])[0] - dish.getMin([])[0]);

const positions = [];
const normals = [];
const indices = [];
const materials = [];
const groups = [];
const seen = new Map();
const v = [0, 0, 0], n = [0, 0, 0];
for (const prim of prims) {
  const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), idx = prim.getIndices();
  const mat = prim.getMaterial();
  const start = indices.length;
  const count = idx ? idx.getCount() : pos.getCount();
  for (let i = 0; i < count; i++) {
    const k = idx ? idx.getScalar(i) : i;
    pos.getElement(k, v);
    nor.getElement(k, n);
    const q = n.map((x) => Math.round(x * 127));
    const key = `${v.map((x) => x.toFixed(6)).join(',')}|${q.join(',')}`;
    let index = seen.get(key);
    if (index === undefined) {
      index = positions.length / 3;
      seen.set(key, index);
      positions.push(v[0] * scale, v[1] * scale, v[2] * scale);
      normals.push(...q);
    }
    indices.push(index);
  }
  groups.push({ start, count, material: materials.length });
  materials.push({
    name: mat.getName(),
    color: mat.getBaseColorFactor().slice(0, 3).map((x) => Number(x.toFixed(4))), // linear RGB
    metalness: mat.getMetallicFactor(),
    roughness: Number(mat.getRoughnessFactor().toFixed(3)),
  });
}

const vertexCount = positions.length / 3;
const pad = (bytes) => (4 - (bytes % 4)) % 4;
const posBytes = Buffer.from(new Float32Array(positions).buffer);
const norBytes = Buffer.concat([Buffer.from(new Int8Array(normals).buffer), Buffer.alloc(pad(normals.length))]);
const idxBytes = Buffer.from(new Uint32Array(indices).buffer);
let radius = 0;
for (let i = 0; i < positions.length; i += 3) radius = Math.max(radius, Math.hypot(positions[i], positions[i + 1], positions[i + 2]));

await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'voyager1.bin'), Buffer.concat([posBytes, norBytes, idxBytes]));
await writeFile(join(outDir, 'voyager1.json'), `${JSON.stringify({
  source: 'NASA 3D Resources, "Voyager Probe (A)"',
  units: 'metres; the dish opens toward +Y',
  radiusM: Number(radius.toFixed(2)),
  vertexCount,
  indexCount: indices.length,
  // Layout of voyager1.bin: Float32 positions, Int8 normals (×127, padded to 4 bytes), Uint32 indices.
  normalsOffset: posBytes.length,
  indicesOffset: posBytes.length + norBytes.length,
  materials,
  groups,
}, null, 1)}\n`);
console.log(`${vertexCount} vertices, ${indices.length / 3} triangles, radius ${radius.toFixed(2)} m, ${(posBytes.length + norBytes.length + idxBytes.length) / 1024 | 0} KB`);
