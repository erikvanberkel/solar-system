// Converts NASA's space shuttle and Hubble models (glTF) into the plain binary
// the app loads (see loadPartedModel), for the Discovery scenario:
//   models/discovery.*        the orbiter, its cargo doors and robot arm apart
//   models/shuttle-tank.*     the external tank
//   models/shuttle-booster.*  one solid rocket booster
//   models/hubble.*           Hubble, its solar wings and front door apart
// One-off dev tool with its own dependencies; from a scratch folder run
//   npm i @gltf-transform/core @gltf-transform/extensions draco3dgltf
//   node convert-shuttle-models.mjs <folder with the .glb files> <project>/models
//   python <project>/scripts/paint-discovery.py <project>/models    (the letters of 1990)
// Source: https://github.com/nasa/NASA-3D-Resources → 3D Models: Space Shuttle (D),
// Space Shuttle Parts, Space Shuttle Remote Manipulator System (Canadarm), Hubble
// Space Telescope (A). Files needed, by their own names: Space Shuttle (D).glb,
// "… door-prt.glb", "… door-stb.glb", "… eng.glb", "… rcs.glb", External tank.glb,
// Solid Rocket Booster.glb, Space Shuttle Remote Manipulator System (Canadarm).glb,
// Hubble Space Telescope (A).glb.
//
// NASA's models are in inches. Here all are in metres, +Y toward the shuttle's
// nose, +Z out of its cargo bay and +X to its right, with the origin on the
// axis of the bay: a part hangs where these axes say, whatever file it is in.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';

const [inDir, outDir] = process.argv.slice(2);
const INCH = 0.0254;
const SHUTTLE = 'Space Shuttle (D)';

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });

/** Reads a .glb; the doors name pictures that NASA's library does not hold, which are left out. */
async function read(name) {
  const file = await readFile(join(inDir, `${name}.glb`));
  const size = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + size).toString());
  if (!json.images?.some((i) => i.uri)) return io.readBinary(file);
  for (const key of ['images', 'textures', 'samplers']) delete json[key];
  for (const m of json.materials) {
    delete m.extensions;
    delete m.pbrMetallicRoughness?.baseColorTexture;
  }
  let head = Buffer.from(JSON.stringify(json));
  head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, ' ')]);
  const rest = file.subarray(20 + size), start = Buffer.from(file.subarray(0, 20));
  start.writeUInt32LE(20 + head.length + rest.length, 8);
  start.writeUInt32LE(head.length, 12);
  return io.readBinary(Buffer.concat([start, head, rest]));
}

const apply = (m, [x, y, z], w) => [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + w * m[12 + r]);

/** The model's triangles in its own world axes (inches): [{ material, corners: [{ p, n, uv }] }], and which connected piece each belongs to. */
function trianglesOf(doc) {
  const triangles = [], ids = new Map(), parent = [];
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m = node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), tex = prim.getAttribute('TEXCOORD_0'), idx = prim.getIndices();
      const count = idx ? idx.getCount() : pos.getCount();
      for (let i = 0; i < count; i += 3) {
        const corners = [0, 1, 2].map((k) => {
          const at = idx ? idx.getScalar(i + k) : i + k;
          const p = apply(m, pos.getElement(at, []), 1);
          const key = p.map((x) => x.toFixed(1)).join();
          if (!ids.has(key)) {
            ids.set(key, parent.length);
            parent.push(parent.length);
          }
          return { p, n: apply(m, nor.getElement(at, []), 0), uv: tex ? tex.getElement(at, []) : [0, 0], id: ids.get(key) };
        });
        parent[find(corners[0].id)] = find(corners[1].id);
        parent[find(corners[1].id)] = find(corners[2].id);
        triangles.push({ material: prim.getMaterial(), corners });
      }
    }
  }
  const pieces = new Map();
  for (const t of triangles) {
    const root = find(t.corners[0].id);
    if (!pieces.has(root)) pieces.set(root, { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] });
    t.piece = pieces.get(root);
    for (const { p } of t.corners) {
      p.forEach((x, k) => {
        t.piece.lo[k] = Math.min(t.piece.lo[k], x);
        t.piece.hi[k] = Math.max(t.piece.hi[k], x);
      });
    }
  }
  return triangles;
}

