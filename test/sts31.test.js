import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HUBBLE_HELD, STS31, STEPS, armAt, attitudeAt, bendArm, discoveryKm, doorsAt, entryAt, hubbleAt, hubbleAxesAt, hubbleKm, orbit1990, overGround, paceAt, stepAt, storyAt, tilted, wingsAt,
} from '../src/astro/sts31.js';
import { EDWARDS } from '../src/astro/launchSite.js';
import { earthFixedBasis, surfacePointKm } from '../src/astro/earthFixed.js';
import { dateFromJd } from '../src/astro/time.js';
import { dist, dot, len, sub, unit } from '../src/astro/vec3.js';

const utc = (jd) => dateFromJd(jd).toISOString().slice(0, 19);
const S = 1 / 86400;
const angleDeg = (a, b) => (Math.acos(Math.min(1, dot(unit(a), unit(b)))) * 180) / Math.PI;

test('the events are those of NASA’s mission report', () => {
  assert.deepEqual(Object.fromEntries(['liftoff', 'inOrbit', 'released', 'fallHome', 'airMet', 'landed'].map((k) => [k, utc(STS31[k])])), {
    liftoff: '1990-04-24T12:33:50',
    inOrbit: '1990-04-24T13:21:31',
    released: '1990-04-25T19:37:51',
    fallHome: '1990-04-29T12:37:36',
    airMet: '1990-04-29T13:19:29',
    landed: '1990-04-29T13:49:56',
  });
  const order = Object.values(STS31);
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'in the order they happened');
});

test('the orbit is as high, as tilted and as long as on record', () => {
  assert.ok(Math.abs(orbit1990.periodMinutes - 97) < 0.4, `${orbit1990.periodMinutes} min`);
  let north = 0;
  for (let k = 0; k < 60; k++) {
    const jd = STS31.inOrbit + (k * 97) / 60 / 1440;
    const overEquator = len(orbit1990.positionKm(jd)) - 6378.1;
    assert.ok(overEquator > 611 && overEquator < 617, `${overEquator} km`);
    north = Math.max(north, orbit1990.subpoint(jd).latDeg);
  }
  assert.ok(Math.abs(north - 28.6) < 0.3, 'as far north as the pad');
});

