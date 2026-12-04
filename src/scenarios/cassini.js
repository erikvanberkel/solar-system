import {
  createCassini, paceSpeed, milestones, nextStop, HUYGENS_RELEASE_JD, SATURN_RADIUS_KM,
} from '../astro/cassini.js';
import { createOrbiterScenario } from './orbiter.js';

// What to frame behind the spacecraft at a milestone, and how far round from
// straight behind it to look (radians, to the left, clear of the card).
// Leaving Earth, its direction swings round fast for the first hours, so the
// camera is set for where things stand half a day on.
const BACKDROP = {
  launch: { body: 'earth', leadDays: 0.5 },
  venus1: { body: 'venus' },
  venus2: { body: 'venus' },
  earth: { body: 'earth' },
  jupiter: { body: 'jupiter' },
  arrival: { body: 'saturn', turn: -0.35 },
  huygens: { body: 'titan', turn: -0.35 },
  plume: { body: 'enceladus', turn: -0.35 },
  smile: { body: 'saturn', turn: -0.35 },
  finale: { body: 'saturn', turn: -0.35 },
  end: { body: 'saturn', turn: -0.35 },
};

/**
 * Scenario: Cassini's flight from launch to its plunge into Saturn, along the
 * trajectory JPL publishes (a bundled copy; refresh it with
 * scripts/fetch-cassini.mjs): four gravity assists on the way out, then
 * thirteen years and nearly three hundred orbits around Saturn, past Titan
 * and Enceladus, ending in dives between the rings and the planet (see
 * createOrbiterScenario).
 */
export function createCassiniScenario(deps) {
  return createOrbiterScenario(deps, {
    id: 'cassini',
    name: 'Cassini',
    hotkey: 'c',
    color: '#c9b8ff',
    dataUrl: 'data/cassini.json',
    modelUrl: 'models/cassini',
    magnify: 1000, // 6.8 m tall, its booms 22 m across; drawn a thousand times larger or it could not be seen
    planet: 'saturn',
    nearMoonKm: { titan: 5e5, enceladus: 1e5 },
    type: 'Saturn orbiter · NASA, ESA, ASI',
    facts: [
      ['Launched', '15 Oct 1997 · Titan IVB'],
      ['Mass', '5,712 kg with fuel'],
      ['Dish', '4 m across'],
    ],
    waiting: 'On the launch pad at Cape Canaveral, waiting for 15 October 1997.',
    backdrop: BACKDROP,
    create: createCassini,
    paceSpeed,
    milestones: (cassini) => milestones(cassini.events),
    nextStop,
    aboveKm: (cassini, jd, fromCentreKm) => fromCentreKm - SATURN_RADIUS_KM,
    orbitRows: (cassini, jd) => [['Titan flybys', String(cassini.flybys('titan', jd))]],
    eachFrame(view, cassini, jd) {
      const gone = jd > cassini.endJd; // burned up: no label, and no model
      view.hidden = gone;
      if (gone) view.mesh.visible = false;
      view.setPartVisible('huygens', jd < HUYGENS_RELEASE_JD);
    },
  });
}
