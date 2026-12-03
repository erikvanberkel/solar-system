// Converts NASA's ISS model (glTF) into the plain binary the app loads, so the
// app needs no glTF loader at runtime.
// One-off dev tool with its own dependencies; from a scratch folder run
//   npm i @gltf-transform/core @gltf-transform/extensions draco3dgltf
//   node convert-iss-model.mjs "International Space Station (ISS) (B).glb" <project>/models
// Source: https://github.com/nasa/NASA-3D-Resources → 3D Models/International Space Station (ISS) (B)
//
// The model has no textures and every material the same grey, and its units
// are not metres. It is scaled so the span of the solar arrays, end to end
// along the truss, is the station's 109 m, centred, and turned so that +Y
// runs along the module stack (the direction of flight), +Z along the truss
// and +X toward Earth. The solar arrays (the flat panels of material
// lambert7SG) are coloured as in photos, a dull gold; the rest white. Seven
// rings floating far above the station, apart from it, are dropped.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';

const [input, outDir] = process.argv.slice(2);
const NAME = 'iss';
const SPAN_M = 109;
const ARRAYS = 'lambert7SG';
const STRAY_ABOVE_Y = 35; // model units

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
const doc = await io.read(input);

const apply = (m, [x, y, z], w) => [
  m[0] * x + m[4] * y + m[8] * z + w * m[12],
  m[1] * x + m[5] * y + m[9] * z + w * m[13],
  m[2] * x + m[6] * y + m[10] * z + w * m[14],
];
const isArrays = (mat) => mat.getName().startsWith(ARRAYS);

// First pass: what to keep, and the arrays' extent along the truss (model Z) and the centre.
const kept = [];
const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
let spanLo = Infinity, spanHi = -Infinity;
const v = [0, 0, 0], n = [0, 0, 0];
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const m = node.getWorldMatrix();
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION');
    let minY = Infinity;
    for (let i = 0; i < pos.getCount(); i++) minY = Math.min(minY, apply(m, pos.getElement(i, v), 1)[1]);
    if (minY > STRAY_ABOVE_Y) continue;
    kept.push({ m, prim });
    for (let i = 0; i < pos.getCount(); i++) {
      const p = apply(m, pos.getElement(i, v), 1);
      for (let c = 0; c < 3; c++) {
        lo[c] = Math.min(lo[c], p[c]);
        hi[c] = Math.max(hi[c], p[c]);
      }
      if (isArrays(prim.getMaterial())) {
        spanLo = Math.min(spanLo, p[2]);
        spanHi = Math.max(spanHi, p[2]);
      }
    }
  }
}
const scale = SPAN_M / (spanHi - spanLo);
const centre = lo.map((x, c) => (x + hi[c]) / 2);
// Model axes: X thickness (toward Earth taken as −X in the source), Y the module stack, Z the truss.
const place = (p) => [-(p[0] - centre[0]) * scale, (p[1] - centre[1]) * scale, -(p[2] - centre[2]) * scale];
const turn = (d) => [-d[0], d[1], -d[2]];

const materials = [
  { name: 'white', color: [0.72, 0.72, 0.7], metalness: 0.1, roughness: 0.6 },
  { name: 'solar arrays', color: [0.36, 0.2, 0.06], metalness: 0.4, roughness: 0.35 },
];
const positions = [];
const normals = [];
const indices = [];
const seen = new Map();
const byMaterial = [[], []];
for (const { m, prim } of kept) {
  const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), idx = prim.getIndices();
  const count = idx ? idx.getCount() : pos.getCount();
  const out = byMaterial[isArrays(prim.getMaterial()) ? 1 : 0];
  for (let i = 0; i < count; i++) {
    const k = idx ? idx.getScalar(i) : i;
    const p = place(apply(m, pos.getElement(k, v), 1));
    const d = turn(apply(m, nor.getElement(k, n), 0));
    const dl = Math.hypot(...d) || 1;
    const q = d.map((x) => Math.round((x / dl) * 127));
    const key = `${p.map((x) => x.toFixed(4)).join(',')}|${q.join(',')}`;
    let index = seen.get(key);
    if (index === undefined) {
      index = positions.length / 3;
      seen.set(key, index);
      positions.push(...p);
      normals.push(...q);
    }
    out.push(index);
  }
}
const groups = byMaterial.map((list, material) => {
  const start = indices.length;
  for (const i of list) indices.push(i);
  return { start, count: list.length, material };
});

const vertexCount = positions.length / 3;
const pad = (bytes) => (4 - (bytes % 4)) % 4;
const posBytes = Buffer.from(new Float32Array(positions).buffer);
const norBytes = Buffer.concat([Buffer.from(new Int8Array(normals).buffer), Buffer.alloc(pad(normals.length))]);
const uvBytes = Buffer.from(new Float32Array(2 * vertexCount).buffer);
const idxBytes = Buffer.from(new Uint32Array(indices).buffer);
let radius = 0;
for (let i = 0; i < positions.length; i += 3) radius = Math.max(radius, Math.hypot(positions[i], positions[i + 1], positions[i + 2]));

await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, `${NAME}.bin`), Buffer.concat([posBytes, norBytes, uvBytes, idxBytes]));
await writeFile(join(outDir, `${NAME}.json`), `${JSON.stringify({
  source: 'NASA 3D Resources, "International Space Station (ISS) (B)"',
  units: 'metres; +Y along the module stack (flight), +Z along the truss, +X toward Earth',
  radiusM: Number(radius.toFixed(2)),
  vertexCount,
  indexCount: indices.length,
  // Layout of iss.bin: Float32 positions, Int8 normals (×127, padded to 4 bytes),
  // Float32 texture coordinates (unused), Uint32 indices.
  normalsOffset: posBytes.length,
  uvsOffset: posBytes.length + norBytes.length,
  indicesOffset: posBytes.length + norBytes.length + uvBytes.length,
  materials,
  groups,
}, null, 1)}\n`);
const size = hi.map((x, c) => ((x - lo[c]) * scale).toFixed(1));
console.log(`${kept.length} parts kept; ${size.join(' × ')} m; ${vertexCount} vertices, ${indices.length / 3} triangles, radius ${radius.toFixed(1)} m, ${(posBytes.length + norBytes.length + uvBytes.length + idxBytes.length) / 1024 | 0} KB`);
