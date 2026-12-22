// Prints the spoken lines of Voyager 1's guided tour, with the second each starts and
// the second by which it has to be over, as JSON. For scripts/build-tour-sound.py.
import { readFileSync } from 'node:fs';
import { createVoyager } from '../src/astro/voyager.js';
import { jdFromDate } from '../src/astro/time.js';
import { createTimeline } from '../src/tour/timeline.js';
import { voyager1Shots } from '../src/tour/voyager1.js';

const voyager = createVoyager(JSON.parse(readFileSync(new URL('../data/voyager1.json', import.meta.url))));
// What is said does not depend on where things are, so any place will do.
const nowhere = () => [1, 1, 1];
const line = createTimeline(voyager1Shots({ voyager, positionKm: nowhere, moonPlace: nowhere, craftKm: 1, nowJd: jdFromDate(new Date()) }));
console.log(JSON.stringify({
  seconds: line.total,
  lines: line.shots.flatMap((shot, i) => shot.captions.map(({ at, text }, k) => ({
    text, at: line.starts[i] + at, until: line.starts[i] + (shot.captions[k + 1]?.at ?? shot.seconds),
  }))),
}, null, 1));
