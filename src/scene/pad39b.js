import * as THREE from 'three';
import { seededRandom } from '../astro/plume.js';
import { DECK_M } from '../astro/shuttleAscent.js';

const UP = new THREE.Vector3(0, 1, 0);

/** Many straight beams as one mesh: `list` holds [from, to, width] each, in metres. */
function createBeams(list, material) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, list.length);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), way = new THREE.Vector3(), size = new THREE.Vector3();
  const turn = new THREE.Quaternion(), at = new THREE.Matrix4();
  list.forEach(([from, to, width], i) => {
    way.subVectors(b.fromArray(to), a.fromArray(from));
    const long = way.length();
    turn.setFromUnitVectors(UP, way.divideScalar(long));
    mesh.setMatrixAt(i, at.compose(a.lerp(b, 0.5), turn, size.set(width, long, width)));
  });
  mesh.frustumCulled = false;
  return mesh;
}

/** The beams of a square tower of `floors`, each `rise` m high, round (x, z), `half` m to each side. */
function tower(x, z, base, half, floors, rise) {
  const beams = [], corners = [[-half, -half], [half, -half], [half, half], [-half, half]].map(([dx, dz]) => [x + dx, z + dz]);
  const top = base + floors * rise;
  for (const [cx, cz] of corners) beams.push([[cx, base, cz], [cx, top, cz], 0.55]);
  for (let f = 0; f <= floors; f++) {
    const y = base + f * rise;
    corners.forEach(([cx, cz], i) => {
      const [nx, nz] = corners[(i + 1) % 4];
      beams.push([[cx, y, cz], [nx, y, nz], 0.5]);
      if (f < floors) beams.push(f % 2 ? [[cx, y, cz], [nx, y + rise, nz], 0.28] : [[nx, y, nz], [cx, y + rise, cz], 0.28]);
    });
  }
  return beams;
}

/**
 * Launch Complex 39B round the shuttle, in metres from where it stands (x east,
 * y up, z south): the mound of the pad and the platform on it, the steel tower to
 * the west with the big service structure swung back, its lightning mast, and the
 * ball of the water tower. Roughly as it was, not to its plans.
 */
export function createPad() {
  const pad = new THREE.Group();
  const paint = (color, emissive) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, emissive });
  const concrete = paint(0x96918a, 0x24272a), steel = paint(0x7d7570, 0x1f2023), rust = paint(0x7b5145, 0x20191a), white = paint(0xb9bbb8, 0x2e3236), grey = paint(0x6f7378, 0x1c2024);
  const block = (material, [w, h, d], [x, y, z]) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    pad.add(mesh);
  };
  // The mound: steeper to the sides, a ramp to the south.
  const slope = (y, w, n, s) => [[-w, y, -n], [w, y, -n], [w, y, s], [-w, y, s]];
  const low = slope(0, 82, 74, 120), high = slope(6, 58, 50, 62), corners = [...low, ...high];
  const mound = new THREE.BufferGeometry();
  const faces = [[4, 7, 6], [4, 6, 5]];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; faces.push([i, 4 + i, 4 + j], [i, 4 + j, j]); }
  mound.setAttribute('position', new THREE.Float32BufferAttribute(faces.flatMap((f) => f.flatMap((k) => corners[k])), 3));
  mound.computeVertexNormals();
  const mesh = new THREE.Mesh(mound, concrete);
  mesh.material.side = THREE.DoubleSide;
  pad.add(mesh);
  // The mobile platform on its pedestals, over the flame trench.
  block(grey, [41, 7.2, 49], [0, DECK_M - 3.6, 4]);
  for (const x of [-16, 16]) for (const z of [-15, 4, 23]) block(steel, [3, 5, 3], [x, 8.4, z]);
  // The masts that feed the engines, on either side of the orbiter's tail.
  for (const x of [-7.6, 7.6]) block(white, [3.2, 9.6, 4.4], [x, DECK_M + 4.8, 14.5]);

  const X = -33, Z = -2; // the tower
  const base = 6, floors = 12, rise = 6.1, top = base + floors * rise;
  const beams = tower(X, Z, base, 6, floors, rise);
  for (let f = 1; f <= floors; f++) for (const dz of [-3, 0, 3]) beams.push([[X - 6, base + f * rise, Z + dz], [X + 6, base + f * rise, Z + dz], 0.3]);
  // The crane on top, and the arms to the shuttle, swung back.
  beams.push([[X, top, Z], [X, top + 6, Z], 1.6], [[X - 10, top + 6, Z], [X + 14, top + 6, Z], 1.1]);
  for (const [y, reach] of [[DECK_M + 27, 15], [DECK_M + 34, 13], [DECK_M + 50, 15]]) {
    for (const side of [-1.2, 1.2]) beams.push([[X, y, Z - 6 + side], [X - 2 + reach * 0.35, y, Z - 6 - reach + side], 0.45], [[X, y + 2.4, Z - 6 + side], [X - 2 + reach * 0.35, y + 2.4, Z - 6 - reach + side], 0.3]);
  }
  pad.add(createBeams(beams, rust));
  block(white, [2.4, 25, 2.4], [X, top + 12.5, Z]);
  // The service structure that closed round the cargo bay, turned away to the west.
  const back = [];
  for (const z of [4, 12, 20]) back.push(...tower(X - 24, z + 8, base + 6, 4, 9, 5));
  pad.add(createBeams(back, steel));
  block(grey, [11, 26, 17], [X - 18, base + 33, 20]);
  block(white, [6, 21, 7], [X - 11.2, base + 33, 20]);
  // The water that quietens the lift-off, 90 m up the pad.
  const ball = new THREE.Mesh(new THREE.SphereGeometry(8.6, 24, 16), white);
  ball.scale.y = 0.72;
  ball.position.set(64, 80, -78);
  const legs = [];
  for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; legs.push([[64 + 8 * Math.cos(a), 0, -78 + 8 * Math.sin(a)], [64 + 6 * Math.cos(a), 78, -78 + 6 * Math.sin(a)], 0.7]); }
  pad.add(ball, createBeams([...legs, [[64, 0, -78], [64, 78, -78], 1.6]], white));
  // Sheds, tanks and pipes on the flat round it.
  const random = seededRandom(31), sheds = [];
  for (let k = 0; k < 26; k++) {
    const a = random() * 2 * Math.PI, r = 125 + 110 * random(), h = 3 + 5 * random();
    if (Math.sin(a) > 0.35) continue; // not before the camera
    sheds.push([[r * Math.cos(a), 0, r * Math.sin(a)], [r * Math.cos(a), h, r * Math.sin(a)], 5 + 8 * random()]);
  }
  pad.add(createBeams(sheds, concrete));
  return pad;
}
