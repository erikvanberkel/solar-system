// The James Webb Space Telescope's first weeks: where it is, which parts are
// unfolding, and how fast the clock should run to make the two-week deployment
// watchable. Pure logic; the scene and the card build on it.
import { createTrack } from './trajectory.js';
import { jdFromDate } from './time.js';
import { smoothstep } from '../scale.js';

const utc = (iso) => jdFromDate(new Date(`${iso}Z`));

export const LAUNCH_JD = utc('2021-12-25T12:20:07');
export const SEPARATION_JD = utc('2021-12-25T12:47:14');
export const L2_ARRIVAL_JD = utc('2022-01-24T19:00');
export const FIRST_IMAGES_JD = utc('2022-07-12T14:39');
const L2_DISTANCE_KM = 1.5e6;

/**
 * Each motion moves one part of the telescope from folded to deployed, in
 * UTC. Times are from NASA's Webb blog posts of the day, except: the solar
 * array's start (ESA: 69 s after separation), the second mirror wing (start
 * from ESA, end of motion from Spaceflight Now) and layer 4's end
 * (Scientific American). Not everything was reported, so some are estimates:
 * - the solar array's end, and the starts of layers 4 and 5 (NASA says only
 *   that both began "this morning");
 * - the pallets: NASA gives when each was done and that the lowering took 20
 *   and 18 minutes, not when it happened; it is placed at the end;
 * - the tower and the first mirror wing span the whole operation NASA timed,
 *   preparation and latching included; the wing's swing itself took minutes.
 * `step` groups motions into the steps shown in the card.
 */
export const MOTIONS = [
  ['solarArray', 'separation', '2021-12-25T12:48:23', '2021-12-25T12:50:30'],
  ['antenna', 'antenna', '2021-12-26T15:00', '2021-12-26T16:00'],
  ['fwdPallet', 'pallets', '2021-12-28T18:01', '2021-12-28T18:21'],
  ['aftPallet', 'pallets', '2021-12-29T00:09', '2021-12-29T00:27'],
  ['tower', 'tower', '2021-12-29T14:45', '2021-12-29T21:24'],
  ['flap', 'booms', '2021-12-30T13:52', '2021-12-30T14:00'],
  ['covers', 'booms', '2021-12-30T16:27', '2021-12-30T17:27'],
  ['boomPort', 'booms', '2021-12-31T18:30', '2021-12-31T21:49'],
  ['boomStarboard', 'booms', '2021-12-31T23:31', '2022-01-01T03:13'],
  ['layer1', 'tension', '2022-01-03T15:00', '2022-01-03T20:48'],
  ['layer2', 'tension', '2022-01-03T21:09', '2022-01-03T22:23'],
  ['layer3', 'tension', '2022-01-03T22:48', '2022-01-03T23:59'],
  ['layer4', 'tension', '2022-01-04T13:30', '2022-01-04T15:23'],
  ['layer5', 'tension', '2022-01-04T15:23', '2022-01-04T16:59'],
  ['smss', 'smss', '2022-01-05T14:52', '2022-01-05T16:28'],
  ['wingPort', 'wings', '2022-01-07T13:36', '2022-01-07T19:11'],
  ['wingStarboard', 'wings', '2022-01-08T13:53', '2022-01-08T15:28'],
].map(([key, step, start, end]) => ({ key, step, start: utc(start), end: utc(end) }));

const LEAD_DAYS = 10 / 1440; // a step starts ten minutes before its first motion

