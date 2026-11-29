// Converts NASA's James Webb Space Telescope model (glTF) into the plain binary
// the app loads, split into the parts that move during deployment.
// One-off dev tool with its own dependencies; from a scratch folder run
//   npm i @gltf-transform/core @gltf-transform/extensions draco3dgltf meshoptimizer
//   node convert-jwst-model.mjs "James Webb Space Telescope (A).glb" <project>/models
// Source: https://github.com/nasa/NASA-3D-Resources → 3D Models/James Webb Space Telescope (A)
//
// The model shows the telescope fully deployed, in metres, Y up (the sunshield's
// cold side), X along the line of sight. The app folds it up itself.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { MeshoptSimplifier } from 'meshoptimizer';

const [input, outDir] = process.argv.slice(2);
const ORIGIN = [0, 4, 0]; // the model's centre, roughly, deployed or stowed
const SKIP_BELOW_M = 0.15; // detailed fittings smaller than this are left out
const SIMPLIFY_ERROR = 0.0015; // fraction of each part's size

// Which part a mesh belongs to: the nearest ancestor (or itself) named here.
const PART_OF_NODE = {
  sa_pnls: 'solarArray',
  hga_mtr1_rotX: 'antenna',
  fwd_shield: 'fwdPallet', joint2: 'fwdPallet', // joint2: the moving half of the forward pallet's hinge linkage
  aft_ups_asssy: 'aftPallet', aft_flp_hinge1: 'aftPallet', aft_flp_hinge2: 'aftPallet', aftcovers: 'aftPallet',
  aftshield_supp_side1: 'aftPallet', aftshield_supp_side2: 'aftPallet', aftshield_suppmain: 'aftPallet',
  joint10: 'aftPallet', // the moving half of the aft pallet's hinge linkage
  aft_flap_assy: 'flap',
  mboom1_boom1_trany: 'boomPort',
  mboom2_boom1_trany: 'boomStarboard',
  tower_base: 'tower',
  mirror_asm_tranZ: 'ote', batwings: 'ote',
  bottomarms_rotY: 'smssBottom',
  toparm1_rotY: 'smssTop1',
  toparm2_rotY: 'smssTop2',
  wing1: 'wingPort',
  wing2: 'wingStarboard',
};
const LAYER = /^poly_p2_l([1-5])(_bot)?$/; // sunshield layers, split into port (z < 0) and starboard halves

// Colours by material (linear RGB), replacing the model's own, which rely on emissive tricks.
const PALETTE = [
  [/mirror_blinn$/, { color: [0.83, 0.55, 0.16], metalness: 0.9, roughness: 0.28 }], // gold-coated beryllium
  [/omnimirror/, { color: [0.7, 0.7, 0.72], metalness: 0.8, roughness: 0.3 }],
  [/shld_silv/, { color: [0.62, 0.6, 0.66], metalness: 0.55, roughness: 0.35 }], // aluminium-coated Kapton
  [/shld_pink/, { color: [0.55, 0.3, 0.42], metalness: 0.35, roughness: 0.4 }], // silicon-coated sun side
  [/pink|pmli|iec_pnk|bipod_post/, { color: [0.42, 0.27, 0.36], metalness: 0.2, roughness: 0.55 }], // Kapton blankets
  [/silver|smli|mboon_silver/, { color: [0.6, 0.6, 0.62], metalness: 0.45, roughness: 0.45 }],
  [/whitepaint/, { color: [0.5, 0.5, 0.49], metalness: 0, roughness: 0.8 }], // dimmed: in full sun it would bloom
  [/sacells/, { color: [0.03, 0.05, 0.12], metalness: 0.3, roughness: 0.35 }],
  [/gold/, { color: [0.7, 0.5, 0.18], metalness: 0.7, roughness: 0.4 }],
  [/alu/, { color: [0.5, 0.52, 0.55], metalness: 0.6, roughness: 0.45 }],
  [/ssm/, { color: [0.55, 0.58, 0.62], metalness: 0.7, roughness: 0.3 }],
  [/black0/, { color: [0.015, 0.015, 0.015], metalness: 0, roughness: 0.8 }],
  [/lambert1$/, { color: [0.35, 0.35, 0.36], metalness: 0.3, roughness: 0.6 }],
  [/.*/, { color: [0.05, 0.05, 0.055], metalness: 0.1, roughness: 0.6 }], // black blankets, carbon fibre, paint
];