test('its plane goes over the pad at lift-off, and it comes home to Edwards', () => {
  const pad = surfacePointKm(28.6272, -80.6208, earthFixedBasis(STS31.liftoff));
  const a = orbit1990.positionKm(STS31.inOrbit), b = orbit1990.positionKm(STS31.inOrbit + 20 / 1440);
  const pole = unit([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
  assert.ok(Math.abs(Math.asin(dot(unit(pad), pole)) * 57.3) < 0.8, 'in the plane');
  const runway = surfacePointKm(EDWARDS.lat, EDWARDS.lon, earthFixedBasis(STS31.landed));
  assert.ok(dist(entryAt(STS31.landed).km, runway) < 1.5);
});

test('the fall home joins the orbit, and is as high and fast as shuttles were on the way', () => {
  assert.ok(dist(discoveryKm(STS31.airMet - S), discoveryKm(STS31.airMet + S)) < 20, 'no jump where it meets the air');
  assert.ok(Math.abs(entryAt(STS31.airMet).heightKm - 122) < 1);
  let before = entryAt(STS31.airMet);
  for (let s = 20; s <= 1826; s += 20) {
    const now = entryAt(STS31.airMet + s * S);
    assert.ok(now.heightKm < before.heightKm && now.toGoKm < before.toGoKm, `at ${s} s`);
    before = now;
  }
  const at = (s) => entryAt(STS31.airMet + s * S);
  assert.ok(at(600).speedKmS > 6 && at(600).speedKmS < 7.8 && at(600).heightKm > 65 && at(600).heightKm < 80);
  for (let t = 1620; t < 1800; t += 10) assert.ok(at(t).speedKmS > 0.14 && at(t).speedKmS < 0.3, `gliding at ${at(t).speedKmS} km/s, ${t} s after it met the air`);
  assert.ok(at(1447).speedKmS < 1.2 && Math.abs(at(1447).heightKm - 25) < 3, 'slowed down before the runway');
});

test('Hubble was let go in sunlight, over the Pacific off South America', () => {
  assert.equal(orbit1990.sunlight(STS31.released), 1);
  const { latDeg, lonDeg } = orbit1990.subpoint(STS31.released);
  assert.ok(Math.abs(latDeg) < 6 && lonDeg > -115 && lonDeg < -95);
});

test('doors, wings and Hubble do as they did, and undo it when time runs back', () => {
  assert.deepEqual([doorsAt(STS31.inOrbit), doorsAt(STS31.released), doorsAt(STS31.fallHome)].map((d) => [d.left, d.right]), [[0, 0], [1, 1], [0, 0]]);
  const early = wingsAt(STS31.lift), stuck = wingsAt(STS31.stuck), done = wingsAt(STS31.released);
  assert.deepEqual(early, { swing: 0, right: 0, left: 0 });
  assert.ok(stuck.right === 1 && stuck.left > 0.1 && stuck.left < 0.6, 'one out, one stuck');
  assert.deepEqual(done, { swing: 1, right: 1, left: 1 });
  assert.equal(hubbleAt(STS31.inOrbit).tilt, 0);
  assert.deepEqual(hubbleAt(STS31.released).at, HUBBLE_HELD.at);
  assert.deepEqual(hubbleAt(STS31.lift), hubbleAt(STS31.inOrbit));
});

test('Hubble keeps clear of the bay’s floor and walls while it is lifted out', () => {
  for (let u = 0; u <= 1; u += 0.02) {
    const { at: [x, y, z], tilt } = hubbleAt(STS31.lift + u * (STS31.lifted - STS31.lift));
    const aftDown = z - 6.7 * Math.sin(tilt) - 2.24 * Math.cos(tilt);
    assert.ok(aftDown > -2.45, `its foot is ${aftDown.toFixed(2)} m from the axis at ${u.toFixed(2)}`);
    // Until it is out over the sill it may not swing into the cabin or the tail.
    if (aftDown < 2.7) assert.ok(tilt < 0.02 && Math.abs(x) < 0.05 && Math.abs(y - hubbleAt(STS31.inOrbit).at[1]) < 0.05, `at ${u.toFixed(2)}`);
  }
});

test('the arm reaches Hubble all the while it holds it, its booms as long as they are', () => {
  for (let u = 0; u <= 1; u += 0.05) {
    const jd = STS31.lift + u * (STS31.released - STS31.lift);
    const { shoulder, elbow, wrist, tip, holds } = armAt(jd);
    assert.ok(holds, `at ${u.toFixed(2)}`);
    assert.ok(Math.abs(dist(shoulder, elbow) - 6.1) < 0.02 && Math.abs(dist(elbow, wrist) - 6.1) < 0.02 && Math.abs(dist(wrist, tip) - 2.66) < 0.02);
    assert.ok(elbow[2] > 0.9, 'the elbow stays out of the bay');
  }
  assert.equal(armAt(STS31.released + 5 * S).holds, false);
  assert.equal(armAt(STS31.inOrbit).holds, false);
});

test('an arm asked to reach too far is stretched straight toward it', () => {
  const { elbow, wrist } = bendArm([0, 0, 0], [0, 0, 100], [0, 1, 0], 6, 6);
  assert.ok(Math.abs(wrist[2] - 12) < 0.01 && Math.abs(elbow[2] - 6) < 0.05 && Math.abs(elbow[1]) < 0.1);
});

test('once let go Hubble drifts off slowly, and ends up some 75 km ahead', () => {
  const apart = (s) => 1000 * dist(hubbleKm(STS31.released + s * S), discoveryKm(STS31.released + s * S));
  const held = apart(0);
  assert.ok(Math.abs(held - len(HUBBLE_HELD.at)) < 0.01);
  assert.ok(apart(30) - held > 1 && apart(30) - held < 20, `${apart(30) - held} m`);
  assert.ok(apart(60) > apart(30));
  assert.ok(Math.abs(apart(86400) / 1000 - 75) < 8, `${apart(86400) / 1000} km`);
});

test('any time gives a place, also before the lift-off and after the landing', () => {
  for (const jd of [STS31.liftoff - 400, STS31.liftoff, STS31.landed, STS31.landed + 1, STS31.landed + 13000]) {
    for (const km of [discoveryKm(jd), hubbleKm(jd)]) assert.ok(km.every(Number.isFinite) && len(km) > 6300 && len(km) < 7200, utc(jd));
    assert.ok(armAt(jd).elbow.every(Number.isFinite));
  }
  assert.ok(angleDeg(sub(discoveryKm(STS31.landed + 1), [0, 0, 0]), surfacePointKm(EDWARDS.lat, EDWARDS.lon, earthFixedBasis(STS31.landed + 1))) < 0.05, 'it stays at Edwards');
});

test('Discovery flies nose first, brakes tail first and upside down, and meets the air belly first', () => {
  const nose = (jd) => { const { y, z } = attitudeAt(jd), ahead = unit(sub(discoveryKm(jd + S), discoveryKm(jd - S))); return { along: angleDeg(y, ahead), bayUp: angleDeg(z, discoveryKm(jd)) }; };
  assert.ok(nose(STS31.released).along < 1 && nose(STS31.released).bayUp < 1);
  assert.ok(nose(STS31.fallHome).along > 179 && nose(STS31.fallHome).bayUp > 179);
  assert.ok(Math.abs(nose(STS31.airMet + 300 * S).along - 41) < 3);
  assert.ok(angleDeg(attitudeAt(STS31.landed - 30 * S).y, entryAt(STS31.landed - 30 * S).ahead) < 30);
  let before = attitudeAt(STS31.fallHome - 0.03);
  for (let jd = STS31.fallHome - 0.03; jd < STS31.landed; jd += 10 * S) {
    const now = attitudeAt(jd);
    for (const [a, b] of [['x', 'y'], ['y', 'z'], ['z', 'x']]) assert.ok(Math.abs(dot(now[a], now[b])) < 1e-9);
    // On the circle before the runway it turns by some two degrees a second.
    assert.ok(angleDeg(now.y, before.y) < (jd < STS31.slowed ? 6 : 24), `it does not spin round at ${utc(jd)}`);
    before = now;
  }
});

test('let go, Hubble keeps looking where it looked', () => {
  const { y, z, x } = attitudeAt(STS31.released), { tilt } = hubbleAt(STS31.released);
  const [a, b, c] = tilted([0, 1, 0], tilt);
  const held = [0, 1, 2].map((k) => a * x[k] + b * y[k] + c * z[k]);
  assert.ok(angleDeg(hubbleAxesAt(STS31.released).y, held) < 1e-3);
  assert.ok(angleDeg(hubbleAxesAt(STS31.released + 0.1).y, held) < 1e-3);
  assert.ok(dot(hubbleAxesAt(STS31.landed + 9000).z, orbit1990.sunDir(STS31.landed + 9000)) > 0.3, 'its wings face the Sun');
});

test('the steps follow each other, and the clock runs at a sensible pace in each', () => {
  const jds = STEPS.map((s) => s.jd);
  assert.deepEqual(jds, [...jds].sort((a, b) => a - b));
  assert.equal(stepAt(STS31.liftoff), null);
  assert.equal(stepAt(STS31.released + 60 * S).id, 'release');
  assert.equal(stepAt(STS31.airMet).id, 'home');
  assert.ok(paceAt(STS31.released) <= 10 && paceAt(STS31.airMet + 0.01) <= 60 && paceAt(STS31.released + 1) >= 300);
  for (const s of STEPS) assert.ok(s.text.length > 80 && s.text.length < 700, s.id);
});

test('a place keeps its spot over the ground as the Earth turns', () => {
  const later = STS31.landed + 0.2;
  assert.ok(dist(overGround(discoveryKm(STS31.landed), STS31.landed, later), discoveryKm(later)) < 0.01);
});

test('once it has landed it stands still', () => {
  assert.ok(entryAt(STS31.landed - 2 * S).speedKmS > 0.05);
  for (const after of [0, S, 600 * S]) assert.equal(entryAt(STS31.landed + after).speedKmS, 0);
});

test('the card tells of the flight only once there is one', () => {
  const year1980 = STS31.liftoff - 3650, climbing = STS31.liftoff + 300 * S;
  assert.equal(new Set([year1980, climbing, STS31.inOrbit].map((jd) => storyAt(jd).id)).size, 3);
  assert.match(storyAt(year1980).text, /lifts off/);
  assert.match(storyAt(climbing).text, /on its way up/);
  for (const step of STEPS) assert.equal(storyAt(step.jd), step);
});
