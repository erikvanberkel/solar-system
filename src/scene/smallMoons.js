import * as THREE from 'three';
import { BODY_BY_ID, SMALL_MOONS } from '../data/bodies.js';
import { lerpLog, systemDistanceKm } from '../scale.js';
import { drawnMoons, ringsOn, ringsShow, dotsOpacity, pickableCount, nearestDot } from './smallMoonRules.js';
import { createTag, fitTag, MOON_MIN_SEPARATION_PX } from './labels.js';
import { screenRadiusPx } from './screen.js';
import { KM_PER_UNIT } from './units.js';

// Each small moon too small to see is marked by an open ring, the motif of a label's ring
// but smaller and unnamed, so it is not taken for a star.
const RING_COLOR = '#9aa3ad';
const RING_ACROSS_PX = 5;
const RING_STROKE_PX = 1;
const RING_SQUARE_PX = 7; // the square each ring is drawn in, with room for its soft edge
const RING_OPACITY = 0.75;
const RING_UP_TO_PX = 3; // a moon whose rock is bigger than this on screen (radius) shows as the rock alone
const ROCK_COLOR = '#8a8a86';
const ROCK_LUMPS = 0.18; // each corner of the shape pushed in or out by up to this share of the radius
const ROCK_SEED = 2026;

// Each planet's small moons, and the farthest of their average distances.
const SYSTEMS = new Map();
for (const m of SMALL_MOONS) {
  if (!SYSTEMS.has(m.parent)) SYSTEMS.set(m.parent, { moons: [], farKm: 0 });
  const system = SYSTEMS.get(m.parent);
  system.moons.push(m);
  system.farKm = Math.max(system.farKm, m.catalog.orbit.aKm);
}
const CAPACITY = Math.max(...[...SYSTEMS.values()].map((s) => s.moons.length));

/** How far out a planet's small moons are shown at scale t, km. */
function systemShownKm(planetId, t) {
  const { farKm } = SYSTEMS.get(planetId);
  return lerpLog(systemDistanceKm(planetId, farKm) ?? farKm, farKm, t);
}

/** A text's 32-bit hash (FNV-1a), to seed what belongs to one moon. */
function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Numbers in [0, 1) from a seed, the same ones every time (mulberry32). */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The one rough shape every rock shares, of radius about 1: an icosahedron
 * whose corners are pushed in or out by a fixed noise, a sum of waves across
 * the sphere, broad lumps with smaller ones on them. The push depends only on
 * the direction, so corners shared by several faces stay together.
 */
function rockGeometry() {
  const random = seeded(ROCK_SEED);
  const waves = [];
  for (const [count, frequency, amplitude] of [[3, 1.5, 1], [4, 3, 0.5], [5, 6, 0.25]]) {
    for (let k = 0; k < count; k++) {
      const axis = new THREE.Vector3(2 * random() - 1, 2 * random() - 1, 2 * random() - 1).normalize();
      waves.push({ axis, frequency: frequency * (0.8 + 0.4 * random()), phase: 2 * Math.PI * random(), amplitude });
    }
  }
  const geometry = new THREE.IcosahedronGeometry(1, 2);
  const p = geometry.attributes.position;
  const v = new THREE.Vector3();
  const noise = new Float64Array(p.count);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    for (const w of waves) noise[i] += w.amplitude * Math.sin(w.frequency * v.dot(w.axis) + w.phase);
  }
  const most = Math.max(...noise.map(Math.abs));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).multiplyScalar(1 + (ROCK_LUMPS * noise[i]) / most);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * The ring, white (the material gives it its colour), drawn at the screen's own
 * pixels: one texel to a pixel, sampled as it is, so it stays crisp.
 */
function ringTexture(pixelRatio) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.max(1, Math.round(RING_SQUARE_PX * pixelRatio));
  const ctx = canvas.getContext('2d');
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = RING_STROKE_PX * pixelRatio;
  ctx.beginPath();
  ctx.arc(canvas.width / 2, canvas.width / 2, ((RING_ACROSS_PX - RING_STROKE_PX) / 2) * pixelRatio, 0, 2 * Math.PI);
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  return texture;
}

/** Each small moon's rock is the shared shape turned its own way: an axis and an angle seeded from its id. */
const TURNS = new Map(
  SMALL_MOONS.map((m) => {
    const random = seeded(hash(m.id));
    const axis = new THREE.Vector3(2 * random() - 1, 2 * random() - 1, 2 * random() - 1).normalize();
    return [m.id, new THREE.Quaternion().setFromAxisAngle(axis, 2 * Math.PI * random())];
  }),
);

/**
 * The small moons of the system the view is in (see smallMoonRules.js): a
 * small ring marking each moon too small on screen to see, a rough grey rock
 * at each one's size, and the name of the one pointed at or in focus. Two draw
 * calls, however many moons. Pointing at a ring names it; `pickAt` says which
 * moon a click lands on.
 */
