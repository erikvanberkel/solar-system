// The guided tour of Voyager 1: three minutes from lift-off to today. What each
// shot shows, how long, and what is said. The spacecraft, the planets and their
// moons are where they were at the time given; the camera stands wherever the view is best.
import { ASCENT, VOYAGER_1_LIFTOFF_JD, rocketMiddleAt } from '../astro/ascent.js';
import { clearOfGround, siteFrame, siteToScene } from '../astro/launchSite.js';
import { AU_KM, heliocentricPositions } from '../astro/ephemeris.js';
import { dateFromJd, jdFromUTC } from '../astro/time.js';
import { eclToScene } from '../astro/frames.js';
import { VOLCANOES, volcanoDirection } from '../astro/io.js';
import { cross, len, sub, unit } from '../astro/vec3.js';
import { formatDateUTC, formatKm } from '../ui/format.js';
import { NORTH, add, ease, lookingAt, mix, mixLog, overShoulder, ramp, scaled, turned } from './pose.js';

const HOUR = 1 / 24;
const LIGHT_KM_S = 299792.458;
const DEG = Math.PI / 180;

const EARTH_AND_MOON_JD = jdFromUTC(1977, 8, 18, 19); // when it was the 11.66 million km away that NASA gives for the picture
const PALE_BLUE_DOT_JD = jdFromUTC(1990, 1, 14, 4, 48);
const INTERSTELLAR_JD = jdFromUTC(2012, 7, 25);
/** The slingshot is shown from this long before it to this long after. */
export const SLINGSHOT_DAYS = 8;
/** Where the bubble the Sun blows ends: Voyager 1 came out of it 121.6 times as far out as Earth is (NASA/JPL). */
export const HELIOSPHERE_KM = 121.6 * AU_KM;
/** The planets in the family portrait's wide view, as points of light. */
export const PORTRAIT_PLANETS = ['venus', 'earth', 'jupiter', 'saturn', 'uranus', 'neptune'];

const PELE = volcanoDirection(VOLCANOES.find((v) => v.name === 'Pele'));

const RECONSTRUCTED = 'The launch is reconstructed from NASA’s records. After it, the flight is as tracked.';

/** The direction round the Sun (scene) at `azimuth` and `height` degrees. */
const around = (azimuth, height) => [
  Math.cos(height * DEG) * Math.cos(azimuth * DEG), Math.sin(height * DEG), Math.cos(height * DEG) * Math.sin(azimuth * DEG),
];

/**
 * The shots, for createTourPlayer. `voyager` is the flight (createVoyager);
 * `positionKm(id)` where a body or the craft is shown now (scene, km);
 * `moonPlace(id, place)` the direction (scene) from a moon's centre to a place on it, given in its own frame;
 * `craftKm` the craft's drawn size; `nowJd` today.
 */
