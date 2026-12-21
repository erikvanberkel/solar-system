// Converts NASA's models of the Curiosity and Perseverance rovers (glTF) into
// the plain binary the app loads, so the app needs no glTF loader at runtime.
// One-off dev tool with its own dependencies; from a scratch folder run
//   npm i @gltf-transform/core @gltf-transform/extensions draco3dgltf meshoptimizer sharp
//   node convert-rover-model.mjs curiosity 24584_Curiosity_static.glb <project>/models
//   node convert-rover-model.mjs perseverance "Mars 2020 Perseverance Rover.glb" <project>/models
// Sources:
//   Curiosity: https://mars.nasa.gov/system/resources/gltf_files/24584_Curiosity_static.glb
//     (NASA 3D Resources has "Curiosity Rover (MSL)" only as a Blender file; this is NASA's glTF of the same rover)
//   Perseverance: https://github.com/nasa/NASA-3D-Resources → 3D Models/Mars 2020 Perseverance Rover
//
// The app wants a rover standing on its origin: the origin at the middle of
// where its wheels meet the ground, +Y up, +Z forward, in metres (see
// src/scene/roverView.js). Both models already stand and face that way, so
// they are only moved. Each is thinned to about 2 MB.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const ROVERS = {
  curiosity: {
    source: 'NASA/JPL-Caltech, "Curiosity Rover 3D Model" (mars.nasa.gov)',
    textureName: (name) => name.replace(/\.\w+$/, ''),
    skipMaterial: () => false,
    raiseMast: null,
  },
  perseverance: {
    source: 'NASA 3D Resources, "Mars 2020 Perseverance Rover"',
    textureName: (name) => name.replace(/^mars_2020_/, ''),
    skipMaterial: (mat) => mat.getName() === 'transparent', // handles for the animations, never seen
    // The model rests with its mast folded down on the deck, as it flew. Its
    // animation of this node raises the mast; the rover is taken with the mast up.
    raiseMast: { pivot: 'Cylinder', head: 'head' },
  },
};

const [NAME, input, outDir] = process.argv.slice(2);
const rover = ROVERS[NAME];
if (!rover || !input || !outDir) {
  console.error('Usage: node convert-rover-model.mjs curiosity|perseverance <model.glb> <project>/models');
  process.exit(1);
}

const MAX_TRIANGLES = 62000; // about 2 MB of positions, normals, texture coordinates and indices
const MAX_METALNESS = 0.5; // the app has no surroundings for bare metal to mirror: fully metallic parts would be black

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
const doc = await io.read(input);
const root = doc.getRoot();

if (rover.raiseMast) {
  const pivot = root.listNodes().find((n) => n.getName() === rover.raiseMast.pivot);
  const head = root.listNodes().find((n) => n.getName() === rover.raiseMast.head);
  const channel = root.listAnimations().flatMap((a) => a.listChannels())
    .find((c) => c.getTargetNode() === pivot && c.getTargetPath() === 'rotation');
  const turns = channel.getSampler().getOutput();
  let best = pivot.getRotation(), top = head.getWorldMatrix()[13];
  for (let i = 0; i < turns.getCount(); i++) {
    pivot.setRotation(turns.getElement(i, []));
    const y = head.getWorldMatrix()[13];
    if (y > top) [best, top] = [turns.getElement(i, []), y];
  }
  pivot.setRotation(best);
  console.log(`mast raised: its head's pivot is at ${top.toFixed(2)} m`);
}

const apply = (m, [x, y, z], w) => [
  m[0] * x + m[4] * y + m[8] * z + w * m[12],
  m[1] * x + m[5] * y + m[9] * z + w * m[13],
  m[2] * x + m[6] * y + m[10] * z + w * m[14],
];

const positions = [];
const normals = [];
const uvs = [];
const vertexMaterial = []; // each vertex belongs to one material, so a triangle's material survives the thinning
const triangles = [];
const materials = [];
const materialIndex = new Map(); // glTF material → index
const materialByLook = new Map(); // materials that look alike are merged
const textures = new Map(); // texture → file name
const seen = new Map();
const v = [0, 0, 0], n = [0, 0, 0], uv = [0, 0];
let skipped = 0;