export function createSmallMoons({ scene, world, camera, domElement, onPick }) {
  const group = new THREE.Group();
  group.name = 'small-moons';
  scene.add(group);

  const ringPositions = new Float32Array(3 * CAPACITY);
  const ringGeometry = new THREE.BufferGeometry();
  ringGeometry.setAttribute('position', new THREE.BufferAttribute(ringPositions, 3).setUsage(THREE.DynamicDrawUsage));
  ringGeometry.setDrawRange(0, 0);
  // Not scaled with distance; seen through, and hidden behind a planet as anything else is.
  const ringMaterial = new THREE.PointsMaterial({
    color: RING_COLOR, sizeAttenuation: false, transparent: true, depthWrite: false,
  });
  const rings = new THREE.Points(ringGeometry, ringMaterial);
  rings.frustumCulled = false;
  group.add(rings);
  let ringPixelRatio = 0; // what the ring's picture was drawn for

  /** Draws the ring for the screen's pixel ratio, at one texel to a pixel. */
  function fitRing(pixelRatio) {
    ringPixelRatio = pixelRatio;
    ringMaterial.map?.dispose();
    ringMaterial.map = ringTexture(pixelRatio);
    // three.js draws a point `size` × pixel ratio pixels across: as many as the picture has.
    ringMaterial.size = ringMaterial.map.image.width / pixelRatio;
    ringMaterial.needsUpdate = true;
  }

  const rocks = new THREE.InstancedMesh(
    rockGeometry(),
    new THREE.MeshStandardMaterial({ color: ROCK_COLOR, roughness: 1, metalness: 0, flatShading: true }),
    CAPACITY,
  );
  rocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rocks.count = 0;
  rocks.frustumCulled = false;
  group.add(rocks);

  // What was drawn last, for pointing: ids, places (scene units from the origin) and radii.
  // The moon in focus comes first; only the first `pickable` can be pointed at.
  const drawnIds = new Array(CAPACITY);
  const drawnPos = new Float64Array(3 * CAPACITY);
  const drawnRadius = new Float64Array(CAPACITY);
  let drawn = 0;
  let pickable = 0;
  let planetId = null; // the planet of the moons drawn
  let focusId = null;
  let focusRadius = 0; // scene units

  /** Where a moon is in the drawn lists, or Infinity if it was not drawn. */
  function drawnAt(id) {
    for (let i = 0; i < drawn; i++) if (drawnIds[i] === id) return i;
    return Infinity;
  }

  const matrix = new THREE.Matrix4();
  const place = new THREE.Vector3();
  const size = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const ORIGIN = new THREE.Vector3(); // where the focus is

  /** Is point p hidden from the camera behind the sphere (centre, radius)? All in scene units. */
  function hiddenBehind(p, centre, radius) {
    a.copy(p).sub(camera.position);
    b.copy(camera.position).sub(centre);
    const A = a.dot(a);
    const B = 2 * b.dot(a);
    const C = b.dot(b) - radius * radius;
    const disc = B * B - 4 * A * C;
    if (disc < 0) return false;
    const s = (-B - Math.sqrt(disc)) / (2 * A);
    return s > 0 && s < 1;
  }

  // Reused for pointing, so moving the pointer makes no garbage per moon.
  const pool = Array.from({ length: CAPACITY }, () => ({ id: null, x: 0, y: 0, radiusPx: 0 }));
  const candidates = [];

  /** The small moon under the pointer, or null: of those drawn and not hidden behind their planet or the focus. */
  function pickAt(clientX, clientY) {
    if (!pickable) return null;
    const rect = domElement.getBoundingClientRect();
    const planet = world.views.get(planetId);
    const planetRadius = world.radiusKm(planetId) / KM_PER_UNIT;
    candidates.length = 0;
    for (let i = 0; i < pickable; i++) {
      place.fromArray(drawnPos, 3 * i);
      if (hiddenBehind(place, planet.group.position, planetRadius)) continue;
      if (drawnIds[i] !== focusId && hiddenBehind(place, ORIGIN, focusRadius)) continue;
      const distance = camera.position.distanceTo(place);
      place.project(camera);
      if (place.z > 1) continue; // behind the camera
      const dot = pool[candidates.length];
      dot.id = drawnIds[i];
      dot.x = (place.x * 0.5 + 0.5) * rect.width;
      dot.y = (-place.y * 0.5 + 0.5) * rect.height;
      dot.radiusPx = screenRadiusPx(drawnRadius[i], distance, camera.fov, rect.height);
      candidates.push(dot);
    }
    return nearestDot({ x: clientX - rect.left, y: clientY - rect.top, dots: candidates });
  }

  // Pointing at a moon names it; a drag, or leaving the view, stops that.
  let hoverId = null;
  domElement.addEventListener('pointermove', (e) => {
    hoverId = e.buttons ? null : pickAt(e.clientX, e.clientY);
  });
  domElement.addEventListener('pointerdown', () => {
    hoverId = null;
  });
  domElement.addEventListener('pointerleave', () => {
    hoverId = null;
  });

  // Name tags, made for the moons named now and removed (with their markup) when no longer.
  const tags = new Map();
  function tagsFor(...ids) {
    for (const [id, tag] of tags) {
      if (ids.includes(id)) continue;
      group.remove(tag);
      tags.delete(id);
    }
    for (const id of ids) {
      if (!id || tags.has(id)) continue;
      const body = BODY_BY_ID[id];
      const tag = createTag({ name: body.name, color: body.color, onPick: () => onPick(id), canvas: domElement });
      tags.set(id, tag);
      group.add(tag);
    }
  }

  /** On-screen pixels between two points in scene units. */
  function screenGap(p, q) {
    a.copy(p).project(camera);
    b.copy(q).project(camera);
    return Math.hypot(((a.x - b.x) * domElement.clientWidth) / 2, ((a.y - b.y) * domElement.clientHeight) / 2);
  }

  return {
    get hoverId() {
      return hoverId;
    },
    pickAt,

    /**
     * Draws this frame's small moons, where the world has them (world.positionKm);
     * call after world.place, so the camera and the planets are where they are drawn.
     * `frame`: { t, focusId, cameraDistanceKm, scenarioRunning, labelsVisible, uiHidden, originKm, pixelRatio }.
     */
    update(frame) {
      const { t, cameraDistanceKm, scenarioRunning, labelsVisible, uiHidden, originKm, pixelRatio } = frame;
      if (pixelRatio !== ringPixelRatio) fitRing(pixelRatio);
      focusId = frame.focusId;
      focusRadius = world.radiusKm(focusId) / KM_PER_UNIT;
      const { rocks: rocksOf, always } = drawnMoons({ focusId, scenarioRunning });
      const system = SYSTEMS.get(rocksOf);
      const strength = system && ringsOn({ scenarioRunning, labelsVisible, uiHidden })
        ? dotsOpacity({ cameraDistanceKm, systemShownKm: systemShownKm(rocksOf, t) })
        : 0;
      const showRings = ringsShow(strength);
      const h = domElement.clientHeight;
      planetId = rocksOf ?? (always && BODY_BY_ID[always].parent);

      drawn = 0;
      let ringCount = 0;
      const draw = (id) => {
        const p = world.positionKm(id);
        place.set((p[0] - originKm[0]) / KM_PER_UNIT, (p[1] - originKm[1]) / KM_PER_UNIT, (p[2] - originKm[2]) / KM_PER_UNIT);
        const r = world.radiusKm(id) / KM_PER_UNIT;
        rocks.setMatrixAt(drawn, matrix.compose(place, TURNS.get(id), size.setScalar(r)));
        drawnIds[drawn] = id;
        place.toArray(drawnPos, 3 * drawn);
        drawnRadius[drawn] = r;
        drawn++;
        if (showRings && screenRadiusPx(r, camera.position.distanceTo(place), camera.fov, h) <= RING_UP_TO_PX) {
          place.toArray(ringPositions, 3 * ringCount++);
        }
      };
      if (always) draw(always);
      for (const m of system?.moons ?? []) if (m.id !== always) draw(m.id);
      pickable = pickableCount({ drawn, ringStrength: strength, always });

      rocks.count = drawn;
      rocks.visible = drawn > 0;
      rocks.instanceMatrix.needsUpdate = true;
      ringGeometry.setDrawRange(0, ringCount);
      ringGeometry.attributes.position.needsUpdate = true;
      ringMaterial.opacity = RING_OPACITY * strength;
      rings.visible = ringCount > 0;

      // A moon pointed at stays named only while it can still be pointed at.
      if (hoverId && drawnAt(hoverId) >= pickable) hoverId = null;
      tagsFor(always, hoverId);
      for (const [id, tag] of tags) {
        const i = drawnAt(id);
        tag.position.fromArray(drawnPos, 3 * i);
        const fits = fitTag(tag, screenRadiusPx(drawnRadius[i], camera.position.distanceTo(tag.position), camera.fov, h));
        const pointed = id === hoverId;
        // The moon in focus is named as a major moon is: not once it is big on screen, and giving way to its planet's name.
        tag.visible = pointed || (fits && screenGap(tag.position, world.views.get(planetId).group.position) >= MOON_MIN_SEPARATION_PX);
        // A name shown for pointing lets clicks through to the view, which flies there (see pickAt).
        tag.element.classList.toggle('pointed', pointed);
      }
    },
  };
}