/** Collects triangles into named parts, and writes them as one model. */
function createWriter(name) {
  const parts = new Map(); // part → material index → triangles' vertex indices
  const materials = [], byMaterial = new Map(), textures = new Map();
  const positions = [], normals = [], uvs = [], seen = new Map();

  function materialFor(source, look = {}) {
    const key = typeof source === 'string' ? source : `${source.getName()}`;
    if (byMaterial.has(key)) return byMaterial.get(key);
    const texture = typeof source === 'string' ? null : source.getBaseColorTexture();
    let map = look.map ?? null;
    if (texture) {
      map = `${name}-${key.replace(/\W+/g, '-').toLowerCase()}.${texture.getMimeType().split('/')[1]}`;
      textures.set(map, texture.getImage());
    }
    materials.push({
      name: key,
      color: (look.color ?? source.getBaseColorFactor().slice(0, 3)).map((x) => Number(x.toFixed(4))),
      metalness: look.metalness ?? 0,
      roughness: look.roughness ?? 0.9,
      ...(map ? { map } : {}),
    });
    byMaterial.set(key, materials.length - 1);
    return materials.length - 1;
  }

  function add(part, material, corners) {
    if (!parts.has(part)) parts.set(part, new Map());
    const lists = parts.get(part);
    if (!lists.has(material)) lists.set(material, []);
    for (const { p, n, uv } of corners) {
      const l = Math.hypot(...n) || 1, q = n.map((x) => Math.round((127 * x) / l));
      const key = `${p.map((x) => x.toFixed(4)).join()}|${q.join()}|${uv.map((x) => x.toFixed(5)).join()}`;
      let index = seen.get(key);
      if (index === undefined) {
        index = positions.length / 3;
        seen.set(key, index);
        positions.push(...p);
        normals.push(...q);
        uvs.push(...uv);
      }
      lists.get(material).push(index);
    }
  }

  return {
    /** `place` turns a point in inches into the app's axes, still in inches; `partOf(triangle)` names its part, or null to leave it out; `lookOf(material name)` how it looks where NASA's own says too little. */
    take(triangles, { place, partOf, lookOf = () => ({}) }) {
      const origin = place([0, 0, 0]);
      for (const t of triangles) {
        const part = partOf(t);
        if (!part) continue;
        const corners = t.corners.map(({ p, n, uv }) => ({ p: place(p).map((x) => x * INCH), n: place(n).map((x, k) => x - origin[k]), uv }));
        add(part, materialFor(t.material, lookOf(t.material.getName())), corners);
      }
    },
    /** A box from `lo` to `hi` (metres). */
    box(part, materialName, look, lo, hi) {
      const material = materialFor(materialName, look);
      for (let axis = 0; axis < 3; axis++) {
        for (const side of [0, 1]) {
          const [a, b] = [(axis + 1) % 3, (axis + 2) % 3];
          const corner = (s, t) => {
            const p = [0, 0, 0], n = [0, 0, 0];
            p[axis] = side ? hi[axis] : lo[axis];
            p[a] = s ? hi[a] : lo[a];
            p[b] = t ? hi[b] : lo[b];
            n[axis] = side ? 1 : -1;
            return { p, n, uv: [s, t] };
          };
          const [p, q, r, s] = side ? [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)] : [corner(0, 0), corner(0, 1), corner(1, 1), corner(1, 0)];
          add(part, material, [p, q, r, p, r, s]);
        }
      }
    },
    async write({ source, units, extra = {} }) {
      const indices = [];
      const list = [...parts].map(([part, lists]) => ({
        name: part,
        groups: [...lists].map(([material, own]) => {
          const start = indices.length;
          for (const i of own) indices.push(i);
          return { start, count: own.length, material };
        }),
      }));
      const n = positions.length / 3;
      const pos = Buffer.from(new Float32Array(positions).buffer);
      const nor = Buffer.concat([Buffer.from(new Int8Array(normals).buffer), Buffer.alloc((4 - (normals.length % 4)) % 4)]);
      const tex = Buffer.from(new Float32Array(uvs).buffer);
      const idx = Buffer.from(new Uint32Array(indices).buffer);
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      positions.forEach((x, i) => {
        lo[i % 3] = Math.min(lo[i % 3], x);
        hi[i % 3] = Math.max(hi[i % 3], x);
      });
      await mkdir(outDir, { recursive: true });
      await writeFile(join(outDir, `${name}.bin`), Buffer.concat([pos, nor, tex, idx]));
      for (const [file, image] of textures) await writeFile(join(outDir, file), image);
      await writeFile(join(outDir, `${name}.json`), `${JSON.stringify({
        source,
        units,
        ...extra,
        bounds: [lo, hi].map((v) => v.map((x) => Number(x.toFixed(3)))),
        vertexCount: n,
        indexCount: indices.length,
        // Layout of the .bin: Float32 positions, Int8 normals (×127, padded to 4 bytes),
        // Float32 texture coordinates, Uint32 indices.
        normalsOffset: pos.length,
        uvsOffset: pos.length + nor.length,
        indicesOffset: pos.length + nor.length + tex.length,
        materials,
        parts: list,
      }, null, 1)}\n`);
      const size = hi.map((x, k) => (x - lo[k]).toFixed(1)).join(' × ');
      console.log(`${name}: ${size} m, ${indices.length / 3} triangles, ${((pos.length + nor.length + tex.length + idx.length) / 1024) | 0} KB, parts ${list.map((p) => p.name).join(', ')}; pictures ${[...textures.keys()].join(', ') || 'none'}`);
    },
  };
}