const short = (name) => name.replace(/James_Webb_Space_Telescope:/g, '');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
const doc = await io.read(input);
await MeshoptSimplifier.ready;

const parentOf = new Map();
for (const node of doc.getRoot().listNodes()) for (const child of node.listChildren()) parentOf.set(child, node);
function partFor(node) {
  for (let n = node; n; n = parentOf.get(n)) {
    const name = short(n.getName());
    if (PART_OF_NODE[name]) return PART_OF_NODE[name];
  }
  return 'bus';
}
const isUnder = (node, name) => {
  for (let n = node; n; n = parentOf.get(n)) if (short(n.getName()) === name) return true;
  return false;
};

const apply = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
const applyDir = (m, [x, y, z]) => {
  const v = [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z];
  const l = Math.hypot(...v) || 1;
  return v.map((c) => c / l);
};

// Raw triangles per part and material: { part: { material: { pos: [], nor: [] } } }
const buckets = new Map();
const bucket = (part, material) => {
  if (!buckets.has(part)) buckets.set(part, new Map());
  const b = buckets.get(part);
  if (!b.has(material)) b.set(material, { pos: [], nor: [] });
  return b.get(material);
};
let skipped = 0;
let kept = 0;

for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const name = short(node.getName());
  let world = node.getWorldMatrix();
  // The model leaves one of the momentum flap's three panels about 6 m too far aft; use its mirror twin instead.
  if (isUnder(node, 'flap1_rot')) continue;
  const mirrorTwin = isUnder(node, 'flap2_rot');
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION');
    const nor = prim.getAttribute('NORMAL');
    const idx = prim.getIndices();
    const count = idx ? idx.getCount() : pos.getCount();
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    const v = [0, 0, 0], n = [0, 0, 0];
    const tris = [];
    for (let i = 0; i < count; i++) {
      const k = idx ? idx.getScalar(i) : i;
      pos.getElement(k, v);
      const p = apply(world, v);
      if (nor) nor.getElement(k, n);
      const q = nor ? applyDir(world, n) : [0, 1, 0];
      for (let c = 0; c < 3; c++) {
        min[c] = Math.min(min[c], p[c]);
        max[c] = Math.max(max[c], p[c]);
      }
      tris.push([p, q]);
    }
    const extent = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
    if (extent < SKIP_BELOW_M && count / 3 > 60) {
      skipped += count / 3;
      continue;
    }
    kept += count / 3;
    const material = short(prim.getMaterial()?.getName() ?? 'none');
    const layer = LAYER.exec(name);
    for (let t = 0; t < tris.length; t += 3) {
      const tri = tris.slice(t, t + 3);
      let part = partFor(node);
      if (layer) {
        const cz = (tri[0][0][2] + tri[1][0][2] + tri[2][0][2]) / 3;
        part = `layer${layer[1]}${cz < 0 ? 'Port' : 'Starboard'}`;
      }
      const copies = mirrorTwin ? [false, true] : [false];
      for (const mirror of copies) {
        const b = bucket(part, material);
        // A mirrored copy reverses the winding to keep the faces pointing out.
        const order = mirror ? [0, 2, 1] : [0, 1, 2];
        for (const o of order) {
          const [p, q] = tri[o];
          b.pos.push(p[0] - ORIGIN[0], p[1] - ORIGIN[1], (mirror ? -p[2] : p[2]) - ORIGIN[2]);
          b.nor.push(q[0], q[1], mirror ? -q[2] : q[2]);
        }
      }
    }
  }
}

// Weld, simplify and pack.
const positions = [];
const normals = [];
const indices = [];
const parts = [];
const materials = [];
const materialIndex = new Map();
const materialFor = (name) => {
  if (!materialIndex.has(name)) {
    const look = PALETTE.find(([re]) => re.test(name))[1];
    materialIndex.set(name, materials.length);
    materials.push({ name, ...look });
  }
  return materialIndex.get(name);
};

