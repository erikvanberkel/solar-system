import * as THREE from 'three';
import { METRE } from './units.js';
import { createModelLight } from './modelShadow.js';
import { createHubble, createOrbiter } from './shuttleModel.js';
import { createEntryGlow } from './entryGlow.js';
import { addFill } from './fillLight.js';
import {
  STS31, armAt, attitudeAt, doorsAt, entryAt, hubbleAt, hubbleAxesAt, wingsAt,
} from '../astro/sts31.js';
import { jdFromUTC } from '../astro/time.js';
import { smoothstep } from '../scale.js';

const NEW_WINGS_JD = jdFromUTC(2002, 2, 7); // STS-109 gave Hubble the wings it still has
const LID_OPENED_JD = jdFromUTC(1990, 3, 27, 13, 46); // 8:46 in the morning in Houston, by the newspapers of that day

/** Something of the shuttle's flight that the world can hold (see createWorld's addObject): its group holds `craft`, in metres. */
function createCraftView({ id, name, color, light, radiusM, caster, update }) {
  const group = new THREE.Group();
  group.name = id;
  const craft = new THREE.Group();
  craft.scale.setScalar(METRE);
  group.add(craft);
  return {
    id, body: { name, color }, group, craft, modelLight: light, shadowCaster: { root: craft, ...caster },
    pickables: [], hidden: true, radiusKm: radiusM / 1000, update,
  };
}

/** Turns an object to `axes` ({ x, y, z }, unit vectors of the scene). */
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), basis = new THREE.Matrix4();
const face = (object, { x, y, z }) => object.quaternion.setFromRotationMatrix(basis.makeBasis(X.fromArray(x), Y.fromArray(y), Z.fromArray(z)));

/**
 * Discovery and Hubble as they were on STS-31, at their real size: two views
 * for the world, which pose themselves for the clock's time. Until it is let go
 * Hubble rides along with Discovery. `fill` is the strength of a soft light on both (see addFill).
 */
export function createDiscoveryAndHubble(models) {
  const light = createModelLight(), hubbleLight = createModelLight();
  const orbiter = createOrbiter(models.orbiter, light), hubble = createHubble(models.hubble, hubbleLight);
  // Aboard, Hubble stands in the same light and shadow as Discovery: another set of materials, for that light.
  const cargo = createHubble(models.hubble, light);
  const glow = createEntryGlow(orbiter.materials);
  const fill = addFill([...orbiter.materials, ...cargo.materials, ...hubble.materials]);

  const discoveryView = createCraftView({
    id: 'discovery', name: 'Discovery', color: '#8fd0ff', light, radiusM: orbiter.radius, caster: { centre: new THREE.Vector3(0, 0, 3), radius: 22.5 },
    update({ jd, timeS, camera }) {
      face(discoveryView.craft, attitudeAt(jd));
      orbiter.pose({ doors: doorsAt(jd), arm: armAt(jd) });
      cargo.root.visible = jd < STS31.released;
      if (cargo.root.visible) {
        const { at, tilt } = hubbleAt(jd);
        cargo.root.position.fromArray(at);
        cargo.root.rotation.set(tilt, 0, 0);
        cargo.pose({ wings: wingsAt(jd) });
      }
      const s = (jd - STS31.airMet) * 86400;
      const strength = smoothstep(40, 330, s) * (1 - smoothstep(850, 1250, s));
      glow.set({ strength, ahead: strength > 0 ? entryAt(jd).ahead : [0, 1, 0], seconds: timeS, camera });
    },
  });
  discoveryView.craft.add(orbiter.root, cargo.root);
  glow.group.scale.setScalar(METRE);
  discoveryView.group.add(glow.group);

  const hubbleView = createCraftView({
    id: 'hubble', name: 'Hubble', color: '#ffe0a3', light: hubbleLight, radiusM: hubble.radius, caster: { centre: new THREE.Vector3(), radius: 9.4 },
    update({ jd }) {
      hubbleView.craft.visible = jd >= STS31.released;
      face(hubbleView.craft, hubbleAxesAt(jd));
      hubble.pose({ wings: wingsAt(jd), lid: smoothstep(LID_OPENED_JD, LID_OPENED_JD + 0.01, jd), now: jd >= NEW_WINGS_JD });
    },
  });
  hubbleView.craft.add(hubble.root);
  return { discovery: discoveryView, hubble: hubbleView, fill };
}
