// New Horizons' flight, placed in the app's solar system. Pure logic: where the
// spacecraft is, how fast the clock should run to make the flight watchable,
// and the milestones along the way.
import { createFlight } from './flight.js';
import { AU_KM } from './ephemeris.js';
import { dateFromJd } from './time.js';
import { plutoSystemDistanceKm, PLUTO_RADIUS_KM } from '../scale.js';

export { currentMilestone } from './flight.js';

/**
 * How the flight is hung on each body it came close to (see createFlight).
 * Pluto's system has a scale of its own, true out past Charon, so the flyby is
 * shown at its real distances from both. Charon needs no track of its own: it
 * is where it was relative to Pluto, to within 50 km.
 */
const ENCOUNTER_AT = {
  earth: { radiusKm: 6378.1, blendKm: [1e6, 8e6], clearRadii: [1.3, 3] },
  jupiter: { radiusKm: 71492, blendKm: [3e6, 3e7], clearRadii: [1.3, 3] },
  pluto: { radiusKm: PLUTO_RADIUS_KM, blendKm: [5e6, 3e7], shownKm: plutoSystemDistanceKm },
};

/** New Horizons' flight, from its JPL tracks. After the data ends it coasts on in a straight line. */
export function createNewHorizons(data) {
  const encounters = Object.keys(ENCOUNTER_AT).map((body) => ({ body, track: body, ...ENCOUNTER_AT[body] }));
  return { ...createFlight(data, encounters), events: data.events };
}

const STOP_LINGER_DAYS = 5; // Jupiter stays the next stop this long after it is passed

/** The body it is heading for at time jd, as { body, jd } (the closest approach). Pluto stays it after the flyby, to look back on. */
export function nextStop(events, jd) {
  if (jd < events.jupiter.jd + STOP_LINGER_DAYS) return { body: 'jupiter', jd: events.jupiter.jd };
  return { body: 'pluto', jd: events.pluto.jd };
}

const MONTH_S = 31557600 / 12;

/**
 * Clock speed (simulated seconds per second) that makes the flight watchable:
 * two minutes a second through the flyby of Pluto and Charon, slower than for
 * Jupiter, a week a second among the inner planets and a month a second
 * through the empty years beyond.
 */
export function paceSpeed({ nearestKm, sunDistanceKm }) {
  if (nearestKm < 5e4) return 120;
  if (nearestKm < 3e5) return 600;
  if (nearestKm < 2e6) return 3600;
  if (nearestKm < 1.2e7) return 21600;
  if (nearestKm < 4e7) return 86400;
  if (sunDistanceKm < 6 * AU_KM) return 604800;
  return MONTH_S;
}

const thousands = (n) => Math.round(n).toLocaleString('en-US');
const hundreds = (km) => thousands(Math.round(km / 100) * 100);
const clockUTC = (jd) => dateFromJd(jd).toISOString().slice(11, 16);
const LEAD_DAYS = 1.5; // the Jupiter milestone starts this long before the closest approach
const HEART_KM = 768000; // NASA: how far above Pluto it was when it took the picture of the heart
const CHARON_RADIUS_KM = 606;

/** The milestones in order. `jd` is the moment itself, `jumpJd` where the clock lands when you pick it. */
export function milestones(events, nowJd) {
  const { jupiter, pluto, charon, sunHidden, earthHidden, arrokoth } = events;
  // Far out the path is all but straight, at all but the speed of the closest approach.
  const heartJd = pluto.jd - Math.sqrt((HEART_KM + PLUTO_RADIUS_KM) ** 2 - pluto.distanceKm ** 2) / pluto.speedKmS / 86400;
  const minutes = (days) => Math.round(days * 1440);
  const list = [
    {
      id: 'launch', label: 'Launch', jd: events.launch,
      text: 'Lifted off from Cape Canaveral on 19 January 2006, the fastest launch yet: it crossed the Moon\'s orbit in nine hours. Seven months later astronomers voted to call Pluto a dwarf planet.',
    },
    {
      id: 'jupiter', label: 'Jupiter flyby', jd: jupiter.jd, jumpJd: jupiter.jd - LEAD_DAYS,
      text: `Passed ${(jupiter.distanceKm / 1e6).toFixed(1)} million km from Jupiter on 28 February 2007. The swing added 4 km/s and cut three years from the trip; on the way past it watched a volcano on Io throw up a plume more than 300 km high.`,
    },
    {
      id: 'heart', label: 'The heart', jd: heartJd,
      text: `On 13 July 2015, ${thousands(HEART_KM)} km out, it took its last picture of the whole face it would pass: the bright heart, named Tombaugh Regio after Pluto's discoverer. Its western lobe is a glacier of nitrogen ice 1,000 km across.`,
    },
    {
      id: 'pluto', label: 'Pluto flyby', jd: pluto.jd, jumpJd: pluto.jd - 1 / 24,
      text: `Swept ${hundreds(pluto.distanceKm - PLUTO_RADIUS_KM)} km over Pluto at ${clockUTC(pluto.jd)} UTC on 14 July 2015, at ${pluto.speedKmS.toFixed(1)} km/s. Busy taking pictures, it kept silent: word that all had gone well reached Earth 13 hours later; sending home everything it saw took until October 2016.`,
    },
    {
      id: 'charon', label: 'Charon', jd: charon.jd, jumpJd: charon.jd - 10 / 1440,
      text: `${minutes(charon.jd - pluto.jd)} minutes later it passed ${hundreds(charon.distanceKm - CHARON_RADIUS_KM)} km above Charon, Pluto's largest moon, and found canyons across it four times as long as the Grand Canyon, and twice as deep in places.`,
    },
    {
      id: 'behind', label: 'Behind Pluto', jd: sunHidden.start, jumpJd: sunHidden.start - 5 / 1440,
      text: `At ${clockUTC(sunHidden.start)} UTC Pluto passed in front of the Sun, and at ${clockUTC(earthHidden.start)} in front of Earth, each for ${minutes(sunHidden.end - sunHidden.start)} minutes. Looking back, the cameras caught sunlight through blue haze in some twenty layers, and radio signals from Earth grazing past showed how thin the air is: about a hundred-thousandth of Earth's.`,
    },
    {
      id: 'arrokoth', label: 'Arrokoth', jd: arrokoth.jd, jumpJd: arrokoth.jd - 1 / 24,
      text: `On 1 January 2019, 43 times as far from the Sun as Earth, it passed ${hundreds(arrokoth.distanceKm)} km from Arrokoth: two lumps of ice 36 km long, stuck gently together and unchanged since the planets formed, the farthest world yet visited. It is too small to show here.`,
    },
    {
      id: 'today', label: 'Today', jd: nowJd,
      text: 'Still flying and still working, out in the Kuiper Belt, where it measures the dust and charged particles it flies through and the faint glow of the sky between the galaxies.',
    },
  ];
  return list.map((m) => ({ jumpJd: m.jd, ...m }));
}
