// MESSENGER's flight, placed in the app's solar system. Pure logic: where the
// spacecraft is, how fast the clock should run to make its four thousand
// orbits of Mercury watchable, and the milestones along the way.
import { createOrbiter, orbiterPace, keptFor, EARTH_DEPARTURE } from './flight.js';
import { heliocentricPositions } from './ephemeris.js';
import { jdFromUTC as utc } from './time.js';
import { len, sub } from './vec3.js';
import { systemDistanceKm } from '../scale.js';
import { BODY_BY_ID } from '../data/bodies.js';
import { formatThousands as thousands, formatHundreds as hundreds } from '../ui/format.js';

/** Mercury's GM, km³/s² (JPL): what holds MESSENGER's orbit together between its samples. */
export const MERCURY_GM_KM3_S2 = 22031.868551;

/**
 * How the flight is hung on each body it came close to (see createFlight):
 * leaving Earth, the Earth flyby, the two Venus flybys, and Mercury for its
 * three flybys and the years in orbit. Mercury's surroundings have a scale
 * of their own, true out past the orbit, so the flybys and the orbit are shown
 * as they were. Its blend lies beyond the farthest point of the orbit, so the
 * whole of it is followed around Mercury, a sample or two a turn (see
 * createFlight's arcMu).
 */
const ENCOUNTER_AT = {
  earth: EARTH_DEPARTURE,
  venus: { radiusKm: BODY_BY_ID.venus.radiusKm, blendKm: [5e5, 2.5e6], clearRadii: [1.3, 3] },
  mercury: {
    radiusKm: BODY_BY_ID.mercury.radiusKm, blendKm: [2e5, 2e6], shownKm: (r) => systemDistanceKm('mercury', r), arcMu: MERCURY_GM_KM3_S2,
  },
};

/** MESSENGER's flight, from its JPL tracks (see createOrbiter). */
export function createMessenger(data) {
  const { periapses } = data.events;
  const flight = createOrbiter(data, ENCOUNTER_AT, { planet: 'mercury', moons: [] });
  return {
    ...flight,
    /**
     * Height above a body's surface, km (see createFlight). Above Mercury it
     * is measured from the planet's mean radius, as NASA gives MESSENGER's
     * heights: the two km by which the app draws Mercury flattened are less
     * than its hills and plains. The last passes ran below that radius, over
     * northern plains that lie lower still.
     */
    aboveKm(id, jd, planets = heliocentricPositions(jd)) {
      if (id !== 'mercury') return flight.aboveKm(id, jd, planets);
      return len(sub(flight.positionKm(jd, planets), planets.mercury)) - BODY_BY_ID.mercury.radiusKm;
    },
    /** Each pass closest to Mercury, in order: the first is the one it was caught in orbit at. */
    passes: periapses,
    /** How many times it has passed closest to Mercury by jd: NASA counts 4,105 orbits in all. */
    orbits: (jd) => periapses.filter((p) => p.jd <= jd).length,
  };
}

const STOP_LINGER_DAYS = 0.005; // a stop stays the next one this long after it is passed

/**
 * Where MESSENGER is heading next at time jd, as { body, jd }: on the way
 * there each planet it flies by in turn, then Mercury; in orbit, the next pass
 * closest to Mercury. Null once none is left.
 */
export function nextStop(events, jd) {
  return stopsOf(events).find((s) => s.jd + STOP_LINGER_DAYS > jd && s.jd < events.end) ?? null;
}

/** The flight's stops in order, worked out once for each set of events. */
const stopsOf = keptFor((events) => [
  { body: 'earth', jd: events.earth.jd },
  ...events.venus.map((f) => ({ body: 'venus', jd: f.jd })),
  ...events.mercury.map((f) => ({ body: 'mercury', jd: f.jd })),
  ...events.periapses.map((p) => ({ body: 'mercury', jd: p.jd })),
]);

/**
 * Clock speed (simulated seconds per second) that makes the flight watchable
 * (see orbiterPace): round Mercury an orbit takes a little over half a second
 * on screen, at a day a second at the most: any slower and its four thousand
 * orbits would take hours, any faster and they would only flicker. On the way
 * there it slows for a flyby from closer in than other flights do: it made
 * six of them, at a third of the speed, past small planets.
 */
export const paceSpeed = orbiterPace({ secondsPerRadian: 0.05, flybySpeed: 3600, nearKm: [1.5e4, 1e5, 5e5], orbitSpeed: 86400 });

const LEAD_DAYS = 0.5; // a flyby milestone starts this long before the closest approach
const PASS_LEAD_DAYS = 10 / 1440; // and one at a pass in orbit this long before: round Mercury things go fast

/** A flyby's moment, where its milestone jumps to, and how Auto pace slows for it. */
const flybyTiming = (f) => ({ jd: f.jd, jumpJd: f.jd - LEAD_DAYS, slow: [0.05, 600] });
/** The same for a pass closest to Mercury in orbit. */
const passTiming = (p) => ({ jd: p.jd, jumpJd: p.jd - PASS_LEAD_DAYS, slow: [0.01, 120] });

/**
 * The milestones of MESSENGER's flight (see createMessenger) in order. `jd` is
 * the moment itself, `jumpJd` where the clock lands when you pick it, and
 * `slow` how long either side of it (days) Auto pace slows to `speed`.
 */
