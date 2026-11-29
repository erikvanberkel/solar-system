import * as THREE from 'three';

// Hinges and slides of NASA's JWST model, in the model's own frame (metres,
// deployed; +Y away from the Sun, +X along the line of sight). Each entry
// says how far a part moves from its deployed place to where it rode at launch.
const DTA_STROKE_M = 1.22; // the tower pushed the telescope 48 in (1.22 m) away from the spacecraft
const BOOM_ROOT_Z = 1.88; // where each mid-boom's telescoping section starts
const BOOM_TIP_Z = 7.39;
const BOOM_STOWED = 0.08; // retracted length, as a fraction
const PALLET_HALF_WIDTH = 1.2; // the folded membranes sit within the pallets
const LAYER_SLACK_DROP = 0.85; // before tensioning, the layers lie this close (fraction) to layer 1

const HINGES = {
  // Folded up against the spacecraft's aft face as a short stack.
  solarArray: { pivot: [-1.45, 0.42, 0], axis: [0, 0, 1], stowedDeg: -70, stowedScaleX: 0.25 },
  antenna: { pivot: [-1.05, 0.55, 1.5], axis: [1, 0, 0], stowedDeg: -100 },
  // The pallets stand up in front of and behind the telescope (deployed, they slope 4° down and 21° up);
  // their hinge linkages also carry them outward, clear of the folded secondary mirror struts.
  fwdPallet: { pivot: [2.25, 1.35, 0], axis: [0, 0, 1], stowedDeg: 91, stowedOffset: [1.5, 0, 0] },
  aftPallet: { pivot: [-2.0, 1.45, 0], axis: [0, 0, 1], stowedDeg: -66, stowedOffset: [-0.3, 0, 0] },
  flap: { pivot: [-10.5, 4.43, 0], axis: [0, 0, 1], stowedDeg: 92 },
  smssBottom: { pivot: [1.38, 3.5, 0], axis: [0, 0, 1], stowedDeg: 65 },
  // The wing hinges turn 103° from stowed to deployed (Reynolds et al., ESMATS 2004).
  wingPort: { pivot: [0.75, 0, -1.55], axis: [0, 1, 0], stowedDeg: 103 },
  wingStarboard: { pivot: [0.75, 0, 1.55], axis: [0, 1, 0], stowedDeg: -103 },
};
// The upper secondary-mirror strut: hinged at the top of the primary (A) with a knee (K) that locks straight.
const SMSS_TOP_HINGE = [1.2, 10.2];
const SMSS_KNEE = [4.45, 8.55];
const SMSS_MIRROR = [8.3, 6.75]; // where the upper strut meets the secondary mirror

const DEG = Math.PI / 180;

