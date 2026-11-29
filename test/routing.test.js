import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRoute, routeLegs, pulseAt, totalMs, routeHolds, SIGNAL } from '../src/astro/routing.js';
import { greatCircleKm } from '../src/astro/earthFixed.js';
import { assertClose } from './helpers.js';

// Everything lies in one plane through Earth's centre, placed by angle round it.
const RE = 6378.1, RS = 6878;
const DEG = Math.PI / 180;
const at = (r, deg) => [r * Math.cos(deg * DEG), r * Math.sin(deg * DEG), 0];
const ground = (deg) => at(RE, deg);
const flat = (points) => Float64Array.from(points.flat());

/** Satellites at the given angles; `chain` lists [i, ahead] pairs (i's slot 0, ahead's slot 1). */
function network(angles, chain = []) {
  const positionsKm = Float32Array.from(angles.flatMap((a) => at(RS, a)));
  const links = new Int32Array(3 * angles.length).fill(-1);
  for (const [i, j] of chain) {
    links[3 * i] = j;
    links[3 * j + 1] = i;
  }
  return { positionsKm, links, active: new Uint8Array(angles.length).fill(1) };
}

test('straight down when a station is in view', () => {
  const route = findRoute({ ...network([2]), startKm: ground(0), stationsKm: flat([ground(4)]) });
  assert.deepEqual(route, { sats: [0], station: 0 });
});

test('lasers carry the signal to a station out of reach', () => {
  const net = network([0, 15, 30], [[0, 1], [1, 2]]);
  const route = findRoute({ ...net, startKm: ground(0), stationsKm: flat([ground(30)]) });
  assert.deepEqual(route, { sats: [0, 1, 2], station: 0 });
});

test('the shortest of two paths wins', () => {
  // East: 0 → 1 → 2 to a station at 30°. West: 0 → 3 → 4 to a station at −24°.
  const net = network([0, 15, 30, -12, -24], [[0, 1], [1, 2], [3, 0], [4, 3]]);
  const route = findRoute({ ...net, startKm: ground(0), stationsKm: flat([ground(30), ground(-24)]) });
  assert.deepEqual(route, { sats: [0, 3, 4], station: 1 });
});

test('satellites low on the horizon are not used', () => {
  // 9.3° round from the dish, a satellite 500 km up is only about 20° above its horizon.
  const route = findRoute({ ...network([9.3]), startKm: ground(0), stationsKm: flat([ground(9.3)]) });
  assert.equal(route, null);
});

test('no station in reach gives no route', () => {
  assert.equal(findRoute({ ...network([0]), startKm: ground(0), stationsKm: flat([ground(60)]) }), null);
  const none = network([0]);
  none.active[0] = 0;
  assert.equal(findRoute({ ...none, startKm: ground(0), stationsKm: flat([ground(0)]) }), null);
});

const C = SIGNAL.cKmS;
const chain = () => {
  const net = network([0, 15, 30], [[0, 1], [1, 2]]);
  const stationsKm = flat([ground(30)]);
  const route = findRoute({ ...net, startKm: ground(0), stationsKm });
  return routeLegs(route, { positionsKm: net.positionsKm, startKm: ground(0), stationsKm, destKm: ground(40) });
};

test('legs add up', () => {
  const legs = chain();
  assert.deepEqual(legs.map((l) => l.kind), ['up', 'laser', 'laser', 'down', 'fibre']);
  assert.ok(Math.abs(legs[0].km - (RS - RE)) < 0.01, `up ${legs[0].km}`);
  for (const l of legs.slice(0, 4)) assert.ok(Math.abs(l.ms - (l.km / C) * 1000) < 1e-9);
  const fibre = legs[4];
  assert.ok(Math.abs(fibre.km - 1.4 * greatCircleKm(ground(30), ground(40))) < 1e-6);
  assert.ok(Math.abs(fibre.ms - (fibre.km / ((C * 2) / 3)) * 1000) < 1e-9);
  assert.ok(Math.abs(totalMs(legs) - legs.reduce((s, l) => s + l.ms, 0)) < 1e-9);
});

test('the pulse starts at the dish and ends at the destination', () => {
  const legs = chain();
  assertClose(pulseAt(legs, 0), ground(0), 1e-6, 'start');
  assertClose(pulseAt(legs, legs[0].ms), at(RS, 0), 1e-3, 'first satellite');
  const end = legs[4].points.at(-1);
  assertClose(pulseAt(legs, totalMs(legs)), end, 1e-6, 'end');
  assertClose(pulseAt(legs, 1e9), end, 1e-6, 'clamped');
});

test('a route holds until its satellites move out of place', () => {
  const net = network([0, 15, 30], [[0, 1], [1, 2]]);
  const startKm = ground(0);
  const stationsKm = flat([ground(30)]);
  const route = findRoute({ ...net, startKm, stationsKm });
  const holds = (positionsKm) => routeHolds(route, { positionsKm, startKm, stationsKm });
  assert.equal(holds(net.positionsKm), true);
  const moved = (i, deg) => {
    const p = Float32Array.from(net.positionsKm);
    p.set(at(RS, deg), 3 * i);
    return p;
  };
  assert.equal(holds(moved(0, -9.3)), false, 'first satellite low on the dish horizon');
  assert.equal(holds(moved(2, 39.3)), false, 'last satellite low on the station horizon');
  assert.equal(holds(moved(1, 60)), false, 'a laser link out of reach');
});