const AXES = 'metres; +Y toward the shuttle\'s nose, +Z out of its cargo bay, +X to its right; the origin is on the axis of the bay';
// The orbiter's file has x toward the nose, y to the left and z up.
const fromOrbiter = ([x, y, z]) => [-y, x, z];

// --- The orbiter, with its doors, engines and arm ---
{
  const writer = createWriter('discovery');
  const WHITE = { color: [0.82, 0.82, 0.8] };
  const looks = {
    'shut-bay-aft': WHITE, 'shut-bay-fwd': WHITE, 'fusolage aft fla': WHITE, 'OMS pods side': WHITE,
    'shut-glass': { color: [0.02, 0.02, 0.025], roughness: 0.3 },
    // Reinforced carbon, not the light grey of the file.
    'nose tip': { color: [0.16, 0.16, 0.165] },
    'cockpit side': { color: [0.1, 0.1, 0.1] },
    'belly flap': { color: [0.03, 0.03, 0.032] },
  };
  // The file is untidy in places. Some of each side carries the picture of the other, its letters in mirror
  // writing; four large triangles of the left side are taken for door latches; and two hatches in the belly
  // have the picture of the wings' tops.
  const orbiter = trianglesOf(await read(SHUTTLE));
  const materials = Object.fromEntries(orbiter.map((t) => [t.material.getName(), t.material]));
  const belly = orbiter.find((t) => t.material.getName() === 'belly').corners[0];
  for (const t of orbiter) {
    const name = t.material.getName(), heights = t.corners.map(({ p }) => p[2]);
    if (name === 'bay stb doorlatc' && Math.min(...heights) < -40) {
      t.material = materials['side prt'];
      // A side's picture lies flat on it.
      for (const corner of t.corners) corner.uv = [0.4079 + 0.0007904 * corner.p[0], 0.7434 + 0.0055055 * corner.p[2]];
    } else if (name === 'side prt' || name === 'side stb') {
      t.material = materials[t.corners.reduce((sum, { p }) => sum + p[1], 0) > 0 ? 'side prt' : 'side stb'];
    } else if (name === 'wingtop' && Math.max(...heights) < -125) {
      t.material = materials.belly;
      for (const corner of t.corners) corner.uv = belly.uv;
    }
  }
  writer.take(orbiter, { place: fromOrbiter, partOf: () => 'body', lookOf: (m) => looks[m] ?? {} });

  const doorLooks = {
    'shut-doors-top': WHITE, 'shut-doors-side': WHITE, 'doors edge': { color: [0.7, 0.7, 0.7] },
    // The radiators, silvered.
    'doors inside': { color: [0.5, 0.53, 0.56], metalness: 0.5, roughness: 0.35 },
  };
  for (const [file, part] of [['door-prt', 'doorLeft'], ['door-stb', 'doorRight']]) {
    writer.take(trianglesOf(await read(`${SHUTTLE} ${file}`)), { place: fromOrbiter, partOf: () => part, lookOf: (m) => doorLooks[m] ?? {} });
  }

  // The nozzles, by where the Shuttle's own drawings have them: three main engines, and the two in the pods.
  const nozzle = { 'eng out': { color: [0.2, 0.17, 0.15], metalness: 0.4 }, 'eng in': { color: [0.12, 0.1, 0.09] }, 'RCS out': { color: [0.2, 0.17, 0.15], metalness: 0.4 } };
  const hung = ([x, y, z], pitchDeg) => {
    const c = Math.cos((pitchDeg * Math.PI) / 180), s = Math.sin((pitchDeg * Math.PI) / 180);
    return ([px, py, pz]) => fromOrbiter([x + px * c + pz * s, y + py, z - px * s + pz * c]);
  };
  const main = trianglesOf(await read(`${SHUTTLE} eng`)), small = trianglesOf(await read(`${SHUTTLE} rcs`));
  for (const at of [[-520, 0, 52, -14], [-530, 53, -50, -9], [-530, -53, -50, -9]]) writer.take(main, { place: hung(at, at[3]), partOf: () => 'body', lookOf: (m) => nozzle[m] ?? {} });
  for (const at of [[-520, 88, 88, -12], [-520, -88, 88, -12]]) writer.take(small, { place: hung(at, at[3]), partOf: () => 'body', lookOf: (m) => nozzle[m] ?? {} });

  // The arm lies along the left sill, its shoulder forward. The file has it along z, shoulder at the low end.
  const SHOULDER = [321, 108, 45], ARM = { shoulder: -340, elbow: -100, wrist: 140, tip: 244.7 };
  const armPart = ({ piece: { lo, hi } }) => {
    const middle = (lo[2] + hi[2]) / 2;
    if (hi[2] < -330) return 'armShoulder';
    if (middle < ARM.elbow) return 'armUpper';
    return middle < 125 ? 'armLower' : 'armHand';
  };
  writer.take(trianglesOf(await read('Space Shuttle Remote Manipulator System (Canadarm)')), {
    place: ([x, y, z]) => fromOrbiter([SHOULDER[0] - (z - ARM.shoulder), SHOULDER[1] + (x - 529.2), SHOULDER[2] + (y + 96.5)]),
    partOf: armPart,
    lookOf: () => ({ roughness: 0.8 }),
  });
  const joint = (z) => fromOrbiter([SHOULDER[0] - (z - ARM.shoulder), SHOULDER[1], SHOULDER[2]]).map((x) => Number((x * INCH).toFixed(3)));
  await writer.write({
    source: 'NASA 3D Resources, "Space Shuttle (D)" and "Space Shuttle Remote Manipulator System (Canadarm)"',
    units: AXES,
    extra: { arm: Object.fromEntries(Object.entries(ARM).map(([name, z]) => [name, joint(z)])) },
  });
}