/** The steps in the card, in order. `jumpJd` is where the clock lands when one is picked. */
export const STEPS = [
  {
    id: 'separation', label: 'Separation', jumpJd: SEPARATION_JD,
    text: 'Launched from Kourou on an Ariane 5 on Christmas Day 2021. Twenty-seven minutes later, 1,400 km up, Webb let go of the rocket, and a minute after that its solar array began to open.',
  },
  {
    id: 'antenna', label: 'Antenna',
    text: 'The high-gain antenna swings out below the spacecraft. It will send home the science data, pointed at Earth while the telescope looks elsewhere.',
  },
  {
    id: 'pallets', label: 'Sunshield pallets',
    text: 'The forward and aft pallets, folded up against the telescope for launch, are lowered. They carry the sunshield, still packed inside its covers.',
  },
  {
    id: 'tower', label: 'Tower',
    text: 'A telescoping tower pushes the telescope 1.2 m away from the spacecraft, room for the sunshield to open between the hot side and the cold side.',
  },
  {
    id: 'booms', label: 'Covers and booms',
    text: 'The aft momentum flap folds out and the covers are released on 30 December. Over the next two days two booms reach out sideways, pulling the five folded layers out to their full 14 m width: a sunshield the size of a tennis court.',
  },
  {
    id: 'tension', label: 'Sunshield tensioned',
    text: 'One by one, the five layers are pulled taut and separated. Each blocks most of the heat that gets through the one below, keeping the telescope colder than −220 °C while the Sun beats on the other side.',
  },
  {
    id: 'smss', label: 'Secondary mirror',
    text: 'Three struts, each 7.6 m long, swing the secondary mirror out in front of the primary and lock it there. Light will bounce off the primary, onto it, and back into the instruments.',
  },
  {
    id: 'wings', label: 'Mirror wings',
    text: 'The two side wings of the primary mirror, each holding three of its 18 gold-coated segments, swing round 103° and latch. Webb is fully unfolded, two weeks after launch.',
  },
  {
    id: 'l2', label: 'Arrival at L2', jumpJd: L2_ARRIVAL_JD - 0.5,
    text: 'A five-minute burn puts Webb into a loose orbit around L2, 1.5 million km from Earth on the side away from the Sun, where Earth, Moon and Sun all stay behind its sunshield.',
  },
  {
    id: 'images', label: 'First images', jumpJd: FIRST_IMAGES_JD - 0.5,
    text: 'After months of aligning its 18 segments into one mirror and cooling down, the first full-colour image from Webb is unveiled on 11 July 2022 and the rest of the first set on the 12th.',
  },
].map((s) => {
  const first = MOTIONS.find((m) => m.step === s.id);
  return {
    jumpJd: first ? first.start - LEAD_DAYS : s.jumpJd,
    jd: first ? first.start : s.jumpJd,
    endJd: MOTIONS.filter((m) => m.step === s.id).reduce((end, m) => Math.max(end, m.end), s.jumpJd ?? 0),
    ...s,
  };
});

/** Index into STEPS of the latest step reached at jd, or −1 before separation. */
export function currentStep(jd) {
  let current = -1;
  STEPS.forEach((s, i) => {
    if (s.jumpJd <= jd) current = i;
  });
  return current;
}

/** The motion under way at jd, or null. */
export function activeMotion(jd) {
  return MOTIONS.find((m) => jd >= m.start && jd <= m.end) ?? null;
}

const progress = (m, jd) => (jd <= m.start ? 0 : jd >= m.end ? 1 : smoothstep(m.start, m.end, jd));

/** How far each part has unfolded at jd (0 folded … 1 deployed), for the telescope's rig. */
export function deployState(jd) {
  const state = { layers: [0, 0, 0, 0, 0] };
  for (const m of MOTIONS) {
    const p = progress(m, jd);
    if (m.key.startsWith('layer')) state.layers[Number(m.key[5]) - 1] = p;
    else state[m.key] = p;
  }
  return state;
}

// Clock speeds the pacing picks from (simulated seconds per second).
const NICE = [10, 20, 30, 60, 120, 300, 600, 1200, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800, 2629800];
const MOTION_SECONDS = 14; // on screen
const GAP_SECONDS = 1.2; // the shortest the rest of a gap may take at the chosen speed
const nicest = (limit) => NICE.reduce((best, s) => (s <= limit ? s : best), NICE[0]);

/**
 * Clock speed that makes the deployment watchable: each motion plays in about
 * a quarter of a minute, the waits between them hurry by, slowing in time
 * for the next. After the deployment it runs on towards L2 and beyond.
 */
export function paceSpeed(jd) {
  const active = activeMotion(jd);
  if (active) return nicest(((active.end - active.start) * 86400) / MOTION_SECONDS);
  const next = MOTIONS.find((m) => m.start > jd);
  if (next) {
    const nextSpeed = nicest(((next.end - next.start) * 86400) / MOTION_SECONDS);
    return Math.min(86400, Math.max(nextSpeed, nicest(((next.start - jd) * 86400) / GAP_SECONDS)));
  }
  if (jd < L2_ARRIVAL_JD) return Math.min(86400, Math.max(3600, nicest(((L2_ARRIVAL_JD - jd) * 86400) / GAP_SECONDS)));
  if (jd < FIRST_IMAGES_JD) return 604800;
  return 2629800;
}

/** Where L2 is relative to Earth (km, ecliptic): 1.5 million km straight away from the Sun. */
export function l2OffsetKm(planets) {
  const e = planets.earth;
  const r = Math.hypot(e[0], e[1], e[2]);
  const k = L2_DISTANCE_KM / r;
  return [e[0] * k, e[1] * k, e[2] * k];
}

/** Webb's path around Earth (km, ecliptic J2000, geocentric). */
export function createJwstTrack(data) {
  const track = createTrack(data.track);
  return {
    start: track.start,
    end: track.end,
    times: track.times,
    geoKm: (jd) => track.at(jd),
    /** Velocity relative to Earth, km/s. */
    velocityKmS: (jd) => track.state(Math.max(jd, track.start + 1e-6)).v,
  };
}