export function voyager1Shots({ voyager, positionKm, moonPlace, craftKm, nowJd }) {
  const { events } = voyager;
  const jupiterJd = events.jupiter.jd, saturnJd = events.saturn.jd;
  const from = (a, b) => sub(positionKm(b), positionKm(a)); // a to b
  const towardSun = (id) => unit(scaled(positionKm(id), -1));
  const date = (jd) => formatDateUTC(dateFromJd(jd));
  const speed = (jd) => `${voyager.speedKmS(jd).toFixed(voyager.speedKmS(jd) < 100 ? 1 : 0)} km/s`;
  const between = (a, b) => (u) => mix(a, b, u);
  const CRAFT = 'voyager1';

  const interstellarJd = (u) => mix(PALE_BLUE_DOT_JD, INTERSTELLAR_JD, ramp(u, 0, 0.75)) + 365.25 * 5 * ramp(u, 0.7, 1);

  /** Slowest at the meeting itself, where it all happens. */
  const slingshotJd = (u) => jupiterJd + SLINGSHOT_DAYS * Math.sign(u - 0.5) * Math.abs(2 * u - 1) ** 1.35;

  /** Seconds since lift-off in the first shots. */
  const liftoffS = (u) => mix(-1.4, 9.2, u);
  const climbS = (u) => mix(ASCENT.boosterSeparation - 8, ASCENT.boosterSeparation + 15, u);
  const afterLiftoff = (s) => VOYAGER_1_LIFTOFF_JD + s / 86400;
  /** A pose by the launch site, given in metres east, up and south of it. */
  const bySite = (s, { at, target, ...pose }) => {
    const frame = siteFrame(afterLiftoff(s));
    return {
      ...lookingAt({ focus: 'launch', at: siteToScene(frame, at), target: siteToScene(frame, target), up: frame.y, ...pose }),
      clear: (place) => clearOfGround(frame, place),
    };
  };
  const fromSunKm = (jd) => len(voyager.positionKm(jd));
  const fromEarthKm = (jd) => {
    const planets = heliocentricPositions(jd);
    return len(sub(voyager.positionKm(jd, planets), planets.earth));
  };
  const suns = (jd) => `${date(jd)} · ${Math.round(fromSunKm(jd) / AU_KM)} times as far from the Sun as Earth`;
  const hoursNow = fromEarthKm(nowJd) / LIGHT_KM_S / 3600;

  const shots = [
    {
      id: 'liftoff', seconds: 8, scale: 1, launch: true, sky: () => 0, bodies: ['earth'],
      jd: (u) => afterLiftoff(liftoffS(u)),
      line: () => '5 September 1977 · 8:56 in the morning',
      note: RECONSTRUCTED,
      captions: [{ at: 0.6, text: 'Cape Canaveral, Florida. A Titan rocket lifts Voyager 1 off the ground.' }],
      pose(u, aspect) {
        const s = liftoffS(u), [, height] = rocketMiddleAt(s);
        // The camera is slow to follow, so the rocket climbs in the picture first.
        return bySite(s, { at: [62, 3.5, 128], target: [0, mix(33, height - 2, ramp(u, 0.3, 1.05)), 0], place: [-0.12, mix(0.02, 0.1, u)], fov: 47, aspect });
      },
    },
    {
      id: 'climb', seconds: 9, scale: 1, launch: true, sky: () => 0.25, bodies: ['earth'],
      jd: (u) => afterLiftoff(climbS(u)),
      line: (u) => { const s = climbS(u); return `${Math.floor(s / 60)} min ${String(Math.floor(s % 60)).padStart(2, '0')} s after lift-off`; },
      note: RECONSTRUCTED,
      captions: [{ at: 0.6, text: 'Two minutes up, its two boosters are spent and fall away. The sky is already black.' }],
      pose(u, aspect) {
        // From ahead and to the south, looking back at it and the coast it left.
        const s = climbS(u), rocket = rocketMiddleAt(s);
        return bySite(s, {
          at: add(rocket, [mix(64, 46, u), mix(-6, 6, u), mix(40, 58, u)]), target: add(rocket, [mix(-6, -14, u), mix(-4, -9, u), 0]), place: [0, 0.12], fov: 48, aspect,
        });
      },
    },
    {
      id: 'away', seconds: 7, scale: 1, craft: true, fill: 0.3, bodies: ['earth'],
      jd: between(events.launch + 0.75 * HOUR, events.launch + 1.5 * HOUR),
      line: (u) => `${formatKm(fromEarthKm(mix(events.launch + 0.75 * HOUR, events.launch + 1.5 * HOUR, u)) - 6371)} above Earth`,
      captions: [{ at: 0.6, text: 'Two hours later the spacecraft flies alone. It will never come back.' }],
      pose: (u, aspect) => overShoulder({
        focus: CRAFT, toFar: from(CRAFT, 'earth'), farAt: [mix(-0.55, -0.7, u), 0.16], nearAt: [mix(0.62, 0.5, u), -0.08], distance: mix(2.7, 3.4, u) * craftKm, fov: 38, aspect,
      }),
    },
    {
      id: 'earth-and-moon', seconds: 8, scale: 1, sky: (u) => mix(1, 0.12, ramp(u, 0.15, 0.6)), bodies: ['earth', 'moon'],
      jd: () => EARTH_AND_MOON_JD,
      line: () => `${date(EARTH_AND_MOON_JD)} · ${formatKm(fromEarthKm(EARTH_AND_MOON_JD))} away`,
      captions: [{ at: 0.6, text: 'Two weeks out, it looks back and takes the first picture of its kind: Earth and Moon together.' }],
      pose(u, aspect) {
        const back = from('earth', CRAFT), moon = from('earth', 'moon'), sight = unit(scaled(back, -1));
        // Tilted, as its own picture was, so that the two fill the frame: Earth below, the Moon above and to the right.
        const across = unit(cross(sight, cross(moon, sight)));
        const up = turned(across, sight, -52 * DEG);
        return lookingAt({
          focus: 'earth', at: scaled(back, 0.98), target: scaled(moon, 0.5), place: [0, 0.12], fov: mixLog(14, 0.42, ramp(u, 0.04, 0.72)), up, aspect,
        });
      },
    },
    {
      id: 'route', seconds: 16, scale: 1, lines: true, bodies: ['jupiter'],
      jd: between(events.launch + 1, jupiterJd - 25),
      line: (u) => date(mix(events.launch + 1, jupiterJd - 25, u)),
      captions: [
        { at: 0.6, text: 'Next stop: Jupiter, then Saturn. The Sun pulls it back all the way, and bends its path into a curve.' },
        { at: 8, text: 'The timing is rare. Only about once in 175 years do the outer planets line up so well for a grand tour.' },
      ],
      pose(u, aspect) {
        const out = ramp(u, 0.42, 0.9);
        return lookingAt({ focus: 'sun', at: scaled(around(mix(20, 48, u), mix(64, 52, u)), mixLog(9.8, 62, out) * AU_KM), place: [0, 0.08], fov: 45, chart: true, aspect });
      },
    },
    {
      id: 'approach', seconds: 14, scale: 1, bodies: ['jupiter'],
      jd: between(jupiterJd - 31 * HOUR, jupiterJd - 26 * HOUR),
      line: () => date(jupiterJd - 28 * HOUR),
      captions: [
        { at: 0.8, text: 'After a year and a half, a point of light ahead grows into a world.' },
        { at: 7.2, text: 'Jupiter: eleven times as wide as Earth, and all of it weather.' },
      ],
      pose(u, aspect) {
        const dir = turned(unit(from('jupiter', CRAFT)), NORTH, mix(-0.75, -0.42, u));
        return lookingAt({ focus: 'jupiter', at: scaled(add(dir, NORTH, mix(0.12, 0.03, u)), mixLog(1.6e7, 2.35e5, u ** 0.8)), place: [mix(0, 0.16, u), mix(0.05, 0.12, u)], fov: 40, aspect });
      },
    },
    {
      id: 'closest', seconds: 13, scale: 1, craft: true, fill: 0.3, bodies: ['jupiter', 'io'],
      jd: between(jupiterJd - 2.6 * HOUR, jupiterJd + 1.7 * HOUR),
      line: (u) => { const jd = mix(jupiterJd - 2.6 * HOUR, jupiterJd + 1.7 * HOUR, u); return `${date(jd)} · ${speed(jd)}`; },
      captions: [
        { at: 0.6, text: 'Voyager 1 swings past at less than 350,000 km, closer than our Moon is to us.' },
        { at: 7, text: 'It crosses from the day side into the night in a few hours.' },
      ],
      pose: (u, aspect) => overShoulder({
        focus: CRAFT, toFar: from(CRAFT, 'jupiter'), farAt: [mix(0.42, -0.42, ease(u)), 0.2], nearAt: [mix(-0.85, 0.85, ease(u)), mix(-0.2, -0.12, u)], distance: mix(5.4, 5, u) * craftKm, fov: 27, aspect,
      }),
    },
    {
      id: 'io', seconds: 11, scale: 1, sky: () => 0.4, bodies: ['io', 'jupiter'],
      jd: between(jupiterJd + 2.7 * HOUR, jupiterJd + 3.1 * HOUR),
      line: (u) => `${formatKm(len(from('io', CRAFT)))} from Io`,
      captions: [
        { at: 0.6, text: 'Then the moon Io, and the great surprise of the flight.' },
        { at: 4.6, text: 'Volcanoes, throwing plumes into space. Nobody had ever seen one erupt beyond Earth.' },
      ],
      pose(u, aspect) {
        // From the side where the plume of Pele, the largest it saw, stands out against black space.
        const pele = moonPlace('io', PELE), sun = towardSun('io');
        const level = unit(cross(pele, cross(sun, pele)));
        const dir = unit(add(turned(level, pele, mix(-0.95, -1.3, ease(u))), pele, mix(0.12, -0.12, u)));
        const up = turned(pele, dir, 35 * DEG);
        return lookingAt({ focus: 'io', at: scaled(dir, mix(7600, 5400, ease(u))), place: [mix(0.1, 0.22, u), mix(-0.02, -0.18, u)], fov: 40, up, aspect });
      },
    },
    {
      id: 'sunset', seconds: 8, scale: 1, bodies: ['jupiter'],
      jd: between(jupiterJd + 4.36 * HOUR, jupiterJd + 4.66 * HOUR),
      line: () => date(jupiterJd),
      captions: [{ at: 0.6, text: 'The Sun sets behind Jupiter, and for two hours Voyager 1 flies through its shadow.' }],
      pose(u, aspect) {
        const at = from('jupiter', CRAFT);
        const sun = scaled(positionKm('jupiter'), -1);
        return lookingAt({ focus: 'jupiter', at, target: add(at, unit(sub(sun, at)), len(at)), place: [mix(0.34, 0.28, u), 0.1], fov: 21, aspect });
      },
    },
    {
      id: 'slingshot', seconds: 13, scale: 1, lines: true, ownPath: true, bodies: ['jupiter'],
      jd: slingshotJd,
      line: (u) => `${date(slingshotJd(u))} · ${speed(slingshotJd(u))} round the Sun`,
      captions: [
        { at: 0.6, text: 'How a slingshot works: Jupiter is racing round the Sun, and Voyager 1 swings close behind it.' },
        { at: 6.8, text: 'The giant’s pull drags it along: from 13 to 24 km a second, without a drop of fuel.' },
      ],
      pose(u, aspect) {
        // Held still over the place where the two meet, so that both are seen to move.
        const meeting = sub(eclToScene(heliocentricPositions(jupiterJd).jupiter), positionKm('jupiter'));
        const [x, , z] = eclToScene(voyager.heliocentricState(jupiterJd + 20).v);
        // On a wide screen it leaves to the upper right, on an upright one straight up.
        const up = turned(unit([x, 0, z]), NORTH, aspect > 1 ? 48 * DEG : 0);
        return lookingAt({ focus: 'jupiter', at: add(add(meeting, NORTH, 2.25e7), up, -7e6), target: meeting, place: [0, 0.02], fov: 45, chart: true, up, aspect });
      },
    },
    {
      id: 'titan', seconds: 7, scale: 1, bodies: ['titan', 'saturn'],
      jd: between(saturnJd - 18.7 * HOUR, saturnJd - 18.3 * HOUR),
      line: () => date(saturnJd - 18 * HOUR),
      captions: [{ at: 0.6, text: 'Saturn’s moon Titan, wrapped in haze. To see it this close, the team gave up a flight to Pluto.' }],
      pose(u, aspect) {
        const dir = unit(add(turned(unit(from('saturn', 'titan')), NORTH, mix(0.5, 0.58, u)), NORTH, 0.05));
        return lookingAt({ focus: 'titan', at: scaled(dir, mix(9600, 8600, u)), place: [mix(-0.78, -0.74, u), 0.02], fov: 34, aspect });
      },
    },
    {
      id: 'rings', seconds: 10, scale: 1, craft: true, fill: 0.15, bodies: ['saturn'],
      jd: between(saturnJd - 3.6 * HOUR, saturnJd - 0.7 * HOUR),
      line: (u) => { const jd = mix(saturnJd - 3.6 * HOUR, saturnJd - 0.7 * HOUR, u); return `${date(jd)} · ${speed(jd)}`; },
      captions: [
        { at: 0.6, text: 'Down it dives, under Saturn’s rings.' },
        { at: 4.4, text: 'They are lit from above; down here only the sunlight that filters through is left.' },
      ],
      pose: (u, aspect) => overShoulder({
        focus: CRAFT, toFar: from(CRAFT, 'saturn'), farAt: [mix(-0.3, -0.1, u), mix(0.18, 0.12, u)], nearAt: [mix(0.75, 0.62, u), -0.5], distance: mix(7.5, 6.5, u) * craftKm, fov: mix(46, 62, ease(u)), aspect,
      }),
    },
    {
      id: 'crescent', seconds: 13, scale: 1, bodies: ['saturn'],
      jd: between(saturnJd + 30 * HOUR, saturnJd + 33 * HOUR),
      line: () => date(saturnJd + 31 * HOUR),
      captions: [
        { at: 0.6, text: 'A last look back: Saturn as a crescent, its shadow lying across the rings.' },
        { at: 7, text: 'From Earth it never looks like this. We only ever see its sunlit side.' },
      ],
      pose(u, aspect) {
        const dir = unit(from('saturn', CRAFT));
        return lookingAt({ focus: 'saturn', at: scaled(turned(dir, NORTH, mix(-0.16, 0.12, u)), mixLog(3.2e5, 5.1e5, ease(u))), place: [mix(-0.08, 0.04, u), 0.1], fov: 38, aspect });
      },
    },
    {
      id: 'upward', seconds: 12, scale: 1, lines: true, bodies: [],
      jd: between(saturnJd + 10, PALE_BLUE_DOT_JD),
      line: (u) => suns(mix(saturnJd + 10, PALE_BLUE_DOT_JD, u)),
      captions: [
        { at: 0.6, text: 'Titan had its price: Saturn bent the path up, out of the plane where all the planets circle.' },
        { at: 6.6, text: 'There is nothing left to visit. From here it is all distance.' },
      ],
      pose(u, aspect) {
        const out = unit(positionKm(CRAFT));
        const side = turned(unit([out[0], 0, out[2]]), NORTH, mix(1.35, 1.7, u));
        return lookingAt({ focus: 'sun', at: scaled(unit(add(side, NORTH, 0.11)), mixLog(34, 74, u) * AU_KM), target: scaled(out, mix(3, 11, u) * AU_KM), place: [0, 0.05], fov: 45, chart: true, aspect });
      },
    },
    {
      id: 'pale-blue-dot', seconds: 12, scale: 1, dots: true, sky: (u) => mix(1, 0.05, ramp(u, 0.3, 0.55)), bodies: [],
      jd: () => PALE_BLUE_DOT_JD,
      line: () => `${date(PALE_BLUE_DOT_JD)} · ${(fromEarthKm(PALE_BLUE_DOT_JD) / 1e9).toFixed(0)} billion km from home`,
      captions: [
        { at: 0.6, text: 'Before its cameras are switched off, it turns round once more, to the Sun and its planets.' },
        { at: 6.6, text: 'That speck is Earth: the pale blue dot. Everyone you ever heard of lived there.' },
      ],
      pose(u, aspect) {
        const sunward = towardSun(CRAFT), toEarth = unit(from(CRAFT, 'earth')), toNeptune = unit(from(CRAFT, 'neptune'));
        const near = ramp(u, 0.26, 0.52);
        const wide = unit(add(sunward, toNeptune, 0.55));
        // Before the craft, or its model would be in the way.
        const at = scaled(sunward, 30 * craftKm);
        return lookingAt({
          focus: CRAFT, at, target: add(at, unit(add(scaled(wide, 1 - near), toEarth, near)), 1e6), place: [0, mix(0, 0.1, near)], fov: mixLog(50, 1.15, ramp(u, 0.27, 0.66)), aspect,
        });
      },
    },
    {
      id: 'interstellar', seconds: 9, scale: 1, lines: true, bubble: (u) => ramp(u, 0.12, 0.5), bodies: [],
      jd: interstellarJd,
      line: (u) => suns(interstellarJd(u)),
      note: 'The bubble’s edge is drawn as a ball; its true shape is not known.',
      captions: [{ at: 0.6, text: 'In 2012 it leaves the bubble of particles the Sun blows round itself: the first spacecraft between the stars.' }],
      pose(u, aspect) {
        const out = unit(positionKm(CRAFT));
        const side = turned(unit([out[0], 0, out[2]]), NORTH, mix(1.2, 1.5, u));
        return lookingAt({ focus: 'sun', at: scaled(unit(add(side, NORTH, 0.35)), mixLog(85, 350, ramp(u, 0, 0.8)) * AU_KM), target: scaled(out, mix(16, 20, u) * AU_KM), place: [0, 0.1], fov: 45, chart: true, aspect });
      },
    },
    {
      id: 'today', seconds: 10, scale: 1, craft: true, fill: 0.4, bodies: [],
      jd: between(nowJd - 0.01, nowJd),
      line: () => `Today · ${(fromEarthKm(nowJd) / 1e9).toFixed(1)} billion km from Earth`,
      captions: [
        { at: 0.6, text: `Today even light needs ${hoursNow >= 24 ? 'more than' : 'almost'} a full day to reach it. No machine has ever been farther.` },
        { at: 6, text: 'And after all these years, Voyager 1 still calls home.' },
      ],
      pose: (u, aspect) => overShoulder({
        focus: CRAFT, toFar: towardSun(CRAFT), farAt: [mix(-0.95, -0.8, u), mix(0.45, 0.4, u)], nearAt: [mix(0.25, 0.4, u), mix(-0.02, -0.05, u)], distance: mixLog(2.1, 5.5, ease(u)) * craftKm, fov: 40, aspect,
      }),
    },
  ];
  return shots.map((s) => ({ lines: false, ...s }));
}
