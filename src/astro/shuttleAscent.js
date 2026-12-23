// Discovery's climb on STS-31, from the pad until its tank is let go. There is
// no public tracking data of it: the heights and speeds are those of NASA's press
// kit (90-44, April 1990, "STS-31 Trajectory Sequence of Events"), the times of
// what was let go those of the mission report (NSTS-08207), and the way over the
// ground follows from the two. It flew due east, to an orbit no more tilted than
// the pad is north.
import { RE_KM as EARTH_KM, smoothstep } from '../scale.js';
import { createCurve } from './curve.js';

/** Seconds from lift-off. */
export const SHUTTLE_ASCENT = {
  enginesLit: -6.6,
  roll: [9, 15],
  boostersGone: 125.8,
  enginesOff: 511,
  tankGone: 528,
  end: 640,
};

const FOOT = 0.0003048; // km
/** Seconds, speed over the ground (feet a second) and height (feet), as the press kit gives them. */
export const FLIGHT_TABLE = [
  [0, 0, 0], [9, 160, 605], [15, 313, 2173], [28, 656, 7771], [51, 1155, 25972], [59, 1321, 33823],
  [126, 4145, 159670], [246, 7153, 341470], [513, 24768, 361988], [519, 24783, 366065],
];
// It leaves the ground from standstill, straight up until it has rolled.
const height = createCurve(
  [...FLIGHT_TABLE.map(([s, , feet]) => [s, feet * FOOT]), [SHUTTLE_ASCENT.end, 480000 * FOOT]],
  { 0: 0, 1: 160 * FOOT, 2: 306 * FOOT },
);
const speed = createCurve([...FLIGHT_TABLE.map(([s, fps]) => [s, fps * FOOT]), [SHUTTLE_ASCENT.end, 24790 * FOOT]]);

const STEP = 0.5; // s
/** Distance flown over the ground, step by step: whatever of the speed is not upward goes east. */
const downrange = (() => {
  const out = [0];
  for (let i = 1; i * STEP <= SHUTTLE_ASCENT.end; i++) {
    const s = (i - 0.5) * STEP;
    const across = Math.sqrt(Math.max(0, speed.at(s) ** 2 - height.slopeAt(s) ** 2));
    out.push(out[i - 1] + (s < SHUTTLE_ASCENT.roll[0] ? 0 : across * STEP));
  }
  return out;
})();

/** How far it leans over (radians from the vertical where it is) at `s` seconds, as shuttles did. */
const lean = createCurve([[0, 0], [10, 0], [28, 0.3], [51, 0.62], [126, 1.13], [246, 1.42], [400, 1.62], [513, 1.6], [640, 1.6]]);

/**
 * The shuttle `s` seconds after lift-off, on its way due east: its height and
 * way over the ground (km), its speed over the ground (km/s), how far it leans
 * over and how far it has rolled (radians): a quarter turn, onto its back.
 */
export function stackAt(s) {
  const at = Math.min(downrange.length - 1.001, Math.max(0, s / STEP)), i = Math.floor(at);
  return {
    heightKm: height.at(s),
    speedKmS: s <= 0 ? 0 : speed.at(s),
    downrangeKm: downrange[i] + (downrange[i + 1] - downrange[i]) * (at - i),
    lean: lean.at(s),
    roll: (Math.PI / 2) * smoothstep(...SHUTTLE_ASCENT.roll, s),
  };
}

/** How strongly the three main engines and the two boosters burn at `s` seconds, 0 to 1. */
export const shuttleBurning = (s) => ({
  engines: smoothstep(SHUTTLE_ASCENT.enginesLit, SHUTTLE_ASCENT.enginesLit + 2.5, s) * (1 - smoothstep(SHUTTLE_ASCENT.enginesOff - 0.5, SHUTTLE_ASCENT.enginesOff + 0.5, s)),
  boosters: smoothstep(-0.05, 0.25, s) * (1 - smoothstep(SHUTTLE_ASCENT.boostersGone - 8, SHUTTLE_ASCENT.boostersGone - 1, s)),
});

/**
 * A booster `s` seconds after lift-off, from where it hangs beside the tank:
 * metres `out` to its side, `back` toward the engines and `down`, away from the
 * orbiter, and its `tumble` (radians). Small rockets at both its ends push it off.
 */
export function boosterFallAt(s) {
  const t = Math.max(0, s - SHUTTLE_ASCENT.boostersGone);
  return { out: 3.4 * t + 0.25 * t * t, back: 1.6 * t + 2.1 * t * t, down: 1.5 * t, tumble: 0.004 * t * t + 0.012 * t };
}

/** The tank after it is let go: metres `away` from the orbiter's belly and `back`, and its `tumble` (radians). */
export function tankFallAt(s) {
  const t = Math.max(0, s - SHUTTLE_ASCENT.tankGone);
  return { away: 1.2 * t, back: 0.12 * t + 0.01 * t * t, tumble: 0.006 * t };
}

/** How high the shuttle stands on its platform over the ground round the pad, in metres. */
export const DECK_M = 18;
/** The middle of the whole stack over its foot, the boosters' skirts. */
const STACK_MIDDLE_M = 28;

/** Where the stack's foot is `s` seconds after lift-off, in metres east and up of the pad, over the round Earth, with its lean from the pad's own vertical and its roll. */
export function stackFootAt(s) {
  const { heightKm, downrangeKm, lean: leaning, roll } = stackAt(s);
  const a = downrangeKm / EARTH_KM;
  return {
    x: 1000 * (EARTH_KM + heightKm) * Math.sin(a),
    y: 1000 * ((EARTH_KM + heightKm) * Math.cos(a) - EARTH_KM) + DECK_M,
    lean: leaning + a,
    roll,
  };
}
/** The middle of the stack, in metres east, up and south of the pad. */
export function stackMiddleAt(s) {
  const { x, y, lean: leaning } = stackFootAt(s);
  return [x + STACK_MIDDLE_M * Math.sin(leaning), y + STACK_MIDDLE_M * Math.cos(leaning), 0];
}
