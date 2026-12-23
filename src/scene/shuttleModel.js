import * as THREE from 'three';
import { createModelMaterial, loadModelBuffers, loadModelMaps } from './spacecraft.js';

const DEG = Math.PI / 180;

/**
 * Loads a model made of named parts that move on their own (see
 * scripts/convert-shuttle-models.mjs). `build(light)` makes its meshes, lit by
 * `light` (see createModelLight), as often as it is asked: they share the
 * points and the pictures. It gives { parts (name → mesh), materials }.
 */
async function loadPartedModel(baseUrl) {
  const { header, position, normal, uv, index } = await loadModelBuffers(baseUrl);
  const maps = await loadModelMaps(baseUrl, header);
  return {
    header,
    build(light) {
      const materials = header.materials.map((m, i) => createModelMaterial(m, maps[i], light));
      const parts = new Map(header.parts.map(({ name, groups }) => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', position);
        geometry.setAttribute('normal', normal);
        geometry.setAttribute('uv', uv);
        geometry.setIndex(index);
        for (const g of groups) geometry.addGroup(g.start, g.count, g.material);
        const mesh = new THREE.Mesh(geometry, materials);
        mesh.name = name;
        mesh.frustumCulled = false; // its sphere would be worked out from every part's points
        return [name, mesh];
      }));
      return { parts, materials };
    },
  };
}

let craft = null;
/** Discovery, Hubble, and Discovery's tank and booster, loaded once: { orbiter, hubble, tank, booster }, each as loadPartedModel gives it. */
export function loadShuttleModels() {
  craft ??= Promise.all(['discovery', 'hubble', 'shuttle-tank', 'shuttle-booster'].map((name) => loadPartedModel(`models/${name}`)))
    .then(([orbiter, hubble, tank, booster]) => ({ orbiter, hubble, tank, booster }))
    .catch((err) => { craft = null; throw err; });
  return craft;
}

const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

/** Places a mesh, once it is turned and scaled, so that what rests at `rest` is at `at`. */
const pin = (mesh, rest, at) => mesh.position.copy(rest).multiply(mesh.scale).applyQuaternion(mesh.quaternion).negate().add(at);

/** Turns a mesh by `angle` round `axis` through `pivot`. */
function hinge(mesh, pivot, axis, angle) {
  mesh.quaternion.setFromAxisAngle(axis, angle);
  pin(mesh, pivot, pivot);
}

const DOOR_HINGE = { left: new THREE.Vector3(-2.718, 0, 0.483), right: new THREE.Vector3(2.718, 0, 0.483) };
const DOOR_OPEN = 175.5 * DEG;
const STOWED_WAY = new THREE.Vector3(0, -1, 0); // the arm lies folded out straight toward the tail

/**
 * Discovery, in metres: +Y its nose, +Z out of its cargo bay, +X its right wing.
 * `pose({ doors, arm })` moves its cargo-bay doors and its robot arm (as doorsAt and armAt in sts31.js give them).
 */
export function createOrbiter(model, light) {
  const { parts, materials } = model.build(light);
  const root = new THREE.Group();
  root.add(...parts.values());
  const rest = Object.fromEntries(Object.entries(model.header.arm).map(([joint, p]) => [joint, new THREE.Vector3(...p)]));
  const from = new THREE.Vector3(), way = new THREE.Vector3();
  /** Lays a boom that rests at joint `a` from the place `p` toward `q`. */
  function lay(mesh, a, p, q) {
    way.fromArray(q).sub(from.fromArray(p)).normalize();
    mesh.quaternion.setFromUnitVectors(STOWED_WAY, way);
    pin(mesh, rest[a], from);
  }
  return {
    root,
    materials,
    radius: 20.5,
    pose({ doors, arm }) {
      hinge(parts.get('doorLeft'), DOOR_HINGE.left, Y, -DOOR_OPEN * doors.left);
      hinge(parts.get('doorRight'), DOOR_HINGE.right, Y, DOOR_OPEN * doors.right);
      lay(parts.get('armUpper'), 'shoulder', arm.shoulder, arm.elbow);
      lay(parts.get('armLower'), 'elbow', arm.elbow, arm.wrist);
      lay(parts.get('armHand'), 'wrist', arm.wrist, arm.tip);
    },
  };
}

const MAST = { left: new THREE.Vector3(-1.448, -0.699, 0), right: new THREE.Vector3(1.448, -0.699, 0) };
const LID_HINGE = new THREE.Vector3(0, 6.58, -1.47); // its straight edge
const LID_OPEN = -105 * DEG;

/**
 * Hubble, in metres: +Y the way it looks, its wings to either side along X.
 * `pose({ wings, lid, now })` moves its first wings (as wingsAt in sts31.js
 * gives them) and the lid over its mirror (0 shut, 1 open); `now` gives it the
 * stiff wings it has had since 2002.
 */
export function createHubble(model, light) {
  const { parts, materials } = model.build(light);
  const root = new THREE.Group();
  root.add(...parts.values());
  const turn = new THREE.Quaternion(), swing = new THREE.Quaternion();
  const ALONG = new THREE.Vector3(1, 0, 0);
  function wing(mesh, mast, side, out, unrolled) {
    // The blankets run along its body once out; swung in, the masts lie against it.
    turn.setFromAxisAngle(ALONG, 90 * DEG);
    swing.setFromAxisAngle(Z, side * 90 * DEG * (1 - out));
    mesh.quaternion.copy(swing).multiply(turn);
    mesh.scale.set(1, 1, Math.max(0.03, unrolled));
    pin(mesh, mast, mast);
  }
  return {
    root,
    materials,
    radius: 9.2,
    pose({ wings, lid = 0, now = false }) {
      for (const [name, mast, side, out] of [['wingLeft', MAST.left, -1, wings.left], ['wingRight', MAST.right, 1, wings.right]]) {
        const mesh = parts.get(name);
        mesh.visible = !now;
        wing(mesh, mast, side, wings.swing, out);
        const later = parts.get(`${name}Now`);
        later.visible = now;
        wing(later, mast, side, 1, 1);
      }
      hinge(parts.get('door'), LID_HINGE, ALONG, LID_OPEN * lid);
    },
  };
}
