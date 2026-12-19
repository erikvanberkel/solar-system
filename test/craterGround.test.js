import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGroundHeights, distanceKm, gridPositions, gridTriangles, gridEdge, circleDeg } from '../src/astro/craterGround.js';
import { bodyPointKm } from '../src/astro/marsFixed.js';
import { cross, dot, sub } from '../src/astro/vec3.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const RAD = Math.PI / 180;
const R_KM = 3396.19;

function loadGround(crater) {
  const header = JSON.parse(read(`data/ground/${crater}.json`));
  const heights = new Int16Array(new Uint8Array(read(`data/${header.heights}`)).buffer);
  assert.equal(heights.length, header.patch.cols * header.patch.rows + header.ring.cols * header.ring.rows);
  return { header, ground: createGroundHeights(header, heights) };
}

// The point `km` along the great circle from (lat, lon) toward the bearing (degrees east of north).
function offset(lat, lon, bearingDeg, km) {
  const p1 = lat * RAD, b = bearingDeg * RAD, d = km / R_KM;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const dl = Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [p2 / RAD, lon + dl / RAD];
}

// Where a waypoint stands: the route at its distance along.
function placeAlong({ path, pathAlongM }, alongM) {
  let lo = 0, hi = pathAlongM.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pathAlongM[mid] <= alongM) lo = mid;
    else hi = mid;
  }
  const span = pathAlongM[hi] - pathAlongM[lo];
  const f = span > 0 ? Math.min(1, Math.max(0, (alongM - pathAlongM[lo]) / span)) : 0;
  return [path[2 * lo] + (path[2 * hi] - path[2 * lo]) * f, path[2 * lo + 1] + (path[2 * hi + 1] - path[2 * lo + 1]) * f];
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const CRATERS = { gale: 'curiosity', jezero: 'perseverance' };

for (const [crater, rover] of Object.entries(CRATERS)) {
  const { header, ground } = loadGround(crater);
  const { patch, ring } = header;

  test(`${crater}: the ground lies under ${rover}: every 25th waypoint within 15 m, after the median offset`, () => {
    const { drive } = JSON.parse(read(`data/${rover}.json`));
    const diffs = drive.waypoints.map((w) => {
      const [lat, lon] = placeAlong(drive, w[3]);
      assert.ok(ground.inPatch(lat, lon), `waypoint at sol ${w[0]} lies in the patch`);
      return w[5] - ground.heightM(lat, lon);
    });
    const offsetM = median(diffs);
    assert.ok(Math.abs(offsetM) < 50, `median offset ${offsetM.toFixed(1)} m`);
    assert.ok(Math.abs(header.waypointOffsetM - offsetM) < 0.5, 'the header records the median offset');
    drive.waypoints.forEach((w, i) => {
      if (i % 25) return;
      const miss = diffs[i] - offsetM;
      assert.ok(Math.abs(miss) < 15, `sol ${w[0]}: ${miss.toFixed(1)} m off`);
    });
  });

  test(`${crater}: heights are continuous across the patch edge and at the ring's ease`, () => {
    const [s, n] = patch.latDeg, [w, e] = patch.lonDeg;
    const pairs = [];
    const across = (lat, lon, bearing) => pairs.push([offset(lat, lon, bearing, -0.01), offset(lat, lon, bearing, 0.01)]);
    for (let i = 0; i <= 200; i++) {
      const lat = s + ((n - s) * i) / 200, lon = w + ((e - w) * i) / 200;
      across(n, lon, 0);
      across(s, lon, 180);
      across(lat, e, 90);
      across(lat, w, 270);
    }
    const [clat, clon] = ring.centreDeg;
    for (const km of [ring.easeKm[0], (ring.easeKm[0] + ring.easeKm[1]) / 2, ring.easeKm[1], ring.radiusKm - 0.02]) {
      for (let b = 0; b < 360; b += 2) {
        const [lat, lon] = offset(clat, clon, b, km);
        across(lat, lon, b);
      }
    }
    for (const [a, b] of pairs) {
      const dh = Math.abs(ground.heightM(...a) - ground.heightM(...b));
      assert.ok(dh < 40, `${dh.toFixed(1)} m step at ${a.map((x) => x.toFixed(4))}`);
    }
  });

  test(`${crater}: the ring reaches the globe's level at its edge`, () => {
    const [clat, clon] = ring.centreDeg;
    for (let km = ring.easeKm[1]; km <= ring.radiusKm; km += (ring.radiusKm - ring.easeKm[1]) / 8) {
      for (let b = 0; b < 360; b += 3) {
        const [lat, lon] = offset(clat, clon, b, km);
        assert.ok(ground.inRing(lat, lon) || km > ring.radiusKm - 0.05);
        assert.equal(ground.heightM(lat, lon), 0, `at ${km.toFixed(2)} km, bearing ${b}`);
      }
    }
  });

  test(`${crater}: outside the ring the height is 0`, () => {
    const [clat, clon] = ring.centreDeg;
    for (const km of [ring.radiusKm + 0.1, ring.radiusKm + 5, 3 * ring.radiusKm, 2000]) {
      for (let b = 0; b < 360; b += 5) {
        const [lat, lon] = offset(clat, clon, b, km);
        assert.ok(distanceKm(clat, clon, lat, lon) > ring.radiusKm);
        assert.equal(ground.inRing(lat, lon), false);
        assert.equal(ground.inPatch(lat, lon), false);
        assert.equal(ground.heightM(lat, lon), 0);
      }
    }
  });
}