function materialFor(mat) {
  if (materialIndex.has(mat)) return materialIndex.get(mat);
  const glass = mat.getExtension('KHR_materials_transmission'); // see-through glass: drawn as dark glass
  const texture = glass ? null : mat.getBaseColorTexture();
  let map = null;
  if (texture) {
    const name = rover.textureName(texture.getName()).replace(/\W+/g, '-').replace(/_/g, '-').toLowerCase();
    if (!textures.has(texture)) textures.set(texture, `${NAME}-${name}.webp`);
    map = textures.get(texture);
  }
  const look = {
    color: glass ? [0.03, 0.04, 0.05] : mat.getBaseColorFactor().slice(0, 3).map((x) => Number(x.toFixed(4))), // linear RGB
    metalness: Number(Math.min(mat.getMetallicFactor(), MAX_METALNESS).toFixed(3)),
    roughness: Number(mat.getRoughnessFactor().toFixed(3)),
    ...(map ? { map } : {}),
  };
  const key = JSON.stringify(look);
  if (!materialByLook.has(key)) {
    materials.push({ name: mat.getName(), ...look });
    materialByLook.set(key, materials.length - 1);
  }
  materialIndex.set(mat, materialByLook.get(key));
  return materialByLook.get(key);
}

for (const node of root.listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const m = node.getWorldMatrix();
  for (const prim of mesh.listPrimitives()) {
    const mat = prim.getMaterial();
    const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), tex = prim.getAttribute('TEXCOORD_0'), idx = prim.getIndices();
    const count = idx ? idx.getCount() : pos.getCount();
    // Left out: parts bent by a skeleton (one thin cable), see-through overlays
    // the app's materials cannot show, and what the rover's own list names.
    if (!mat || node.getSkin() || mat.getAlphaMode() === 'BLEND' || rover.skipMaterial(mat)) {
      skipped += count / 3;
      continue;
    }
    const material = materialFor(mat);
    const textured = Boolean(materials[material].map) && Boolean(tex);
    for (let i = 0; i < count; i++) {
      const k = idx ? idx.getScalar(i) : i;
      const p = apply(m, pos.getElement(k, v), 1);
      const d = apply(m, nor.getElement(k, n), 0);
      const dl = Math.hypot(...d) || 1;
      const q = d.map((x) => Math.round((x / dl) * 127));
      if (textured) tex.getElement(k, uv);
      const t = textured ? [uv[0], uv[1]] : [0, 0];
      const key = `${material}|${p.map((x) => x.toFixed(5)).join(',')}|${q.join(',')}|${t.map((x) => x.toFixed(5)).join(',')}`;
      let index = seen.get(key);
      if (index === undefined) {
        index = positions.length / 3;
        seen.set(key, index);
        positions.push(...p);
        normals.push(...q);
        uvs.push(...t);
        vertexMaterial.push(material);
      }
      triangles.push(index);
    }
  }
}
const fullTriangles = triangles.length / 3;

// Thinned as one mesh, so the triangles go where they are missed least (the
// wheels' treads and the small fittings give up the most).
let kept = new Uint32Array(triangles);
if (fullTriangles > MAX_TRIANGLES) {
  await MeshoptSimplifier.ready;
  [kept] = MeshoptSimplifier.simplify(kept, new Float32Array(positions), 3, MAX_TRIANGLES * 3, 0.05);
}

// The triangles by material, and only the vertices still in use.
const byMaterial = materials.map(() => []);
for (let i = 0; i < kept.length; i += 3) byMaterial[vertexMaterial[kept[i]]].push(kept[i], kept[i + 1], kept[i + 2]);
const renumber = new Map();
const outPositions = [], outNormals = [], outUvs = [], indices = [], groups = [];
byMaterial.forEach((list, material) => {
  if (!list.length) return;
  const start = indices.length;
  for (const old of list) {
    let index = renumber.get(old);
    if (index === undefined) {
      index = outPositions.length / 3;
      renumber.set(old, index);
      outPositions.push(positions[3 * old], positions[3 * old + 1], positions[3 * old + 2]);
      outNormals.push(normals[3 * old], normals[3 * old + 1], normals[3 * old + 2]);
      outUvs.push(uvs[2 * old], uvs[2 * old + 1]);
    }
    indices.push(index);
  }
  groups.push({ start, count: list.length, material });
});

