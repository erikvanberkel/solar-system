import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { M100_DEG, discoveryShots } from '../src/tour/discovery.js';
import { createTimeline } from '../src/tour/timeline.js';
import { placeInPicture } from '../src/tour/pose.js';
import { EDWARDS, PAD_39B, heightKm, siteToScene } from '../src/astro/launchSite.js';
import { SHUTTLE_ASCENT, stackAt, stackFootAt, stackMiddleAt } from '../src/astro/shuttleAscent.js';
import { M100, STS31, attitudeAt, discoveryKm, doorsAt, entryAt, hubbleAt, hubbleAxesAt, hubbleKm, orbit1990, tilted, wingsAt } from '../src/astro/sts31.js';
import { createIss, geodetic } from '../src/astro/iss.js';
import { heliocentricPositions } from '../src/astro/ephemeris.js';
import { eclToScene } from '../src/astro/frames.js';
import { jdFromUTC } from '../src/astro/time.js';
import { RE_KM } from '../src/scale.js';
import { add, dot, len, scaled, sub, unit } from '../src/astro/vec3.js';

const NOW = jdFromUTC(2026, 11, 23, 12);
const today = createIss(JSON.parse(readFileSync(new URL('../data/hubble.json', import.meta.url))));
const SCREENS = { wide: 1.78, 'laptop window': 1.4, phone: 0.46 };
const sinceLiftoff = (at) => (at - STS31.liftoff) * 86400;

/** The world as the app shows it at true scale, which every shot uses. */
let jd = NOW;
const FROM_EARTH = {
  earth: () => [0, 0, 0],
  pad39b: () => PAD_39B.frame(jd).offsetKm,
  stack: () => add(PAD_39B.frame(jd).offsetKm, siteToScene(PAD_39B.frame(jd), stackMiddleAt(sinceLiftoff(jd)))),
  discovery: () => discoveryKm(jd),
  hubble: () => (jd > jdFromUTC(2008, 0, 1) ? today.positionKm(jd) : hubbleKm(jd)),
};
let earth = null, earthAt = null;
function positionKm(id) {
  if (earthAt !== jd) { earth = eclToScene(heliocentricPositions(jd).earth); earthAt = jd; }
  return add(earth, FROM_EARTH[id]());
}
const fromEarth = (km) => add(positionKm('earth'), km);
const line = createTimeline(discoveryShots({ positionKm, today, nowJd: NOW }));
const { shots } = line;
const shot = (id) => shots.find((s) => s.id === id);

/** A place given in metres along a craft's axes from its middle. */
const aboard = (id, { x, y, z }, m) => add(positionKm(id), [0, 1, 2].map((k) => (m[0] * x[k] + m[1] * y[k] + m[2] * z[k]) / 1000));
const hubbleAxes = () => {
  if (jd > STS31.released) return hubbleAxesAt(jd);
  const { x, y, z } = attitudeAt(jd), { tilt } = hubbleAt(jd);
  const [a, b, c] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v) => tilted(v, tilt)).map((v) => [0, 1, 2].map((k) => v[0] * x[k] + v[1] * y[k] + v[2] * z[k]));
  return { x: a, y: b, z: c };
};
const stack = (high) => {
  const s = sinceLiftoff(jd), { x, y, lean } = stackFootAt(s);
  return fromEarth(add(PAD_39B.frame(jd).offsetKm, siteToScene(PAD_39B.frame(jd), [x + high * Math.sin(lean), y + high * Math.cos(lean), 0])));
};
const PLACES = {
  'stack top': () => stack(56), 'stack foot': () => stack(0),
  nose: () => aboard('discovery', attitudeAt(jd), [0, 18.5, 0]), tail: () => aboard('discovery', attitudeAt(jd), [0, -16.5, 4]), bay: () => aboard('discovery', attitudeAt(jd), [0, 0, 0]),
  'hubble top': () => aboard('hubble', hubbleAxes(), [0, 6.6, 0]), 'hubble foot': () => aboard('hubble', hubbleAxes(), [0, -6.6, 0]),
  'left wing': () => aboard('hubble', hubbleAxes(), [-4.5, 0, 0]), 'right wing': () => aboard('hubble', hubbleAxes(), [4.5, 0, 0]),
  sun: () => [0, 0, 0],
  runway: () => fromEarth(EDWARDS.frame(jd).offsetKm),
  M100: () => add(positionKm('hubble'), M100, 1e9),
  'M100 edge': () => add(positionKm('hubble'), unit(add(M100, hubbleAxesAt(jd).x, (0.25 * M100_DEG * Math.PI) / 180)), 1e9),
};

/** Every pose of a shot, sampled: fn(pose, u). */
function through(s, aspect, fn) {
  for (let u = 0.02; u <= 0.99; u += 0.05) {
    jd = s.jd(u);
    fn(s.pose(u, aspect), u);
  }
}

