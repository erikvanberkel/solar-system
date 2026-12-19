import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRover, milestones, SOL_S } from '../src/astro/rover.js';
import { createGroundHeights } from '../src/astro/craterGround.js';
import { bodyPointKm, bodyToEcliptic } from '../src/astro/marsFixed.js';
import { heliocentricPositions } from '../src/astro/ephemeris.js';
import { mapHeliocentric } from '../src/scale.js';
import { MONTH_S } from '../src/astro/time.js';
import { len, sub } from './helpers.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));

function load(name, crater) {
  const data = JSON.parse(read(`data/${name}.json`));
  const header = JSON.parse(read(`data/ground/${crater}.json`));
  const ground = createGroundHeights(header, new Int16Array(new Uint8Array(read(`data/${header.heights}`)).buffer));
  return { data, ground, rover: createRover(data, { groundM: ground.heightM, mastM: 2.2 }) };
}

const ROVERS = { curiosity: load('curiosity', 'gale'), perseverance: load('perseverance', 'jezero') };

/** The rover's mast-height point on the drawn ground at a time, from Mars's centre, ecliptic km. */
function groundPoint({ rover, ground }, jd) {
  const { latDeg, lonDeg } = rover.drive.placeAt(jd);
  return bodyToEcliptic(bodyPointKm(latDeg, lonDeg, (ground.heightM(latDeg, lonDeg) + 2.2) / 1000), jd);
}