export function milestones(messenger) {
  const { events, passes } = messenger;
  const { arrival, earth } = events;
  const [venus1, venus2] = events.venus;
  const [mercury1, mercury2, mercury3] = events.mercury;
  const up = (id, at) => thousands(messenger.aboveKm(id, at.jd));
  /** The height of the far end of the orbit that begins at pass k, to the hundred km. */
  const farEnd = (k) => hundreds(messenger.aboveKm('mercury', (passes[k].jd + passes[k + 1].jd) / 2));
  // The first orbit of eight hours, after the second of two burns in April 2012.
  const eightAt = passes.findIndex((p, k) => k + 1 < passes.length && (passes[k + 1].jd - p.jd) * 24 < 8.05);
  // The lowest pass of 2014, before the burns that lifted it again.
  const low = passes.filter((p) => p.jd < utc(2015, 0, 1)).reduce((a, b) => (b.distanceKm < a.distanceKm ? b : a));
  return [
    {
      id: 'launch', label: 'Launch', jd: events.launch, jumpJd: events.launch, slow: [0.05, 600],
      text: 'Lifted off from Cape Canaveral on 3 August 2004 on a Delta II. Mercury is hard to reach: anything falling toward the Sun arrives far too fast for so small a planet to catch. So MESSENGER would take six and a half years and six flybys, of Earth, Venus twice and Mercury three times, to shed speed before its engine could do the rest.',
    },
    {
      id: 'earth', label: 'Earth flyby', ...flybyTiming(earth),
      text: `A year after launch it came back past Earth, ${up('earth', earth)} km above central Mongolia, and was turned inward toward Venus. Looking back as it left, it filmed a whole day of Earth turning, shrinking behind it.`,
    },
    {
      id: 'venus1', label: 'Venus flyby', ...flybyTiming(venus1),
      text: `Passed ${up('venus', venus1)} km above Venus on 24 October 2006. Venus was then almost straight behind the Sun as seen from Earth, so the spacecraft flew by out of radio contact and took no pictures. The pass tightened its orbit round the Sun and brought it back to Venus seven months later.`,
    },
    {
      id: 'venus2', label: 'Second Venus flyby', ...flybyTiming(venus2),
      text: `On 5 June 2007 it skimmed ${up('venus', venus2)} km above Venus, this time with every instrument running: a full rehearsal for Mercury, with Europe's Venus Express watching from orbit. Venus bent its path inward to reach Mercury's orbit.`,
    },
    {
      id: 'mercury1', label: 'First Mercury flyby', ...flybyTiming(mercury1),
      text: `On 14 January 2008 it passed ${up('mercury', mercury1)} km above Mercury, the first spacecraft there since Mariner 10 in 1975. Mariner had seen less than half the planet; this pass showed another fifth of it, and the whole of the Caloris basin, an impact scar 1,550 km across.`,
    },
    {
      id: 'mercury2', label: 'Second Mercury flyby', ...flybyTiming(mercury2),
      text: `Back on 6 October 2008, ${up('mercury', mercury2)} km above the opposite side of the planet, it photographed another 30% of the surface for the first time. Each pass slowed it a little more against the Sun: MESSENGER was matching Mercury's orbit lap by lap.`,
    },
    {
      id: 'mercury3', label: 'Third Mercury flyby', ...flybyTiming(mercury3),
      text: `On 29 September 2009, minutes before it came closest, ${up('mercury', mercury3)} km up, the spacecraft passed into Mercury's shadow, switched itself into a safe mode and recorded nothing on the way out. The flyby still did its job: it slowed MESSENGER enough to be caught on its next visit.`,
    },
    {
      id: 'arrival', label: 'Into orbit', jd: arrival.jd, jumpJd: arrival.jd - 0.3, slow: [0.08, 900],
      text: `On 18 March 2011 UTC, after six and a half years, 7.9 billion km and fifteen laps of the Sun, it fired its main engine for fifteen minutes and became the first spacecraft to orbit Mercury. Each orbit took twelve hours, from ${up('mercury', passes[1])} km above the far north out to ${farEnd(1)} km over the south. Its ceramic-cloth sunshade faced the Sun at over 300 °C; behind it the spacecraft worked at room temperature.`,
    },
    {
      id: 'eight', label: 'Eight-hour orbit', ...passTiming(passes[eightAt]),
      text: `With the whole planet mapped in its first year, two engine burns on 16 and 20 April 2012 pulled the far end of the orbit in to ${farEnd(eightAt)} km and cut each turn to eight hours: three close looks at the north every day. That year it confirmed what radar from Earth had hinted at: water ice in craters near the poles whose floors never see the Sun.`,
    },
    {
      id: 'low', label: 'Skimming the surface', ...passTiming(low),
      text: `The Sun's pull kept dragging the low end of the orbit down. From 2014 the team let it sink, for the closest look any spacecraft has had of Mercury: in September 2014 it was passing ${up('mercury', low)} km above the ground. Each time a burn of its last fuel lifted it again, and the passes went lower still in 2015.`,
    },
    {
      id: 'end', label: 'Impact', jd: events.end, jumpJd: events.end - PASS_LEAD_DAYS, slow: [0.02, 60],
      text: `Out of fuel, it won a last month by venting the helium that had pressurised its tanks. On 30 April 2015 it struck the surface at ${messenger.orbit.speedKmS(events.end).toFixed(2)} km/s, on the side of Mercury turned away from Earth, leaving a crater some 16 m across. In four years and ${thousands(passes.length)} orbits it had sent home more than 277,000 pictures.`,
    },
  ];
}
