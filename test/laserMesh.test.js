import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createConstellation } from '../src/astro/satellites.js';
import { buildLaserMesh, linkOk, LASER } from '../src/astro/laserMesh.js';

const EPOCH = 2461373.5;
const REV = 15.2; // about 506 km up

/** A synthetic constellation: planes of [inclination, node, revs/day, arguments of latitude]. */
function constellationOf(planes) {
  const elements = [];
  for (const [inc, raan, rev, argLats] of planes) for (const u of argLats) elements.push(inc, raan, u, rev);
  return createConstellation({ epochJd: EPOCH, count: elements.length / 4, elements });
}
const spaced = (n) => Array.from({ length: n }, (_, k) => (360 * k) / n);
const meshOf = (c, jd = EPOCH) => buildLaserMesh(c, c.positionsKm(jd), jd);
const TWO_PLANES = [
  [53, 0, REV, spaced(20)],
  [53, 5, REV, spaced(20)],
];
const pos = (p, i) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]];

test('satellites link to their neighbours ahead and behind in the same plane', () => {
  const { links } = meshOf(constellationOf(TWO_PLANES));
  for (let p = 0; p < 2; p++) {
    for (let k = 0; k < 20; k++) {
      const i = 20 * p + k;
      assert.equal(links[3 * i], 20 * p + ((k + 1) % 20), `ahead of ${i}`);
      assert.equal(links[3 * i + 1], 20 * p + ((k + 19) % 20), `behind ${i}`);
    }
  }
});

test('links are mutual and at most three per satellite', () => {
  const c = constellationOf(TWO_PLANES);
  const { links } = meshOf(c);
  assert.equal(links.length, 3 * c.count);
  for (let i = 0; i < c.count; i++) {
    const ahead = links[3 * i], cross = links[3 * i + 2];
    if (ahead >= 0) assert.equal(links[3 * ahead + 1], i, `${i} ahead`);
    if (cross >= 0) assert.equal(links[3 * cross + 2], i, `${i} cross`);
  }
});

test('cross-plane links join neighbouring planes only', () => {
  const c = constellationOf(TWO_PLANES);
  const { links } = meshOf(c);
  let linked = 0;
  for (let i = 0; i < c.count; i++) {
    const j = links[3 * i + 2];
    if (j < 0) continue;
    linked++;
    assert.notEqual(Math.floor(i / 20), Math.floor(j / 20), `${i}–${j} in one plane`);
  }
  assert.ok(linked >= 15, `${linked} cross-plane links`);
});

test('low satellites take no part', () => {
  const c = constellationOf([...TWO_PLANES, [53, 0, 16.2, [9]]]);
  const low = c.count - 1;
  const { links, active } = meshOf(c);
  assert.equal(active[low], 0);
  assert.equal(active[0], 1);
  assert.deepEqual([...links.slice(3 * low, 3 * low + 3)], [-1, -1, -1]);
  assert.ok(!links.includes(low), 'nobody links to it');
});

test('links too long or through the air are refused', () => {
  const c = constellationOf([[53, 0, REV, spaced(3)]]);
  const { links } = meshOf(c);
  assert.deepEqual([...links], new Array(9).fill(-1));
  // 4,700 km apart at 490 km: short enough, but the beam would dip below 100 km.
  const r = 6378.1 + 490;
  const half = Math.asin(2350 / r);
  assert.equal(linkOk([r * Math.cos(half), r * Math.sin(half), 0], [r * Math.cos(half), -r * Math.sin(half), 0]), false);
  assert.equal(linkOk([r, 0, 0], [r * Math.cos(0.2), r * Math.sin(0.2), 0]), true);
  assert.equal(LASER.maxKm, 5000);
});

test('the real constellation is almost fully linked', () => {
  const snapshot = JSON.parse(readFileSync(new URL('../data/starlink.json', import.meta.url), 'utf8'));
  const c = createConstellation(snapshot);
  const p = c.positionsKm(snapshot.epochJd);
  const { links, active } = buildLaserMesh(c, p, snapshot.epochJd);
  let n = 0, both = 0, cross = 0;
  for (let i = 0; i < c.count; i++) {
    if (!active[i]) continue;
    n++;
    if (links[3 * i] >= 0 && links[3 * i + 1] >= 0) both++;
    if (links[3 * i + 2] >= 0) cross++;
    for (let s = 0; s < 3; s++) {
      const j = links[3 * i + s];
      if (j >= 0) assert.ok(linkOk(pos(p, i), pos(p, j)), `link ${i}–${j}`);
    }
  }
  assert.ok(both / n >= 0.85, `${both} of ${n} have both in-plane links`);
  assert.ok(cross / n >= 0.6, `${cross} of ${n} have a cross-plane link`);
});

test('satellites in transit between two planes do not join them into one', () => {
  // Planes at nodes 0° and 5°, and three satellites at the same height in between,
  // each within 1.5° of the next: a chain from one plane to the other.
  const c = constellationOf([...TWO_PLANES, [53, 1.2, REV, [9]], [53, 2.4, REV, [27]], [53, 3.6, REV, [45]]]);
  assert.notEqual(c.planeId[0], c.planeId[20], 'the two planes stay apart');
  for (let k = 0; k < 20; k++) {
    assert.equal(c.planeId[k], c.planeId[0], `plane 0 keeps satellite ${k}`);
    assert.equal(c.planeId[20 + k], c.planeId[20], `plane 1 keeps satellite ${20 + k}`);
  }
  const { links } = meshOf(c);
  assert.equal(links[0], 1, 'ahead of satellite 0 is its plane-mate');
});

test('in-plane links on the real constellation join satellites of one plane', () => {
  const snapshot = JSON.parse(readFileSync(new URL('../data/starlink.json', import.meta.url), 'utf8'));
  const c = createConstellation(snapshot);
  const { links, active } = buildLaserMesh(c, c.positionsKm(snapshot.epochJd), snapshot.epochJd);
  const n = c.normalsAt(snapshot.epochJd);
  const cosTol = Math.cos((1.5 * Math.PI) / 180);
  let total = 0, same = 0;
  for (let i = 0; i < c.count; i++) {
    if (!active[i]) continue;
    for (const j of [links[3 * i], links[3 * i + 1]]) {
      if (j < 0) continue;
      total++;
      const dot = n[3 * i] * n[3 * j] + n[3 * i + 1] * n[3 * j + 1] + n[3 * i + 2] * n[3 * j + 2];
      if (dot >= cosTol && Math.abs(c.radiusKm[i] - c.radiusKm[j]) <= 20) same++;
    }
  }
  assert.ok(same / total >= 0.98, `${same} of ${total} in-plane links within 1.5° and 20 km`);
});