test('the tour lasts three minutes', () => {
  assert.ok(Math.abs(line.total - 180) <= 1, `${line.total} s`);
});

test('every caption can be read at a relaxed pace', () => {
  shots.forEach((s) => s.captions.forEach((c, i) => {
    const seconds = (s.captions[i + 1]?.at ?? s.seconds - 0.3) - c.at;
    assert.ok(c.text.length / seconds <= 17, `${s.id}: "${c.text}" at ${(c.text.length / seconds).toFixed(1)} characters a second`);
  }));
});

// What each shot is about, and the part of the shot in which it has to be in the
// picture. 'wide': there is no room for it on an upright phone.
const IN_PICTURE = {
  liftoff: [['stack foot', 0, 1], ['stack top', 0, 1]],
  roll: [['stack foot', 0, 1], ['stack top', 0, 1]],
  boosters: [['stack foot', 0, 1], ['stack top', 0, 1]],
  tank: [['stack', 0, 1]],
  orbit: [['earth', 0, 1], ['discovery', 0, 1]],
  doors: [['bay', 0, 1], ['nose', 0, 1, 'wide'], ['tail', 0, 1, 'wide']],
  lift: [['hubble top', 0, 1], ['hubble foot', 0, 1], ['nose', 0, 1, 'wide'], ['tail', 0, 1, 'wide']],
  wings: [['hubble top', 0, 1], ['hubble foot', 0, 1], ['right wing', 0, 1], ['nose', 0, 1, 'wide']],
  stuck: [['hubble top', 0, 1], ['hubble foot', 0, 1], ['left wing', 0, 1]],
  freed: [['hubble top', 0, 1], ['hubble foot', 0, 1], ['left wing', 0, 1], ['right wing', 0, 1]],
  release: [['hubble top', 0, 1], ['hubble foot', 0, 1], ['nose', 0, 1, 'wide'], ['tail', 0, 1, 'wide']],
  sunset: [['hubble', 0, 1], ['discovery', 0, 1], ['sun', 0, 0.6, 'wide']],
  entry: [['nose', 0, 1], ['tail', 0, 1]],
  glide: [['nose', 0, 1], ['tail', 0, 1], ['runway', 0.75, 1]],
  sight: [['hubble', 0, 0.1], ['M100', 0.24, 1], ['M100 edge', 0.4, 1]],
  today: [['hubble top', 0, 1], ['hubble foot', 0, 1]],
};

for (const [screen, aspect] of Object.entries(SCREENS)) {
  test(`what a shot is about is in the picture, above the caption: ${screen}`, () => {
    assert.deepEqual(Object.keys(IN_PICTURE), shots.map((s) => s.id));
    const missed = [];
    for (const s of shots) {
      through(s, aspect, (pose, u) => {
        for (const [id, from, to, needs] of IN_PICTURE[s.id]) {
          if (u < from || u > to || (needs === 'wide' && aspect < 1)) continue;
          const { x, y, ahead } = placeInPicture(sub(PLACES[id]?.() ?? positionKm(id), positionKm(pose.focus)), pose, aspect);
          if (!ahead || Math.abs(x) > 1 || y > 1 || y < -0.75) missed.push(`${s.id} at ${u.toFixed(2)}: ${id} at ${x.toFixed(2)}, ${y.toFixed(2)}`);
        }
      });
    }
    assert.deepEqual(missed, []);
  });

  test(`the camera stays out of the craft, off the ground and out of Earth: ${screen}`, () => {
    for (const s of shots) {
      through(s, aspect, (pose, u) => {
        const camera = add(pose.at, positionKm(pose.focus)), name = `${s.id} at ${u.toFixed(2)}`;
        if (s.launch === true) assert.ok(heightKm(PAD_39B.frame(jd), pose.at) > 0.002, name);
        else assert.ok(len(sub(camera, positionKm('earth'))) > RE_KM + 3, name);
        if (!s.craft) return;
        // Clear of each as a capsule along its length.
        for (const [id, axis, half, radius] of [['discovery', () => attitudeAt(jd).y, 17, 7], ['hubble', () => hubbleAxes().y, 6.6, 3]]) {
          const d = scaled(sub(camera, positionKm(id)), 1000), along = Math.max(-half, Math.min(half, dot(d, axis())));
          assert.ok(len(sub(d, scaled(axis(), along))) > radius, `${name}: inside ${id}`);
        }
      });
    }
  });
}

test('every shot is drawn at true scale, and moves on without a jump of the camera', () => {
  for (const s of shots) {
    assert.equal(s.scale, 1, s.id);
    let before = null;
    for (let u = 0; u <= 1.0001; u += 1 / (s.seconds * 30)) {
      jd = s.jd(Math.min(1, u));
      const { look, at, fov } = s.pose(Math.min(1, u), 1.78);
      assert.ok([...look, ...at, fov].every(Number.isFinite), s.id);
      // A thirtieth of a second turns the view by a small part of the picture at most.
      if (before) assert.ok(len(sub(look, before)) / ((fov * Math.PI) / 180) < 0.05, `${s.id} at ${u.toFixed(3)}`);
      before = look;
    }
  }
});

