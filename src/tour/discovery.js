// The guided tour of STS-31: three minutes from lift-off to today. What each
// shot shows, how long, and what is said. When things happened and how high and
// fast it went is NASA's (see astro/sts31.js and astro/shuttleAscent.js); the
// camera stands wherever the view is best.
import { RE_KM } from '../scale.js';
import { PAD_39B, EDWARDS, clearOfGround, siteToScene } from '../astro/launchSite.js';
import { SHUTTLE_ASCENT, stackAt, stackMiddleAt } from '../astro/shuttleAscent.js';
import { M100, STS31, attitudeAt, entryAt, hubbleAxesAt, orbit1990 } from '../astro/sts31.js';
import { geodetic } from '../astro/iss.js';
import { dateFromJd, jdFromUTC } from '../astro/time.js';
import { add, cross, dot, len, scaled, sub, turned, unit } from '../astro/vec3.js';
import { formatDateUTC, formatKm, formatTimeUTC } from '../ui/format.js';
import { ease, lookingAt, mix, mixLog, overShoulder, ramp } from './pose.js';

const SECOND = 1 / 86400, MINUTE = 60 * SECOND;
const DEG = Math.PI / 180;

const CLIMB_NOTE = 'The climb is reconstructed from NASA’s figures.';
const BAY_NOTE = 'What happens is as NASA’s report tells it; the times of this day are estimated.';
const HOME_NOTE = 'The way home is reconstructed: NASA’s report gives its times, but no track.';

/** The width in the sky of Hubble's pictures of M100, about. */
export const M100_DEG = 0.01;

/** When in the lap from `jd` on Hubble has M100 highest over Earth: nothing is in the way then. */
function clearSightJd(jd, orbit = orbit1990) {
  const lap = orbit.periodMinutes * MINUTE;
  let best = jd, most = -Infinity;
  for (let i = 0; i < 90; i++) {
    const at = jd + (i / 90) * lap, up = dot(unit(orbit.positionKm(at)), M100);
    if (up > most) { most = up; best = at; }
  }
  return best;
}
const MORNING = 15 * MINUTE;
/** The last moment before `jd` at which Hubble had been out of the night for this long. */
function morningBefore(jd, orbit) {
  let at = jd;
  const lap = orbit.periodMinutes * MINUTE;
  for (let i = 0; i < 200; i++) {
    at = jd - (i / 100) * lap;
    if (orbit.inShadow(at - MINUTE) && !orbit.inShadow(at)) break;
  }
  return at + MORNING <= jd ? at + MORNING : at + MORNING - lap;
}

/** The two pictures of M100: before the repair and after it. */
const BLURRED_JD = clearSightJd(jdFromUTC(1993, 10, 27, 12)), SHARP_JD = clearSightJd(jdFromUTC(1993, 11, 31, 12));

/**
 * The shots, for createTourPlayer. `positionKm(id)` is where a body or craft is
 * shown now (scene, km); `today` Hubble's orbit now (createIss); `nowJd` today.
 */