for (const [part, byMaterial] of [...buckets].sort(([a], [b]) => a.localeCompare(b))) {
  const groups = [];
  for (const [material, { pos, nor }] of byMaterial) {
    const seen = new Map();
    const vp = [], vn = [], ix = [];
    for (let i = 0; i < pos.length / 3; i++) {
      const key = `${pos[3 * i].toFixed(4)},${pos[3 * i + 1].toFixed(4)},${pos[3 * i + 2].toFixed(4)}|${nor.slice(3 * i, 3 * i + 3).map((c) => Math.round(c * 40)).join(',')}`;
      let k = seen.get(key);
      if (k === undefined) {
        k = vp.length / 3;
        seen.set(key, k);
        vp.push(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]);
        vn.push(nor[3 * i], nor[3 * i + 1], nor[3 * i + 2]);
      }
      ix.push(k);
    }
    let simplified = new Uint32Array(ix);
    if (ix.length > 600) {
      [simplified] = MeshoptSimplifier.simplify(new Uint32Array(ix), new Float32Array(vp), 3, 0, SIMPLIFY_ERROR, ['LockBorder']);
    }
    if (simplified.length === 0) continue;
    // Keep only the vertices still in use.
    const remap = new Map();
    const base = positions.length / 3;
    const start = indices.length;
    for (const k of simplified) {
      if (!remap.has(k)) {
        remap.set(k, base + remap.size);
        positions.push(vp[3 * k], vp[3 * k + 1], vp[3 * k + 2]);
        normals.push(...vn.slice(3 * k, 3 * k + 3).map((c) => Math.round(c * 127)));
      }
      indices.push(remap.get(k));
    }
    groups.push({ start, count: simplified.length, material: materialFor(material) });
  }
  parts.push({ name: part, groups });
}

const vertexCount = positions.length / 3;
const pad = (bytes) => (4 - (bytes % 4)) % 4;
const posBytes = Buffer.from(new Float32Array(positions).buffer);
const norBytes = Buffer.concat([Buffer.from(new Int8Array(normals).buffer), Buffer.alloc(pad(normals.length))]);
const idxBytes = Buffer.from(new Uint32Array(indices).buffer);
const bounds = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
for (let i = 0; i < positions.length; i += 3) {
  for (let c = 0; c < 3; c++) {
    bounds[0][c] = Math.min(bounds[0][c], positions[i + c]);
    bounds[1][c] = Math.max(bounds[1][c], positions[i + c]);
  }
}

await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'jwst.bin'), Buffer.concat([posBytes, norBytes, idxBytes]));
await writeFile(join(outDir, 'jwst.json'), `${JSON.stringify({
  source: 'NASA 3D Resources, "James Webb Space Telescope (A)"',
  units: 'metres, deployed; +Y away from the Sun (the sunshield\'s cold side), +X along the line of sight',
  origin: ORIGIN,
  bounds: bounds.map((b) => b.map((x) => Number(x.toFixed(3)))),
  vertexCount,
  indexCount: indices.length,
  // Layout of jwst.bin: Float32 positions, Int8 normals (×127, padded to 4 bytes), Uint32 indices.
  normalsOffset: posBytes.length,
  indicesOffset: posBytes.length + norBytes.length,
  materials,
  parts,
}, null, 1)}\n`);
const tri = (n) => `${Math.round(n / 1000)}k`;
console.log(`kept ${tri(kept)} triangles of ${tri(kept + skipped)} (${tri(skipped)} small fittings left out), simplified to ${tri(indices.length / 3)}`);
console.log(`${vertexCount} vertices, ${parts.length} parts, ${materials.length} materials, ${((posBytes.length + norBytes.length + idxBytes.length) / 1048576).toFixed(1)} MB`);
for (const p of parts) console.log(' ', p.name.padEnd(16), tri(p.groups.reduce((n, g) => n + g.count / 3, 0)));
