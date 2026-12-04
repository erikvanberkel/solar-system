import { createMessenger, paceSpeed, milestones, nextStop } from '../astro/messenger.js';
import { createOrbiterScenario } from './orbiter.js';

// What to frame behind the spacecraft at a milestone, and how far round from
// straight behind it to look (radians, to the left, clear of the card).
// Leaving Earth, its direction swings round fast for the first hours, so the
// camera is set for where things stand half a day on.
const BACKDROP = {
  launch: { body: 'earth', leadDays: 0.5 },
  earth: { body: 'earth' },
  venus1: { body: 'venus' },
  venus2: { body: 'venus' },
  mercury1: { body: 'mercury' },
  mercury2: { body: 'mercury' },
  mercury3: { body: 'mercury' },
  arrival: { body: 'mercury', turn: -0.35 },
  eight: { body: 'mercury', turn: -0.35 },
  low: { body: 'mercury', turn: -0.35 },
  end: { body: 'mercury', turn: -0.35 },
};

/**
 * Scenario: MESSENGER's flight from launch to its crash into Mercury, along
 * the trajectory JPL publishes (a bundled copy; refresh it with
 * scripts/fetch-messenger.mjs): past Earth, Venus twice and Mercury three
 * times to shed speed, then four years and four thousand orbits of Mercury,
 * sinking at the end until it hit the surface (see createOrbiterScenario).
 */
export function createMessengerScenario(deps) {
  return createOrbiterScenario(deps, {
    id: 'messenger',
    name: 'MESSENGER',
    hotkey: 'q', // for quicksilver; M is the Moon's
    color: '#ffab73',
    dataUrl: 'data/messenger.json',
    modelUrl: 'models/messenger',
    magnify: 1000, // 6 m across its solar panels; drawn a thousand times larger or it could not be seen
    planet: 'mercury',
    nearMoonKm: {},
    type: 'Mercury orbiter · NASA / Johns Hopkins APL',
    facts: [
      ['Launched', '3 Aug 2004 · Delta II'],
      ['Mass', '1,108 kg with fuel'],
      ['Sunshade', '2.5 m × 2 m of ceramic cloth'],
    ],
    waiting: 'On the launch pad at Cape Canaveral, waiting for 3 August 2004.',
    backdrop: BACKDROP,
    create: createMessenger,
    paceSpeed,
    milestones,
    nextStop,
    // Its last passes ran below Mercury's mean radius, over plains that lie lower still.
    aboveKm: (messenger, jd) => Math.max(0, messenger.aboveKm('mercury', jd)),
    ground: 'surface',
    faces: 'sun',
    lost: true, // it crashed into Mercury
    loopsFollowPlanet: true, // Mercury moves a hundred times the width of the orbit in one turn
    passesAreStops: true,
  });
}