// Stood on the origin: the lowest points are the wheels' treads.
let ground = Infinity;
for (let i = 1; i < outPositions.length; i += 3) ground = Math.min(ground, outPositions[i]);
const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
for (let i = 0; i < outPositions.length; i += 3) {
  if (outPositions[i + 1] > ground + 0.03) continue;
  lo[0] = Math.min(lo[0], outPositions[i]); hi[0] = Math.max(hi[0], outPositions[i]);
  lo[1] = Math.min(lo[1], outPositions[i + 2]); hi[1] = Math.max(hi[1], outPositions[i + 2]);
}
const centre = [(lo[0] + hi[0]) / 2, ground, (lo[1] + hi[1]) / 2];
let radius = 0;
const boxLo = [Infinity, Infinity, Infinity], boxHi = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < outPositions.length; i += 3) {
  for (let c = 0; c < 3; c++) {
    outPositions[i + c] -= centre[c];
    boxLo[c] = Math.min(boxLo[c], outPositions[i + c]);
    boxHi[c] = Math.max(boxHi[c], outPositions[i + c]);
  }
  radius = Math.max(radius, Math.hypot(outPositions[i], outPositions[i + 1], outPositions[i + 2]));
}

const vertexCount = outPositions.length / 3;
const pad = (bytes) => (4 - (bytes % 4)) % 4;
const posBytes = Buffer.from(new Float32Array(outPositions).buffer);
const norBytes = Buffer.concat([Buffer.from(new Int8Array(outNormals).buffer), Buffer.alloc(pad(outNormals.length))]);
const uvBytes = Buffer.from(new Float32Array(outUvs).buffer);
const idxBytes = Buffer.from(new Uint32Array(indices).buffer);

await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, `${NAME}.bin`), Buffer.concat([posBytes, norBytes, uvBytes, idxBytes]));
const used = new Set(groups.map((g) => materials[g.material].map));
let textureBytes = 0;
for (const [texture, file] of textures) {
  if (!used.has(file)) continue;
  const image = texture.getMimeType() === 'image/webp' ? Buffer.from(texture.getImage()) : await sharp(texture.getImage()).webp({ quality: 85 }).toBuffer();
  textureBytes += image.length;
  await writeFile(join(outDir, file), image);
}
await writeFile(join(outDir, `${NAME}.json`), `${JSON.stringify({
  source: rover.source,
  units: 'metres; the origin where the wheels meet the ground, +Y up, +Z forward',
  radiusM: Number(radius.toFixed(2)),
  vertexCount,
  indexCount: indices.length,
  // Layout of the .bin: Float32 positions, Int8 normals (×127, padded to 4 bytes),
  // Float32 texture coordinates, Uint32 indices.
  normalsOffset: posBytes.length,
  uvsOffset: posBytes.length + norBytes.length,
  indicesOffset: posBytes.length + norBytes.length + uvBytes.length,
  materials,
  groups,
}, null, 1)}\n`);
console.log(`${NAME}: ${fullTriangles} triangles (${skipped} left out) → ${indices.length / 3}; ${vertexCount} vertices, ${materials.length} materials`);
console.log(`box ${boxLo.map((x) => x.toFixed(2)).join(' ')} → ${boxHi.map((x) => x.toFixed(2)).join(' ')}, radius ${radius.toFixed(2)} m`);
console.log(`${(posBytes.length + norBytes.length + uvBytes.length + idxBytes.length) / 1024 | 0} KB; textures ${textureBytes / 1024 | 0} KB: ${[...used].filter(Boolean).join(', ')}`);