test('the shots run on in time, from lift-off to today', () => {
  let last = 0;
  for (const s of shots) for (const u of [0, 0.25, 0.5, 0.75, 1]) {
    assert.ok(s.jd(u) >= last, `${s.id} at ${u}`);
    last = s.jd(u);
  }
  assert.ok(last <= NOW && NOW - last < 0.15);
});

test('the figures in the captions are those of the flight', () => {
  const text = (id) => shot(id).captions.map((c) => c.text).join(' ');
  const during = (id) => [0, 0.5, 1].map((u) => shot(id).jd(u));

  assert.match(text('boosters'), /Two minutes/);
  assert.ok(during('boosters').every((at) => Math.abs(sinceLiftoff(at) - 120) < 15));
  assert.match(text('tank'), /Nine minutes/);
  assert.ok(during('tank').every((at) => Math.abs(sinceLiftoff(at) - 540) < 20));
  assert.ok(during('tank').every((at) => sinceLiftoff(at) < SHUTTLE_ASCENT.end), 'before the scenario shows Discovery itself');
  assert.match(text('orbit'), /More than six hundred kilometres up/);
  for (const at of during('orbit')) assert.ok(geodetic(discoveryKm(at), at).heightKm > 605);
  assert.match(text('doors'), /doors open/);
  assert.deepEqual(during('doors').filter((at, i) => i !== 1).map((at) => doorsAt(at).left), [0, 1]);
  assert.match(text('wings'), /One solar wing unrolls/);
  assert.deepEqual([wingsAt(shot('wings').jd(1)).right, wingsAt(shot('wings').jd(1)).left], [1, 0]);
  assert.match(text('stuck'), /second one sticks/);
  assert.ok(wingsAt(shot('stuck').jd(0)).left === 0 && wingsAt(shot('stuck').jd(1)).left < 0.5);
  assert.match(text('freed'), /third try… works/);
  assert.equal(wingsAt(shot('freed').jd(1)).left, 1);
  assert.match(text('release'), /The arm lets go/);
  assert.ok(shot('release').jd(0) < STS31.released && shot('release').jd(0.25) > STS31.released);
  // The speed of sound is about 0.3 km/s up there.
  assert.match(text('entry'), /twenty-five times the speed of sound/);
  assert.ok(Math.abs(len(sub(entryAt(STS31.airMet + 11 / 86400).km, entryAt(STS31.airMet + 9 / 86400).km)) / 2 / 0.3 - 25) < 2);
  assert.match(text('glide'), /just after sunrise/);
  const sunUp = (at) => (Math.asin(dot(orbit1990.sunDir(at), entryAt(at).up)) * 180) / Math.PI;
  assert.ok(during('glide').every((at) => sunUp(at) > 3 && sunUp(at) < 12));
  assert.match(text('sight'), /In 1993/);
  assert.equal(Math.round(shot('sight').jd(1) - shot('sight').jd(0)), 34); // "one month later"
});

test('what is to be seen by daylight is, and the sunset is one', () => {
  for (const id of ['doors', 'lift', 'wings', 'stuck', 'freed', 'release', 'today']) {
    const orbit = id === 'today' ? today : orbit1990;
    for (const u of [0, 0.5, 1]) assert.ok(!orbit.inShadow(shot(id).jd(u)), `${id} at ${u}`);
  }
  assert.ok(!orbit1990.inShadow(shot('sunset').jd(0)) && orbit1990.inShadow(shot('sunset').jd(1)));
});

test('Hubble has a clear view of the galaxy in both its pictures', () => {
  for (const u of [0, 1]) {
    jd = shot('sight').jd(u);
    const at = hubbleKm(jd);
    assert.ok(dot(unit(at), M100) > 0.8, 'Earth is well behind it');
  }
});

const track = new URL('../sounds/discovery-tour.json', import.meta.url);
test('the narrator says what the captions say, when they say it, and is never cut off', { skip: !existsSync(track) }, () => {
  // After changing a caption or a shot's length: scripts/build-tour-sound.py.
  const { seconds, lines } = JSON.parse(readFileSync(track));
  assert.equal(seconds, line.total);
  const captions = shots.flatMap((s, i) => s.captions.map((c, k) => ({
    text: c.text, at: Math.round(100 * (line.starts[i] + c.at)) / 100, until: line.starts[i] + (s.captions[k + 1]?.at ?? s.seconds),
  })));
  assert.deepEqual(lines.map(({ text, at }) => ({ text, at })), captions.map(({ text, at }) => ({ text, at })));
  lines.forEach((l, i) => assert.ok(l.from > l.at && l.to < captions[i].until, l.text));
});
