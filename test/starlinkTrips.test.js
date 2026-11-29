import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createConstellation, equatorOfDateInScene } from '../src/astro/satellites.js';
import { buildLaserMesh } from '../src/astro/laserMesh.js';
import { findRoute, routeLegs, totalMs } from '../src/astro/routing.js';
import { earthFixedBasis, surfacePointKm } from '../src/astro/earthFixed.js';
import { TRIPS } from '../src/scenarios/starlinkTrips.js';

const read = (file) => JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), 'utf8'));
const snapshot = read('starlink.json');
const { stations } = read('ground-stations.json');
const constellation = createConstellation(snapshot);
const frame = equatorOfDateInScene(snapshot.epochJd);
const INSTANTS = Array.from({ length: 12 }, (_, k) => snapshot.epochJd + k / 12);

// One mesh and set of positions per instant, shared by every trip.
const scenes = INSTANTS.map((jd) => {
  const positionsKm = constellation.positionsKm(jd);
  const basis = earthFixedBasis(jd, frame);
  const stationsKm = Float64Array.from(stations.flatMap(([, lat, lon]) => surfacePointKm(lat, lon, basis)));
  return { jd, positionsKm, basis, stationsKm, ...buildLaserMesh(constellation, positionsKm, jd) };
});

for (const trip of TRIPS) {
  test(`trip "${trip.label}" shows its case on the real constellation`, () => {
    let found = 0, asExpected = 0;
    const summary = [];
    for (const s of scenes) {
      const startKm = surfacePointKm(trip.from.lat, trip.from.lon, s.basis);
      const route = findRoute({ ...s, startKm });
      if (!route) continue;
      found++;
      const hops = route.sats.length - 1;
      const { minLasers = 0, maxLasers = Infinity, firstShellIn, landsEastOf = -180 } = trip.expect;
      if (hops >= minLasers && hops <= maxLasers && stations[route.station][2] > landsEastOf) asExpected++;
      if (firstShellIn) assert.ok(firstShellIn.includes(constellation.shell[route.sats[0]]), 'first satellite shell');
      const legs = routeLegs(route, { ...s, startKm, destKm: surfacePointKm(trip.to.lat, trip.to.lon, s.basis) });
      summary.push(`${hops} hops, ${stations[route.station][0]}, ${totalMs(legs).toFixed(1)} ms`);
    }
    console.log(`${trip.id}: ${summary.join(' | ')}`);
    assert.ok(found >= 11, `route found at ${found} of 12 instants`);
    assert.ok(asExpected >= 9, `as expected at ${asExpected} of ${found}`);
  });
}