for (const [name, r] of Object.entries(ROVERS)) {
  const { rover } = r;

  test(`${name}: it touches down exactly on the rover's spot, in both scales`, () => {
    const jd = rover.landingJd;
    const planets = heliocentricPositions(jd);
    const spot = groundPoint(r, jd);
    assert.ok(len(sub(sub(rover.positionKm(jd, planets), planets.mars), spot)) < 1e-3);
    for (const t of [0, 1]) {
      const shown = sub(rover.shownKm(jd, t, planets), mapHeliocentric(planets.mars, t));
      assert.ok(len(sub(shown, spot)) < 1e-3, `at scale ${t}`);
    }
  });

  test(`${name}: before entry the path is JPL's, and the descent bends gently onto the site`, () => {
    const before = rover.entryJd - 1 / 1440;
    const planets = heliocentricPositions(before);
    assert.deepEqual(rover.positionKm(before, planets), rover.flight.positionKm(before, planets));
    // Through the descent it never jumps: under 12 km/s between samples a second apart (it enters at about 6).
    let last = null;
    for (let jd = rover.entryJd - 10 / 86400; jd <= rover.landingJd + 10 / 86400; jd += 1 / 86400) {
      const p = heliocentricPositions(jd);
      const rel = sub(rover.positionKm(jd, p), p.mars);
      if (last) assert.ok(len(sub(rel, last)) < 12, `step of ${len(sub(rel, last)).toFixed(1)} km`);
      last = rel;
    }
    // And it comes down: lower at the landing than at the entry.
    const pe = heliocentricPositions(rover.entryJd), pl = heliocentricPositions(rover.landingJd);
    assert.ok(len(sub(rover.positionKm(rover.entryJd, pe), pe.mars)) > len(sub(rover.positionKm(rover.landingJd, pl), pl.mars)) + 80);
  });

  test(`${name}: on the ground it sits on the drawn ground, turning with Mars`, () => {
    const jd0 = rover.landingJd + 400.3;
    for (let k = 0; k < 8; k++) {
      const jd = jd0 + k * 0.13;
      const planets = heliocentricPositions(jd);
      const rel = sub(rover.positionKm(jd, planets), planets.mars);
      assert.ok(len(sub(rel, groundPoint(r, jd))) < 1e-6);
    }
    // A quarter of a sol on, the same spot has turned a quarter of the way round.
    const a = groundPoint(r, jd0), b = groundPoint(r, jd0 + SOL_S / 86400 / 4);
    assert.ok(len(sub(a, b)) > 1000);
  });

  test(`${name}: in true scale and viewable scale the rover is at the same spot relative to Mars`, () => {
    const jd = rover.landingJd + 900;
    const planets = heliocentricPositions(jd);
    const at = (t) => sub(rover.shownKm(jd, t, planets), mapHeliocentric(planets.mars, t));
    assert.ok(len(sub(at(0), at(1))) < 1e-6);
    assert.ok(len(sub(at(0.4), at(1))) < 1e-6);
  });

  test(`${name}: with the light held, Mars is turned by the clock and the rover placed by the time underneath`, () => {
    const jd = rover.landingJd + 900, driveJd = jd + 0.4;
    const planets = heliocentricPositions(jd);
    const rel = sub(rover.positionKm(jd, planets, { driveJd, smooth: true }), planets.mars);
    const place = bodyToEcliptic(rover.surfaceBodyKm(driveJd, { smooth: true }), jd);
    assert.ok(len(sub(rel, place)) < 1e-6);
  });

  test(`${name}: the whole drive takes two to three and a half minutes on screen under Auto pace`, () => {
    let seconds = 0;
    let jd = rover.landingJd + 3 / 1440;
    while (jd < rover.endJd) {
      const speed = rover.paceSpeed({ jd, nearest: { distanceKm: 3390 } });
      assert.equal((speed / SOL_S) % 1 < 1e-9 || 1 - ((speed / SOL_S) % 1) < 1e-9, true, 'a whole number of sols a second');
      jd += (speed / 86400) / 60;
      seconds += 1 / 60;
    }
    assert.ok(seconds >= 120 && seconds <= 210, `${seconds.toFixed(0)} s`);
  });

  test(`${name}: pace: a month a second in cruise, 10 s/s through the landing`, () => {
    const cruise = (rover.launchJd + rover.entryJd) / 2;
    assert.equal(rover.paceSpeed({ jd: cruise, nearest: { distanceKm: 5e7 } }), MONTH_S);
    assert.equal(rover.paceSpeed({ jd: cruise, nearest: { distanceKm: 1e5 } }), 3600);
    assert.equal(rover.paceSpeed({ jd: rover.entryJd - 5 / 1440, nearest: { distanceKm: 9000 } }), 10);
    assert.equal(rover.paceSpeed({ jd: (rover.entryJd + rover.landingJd) / 2, nearest: { distanceKm: 3500 } }), 10);
    assert.equal(rover.paceSpeed({ jd: rover.landingJd + 1 / 1440, nearest: { distanceKm: 3390 } }), 10);
    assert.equal(rover.paceSpeed({ jd: cruise, nearest: { distanceKm: 5e7 }, slowTo: 600 }), 600);
  });

  test(`${name}: before launch the rover is at its launch state; after the last drive, at its last waypoint`, () => {
    const early = rover.launchJd - 30;
    const planets = heliocentricPositions(early);
    // JPL's track begins as the craft leaves its rocket, some 9,000 km out; before that it waits there.
    assert.ok(len(sub(rover.positionKm(early, planets), planets.earth)) < 12000);
    const late = rover.endJd + 500;
    const p = heliocentricPositions(late);
    const { latDeg, lonDeg } = rover.drive.placeAt(rover.endJd);
    assert.deepEqual(rover.drive.placeAt(late), rover.drive.placeAt(rover.endJd));
    const rel = sub(rover.positionKm(late, p), p.mars);
    assert.ok(Math.abs(len(rel) - len(bodyPointKm(latDeg, lonDeg, (r.ground.heightM(latDeg, lonDeg) + 2.2) / 1000))) < 1e-6);
  });

  test(`${name}: milestones are in order, each with an id, and the last is today`, () => {
    const list = milestones(rover, [
      { id: 'launch', label: 'Launch', text: '' },
      { id: 'landing', label: 'Landing', text: '' },
      { id: 'first', label: 'A first stop', sol: 180, text: '' },
      { id: 'dated', label: 'A dated stop', jd: rover.landingJd + 800, text: '' },
      { id: 'today', label: 'The latest drive', text: '' },
    ]);
    for (let k = 1; k < list.length; k++) assert.ok(list[k].jd > list[k - 1].jd);
    assert.equal(list.at(-1).jd, rover.endJd);
    assert.equal(list[0].jd, rover.launchJd);
    assert.ok(list[1].jumpJd < rover.entryJd && list[1].jd === rover.landingJd);
    // The end of the last drive by sol 180 (Curiosity stood at Yellowknife Bay from sol 166).
    assert.ok(rover.drive.solAt(list[2].jd) <= 180 && rover.drive.solAt(list[2].jd) >= 150);
    assert.ok(list.every((m) => m.id && m.jumpJd <= m.jd));
  });
}

test('live numbers: Curiosity climbed about a kilometre, Perseverance about 800 m, by their last drives', () => {
  const c = ROVERS.curiosity.rover, p = ROVERS.perseverance.rover;
  const cn = c.liveNumbers(c.endJd), pn = p.liveNumbers(p.endJd);
  assert.ok(cn.climbedM > 950 && cn.climbedM < 1150, `${cn.climbedM}`);
  assert.ok(pn.climbedM > 600 && pn.climbedM < 900, `${pn.climbedM}`);
  assert.ok(cn.sol >= 5093 && pn.sol >= 2022);
  assert.ok(cn.odometerKm > 38.4 && pn.odometerKm > 45.2);
  assert.equal(c.liveNumbers(c.landingJd).climbedM, 0);
  assert.ok(cn.lmst >= 0 && cn.lmst < 24);
});
