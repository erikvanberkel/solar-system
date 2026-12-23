import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { voyager1Shots, HELIOSPHERE_KM, SLINGSHOT_DAYS } from '../src/tour/voyager1.js';
import { createTimeline } from '../src/tour/timeline.js';
import { placeInPicture } from '../src/tour/pose.js';
import { createVoyager } from '../src/astro/voyager.js';
import { AU_KM, heliocentricPositions } from '../src/astro/ephemeris.js';
import { eclToScene } from '../src/astro/frames.js';
import { MOONS, moonOffsetKm } from '../src/astro/moons.js';
import { bodyOrientation, bodyToScene, sceneBasis } from '../src/astro/rotation.js';
import { rocketMiddleAt, VOYAGER_1_LIFTOFF_JD } from '../src/astro/ascent.js';
import { PAD_41, heightKm, siteToScene } from '../src/astro/launchSite.js';
import { jdFromUTC } from '../src/astro/time.js';
import { SUN_RADIUS_KM } from '../src/scale.js';
import { BODIES, BODY_BY_ID } from '../src/data/bodies.js';
import { len, sub } from '../src/astro/vec3.js';

const voyager = createVoyager(JSON.parse(readFileSync(new URL('../data/voyager1.json', import.meta.url))));
const NOW = jdFromUTC(2026, 11, 22);
const CRAFT_KM = 8.7; // about what it is drawn at
const SCREENS = { wide: 1.78, 'laptop window': 1.4, phone: 0.46 };

/** The world as the app shows it at true scale, which every shot uses. */
let jd = NOW;
let planets = null, planetsAt = null;
function trueKm(id) {
  if (planetsAt !== jd) {
    planets = heliocentricPositions(jd);
    planetsAt = jd;
  }
  if (id === 'voyager1') return voyager.positionKm(jd, planets);
  if (MOONS[id]) return moonOffsetKm(id, jd).map((x, k) => x + planets[MOONS[id].planet][k]);
  return id === 'sun' ? [0, 0, 0] : planets[id];
}
function positionKm(id) {
  if (id !== 'launch') return eclToScene(trueKm(id));
  const earth = eclToScene(trueKm('earth')), { offsetKm } = PAD_41.frame(jd);
  return earth.map((x, k) => x + offsetKm[k]);
}
const line = createTimeline(voyager1Shots({
  voyager, positionKm, craftKm: CRAFT_KM, nowJd: NOW, moonPlace: (id, place) => bodyToScene(place, sceneBasis(bodyOrientation(id, jd))),
}));
const { shots } = line;
const shot = (id) => shots.find((s) => s.id === id);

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
    // Subtitles for grown-ups are held to about 17 characters a second.
    assert.ok(c.text.length / seconds <= 17, `${s.id}: "${c.text}" at ${(c.text.length / seconds).toFixed(1)} characters a second`);
  }));
});

// What each shot is about, and the part of the shot in which it has to be in the
// picture. 'wide': there is no room for it on an upright phone.
const IN_PICTURE = {
  liftoff: [['rocket', 0, 1]],
  climb: [['rocket', 0, 1]],
  away: [['earth', 0, 1], ['voyager1', 0, 1]],
  'earth-and-moon': [['earth', 0, 1], ['moon', 0, 1]],
  route: [['sun', 0, 1], ['voyager1', 0, 1], ['jupiter', 0, 1], ['saturn', 0.9, 1], ['neptune', 0.9, 1]],
  approach: [['jupiter', 0, 1]],
  closest: [['jupiter', 0, 1], ['voyager1', 0, 1]],
  io: [['io', 0, 1]],
  sunset: [['sun', 0, 1], ['jupiter', 0, 1, 'wide']],
  slingshot: [['jupiter', 0, 1], ['voyager1', 0, 1]],
  titan: [['titan', 0, 1], ['saturn', 0, 1, 'wide']],
  rings: [['saturn', 0, 1], ['voyager1', 0, 1]],
  crescent: [['saturn', 0, 1]],
  upward: [['sun', 0, 1], ['voyager1', 0, 1], ['saturn', 0, 1]],
  'pale-blue-dot': [['sun', 0, 0.3], ['neptune', 0, 0.15, 'wide'], ['earth', 0, 1]],
  interstellar: [['sun', 0, 1], ['voyager1', 0, 1]],
  today: [['voyager1', 0, 1], ['sun', 0, 1]],
};

