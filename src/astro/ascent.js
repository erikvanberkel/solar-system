// A Titan IIIE-Centaur's climb with a Voyager on top, from lift-off until its
// boosters are gone. JPL's track of Voyager 1 starts 64 minutes after lift-off,
// so this is a reconstruction, not tracking data: the times of the events are
// those of NASA's Voyager press kit (77-136, August 1977, "Typical Voyager launch
// sequence"); the height and speed follow from the rocket's thrust and mass (NASA
// TM X-68249, 1973) under gravity and drag, tipping over toward the east.
import { jdFromUTC } from './time.js';

/** Voyager 1's lift-off: 12:56:01 UTC on 5 September 1977. */
export const VOYAGER_1_LIFTOFF_JD = jdFromUTC(1977, 8, 5, 12, 56, 1);

/** Seconds from lift-off. */
export const ASCENT = {
  boostersOut: 109,
  coreIgnition: 111,
  boosterSeparation: 122,
  end: 200, // as far as the climb is worked out; the first stage burns until 260
};

const G = 9.81e-3; // km/s²
const EARTH_KM = 6371;
const STEP = 0.1; // s
// Tonnes and meganewtons.
const LIFTOFF_T = 633;
const BOOSTER_FUEL_T = 2 * 192;
const BOOSTER_EMPTY_T = 2 * 34;
const BOOSTER_THRUST = [10.6, 6.9]; // both together, at lift-off and as they run out
const CORE_THRUST = 2.31;
const CORE_FUEL_T_PER_S = 0.79;
const DRAG = 0.011; // of the frontal area at sea level, tuned to a usual height for Titan's boosters to go, about 45 km
const AIR_SCALE_KM = 7.5;

/** How far the rocket leans over from the vertical (radians) at `s` seconds: straight up at first, then steadily over. */
export function leanAt(s) {
  if (s <= 10) return 0;
  return 1.02 * (1 - Math.exp(-(((s - 10) / 62) ** 1.35)));
}

const smooth = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * (3 - 2 * u); };

/** How strongly the boosters and the core's engines burn at `s` seconds, 0 to 1. */
export const burning = (s) => ({
  boosters: s < 0 ? smooth((s + 0.2) / 0.2) : 1 - smooth((s - ASCENT.boostersOut + 4) / 7),
  core: smooth((s - ASCENT.coreIgnition) / 1.2),
});

/** The climb, step by step: [height, distance east, speed up, speed east, acceleration along the rocket]. */
const track = (() => {
  const out = [];
  let mass = LIFTOFF_T, y = 0, x = 0, vy = 0, vx = 0;
  for (let i = 0; i * STEP <= ASCENT.end; i++) {
    const s = i * STEP;
    if (Math.abs(s - ASCENT.boosterSeparation) < STEP / 2) mass -= BOOSTER_EMPTY_T;
    const { boosters, core } = burning(s);
    const thrust = boosters * (BOOSTER_THRUST[0] + ((BOOSTER_THRUST[1] - BOOSTER_THRUST[0]) * s) / ASCENT.boostersOut) + core * CORE_THRUST;
    const v = Math.hypot(vx, vy);
    const drag = DRAG * Math.exp(-y / AIR_SCALE_KM) * v * v * 1e3;
    const push = (thrust - drag) / mass; // MN over tonnes: km/s² (1e6 N / 1e3 kg / 1e3 m)
    const lean = leanAt(s);
    out.push([y, x, vy, vx, push]);
    const ax = push * Math.sin(lean), ay = push * Math.cos(lean) - G * (1 - (vx * vx) / (G * EARTH_KM));
    vx += ax * STEP;
    vy += ay * STEP;
    x += vx * STEP;
    y = Math.max(0, y + vy * STEP);
    mass -= boosters * (BOOSTER_FUEL_T / ASCENT.boostersOut) * STEP + core * CORE_FUEL_T_PER_S * STEP;
  }
  return out;
})();

/**
 * The rocket `s` seconds after lift-off, on the way due east: its foot's height
 * above the pad and distance along the ground (km), its speed (km/s) and how far
 * it leans over from the vertical where it is (radians). Before lift-off it stands on the pad.
 */
export function ascentAt(s) {
  const at = Math.min(track.length - 1.001, Math.max(0, s / STEP));
  const i = Math.floor(at), f = at - i;
  const [heightKm, downrangeKm, vy, vx, push] = track[i].map((a, k) => a + (track[i + 1][k] - a) * f);
  return { heightKm, downrangeKm, speedKmS: Math.hypot(vx, vy), lean: leanAt(s), push };
}

/** A point `heightKm` over the ground `downrangeKm` east of the pad, as km east and up of the pad, over the round Earth. */
export function overGround(heightKm, downrangeKm) {
  const a = downrangeKm / EARTH_KM;
  return [(EARTH_KM + heightKm) * Math.sin(a), (EARTH_KM + heightKm) * Math.cos(a) - EARTH_KM];
}

/**
 * A booster `s` seconds after lift-off, from where it hangs on the rocket:
 * metres `out` to its side and `back` toward the rocket's foot, and its
 * `tumble` (radians) with its nose swinging out. Small rockets push it off
 * sideways while the core pulls ahead.
 */
export function boosterFall(s) {
  const t = Math.max(0, s - ASCENT.boosterSeparation);
  return { out: 4.5 * t + 0.35 * t * t, back: 1.5 * t + 3.6 * t * t, tumble: 0.012 * t * t + 0.02 * t };
}

/** The rocket's length and the height its foot stands at on the pad, metres. */
export const ROCKET_M = 48.8;
export const STAND_M = 9;

/** Where the rocket's foot is `s` seconds after lift-off, in metres east and up of the pad, and its lean from the pad's vertical. */
export function rocketFootAt(s) {
  const { heightKm, downrangeKm, lean } = ascentAt(s);
  const [x, y] = overGround(heightKm, downrangeKm);
  return { x: 1000 * x, y: 1000 * y + STAND_M, lean: lean + downrangeKm / EARTH_KM };
}

/** The middle of the rocket `s` seconds after lift-off, in metres east, up and south of the pad. */
export function rocketMiddleAt(s) {
  const { x, y, lean } = rocketFootAt(s);
  return [x + (ROCKET_M / 2) * Math.sin(lean), y + (ROCKET_M / 2) * Math.cos(lean), 0];
}