test("Gale's floor is about 4.5 km down and Mount Sharp rises above it", () => {
  const { header, ground } = loadGround('gale');
  const { site } = JSON.parse(read('data/curiosity.json'));
  const landing = ground.heightM(site.latDeg, site.lonDeg);
  assert.ok(Math.abs(landing + 4500) < 100, `landing site at ${landing.toFixed(0)} m`);
  const { patch } = header;
  let patchMin = Infinity;
  for (let i = 0; i <= 100; i++) {
    for (let j = 0; j <= 100; j++) {
      const lat = patch.latDeg[0] + ((patch.latDeg[1] - patch.latDeg[0]) * i) / 100;
      const lon = patch.lonDeg[0] + ((patch.lonDeg[1] - patch.lonDeg[0]) * j) / 100;
      patchMin = Math.min(patchMin, ground.heightM(lat, lon));
    }
  }
  // Mount Sharp (Aeolis Mons), its summit near 5.08°S 137.85°E: in the ring, south-east of the patch.
  let sharpMax = -Infinity;
  for (let km = 0; km <= 15; km += 0.5) {
    for (let b = 0; b < 360; b += 10) {
      const [lat, lon] = offset(-5.08, 137.85, b, km);
      assert.ok(ground.inRing(lat, lon) && !ground.inPatch(lat, lon));
      sharpMax = Math.max(sharpMax, ground.heightM(lat, lon));
    }
  }
  assert.ok(sharpMax - patchMin > 4000, `Mount Sharp ${sharpMax.toFixed(0)} m, patch floor ${patchMin.toFixed(0)} m`);
});

test("Jezero's floor is about 2.5 km down", () => {
  const { ground } = loadGround('jezero');
  const { site } = JSON.parse(read('data/perseverance.json'));
  const landing = ground.heightM(site.latDeg, site.lonDeg);
  assert.ok(Math.abs(landing + 2570) < 100, `landing site at ${landing.toFixed(0)} m`);
});

test('grid positions: corners and centre land on bodyPointKm, relative to the centre', () => {
  const grid = { latDeg: [-4.9, -4.5], lonDeg: [137.2, 137.6], cols: 5, rows: 3 };
  const heightM = (lat, lon) => 1000 * (lat + 5) + 10 * (lon - 137);
  const centreKm = bodyPointKm(-4.7, 137.4, 0.5);
  const got = gridPositions(grid, heightM, centreKm);
  assert.equal(got.length, 3 * 5 * 3);
  const node = (r, c) => [...got.subarray(3 * (r * 5 + c), 3 * (r * 5 + c) + 3)];
  const expected = (lat, lon) => bodyPointKm(lat, lon, heightM(lat, lon) / 1000).map((x, k) => x - centreKm[k]);
  const close = (a, b) => a.forEach((x, k) => assert.ok(Math.abs(x - b[k]) < 1e-5, `${a} against ${b}`)); // Float32, km
  close(node(0, 0), expected(-4.5, 137.2)); // north-west first
  close(node(0, 4), expected(-4.5, 137.6));
  close(node(2, 0), expected(-4.9, 137.2));
  close(node(2, 4), expected(-4.9, 137.6));
  close(node(1, 2), expected(-4.7, 137.4));
});

test('grid triangles face up, and the edge runs once round the grid', () => {
  const grid = { latDeg: [18.3, 18.6], lonDeg: [77.2, 77.5], cols: 4, rows: 3 };
  const pos = gridPositions(grid, () => 0, [0, 0, 0]);
  const tri = gridTriangles(4, 3);
  assert.equal(tri.length, 6 * 3 * 2);
  const at = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
  for (let t = 0; t < tri.length; t += 3) {
    const [a, b, c] = [at(tri[t]), at(tri[t + 1]), at(tri[t + 2])];
    const n = cross(sub(b, a), sub(c, a));
    assert.ok(dot(n, a) > 0, 'the normal points away from the centre of Mars');
  }
  const edge = gridEdge(4, 3);
  assert.deepEqual(edge, [0, 1, 2, 3, 7, 11, 10, 9, 8, 4]);
});

test('a circle of places lies at its radius from the centre', () => {
  const ring = circleDeg([-5.4, 137.8], 102, 36);
  assert.equal(ring.length, 36);
  for (const [lat, lon] of ring) assert.ok(Math.abs(distanceKm(-5.4, 137.8, lat, lon) - 102) < 1e-6);
});
