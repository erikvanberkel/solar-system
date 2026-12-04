import { createJuno, paceSpeed, milestones, nextStop, MOONS } from '../astro/juno.js';
import { createOrbiterScenario } from './orbiter.js';

// What to frame behind the spacecraft at a milestone, and how far round from
// straight behind it to look (radians, to the left, clear of the card).
// Leaving Earth, its direction swings round fast for the first hours, so the
// camera is set for where things stand half a day on.
const BACKDROP = {
  launch: { body: 'earth', leadDays: 0.5 },
  earth: { body: 'earth' },
  arrival: { body: 'jupiter', turn: -0.35 },
  ganymede: { body: 'ganymede', turn: -0.35 },
  europa: { body: 'europa', turn: -0.35 },
  io1: { body: 'io', turn: -0.35 },
  io2: { body: 'io', turn: -0.35 },
  today: { body: 'jupiter', turn: -0.35 },
};

/**
 * Scenario: Juno's flight from launch to today, along the trajectory JPL
 * publishes (a bundled copy; refresh it with scripts/fetch-juno.mjs): out past
 * Mars and back for an Earth flyby, then years of long orbits over Jupiter's
 * poles, past Ganymede, Europa and Io (see createOrbiterScenario).
 */
export function createJunoScenario(deps) {
  return createOrbiterScenario(deps, {
    id: 'juno',
    name: 'Juno',
    hotkey: 'j',
    color: '#9be38a',
    dataUrl: 'data/juno.json',
    modelUrl: 'models/juno',
    magnify: 1000, // 20 m across its solar wings; drawn a thousand times larger or it could not be seen
    planet: 'jupiter',
    nearMoonKm: Object.fromEntries(MOONS.map((moon) => [moon, 2e5])),
    type: 'Jupiter orbiter · NASA / JPL, SwRI',
    facts: [
      ['Launched', '5 Aug 2011 · Atlas V'],
      ['Mass', '3,625 kg with fuel'],
      ['Power', 'Sunlight, three 9 m wings'],
    ],
    waiting: 'On the launch pad at Cape Canaveral, waiting for 5 August 2011.',
    backdrop: BACKDROP,
    create: createJuno,
    paceSpeed,
    milestones,
    nextStop,
    // Jupiter is flattened, and Juno passes over its poles.
    aboveKm: (juno, jd) => juno.aboveKm('jupiter', jd),
    passesAreStops: true,
  });
}