export function discoveryShots({ positionKm, today, nowJd }) {
  const from = (a, b) => sub(positionKm(b), positionKm(a)); // a to b
  const between = (a, b) => (u) => mix(a, b, u);
  const date = (jd) => formatDateUTC(dateFromJd(jd));
  const clockTime = (jd) => `${date(jd)} · ${formatTimeUTC(dateFromJd(jd))} UTC`;
  const height = (id, jd) => formatKm(geodetic(from('earth', id), jd).heightKm);

  const afterLiftoff = (s) => STS31.liftoff + s * SECOND;
  const sinceLiftoff = (s) => `${Math.floor(s / 60)} min ${String(Math.floor(s % 60)).padStart(2, '0')} s · ${formatKm(stackAt(s).heightKm)} up`;
  /** Seconds since lift-off in the first shots. */
  const liftoffS = (u) => mix(-6.9, 7.6, u), rollS = (u) => mix(8.2, 18.5, u);
  const boostersS = (u) => mix(SHUTTLE_ASCENT.boostersGone - 6.5, SHUTTLE_ASCENT.boostersGone + 8, u);
  const tankS = (u) => mix(SHUTTLE_ASCENT.tankGone - 3, SHUTTLE_ASCENT.tankGone + 24, u);

  /** A pose by a site on the ground, given in metres east, up and south of it. */
  const bySite = (site, focus, jd, { at, target, ...pose }) => {
    const frame = site.frame(jd);
    return {
      ...lookingAt({ focus, at: siteToScene(frame, at), target: siteToScene(frame, target), up: frame.y, ...pose }),
      clear: (place) => clearOfGround(frame, place),
    };
  };
  const byPad = (s, pose) => bySite(PAD_39B, 'pad39b', afterLiftoff(s), pose);
  /** A pose by a craft, given in metres along its own axes (right, toward the nose, out of the cargo bay) with Earth below. */
  const byCraft = (focus, { x, y, z }, { at, target = [0, 0, 0], ...pose }) => {
    const place = (m) => [0, 1, 2].map((k) => (m[0] * x[k] + m[1] * y[k] + m[2] * z[k]) / 1000);
    return lookingAt({ focus, at: place(at), target: place(target), up: z, ...pose });
  };
  const byDiscovery = (jd, pose) => byCraft('discovery', attitudeAt(jd), pose);

  const doorsJd = between(STS31.doors - 8 * SECOND, STS31.doors + 3.3 * MINUTE);
  const liftJd = between(STS31.lift + 0.5 * MINUTE, STS31.lifted + 0.4 * MINUTE);
  const wingsJd = between(STS31.firstWing - 5 * MINUTE, STS31.firstWing + 5.5 * MINUTE);
  const stuckJd = between(STS31.stuck - 3.4 * MINUTE, STS31.stuck + 1.8 * MINUTE);
  const freedJd = between(STS31.freed - 4.4 * MINUTE, STS31.freed + 0.7 * MINUTE);
  const releaseJd = (u) => STS31.released + mix(-14, 150, u ** 1.5) * SECOND;
  const sunsetJd = between(STS31.released + 25.3 * MINUTE, STS31.released + 28.3 * MINUTE);
  const entryJd = between(STS31.airMet + 545 * SECOND, STS31.airMet + 672 * SECOND);
  const glideJd = between(STS31.airMet + 1702 * SECOND, STS31.airMet + 1764 * SECOND);
  const todayJd = morningBefore(nowJd - 5 * MINUTE, today);

  return [
    {
      id: 'liftoff', seconds: 12, launch: true, sky: () => 0, bodies: ['earth'],
      jd: (u) => afterLiftoff(liftoffS(u)),
      line: () => '24 April 1990 · 8:33 in the morning',
      note: CLIMB_NOTE,
      captions: [
        { at: 0.8, text: 'Cape Canaveral, 1990. Discovery waits, with a telescope on board.' },
        { at: 7.4, text: 'And then… it goes.' },
      ],
      pose(u, aspect) {
        const s = liftoffS(u), [, height] = stackMiddleAt(s);
        // From the south-east, clear of the smoke, and slow to follow.
        return byPad(s, { at: [mix(176, 170, u), 6, mix(142, 134, u)], target: [0, mix(47, height + 4, ramp(u, 0.55, 1.05)), 0], place: [mix(0.04, 0, u), mix(0, 0.08, u)], fov: 40, aspect });
      },
    },
    {
      id: 'roll', seconds: 7, launch: true, sky: () => 0, bodies: ['earth'],
      jd: (u) => afterLiftoff(rollS(u)),
      line: (u) => { const { speedKmS } = stackAt(rollS(u)); return `${Math.round(speedKmS * 360) * 10} km/h`; },
      note: CLIMB_NOTE,
      captions: [{ at: 0.6, text: 'It rolls onto its back, and heads out over the Atlantic.' }],
      pose(u, aspect) {
        // From above and beside it, looking back down at the pad it left.
        const s = rollS(u), at = stackMiddleAt(s);
        return byPad(s, { at: add(at, [mix(84, 60, u), mix(66, 88, u), mix(78, 88, u)]), target: add(at, [0, -8, 0]), place: [mix(0.05, 0, u), 0.14], fov: 46, aspect });
      },
    },
    {
      id: 'boosters', seconds: 10, launch: true, sky: () => 0.3, bodies: ['earth'],
      jd: (u) => afterLiftoff(boostersS(u)),
      line: (u) => sinceLiftoff(boostersS(u)),
      note: CLIMB_NOTE,
      captions: [{ at: 0.9, text: 'Two minutes. The boosters have burned a thousand tonnes of fuel, and fall away.' }],
      pose(u, aspect) {
        const s = boostersS(u), at = stackMiddleAt(s);
        return byPad(s, { at: add(at, [mix(74, 58, u), mix(12, 30, u), mix(62, 88, u)]), target: add(at, [mix(0, -12, u), mix(0, -9, u), 0]), place: [0, 0.1], fov: 48, aspect });
      },
    },
    {
      id: 'tank', seconds: 8, launch: 'high', fill: 0.12, sky: () => 0.35, bodies: ['earth'],
      jd: (u) => afterLiftoff(tankS(u)),
      line: (u) => sinceLiftoff(tankS(u)),
      note: CLIMB_NOTE,
      captions: [{ at: 0.6, text: 'Nine minutes after lift-off, the great tank is empty. They let it go.' }],
      pose(u, aspect) {
        const jd = afterLiftoff(tankS(u)), up = unit(from('earth', 'stack')), south = PAD_39B.frame(jd).z, east = unit(cross(up, south));
        const place = ([e, h, s]) => [0, 1, 2].map((k) => (e * east[k] + h * up[k] + s * south[k]) / 1000);
        return lookingAt({ focus: 'stack', at: place([mix(66, 74, u), mix(26, 34, u), mix(36, 48, u)]), target: place([0, mix(0, 7, u), 0]), place: [0, 0.1], up, fov: 46, aspect });
      },
    },
    {
      id: 'orbit', seconds: 12, lines: true, bodies: ['earth'],
      jd: between(STS31.inOrbit - 20 * MINUTE, STS31.inOrbit + 14 * MINUTE),
      line: (u, jd) => `${height('discovery', jd)} above Earth`,
      captions: [
        { at: 0.8, text: 'More than six hundred kilometres up. No shuttle has ever been this high.' },
        { at: 6.9, text: 'Up here, there is no air to blur the stars.' },
      ],
      pose(u, aspect) {
        const jd = STS31.inOrbit - 3 * MINUTE, side = orbit1990.sunDir(jd), middle = unit(orbit1990.positionKm(jd));
        const dir = turned(unit(add(add(middle, side, 0.8), [0, 1, 0], 0.45)), [0, 1, 0], mix(-0.3, 0.05, u));
        return lookingAt({ focus: 'earth', at: scaled(dir, mix(4.1, 3.5, ease(u)) * RE_KM), place: [0, 0.08], fov: 45, chart: true, aspect });
      },
    },
    {
      id: 'doors', seconds: 12, craft: true, fill: 0.12, bodies: ['earth'],
      jd: doorsJd,
      line: () => date(STS31.doors),
      captions: [{ at: 0.9, text: 'The cargo doors open. Inside lies Hubble, the size of a bus.' }],
      pose: (u, aspect) => byDiscovery(doorsJd(u), {
        at: [mix(17, 11, ease(u)), mix(33, 26, ease(u)), mix(16, 30, ease(u))], target: [0, mix(4, 3, u), 0], place: [0, 0.14], fov: 52, aspect,
      }),
    },
    {
      id: 'lift', seconds: 14, craft: true, fill: 0.12, bodies: ['earth'],
      jd: liftJd,
      line: () => date(STS31.lift),
      note: BAY_NOTE,
      captions: [
        { at: 0.8, text: 'Slowly, the robot arm lifts eleven tonnes of telescope out of the bay.' },
        { at: 7.6, text: 'It weighs nothing here. But once it moves, it is hard to stop.' },
      ],
      pose: (u, aspect) => byDiscovery(liftJd(u), {
        at: [mix(21, 28, ease(u)), mix(23, 28, ease(u)), mix(12, 11, u)], target: [0, mix(1, 3, u), mix(3, 7, ease(u))], place: [0, mix(0.12, 0.16, u)], fov: 52, aspect,
      }),
    },
    {
      id: 'wings', seconds: 9, craft: true, fill: 0.12, bodies: ['earth'],
      jd: wingsJd,
      line: () => date(STS31.firstWing),
      note: BAY_NOTE,
      captions: [{ at: 0.8, text: 'One solar wing unrolls. From now on, Hubble lives on sunlight.' }],
      pose: (u, aspect) => byDiscovery(wingsJd(u), {
        at: [mix(25, 21, u), mix(26, 28, u), mix(15, 17, u)], target: [mix(0, 1.5, u), 5, 8.5], place: [0, 0.2], fov: 50, aspect,
      }),
    },
    {
      id: 'stuck', seconds: 10, craft: true, fill: 0.14, bodies: ['earth'],
      jd: stuckJd,
      line: () => date(STS31.stuck),
      note: BAY_NOTE,
      captions: [{ at: 0.8, text: 'But the second one sticks. In the airlock, two astronauts stand ready to go out.' }],
      pose: (u, aspect) => byDiscovery(stuckJd(u), {
        at: [mix(-34, -29, u), mix(-17, -13, u), mix(20, 18, u)], target: [0, 3, 8], place: [mix(-0.05, -0.12, u), 0.22], fov: 50, aspect,
      }),
    },
    {
      id: 'freed', seconds: 6, craft: true, fill: 0.12, bodies: ['earth'],
      jd: freedJd,
      line: () => date(STS31.freed),
      note: BAY_NOTE,
      captions: [{ at: 0.7, text: 'The third try… works.' }],
      pose: (u, aspect) => byDiscovery(freedJd(u), {
        at: [mix(7, 2, u), mix(42, 45, u), mix(17, 19, u)], target: [0, 5.5, 8], place: [0, 0.2], fov: 50, aspect,
      }),
    },
    {
      id: 'release', seconds: 12, craft: true, fill: 0.12, bodies: ['earth'],
      jd: releaseJd,
      line: (u, jd) => clockTime(jd),
      captions: [
        { at: 0.8, text: 'The arm lets go. Hubble is on its own.' },
        { at: 6.4, text: 'Gently, Discovery backs away.' },
      ],
      pose(u, aspect) {
        // From above, beside Hubble, down past it at Discovery and the ocean.
        const jd = releaseJd(u), apart = 1000 * len(from('discovery', 'hubble'));
        return byDiscovery(jd, {
          at: [mix(26, 52, u), mix(30, 58, u), mix(22, 0.8 * apart + 14, u)], target: [0, 3, mix(7, 0.6 * apart, u)], place: [0, 0.12], fov: 52, aspect,
        });
      },
    },
    {
      id: 'sunset', seconds: 9, craft: true, fill: 0.25, bodies: ['earth'],
      jd: sunsetJd,
      line: (u, jd) => clockTime(jd),
      captions: [{ at: 0.8, text: 'For two days, Discovery stays near, just in case. Then it is time to go home.' }],
      pose(u, aspect) {
        // Past Hubble, back at Discovery and the Sun going down behind them.
        return overShoulder({
          focus: 'hubble', toFar: from('hubble', 'discovery'), farAt: [mix(0.42, 0.34, u), -0.12], nearAt: [mix(-0.5, -0.42, u), 0.3], distance: mix(0.026, 0.029, u),
          fov: 40, up: unit(from('earth', 'hubble')), aspect,
        });
      },
    },
    {
      id: 'entry', seconds: 13, craft: true, landing: 'high', fill: 0.03, sky: () => 0.6, bodies: ['earth'],
      jd: entryJd,
      line: () => { const { speedKmS, heightKm: up } = entryAt(entryJd(0.5)); return `${(Math.round(speedKmS * 36) * 100).toLocaleString('en-US')} km/h · ${formatKm(up)} up`; },
      note: HOME_NOTE,
      captions: [
        { at: 0.8, text: 'It meets the air at twenty-five times the speed of sound.' },
        { at: 6.6, text: 'Around it, the air itself begins to glow.' },
      ],
      pose(u, aspect) {
        const { ahead, up } = entryAt(entryJd(u)), side = cross(ahead, up);
        // From before it, at the belly that takes the heat, its wake streaming out behind.
        const at = [0, 1, 2].map((k) => (mix(40, 26, u) * ahead[k] + mix(36, 48, u) * side[k] + mix(-3, 5, u) * up[k]) / 1000);
        return lookingAt({ focus: 'discovery', at, place: [mix(0.2, 0.28, u), 0.12], up, fov: 50, aspect });
      },
    },
    {
      id: 'glide', seconds: 11, craft: true, landing: true, fill: 0.1, sky: () => 0, bodies: ['earth'],
      jd: glideJd,
      line: () => { const { heightKm: up, toGoKm } = entryAt(glideJd(0.5)); return `${formatKm(up)} up · ${formatKm(toGoKm)} to go`; },
      note: HOME_NOTE,
      captions: [{ at: 0.8, text: 'And now it is a glider, with one chance to land. California, just after sunrise.' }],
      pose(u, aspect) {
        const { ahead, up } = entryAt(glideJd(u)), side = cross(ahead, up);
        // From behind and above, down over the desert at the dry lakes and the runway ahead.
        const at = [0, 1, 2].map((k) => (mix(-34, -50, u) * ahead[k] + mix(34, 13, u) * side[k] + mix(11, 11.5, u) * up[k]) / 1000);
        return lookingAt({ focus: 'discovery', at, place: [mix(0.05, -0.02, u), -0.06], up, fov: 50, aspect });
      },
    },
    {
      id: 'sight', seconds: 20, craft: true, fill: 0.12, sky: (u) => mix(1, 0, ramp(u, 0.2, 0.31)),
      picture: (u) => ({ strength: ramp(u, 0.24, 0.36), share: ramp(u, 0.76, 0.86) }),
      jd: (u) => (u < 0.81 ? BLURRED_JD : SHARP_JD), // halfway through the change of picture
      line: (u, jd) => `The galaxy M100 · ${date(jd)}`,
      note: 'Pictures by Hubble: NASA, STScI',
      captions: [
        { at: 0.8, text: 'But Hubble’s first pictures are blurred. Its mirror has the wrong shape… by a fiftieth of a hair.' },
        { at: 9.1, text: 'In 1993, seven astronauts fly up and correct its sight.' },
        { at: 15.3, text: 'The same galaxy, one month later.' },
      ],
      pose(u, aspect) {
        // Hubble from behind, then along its line of sight, and in on what it looks at.
        const { x, y, z } = hubbleAxesAt(BLURRED_JD);
        const at = [0, 1, 2].map((k) => (4 * x[k] - 23 * y[k] + 6.5 * z[k]) / 1000);
        const away = ramp(u, 0.06, 0.21), look = unit(add(scaled(unit(at), away - 1), y, away));
        return lookingAt({ focus: 'hubble', at, target: add(at, look, 1e6), place: [0, 0.1], up: z, fov: mixLog(46, 0.84 * M100_DEG, ramp(u, 0.2, 0.37)), aspect });
      },
    },
    {
      id: 'today', seconds: 15, craft: true, fill: 0.12, bodies: ['earth'],
      jd: between(todayJd, todayJd + 3 * MINUTE),
      line: (u, jd) => `Today · ${height('hubble', jd)} above Earth`,
      captions: [
        { at: 0.8, text: 'It has since seen light that travelled for more than thirteen billion years.' },
        { at: 8.1, text: 'Discovery stands in a museum now. But Hubble… is still looking.' },
      ],
      pose(u, aspect) {
        const jd = mix(todayJd, todayJd + 3 * MINUTE, u), up = unit(from('earth', 'hubble')), sun = today.sunDir(jd);
        const level = unit(sub(sun, scaled(up, dot(sun, up)))), side = cross(level, up);
        const far = mixLog(20, 40, ease(u));
        const dir = unit(add(add(scaled(level, 0.55), side, mix(0.8, 0.45, u)), up, mix(0.16, 0.5, u)));
        return lookingAt({ focus: 'hubble', at: scaled(dir, far / 1000), place: [mix(0.1, 0.2, u), 0.14], up, fov: 46, aspect });
      },
    },
  ];
}