for (const [screen, aspect] of Object.entries(SCREENS)) {
  test(`what a shot is about is in the picture, above the caption: ${screen}`, () => {
    assert.deepEqual(Object.keys(IN_PICTURE), shots.map((s) => s.id));
    const missed = [];
    for (const s of shots) {
      through(s, aspect, (pose, u) => {
        for (const [id, from, to, needs] of IN_PICTURE[s.id]) {
          if (u < from || u > to || (needs === 'wide' && aspect < 1)) continue;
          const at = id === 'rocket'
            ? siteToScene(PAD_41.frame(jd), rocketMiddleAt((jd - VOYAGER_1_LIFTOFF_JD) * 86400))
            : sub(positionKm(id), positionKm(pose.focus));
          const { x, y, ahead } = placeInPicture(at, pose, aspect);
          if (!ahead || Math.abs(x) > 1 || y > 1 || y < -0.72) missed.push(`${s.id} at ${u.toFixed(2)}: ${id} at ${x.toFixed(2)}, ${y.toFixed(2)}`);
        }
      });
    }
    assert.deepEqual(missed, []);
  });

  test(`the camera stays out of every body, and off the ground: ${screen}`, () => {
    for (const s of shots) {
      through(s, aspect, (pose, u) => {
        const camera = pose.at.map((x, k) => x + positionKm(pose.focus)[k]);
        if (s.launch) assert.ok(heightKm(PAD_41.frame(jd), pose.at) > 0.002, `${s.id} at ${u.toFixed(2)}`);
        for (const { id } of BODIES) {
          if (s.launch && id === 'earth') continue;
          const radius = id === 'sun' ? SUN_RADIUS_KM : BODY_BY_ID[id].equatorialRadiusKm;
          assert.ok(len(sub(camera, positionKm(id))) > 1.03 * radius, `${s.id} at ${u.toFixed(2)}: inside ${id}`);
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
      const { look, fov } = s.pose(Math.min(1, u), 1.78);
      assert.ok([...look, fov].every(Number.isFinite), s.id);
      // A thirtieth of a second turns the view by a small part of the picture at most.
      if (before) assert.ok(len(sub(look, before)) / ((fov * Math.PI) / 180) < 0.05, `${s.id} at ${u.toFixed(3)}`);
      before = look;
    }
  }
});

test('the figures in the captions are those of the flight', () => {
  const { jupiter, saturn } = voyager.events;
  const fromKm = (id) => len(sub(positionKm('voyager1'), positionKm(id)));
  const text = (id) => shot(id).captions.map((c) => c.text).join(' ');

  assert.match(text('closest'), /closer than our Moon is to us/);
  jd = jupiter.jd;
  assert.ok(fromKm('jupiter') < 350_000 && fromKm('jupiter') > 340_000);
  assert.ok(350_000 < len(sub(positionKm('earth'), positionKm('moon'))), 'closer than the Moon is to us');

  assert.match(text('slingshot'), /from 13 to 24 km a second/);
  assert.equal(Math.floor(voyager.speedKmS(jupiter.jd - 40)), 13);
  assert.equal(Math.round(voyager.speedKmS(jupiter.jd + SLINGSHOT_DAYS + 4)), 24);

  assert.match(text('approach'), /a year and a half/);
  assert.ok(Math.abs((jupiter.jd - voyager.events.launch) / 365.25 - 1.5) < 0.05);
  assert.match(text('approach'), /eleven times as wide as Earth/i);
  assert.equal(Math.round(BODY_BY_ID.jupiter.equatorialRadiusKm / BODY_BY_ID.earth.equatorialRadiusKm), 11);

  assert.match(text('away'), /Two hours later/);
  for (const u of [0, 1]) assert.ok(Math.abs((shot('away').jd(u) - VOYAGER_1_LIFTOFF_JD) * 24 - 2) < 0.6);
  assert.match(text('earth-and-moon'), /in one picture for the first time/);
  jd = shot('earth-and-moon').jd(0);
  assert.ok(Math.abs(jd - VOYAGER_1_LIFTOFF_JD - 14) < 1);
  assert.ok(Math.abs(fromKm('earth') / 11.66e6 - 1) < 0.01, 'as far as NASA gives for the picture');

  assert.match(text('rings'), /Beneath the rings of Saturn/);
  jd = shot('rings').jd(0.5);
  const pole = sceneBasis(bodyOrientation('saturn', jd)).y;
  const south = sub(positionKm('voyager1'), positionKm('saturn')).reduce((sum, x, k) => sum + x * pole[k], 0);
  const sunSouth = positionKm('saturn').reduce((sum, x, k) => sum - x * pole[k], 0);
  assert.ok(south < 0 && sunSouth > 0, 'below the rings, with the Sun above them');
  assert.ok(jd < saturn.jd);
});

test('the Sun goes behind Jupiter during its shot, and stays there for about two hours', () => {
  const s = shot('sunset');
  const hidden = (at) => {
    jd = at;
    const toSun = positionKm('voyager1').map((x) => -x), toJupiter = sub(positionKm('jupiter'), positionKm('voyager1'));
    const cos = toSun.reduce((sum, x, k) => sum + x * toJupiter[k], 0) / len(toSun) / len(toJupiter);
    return Math.acos(cos) < Math.asin(BODY_BY_ID.jupiter.equatorialRadiusKm / len(toJupiter));
  };
  assert.ok(!hidden(s.jd(0)) && hidden(s.jd(1)));
  let end = s.jd(1);
  while (hidden(end)) end += 1 / 24 / 12;
  assert.ok(Math.abs((end - s.jd(1)) * 24 - 2.2) < 0.4);
});

test('it comes out of the Sun’s bubble in August 2012, and is about a light-day away today', () => {
  const s = shot('interstellar');
  const out = (u) => len(voyager.positionKm(s.jd(u))) - HELIOSPHERE_KM;
  assert.ok(out(0) < 0 && out(1) > 0);
  assert.ok(Math.abs(len(voyager.positionKm(jdFromUTC(2012, 7, 25))) - HELIOSPHERE_KM) < 0.5 * AU_KM);

  assert.match(shot('today').captions[0].text, /about a day/);
  // It is recorded, so it has to stay true for a while: through 2028 at least.
  for (const at of [NOW, jdFromUTC(2028, 11, 31)]) {
    const planets = heliocentricPositions(at);
    const hours = len(sub(voyager.positionKm(at, planets), planets.earth)) / 299792.458 / 3600;
    assert.ok(hours > 23 && hours < 26, `${hours} h`);
  }
});

test('the narrator says what the captions say, when they say it, and is never cut off', () => {
  // After changing a caption or a shot's length: scripts/build-tour-sound.py.
  const track = JSON.parse(readFileSync(new URL('../sounds/voyager1-tour.json', import.meta.url)));
  assert.equal(track.seconds, line.total);
  const captions = shots.flatMap((s, i) => s.captions.map((c, k) => ({
    text: c.text, at: Math.round(100 * (line.starts[i] + c.at)) / 100, until: line.starts[i] + (s.captions[k + 1]?.at ?? s.seconds),
  })));
  assert.deepEqual(track.lines.map(({ text, at }) => ({ text, at })), captions.map(({ text, at }) => ({ text, at })));
  track.lines.forEach((l, i) => assert.ok(l.from > l.at && l.to < captions[i].until, l.text));
});
