import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { solAt, lmstHours } from '../src/astro/marsTime.js';
import { jdFromUTC as utc } from '../src/astro/time.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
const MINUTE = 1 / 1440;
const MARS_RADIUS_KM = 3396.19;
const last = (a) => a[a.length - 1];

/** What every rover's file must be, whichever it is. */
// Perseverance: touchdown was at 20:55 UTC as Earth received it (SCET 20:43:38, light 11 min 22 s earlier).
function checkDrive(data, { landing, site, km, sol }) {
  const { events, drive } = data;
  assert.ok(Math.abs(events.landing - landing) < 2 * MINUTE, `landed at ${events.landing}`);
  assert.ok(Math.abs(data.site.latDeg - site[0]) < 0.01 && Math.abs(data.site.lonDeg - site[1]) < 0.01);
  const first = drive.waypoints[0];
  assert.deepEqual([first[0], first[1], first[2], first[3], first[4]], [0, events.landing, events.landing, 0, 0], 'the landing comes first');
  const end = last(drive.waypoints);
  assert.ok(end[0] >= sol, `last sol ${end[0]}`);
  assert.ok(end[4] / 1000 >= km, `odometer ${end[4]} m`);
  drive.waypoints.forEach((w, i) => {
    assert.equal(w.length, 7);
    assert.ok(w[2] >= w[1], `waypoint ${i} ends before it starts`);
    if (i === 0) return;
    const p = drive.waypoints[i - 1];
    assert.ok(w[1] >= p[2], `waypoint ${i} starts before the last one ended`);
    assert.ok(w[3] >= p[3], `alongM goes back at waypoint ${i}`);
    assert.ok(w[4] >= p[4], `the odometer goes back at waypoint ${i}`);
  });
  const { path, pathAlongM } = drive;
  assert.equal(path.length, 2 * pathAlongM.length);
  assert.equal(pathAlongM[0], 0);
  for (let i = 1; i < pathAlongM.length; i++) assert.ok(pathAlongM[i] > pathAlongM[i - 1], `the path stands still at ${i}`);
  assert.ok(end[3] <= last(pathAlongM) + 1, 'the last waypoint is on the path');
  assert.ok(Math.abs(path[0] - data.site.latDeg) < 1e-4 && Math.abs(path[1] - data.site.lonDeg) < 1e-4, 'the path starts at the landing site');
}

test('Curiosity landed at Bradbury Landing on 6 August 2012 and drove 38.4 km to sol 5093', () => {
  checkDrive(load('curiosity'), { landing: utc(2012, 7, 6, 5, 17, 57), site: [-4.5895, 137.4417], km: 38.4, sol: 5093 });
});

test('Perseverance landed in Jezero on 18 February 2021 and drove 45.2 km to sol 2022', () => {
  checkDrive(load('perseverance'), { landing: utc(2021, 1, 18, 20, 43, 38), site: [18.4447, 77.4508], km: 45.2, sol: 2022 });
});

test('Perseverance\'s drives start on their own sol, in the Martian daytime', () => {
  const { events, site, drive } = load('perseverance');
  const place = { lonDeg: site.lonDeg, landingJd: events.landing };
  const drives = drive.waypoints.slice(1);
  const onSol = drives.filter((w) => solAt(w[1], place) === w[0]).length;
  assert.ok(onSol >= 0.97 * drives.length, `${onSol} of ${drives.length} start on their sol`);
  for (const w of drives) {
    const h = lmstHours(w[1], site.lonDeg);
    assert.ok(h > 9 && h < 16, `sol ${w[0]} starts at ${h.toFixed(1)} LMST`);
  }
});

test('Curiosity\'s drives take the early afternoon of their sol', () => {
  const { events, site, drive } = load('curiosity');
  const place = { lonDeg: site.lonDeg, landingJd: events.landing };
  for (const w of drive.waypoints.slice(1)) {
    assert.equal(solAt(w[1], place), w[0]);
    assert.equal(solAt(w[2], place), w[0]);
    const h = lmstHours(w[1], site.lonDeg);
    assert.ok(h > 11.99 && h < 15.01, `sol ${w[0]} starts at ${h.toFixed(2)} LMST`);
  }
});

test('the cruise track starts within two hours of launch and the Mars track reaches the landing', () => {
  const cases = [
    ['curiosity', utc(2011, 10, 26, 15, 2, 0)],
    ['perseverance', utc(2020, 6, 30, 11, 50, 1)],
  ];
  for (const [name, liftoff] of cases) {
    const { tracks, events } = load(name);
    assert.ok(Math.abs(tracks.sun[0] - liftoff) < 2 / 24, `${name} cruise starts ${tracks.sun[0] - liftoff} days after lift-off`);
    assert.equal(events.launch, tracks.sun[0]);
    assert.ok(Math.abs(tracks.earth[0] - tracks.sun[0]) < MINUTE);
    const m = tracks.mars;
    const tail = m.length - 7;
    assert.ok(last(m.filter((_, i) => i % 7 === 0)) >= events.landing, 'the track runs on to the landing');
    assert.ok(Math.abs(Math.hypot(m[tail + 1], m[tail + 2], m[tail + 3]) - MARS_RADIUS_KM) < 10, 'and ends on the ground');
    const entry = events.landing - events.entry;
    assert.ok(entry > 5 * MINUTE && entry < 10 * MINUTE, `entry is ${entry / MINUTE} min before landing`);
    assert.ok(m[0] < events.entry - 29, 'the Mars track starts a month before entry');
    for (const key of Object.keys(tracks)) assert.equal(tracks[key].length % 7, 0, key);
  }
});