/** The model's parts as three.js meshes sharing one set of buffers. */
export async function loadJwstModel(baseUrl) {
  const [header, buffer] = await Promise.all([
    fetch(`${baseUrl}.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${baseUrl}.json: HTTP ${r.status}`)))),
    fetch(`${baseUrl}.bin`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${baseUrl}.bin: HTTP ${r.status}`)))),
  ]);
  const position = new THREE.BufferAttribute(new Float32Array(buffer, 0, 3 * header.vertexCount), 3);
  const normal = new THREE.BufferAttribute(new Int8Array(buffer, header.normalsOffset, 3 * header.vertexCount), 3, true);
  const index = new THREE.BufferAttribute(new Uint32Array(buffer, header.indicesOffset, header.indexCount), 1);
  const materials = header.materials.map((m) => {
    const color = new THREE.Color(m.color[0], m.color[1], m.color[2]);
    return new THREE.MeshStandardMaterial({
      color,
      metalness: m.metalness,
      roughness: m.roughness,
      // The telescope lives on the shadowed side of its own sunshield; a fill keeps it readable.
      emissive: color.clone().multiplyScalar(0.12),
      side: THREE.DoubleSide,
    });
  });
  const parts = new Map();
  for (const part of header.parts) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', position);
    geometry.setAttribute('normal', normal);
    geometry.setIndex(index);
    for (const g of part.groups) geometry.addGroup(g.start, g.count, g.material);
    const mesh = new THREE.Mesh(geometry, materials);
    mesh.name = part.name;
    mesh.frustumCulled = false;
    parts.set(part.name, mesh);
  }
  const [lo, hi] = header.bounds;
  return { parts, origin: header.origin, radiusM: 0.5 * Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), materials };
}

/**
 * Builds the articulated telescope: a group whose pose follows a deployment
 * state (see pose()). The telescope (OTE) rides on the tower; everything else
 * hangs off the spacecraft.
 */
export function createJwstRig(model) {
  const o = model.origin;
  const local = (p) => new THREE.Vector3(p[0] - o[0], p[1] - o[1], p[2] - o[2]);
  const root = new THREE.Group();
  const ote = new THREE.Group();
  root.add(ote);

  const get = (name) => model.parts.get(name);
  const OTE_PARTS = new Set(['ote', 'smssBottom', 'smssTop1', 'smssTop2', 'wingPort', 'wingStarboard']);
  for (const [name, mesh] of model.parts) {
    mesh.matrixAutoUpdate = false;
    (OTE_PARTS.has(name) ? ote : root).add(mesh);
  }

  const m = new THREE.Matrix4();
  const t1 = new THREE.Matrix4();
  const t2 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const axisV = new THREE.Vector3();

  /** Matrix that rotates by `angle` about `axis` through `pivot` (a Vector3), then scales along x about it. */
  function hingeMatrix(out, pivot, axis, angle, scaleX = 1) {
    t1.makeTranslation(-pivot.x, -pivot.y, -pivot.z);
    out.makeScale(scaleX, 1, 1).multiply(t1);
    q.setFromAxisAngle(axisV.set(axis[0], axis[1], axis[2]), angle);
    out.premultiply(t2.makeRotationFromQuaternion(q));
    out.premultiply(t1.makeTranslation(pivot.x, pivot.y, pivot.z));
    return out;
  }

  const pivots = Object.fromEntries(Object.entries(HINGES).map(([k, h]) => [k, local(h.pivot)]));
  function setHinge(name, deployed, mesh = get(name), parent) {
    const h = HINGES[name];
    const s = 1 - deployed;
    hingeMatrix(mesh.matrix, pivots[name], h.axis, h.stowedDeg * DEG * s, 1 + ((h.stowedScaleX ?? 1) - 1) * s);
    if (h.stowedOffset) mesh.matrix.premultiply(t1.makeTranslation(h.stowedOffset[0] * s, h.stowedOffset[1] * s, h.stowedOffset[2] * s));
    if (parent) mesh.matrix.premultiply(parent);
  }

  // The secondary mirror's upper strut, solved as a two-link chain in the x–y plane.
  const A = [SMSS_TOP_HINGE[0] - o[0], SMSS_TOP_HINGE[1] - o[1]];
  const K0 = [SMSS_KNEE[0] - o[0], SMSS_KNEE[1] - o[1]];
  const C0 = [SMSS_MIRROR[0] - o[0], SMSS_MIRROR[1] - o[1]];
  const L1 = Math.hypot(K0[0] - A[0], K0[1] - A[1]);
  const L2 = Math.hypot(C0[0] - K0[0], C0[1] - K0[1]);
  const angle = (from, to) => Math.atan2(to[1] - from[1], to[0] - from[0]);
  const rotZAbout = (out, px, py, a) => {
    out.makeTranslation(-px, -py, 0);
    out.premultiply(t2.makeRotationZ(a));
    return out.premultiply(t1.makeTranslation(px, py, 0));
  };
  function poseSmss(deployed) {
    const B = pivots.smssBottom;
    const a = HINGES.smssBottom.stowedDeg * DEG * (1 - deployed);
    rotZAbout(get('smssBottom').matrix, B.x, B.y, a);
    // Where the secondary mirror end of the upper strut now is.
    const c = Math.cos(a), s = Math.sin(a);
    const C = [B.x + (C0[0] - B.x) * c - (C0[1] - B.y) * s, B.y + (C0[0] - B.x) * s + (C0[1] - B.y) * c];
    // Knee: the intersection of two circles, on the same side of A–C as when deployed.
    const d = Math.min(L1 + L2 - 1e-6, Math.max(Math.abs(L1 - L2) + 1e-6, Math.hypot(C[0] - A[0], C[1] - A[1])));
    const base = angle(A, C);
    const along = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
    const off = Math.sqrt(Math.max(0, L1 * L1 - along * along));
    const side = Math.sign((C0[0] - A[0]) * (K0[1] - A[1]) - (C0[1] - A[1]) * (K0[0] - A[0])) || 1;
    const K = [
      A[0] + along * Math.cos(base) - side * off * Math.sin(base),
      A[1] + along * Math.sin(base) + side * off * Math.cos(base),
    ];
    rotZAbout(get('smssTop1').matrix, A[0], A[1], angle(A, K) - angle(A, K0));
    // Second link: turn about its knee end, then carry the knee to its new place.
    const top2 = get('smssTop2').matrix;
    rotZAbout(top2, K0[0], K0[1], angle(K, C) - angle(K0, C0));
    top2.premultiply(t1.makeTranslation(K[0] - K0[0], K[1] - K0[1], 0));
  }

  const layerMean = [1, 2, 3, 4, 5].map((n) => {
    const g = get(`layer${n}Port`).geometry;
    let sum = 0, count = 0;
    const pos = g.attributes.position;
    for (const group of g.groups) {
      for (let i = group.start; i < group.start + group.count; i++) {
        sum += pos.getY(g.index.getX(i));
        count++;
      }
    }
    return sum / count;
  });

  /**
   * Poses the telescope. `state` holds deployment fractions (0 stowed, 1 deployed):
   * solarArray, antenna, fwdPallet, aftPallet, tower, flap, covers, boomPort,
   * boomStarboard, layers [5], smss, wingPort, wingStarboard.
   */
  function pose(state) {
    const identity = (mesh) => mesh.matrix.identity();
    identity(get('bus'));
    setHinge('solarArray', state.solarArray);
    setHinge('antenna', state.antenna);
    setHinge('fwdPallet', state.fwdPallet);
    setHinge('aftPallet', state.aftPallet);
    // The flap folds against its pallet and rides on it.
    const aft = get('aftPallet').matrix;
    setHinge('flap', state.flap, get('flap'), aft);

    // Tower: the telescope rises, the tower's tube lengthens.
    const lift = -DTA_STROKE_M * (1 - state.tower);
    ote.position.set(0, lift, 0);
    const towerBase = 1.6 - o[1];
    const towerHeight = 2.07;
    get('tower').matrix.makeTranslation(0, towerBase, 0)
      .multiply(m.makeScale(1, (towerHeight + lift) / towerHeight, 1))
      .multiply(t1.makeTranslation(0, -towerBase, 0));

    // Mid-booms telescope outward and pull the folded membranes with them.
    for (const [side, sign, p] of [['Port', -1, state.boomPort], ['Starboard', 1, state.boomStarboard]]) {
      const ext = BOOM_STOWED + (1 - BOOM_STOWED) * p;
      const root0 = sign * BOOM_ROOT_Z - o[2];
      get(`boom${side}`).matrix.makeTranslation(0, 0, root0)
        .multiply(m.makeScale(1, 1, ext))
        .multiply(t1.makeTranslation(0, 0, -root0));
      const reach = (BOOM_ROOT_Z + (BOOM_TIP_Z - BOOM_ROOT_Z) * ext) / BOOM_TIP_Z;
      const width = Math.max(PALLET_HALF_WIDTH / BOOM_TIP_Z, reach);
      for (let n = 1; n <= 5; n++) {
        const layer = get(`layer${n}${side}`);
        layer.visible = state.covers > 0;
        // Before tensioning the layers lie bunched together near layer 1.
        const drop = -(layerMean[n - 1] - layerMean[0]) * LAYER_SLACK_DROP * (1 - state.layers[n - 1]);
        const sag = -0.25 * (1 - state.layers[n - 1]) * Math.min(1, p * 1.5);
        layer.matrix.makeTranslation(0, drop + sag, 0).multiply(m.makeScale(1, 1, width));
      }
    }

    poseSmss(state.smss);
    setHinge('wingPort', state.wingPort);
    setHinge('wingStarboard', state.wingStarboard);
    root.updateMatrixWorld(true);
  }

  return { root, ote, pose };
}

/** Every part folded, as at launch. */
export const STOWED = {
  solarArray: 0, antenna: 0, fwdPallet: 0, aftPallet: 0, tower: 0, flap: 0, covers: 0,
  boomPort: 0, boomStarboard: 0, layers: [0, 0, 0, 0, 0], smss: 0, wingPort: 0, wingStarboard: 0,
};
