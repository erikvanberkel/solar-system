// Converts NASA's MESSENGER model (glTF) into the plain binary the app loads,
// so the app needs no glTF loader at runtime.
// One-off dev tool with its own dependencies; from a scratch folder run
//   npm i @gltf-transform/core @gltf-transform/extensions draco3dgltf
//   node convert-messenger-model.mjs "<name>.glb" <project>/models
// Source: https://github.com/nasa/NASA-3D-Resources → 3D Models/<name>, where
// <name> is "MErcury Surface, Space ENvironment, GEochemistry, and Ranging (MESSENGER)"
//
// Like Juno's, the model is built from parts placed by their nodes, with
// textured materials (the model's WebP copies of its textures). Its root node
// carries a plain cube with no material, which is left out.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';

const [input, outDir] = process.argv.slice(2);
const NAME = 'messenger';

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
const doc = await io.read(input);

// The model is in metres with its sunshade toward +X, its top toward +Y and
// its solar panels along Z. The app turns a spacecraft by its +Y axis and
// holds its +Z toward ecliptic north, so the axes are turned: the sunshade to
// +Y and the top to +Z, which leaves the panels along X.
const apply = (m, [x, y, z], w) => [
  m[2] * x + m[6] * y + m[10] * z + w * m[14],
  m[0] * x + m[4] * y + m[8] * z + w * m[12],
  m[1] * x + m[5] * y + m[9] * z + w * m[13],
];

const positions = [];
const normals = [];
const uvs = [];
const indices = [];
const materials = [];
const materialIndex = new Map();
const textures = new Map(); // texture → file name
const groups = [];
const seen = new Map();
const v = [0, 0, 0], n = [0, 0, 0], uv = [0, 0];

function materialFor(mat) {
  if (materialIndex.has(mat)) return materialIndex.get(mat);
  const texture = mat.getBaseColorTexture();
  let map = null;
  if (texture) {
    const name = texture.getName().replace(/^Messenger_/, '').replace(/\.\w*$/, '').replace(/[\W_]+/g, '-').toLowerCase();
    if (!textures.has(texture)) textures.set(texture, `${NAME}-${name}.${texture.getMimeType().split('/')[1]}`);
    map = textures.get(texture);
  }
  materials.push({
    name: mat.getName(),
    color: mat.getBaseColorFactor().slice(0, 3).map((x) => Number(x.toFixed(4))), // linear RGB
    metalness: mat.getMetallicFactor(),
    roughness: Number(mat.getRoughnessFactor().toFixed(3)),
    ...(map ? { map } : {}),
  });
  materialIndex.set(mat, materials.length - 1);
  return materials.length - 1;
}

const report = [];
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const m = node.getWorldMatrix();
  for (const prim of mesh.listPrimitives()) {
    const mat = prim.getMaterial();
    if (!mat) continue;
    const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), tex = prim.getAttribute('TEXCOORD_0'), idx = prim.getIndices();
    const textured = Boolean(mat.getBaseColorTexture());
    const start = indices.length;
    const count = idx ? idx.getCount() : pos.getCount();
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < count; i++) {
      const k = idx ? idx.getScalar(i) : i;
      const p = apply(m, pos.getElement(k, v), 1);
      const d = apply(m, nor.getElement(k, n), 0);
      const dl = Math.hypot(...d) || 1;
      const q = d.map((x) => Math.round((x / dl) * 127));
      if (textured) tex.getElement(k, uv);
      const t = textured ? [uv[0], uv[1]] : [0, 0];
      const key = `${p.map((x) => x.toFixed(5)).join(',')}|${q.join(',')}|${t.map((x) => x.toFixed(5)).join(',')}`;
      let index = seen.get(key);
      if (index === undefined) {
        index = positions.length / 3;
        seen.set(key, index);
        positions.push(...p);
        normals.push(...q);
        uvs.push(...t);
      }
      indices.push(index);
      for (let c = 0; c < 3; c++) {
        lo[c] = Math.min(lo[c], p[c]);
        hi[c] = Math.max(hi[c], p[c]);
      }
    }
    groups.push({ start, count, material: materialFor(mat) });
    report.push(`${node.getName().padEnd(32)} ${mat.getName().padEnd(14)} ${lo.map((x) => x.toFixed(2)).join(' ')}  →  ${hi.map((x) => x.toFixed(2)).join(' ')}`);
  }
}

const vertexCount = positions.length / 3;
const pad = (bytes) => (4 - (bytes % 4)) % 4;
const posBytes = Buffer.from(new Float32Array(positions).buffer);
const norBytes = Buffer.concat([Buffer.from(new Int8Array(normals).buffer), Buffer.alloc(pad(normals.length))]);
const uvBytes = Buffer.from(new Float32Array(uvs).buffer);
const idxBytes = Buffer.from(new Uint32Array(indices).buffer);
let radius = 0;
for (let i = 0; i < positions.length; i += 3) radius = Math.max(radius, Math.hypot(positions[i], positions[i + 1], positions[i + 2]));

await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, `${NAME}.bin`), Buffer.concat([posBytes, norBytes, uvBytes, idxBytes]));
for (const [texture, file] of textures) await writeFile(join(outDir, file), texture.getImage());
await writeFile(join(outDir, `${NAME}.json`), `${JSON.stringify({
  source: 'NASA 3D Resources, "MErcury Surface, Space ENvironment, GEochemistry, and Ranging (MESSENGER)"',
  units: 'metres; the sunshade faces +Y, the top is toward +Z',
  radiusM: Number(radius.toFixed(2)),
  vertexCount,
  indexCount: indices.length,
  // Layout of messenger.bin: Float32 positions, Int8 normals (×127, padded to 4 bytes),
  // Float32 texture coordinates, Uint32 indices.
  normalsOffset: posBytes.length,
  uvsOffset: posBytes.length + norBytes.length,
  indicesOffset: posBytes.length + norBytes.length + uvBytes.length,
  materials,
  groups,
}, null, 1)}\n`);
console.log(report.join('\n'));
console.log(`${vertexCount} vertices, ${indices.length / 3} triangles, radius ${radius.toFixed(2)} m, ${(posBytes.length + norBytes.length + uvBytes.length + idxBytes.length) / 1024 | 0} KB; textures ${[...textures.values()].join(', ')}`);
