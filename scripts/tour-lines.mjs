// Prints the spoken lines of Voyager 1's guided tour, with the second each starts and
// the second by which it has to be over, and when things are heard to happen in the
// launch, as JSON. For scripts/build-tour-sound.py.
import { readFileSync } from 'node:fs';
import { ASCENT, VOYAGER_1_LIFTOFF_JD } from '../src/astro/ascent.js';
import { createVoyager } from '../src/astro/voyager.js';
import { jdFromDate } from '../src/astro/time.js';
import { createTimeline } from '../src/tour/timeline.js';
import { voyager1Shots } from '../src/tour/voyager1.js';

const voyager = createVoyager(JSON.parse(readFileSync(new URL('../data/voyager1.json', import.meta.url))));
// What is said does not depend on where things are, so any place will do.
const nowhere = () => [1, 1, 1];
const line = createTimeline(voyager1Shots({ voyager, positionKm: nowhere, moonPlace: nowhere, craftKm: 1, nowJd: jdFromDate(new Date()) }));
const startOf = (id) => line.starts[line.shots.findIndex((s) => s.id === id)];
/** The second at which a shot in which time runs evenly comes to `s` seconds after lift-off. */
function reaches(id, s) {
  const shot = line.shots.find((x) => x.id === id);
  return startOf(id) + (shot.seconds * (VOYAGER_1_LIFTOFF_JD + s / 86400 - shot.jd(0))) / (shot.jd(1) - shot.jd(0));
}
console.log(JSON.stringify({
  seconds: line.total,
  cues: {
    lit: reaches('liftoff', 0), climb: startOf('climb'), boostersGone: reaches('climb', ASCENT.boosterSeparation), space: startOf('away'),
  },
  lines: line.shots.flatMap((shot, i) => shot.captions.map(({ at, text }, k) => ({
    text, at: line.starts[i] + at, until: line.starts[i] + (shot.captions[k + 1]?.at ?? shot.seconds),
  }))),
}, null, 1));
