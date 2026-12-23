// Prints the spoken lines of a guided tour, with the second each starts and the
// second by which it has to be over, and when things are heard to happen in it,
// as JSON. For scripts/build-tour-sound.py.
// Usage: node scripts/tour-lines.mjs voyager1|discovery
import { readFileSync } from 'node:fs';
import { ASCENT, VOYAGER_1_LIFTOFF_JD } from '../src/astro/ascent.js';
import { createIss } from '../src/astro/iss.js';
import { SHUTTLE_ASCENT } from '../src/astro/shuttleAscent.js';
import { STS31 } from '../src/astro/sts31.js';
import { createVoyager } from '../src/astro/voyager.js';
import { jdFromDate } from '../src/astro/time.js';
import { createTimeline } from '../src/tour/timeline.js';
import { discoveryShots } from '../src/tour/discovery.js';
import { voyager1Shots } from '../src/tour/voyager1.js';

const data = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)));
const nowJd = jdFromDate(new Date());
// What is said does not depend on where things are, so any place will do.
const nowhere = () => [1, 1, 1];

/** For each tour: its shots, when it lifts off, and the seconds at which things are heard, given `startOf(id)` a shot and `reaches(id, s)`: s seconds after lift-off, in a shot in which time runs evenly. */
const TOURS = {
  voyager1: {
    shots: () => voyager1Shots({ voyager: createVoyager(data('voyager1')), positionKm: nowhere, moonPlace: nowhere, craftKm: 1, nowJd }),
    liftoffJd: VOYAGER_1_LIFTOFF_JD,
    cues: (startOf, reaches) => ({
      lit: reaches('liftoff', 0), climb: startOf('climb'), boostersGone: reaches('climb', ASCENT.boosterSeparation), space: startOf('away'),
    }),
  },
  discovery: {
    shots: () => discoveryShots({ positionKm: nowhere, today: createIss(data('hubble')), nowJd }),
    liftoffJd: STS31.liftoff,
    cues: (startOf, reaches) => ({
      engines: reaches('liftoff', SHUTTLE_ASCENT.enginesLit), lit: reaches('liftoff', 0), climb: startOf('boosters'),
      boostersGone: reaches('boosters', SHUTTLE_ASCENT.boostersGone), space: startOf('tank'), air: startOf('entry'), glide: startOf('glide'), landed: startOf('sight'),
    }),
  },
};

const tour = TOURS[process.argv[2]];
if (!tour) throw new Error(`Which tour? One of: ${Object.keys(TOURS).join(', ')}`);
const line = createTimeline(tour.shots());
const startOf = (id) => line.starts[line.shots.findIndex((s) => s.id === id)];
function reaches(id, s) {
  const shot = line.shots.find((x) => x.id === id);
  return startOf(id) + (shot.seconds * (tour.liftoffJd + s / 86400 - shot.jd(0))) / (shot.jd(1) - shot.jd(0));
}
console.log(JSON.stringify({
  seconds: line.total,
  cues: tour.cues(startOf, reaches),
  lines: line.shots.flatMap((shot, i) => shot.captions.map(({ at, text }, k) => ({
    text, at: line.starts[i] + at, until: line.starts[i] + (shot.captions[k + 1]?.at ?? shot.seconds),
  }))),
}, null, 1));
