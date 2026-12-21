import * as THREE from 'three';
import { KM_PER_UNIT } from './units.js';

const METRE = 1 / 1000 / KM_PER_UNIT; // one metre in scene units

/**
 * A Mars rover as something the world can hold, from launch to its latest
 * drive: one view with two models, so it keeps one id all the way. In its
 * 'cruise' phase it shows the craft that flew it to Mars (`cruiseModel`), which
 * turns to point its +Y axis at a target, as createSpacecraftView's does. In
 * its 'ground' phase it shows the rover (`model`: origin where its wheels meet
 * the ground, +Y up, +Z forward, metres). The view's place is then the top of
 * the rover's mast, `mastM` above the ground: the rover hangs that far below
 * it, and grows from the ground up when it is drawn larger than life. The two
 * models are lit by one light (`model.light`, see createModelLight).
 */
export function createRoverView({ id, name, color, model, cruiseModel, mastM }) {
  const group = new THREE.Group();
  group.name = id;
  const stand = new THREE.Group(); // turned to the ground: +Y up, +Z the way the rover faces
  stand.add(model.mesh);
  model.mesh.position.set(0, -mastM * METRE, 0);
  group.add(stand, cruiseModel.mesh);

  let phase = 'cruise';
  let magnify = 1;
  function apply() {
    cruiseModel.mesh.visible = phase === 'cruise';
    stand.visible = phase === 'ground';
    cruiseModel.mesh.scale.setScalar(magnify * METRE);
    model.mesh.scale.setScalar(magnify * METRE);
  }
  apply();

  const y = new THREE.Vector3(), x = new THREE.Vector3(), z = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const NORTH = new THREE.Vector3(0, 1, 0);
  const casterOf = (m) => ({ root: m.mesh, centre: m.sphere.center, radius: m.sphere.radius });
  const casters = { cruise: casterOf(cruiseModel), ground: casterOf(model) };

  return {
    id,
    body: { name, color },
    group,
    get mesh() {
      return phase === 'cruise' ? cruiseModel.mesh : model.mesh;
    },
    modelLight: model.light,
    get shadowCaster() {
      return casters[phase];
    },
    pickables: [],
    /** Hidden objects get no label. */
    hidden: true,
    get radiusKm() {
      return ((phase === 'cruise' ? cruiseModel.radiusM : model.radiusM) * magnify) / 1000;
    },
    get phase() {
      return phase;
    },
    get magnify() {
      return magnify;
    },
    setTextureSet: async () => {},
    /** Shows the craft that flies to Mars ('cruise') or the rover ('ground'). */
    setPhase(next) {
      phase = next;
      apply();
    },
    /** Draws the model showing `m` times larger than life: the cruise craft about its centre, the rover from the ground up. */
    setMagnify(m) {
      magnify = m;
      apply();
    },
    /** In cruise: points the craft's +Y axis along dir (scene frame); roll is held against ecliptic north. */
    pointAt(dir) {
      y.copy(dir).normalize();
      z.copy(NORTH).addScaledVector(y, -NORTH.dot(y));
      if (z.lengthSq() < 1e-8) z.set(1, 0, 0).addScaledVector(y, -y.x);
      z.normalize();
      x.crossVectors(y, z);
      cruiseModel.mesh.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, z));
    },
    /** On the ground: stands the rover along `up`, facing `forward` (scene frame; forward need not be level). */
    place(up, forward) {
      y.copy(up).normalize();
      z.copy(forward).addScaledVector(y, -forward.dot(y)).normalize();
      x.crossVectors(y, z);
      stand.quaternion.setFromRotationMatrix(basis.makeBasis(x, y, z));
    },
    update() {},
  };
}