// --- The tank and a booster, each about its own axis, its middle at the origin ---
{
  // Of these files, x is toward the nose and y toward the orbiter.
  const alongside = ([x, y, z]) => [z, x, y];
  const tank = createWriter('shuttle-tank');
  tank.take(trianglesOf(await read('External tank')), { place: alongside, partOf: () => 'body' });
  await tank.write({ source: 'NASA 3D Resources, "Space Shuttle Parts": External tank', units: 'metres; +Y toward its nose, +Z toward the orbiter' });
  const booster = createWriter('shuttle-booster');
  booster.take(trianglesOf(await read('Solid Rocket Booster')), { place: alongside, partOf: () => 'body' });
  await booster.write({ source: 'NASA 3D Resources, "Space Shuttle Parts": Solid Rocket Booster', units: 'metres; +Y toward its nose' });
}

// --- Hubble: +Y the way it looks, the wings to either side along X ---
{
  const writer = createWriter('hubble');
  const upright = ([x, y, z]) => [x, y, z];
  // It is wrapped in silvered foil, far brighter than the file's pictures of it.
  const HUBBLE_FOIL = { color: [1.9, 1.9, 1.95], metalness: 0.25, roughness: 0.55 };
  const partOf = ({ piece: { lo, hi } }) => {
    if (hi[0] > 100 && lo[0] > 0) return 'wingRight';
    if (lo[0] < -100 && hi[0] < 0) return 'wingLeft';
    return lo[1] > 258 ? 'door' : 'body';
  };
  writer.take(trianglesOf(await read('Hubble Space Telescope (A)')), { place: upright, partOf, lookOf: () => HUBBLE_FOIL });
  // The wings it has had since 2002: stiff panels, a third shorter, 7.1 by 2.6 m each.
  const cells = { color: [0.035, 0.05, 0.12], metalness: 0.3, roughness: 0.4 }, frame = { color: [0.55, 0.55, 0.56], metalness: 0.4, roughness: 0.5 };
  for (const [part, side] of [['wingRightNow', 1], ['wingLeftNow', -1]]) {
    const x = (a, b) => (side === 1 ? [a, b] : [-b, -a]);
    const slab = (material, look, [x0, x1], [y0, y1], [z0, z1]) => writer.box(part, material, look, [x(x0, x1)[0], y0, z0], [x(x0, x1)[1], y1, z1]);
    slab('mast now', frame, [1.45, 5.6], [-0.74, -0.66], [-0.05, 0.05]);
    for (const [z0, z1] of [[-3.55, -1.82], [-1.76, -0.06], [0.06, 1.76], [1.82, 3.55]]) {
      slab('cells now', cells, [3.02, 5.58], [-0.69, -0.66], [z0, z1]);
      slab('backs now', frame, [3, 5.6], [-0.72, -0.69], [z0 - 0.02, z1 + 0.02]);
    }
  }
  await writer.write({ source: 'NASA 3D Resources, "Hubble Space Telescope (A)"; the wings of 2002 made for the app', units: 'metres; +Y the way it looks, its solar wings along X' });
}
