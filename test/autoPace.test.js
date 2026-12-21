import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAutoPace, cruiseFactor } from '../src/scenarios/autoPace.js';
import { createClock } from '../src/astro/time.js';

const DAY = 86400;

// A launch, a flyby with two days of lead-in, a step slowed for five days either side, and one that lasts ten days.
const STEPS = [
  { jd: 100, jumpJd: 100 },
  { jd: 200, jumpJd: 198 },
  { jd: 300, jumpJd: 300, slow: [5, 3600] },
  { jd: 401, jumpJd: 400, endJd: 410 },
];

function paced({ at = 1000, speed = () => 3600, endJd = () => 1e9, ...rest } = {}) {
  const clock = createClock({ jd: at, speed: 1 });
  return { clock, autoPace: createAutoPace({ clock, speed, endJd, ...rest }) };
}
const label = (autoPace) => autoPace.control().options[0].label;

test('cruise: four times as fast far from every step', () => {
  assert.equal(cruiseFactor(STEPS, 150, DAY), 4);
  assert.equal(cruiseFactor(STEPS, 50, DAY), 4);
  assert.equal(cruiseFactor(STEPS, 500, DAY), 4);
});

test('cruise: a step runs at its own speed from its lead-in to as long after it', () => {
  for (const jd of [198, 199, 200, 201, 202]) assert.equal(cruiseFactor(STEPS, jd, 60), 1, `at ${jd}`);
});

test('cruise: a step runs at its own speed for as long as it is slowed', () => {
  for (const jd of [295, 297, 300, 303, 305]) assert.equal(cruiseFactor(STEPS, jd, 60), 1, `at ${jd}`);
});

test('cruise: a step with an end runs at its own speed up to it', () => {
  for (const jd of [400, 401, 405, 410]) assert.equal(cruiseFactor(STEPS, jd, 60), 1, `at ${jd}`);
  assert.equal(cruiseFactor(STEPS, 410.5, 60), 4);
});

test('cruise: nearing a step, the clock is never within a second of it', () => {
  // At a day a second: four times as fast needs 4 days of room, twice as fast 2.
  assert.equal(cruiseFactor(STEPS, 198 - 4.5, DAY), 4);
  assert.equal(cruiseFactor(STEPS, 198 - 3.5, DAY), 2);
  assert.equal(cruiseFactor(STEPS, 198 - 2.5, DAY), 2);
  assert.equal(cruiseFactor(STEPS, 198 - 1.5, DAY), 1);
});

test('cruise: it picks up again as gently after a step', () => {
  assert.equal(cruiseFactor(STEPS, 202 + 1.5, DAY), 1);
  assert.equal(cruiseFactor(STEPS, 202 + 2.5, DAY), 2);
  assert.equal(cruiseFactor(STEPS, 202 + 4.5, DAY), 4);
});

test('cruise: the faster the clock already runs, the farther from a step it slows', () => {
  assert.equal(cruiseFactor(STEPS, 150, 30 * DAY), 1); // 48 days from the nearest step: under a second at two months a second
  assert.equal(cruiseFactor(STEPS, 150, 20 * DAY), 2);
});

test('cruise: a flight without steps runs at its own speed', () => {
  assert.equal(cruiseFactor([], 150, DAY), 1);
});

test('start takes the clock, at the speed the scenario gives', () => {
  const { clock, autoPace } = paced();
  assert.equal(autoPace.on, false);
  autoPace.start();
  assert.equal(autoPace.on, true);
  assert.equal(clock.speed, 3600);
});

test('it follows the scenario\'s speed frame by frame', () => {
  let speed = 3600;
  const { clock, autoPace } = paced({ speed: () => speed });
  autoPace.start();
  speed = 600;
  autoPace.update(clock.jd);
  assert.equal(clock.speed, 600);
});

test('between steps the clock runs four times as fast, at a step at the speed given', () => {
  const { clock, autoPace } = paced({ at: 150, speed: () => DAY, steps: () => STEPS });
  autoPace.start();
  assert.equal(clock.speed, 4 * DAY);
  clock.jd = 199;
  autoPace.update(clock.jd);
  assert.equal(clock.speed, DAY);
});

test('the steps are looked up at the time the scenario gives', () => {
  const { clock, autoPace } = paced({ at: 150, speed: () => DAY, steps: () => STEPS, jd: () => 199 });
  autoPace.start();
  assert.equal(clock.speed, DAY);
});

test('the speed buttons double and halve the pace, and leave it on', () => {
  let speed = 3600;
  const { clock, autoPace } = paced({ speed: () => speed });
  autoPace.start();
  clock.faster();
  assert.equal(clock.speed, 7200);
  autoPace.update(clock.jd);
  assert.equal(autoPace.on, true);
  speed = 600;
  autoPace.update(clock.jd);
  assert.equal(clock.speed, 1200);
  clock.slower();
  clock.slower();
  assert.equal(clock.speed, 300);
  autoPace.update(clock.jd);
  assert.equal(autoPace.on, true);
});

test('the buttons stop at sixteen times the pace and at an eighth of it', () => {
  const { clock, autoPace } = paced({ speed: () => 800 });
  autoPace.start();
  for (let i = 0; i < 10; i++) clock.faster();
  assert.equal(clock.speed, 16 * 800);
  for (let i = 0; i < 20; i++) clock.slower();
  assert.equal(clock.speed, 100);
  autoPace.update(clock.jd);
  assert.equal(autoPace.on, true);
});

test('a pace doubled by the buttons slows that much farther from a step', () => {
  const { clock, autoPace } = paced({ at: 198 - 4.5, speed: () => DAY, steps: () => STEPS });
  autoPace.start();
  assert.equal(clock.speed, 4 * DAY);
  clock.faster(); // two days a second: four times that would be at the step in under a second
  assert.equal(clock.speed, 4 * DAY);
  clock.faster();
  assert.equal(clock.speed, 4 * DAY);
  clock.faster();
  assert.equal(clock.speed, 8 * DAY);
});

test('the buttons work while the clock is paused', () => {
  const { clock, autoPace } = paced();
  autoPace.start();
  clock.paused = true;
  clock.faster();
  autoPace.update(clock.jd);
  clock.paused = false;
  autoPace.update(clock.jd);
  assert.equal(clock.speed, 7200);
  assert.equal(autoPace.on, true);
});

test('the card names the pace the buttons have set', () => {
  const { clock, autoPace } = paced();
  assert.equal(label(autoPace), 'Auto pace');
  autoPace.start();
  assert.equal(label(autoPace), 'Auto pace');
  assert.equal(autoPace.control().options[0].active, true);
  clock.faster();
  assert.equal(label(autoPace), 'Auto pace ×2');
  clock.faster();
  assert.equal(label(autoPace), 'Auto pace ×4');
  for (let i = 0; i < 3; i++) clock.slower();
  assert.equal(label(autoPace), 'Auto pace ×½');
  clock.slower();
  assert.equal(label(autoPace), 'Auto pace ×¼');
  clock.slower();
  assert.equal(label(autoPace), 'Auto pace ×⅛');
});

test('the key changes when the pace is turned on or off or the buttons change it', () => {
  const { clock, autoPace } = paced();
  const off = autoPace.key;
  autoPace.start();
  const on = autoPace.key;
  clock.faster();
  const doubled = autoPace.key;
  assert.equal(new Set([off, on, doubled]).size, 3);
});

test('turned off in the card, the buttons step the clock\'s own speeds again', () => {
  const { clock, autoPace } = paced();
  autoPace.start();
  autoPace.control().options[0].select();
  assert.equal(autoPace.on, false);
  assert.equal(autoPace.control().options[0].active, false);
  clock.faster();
  assert.equal(clock.speed, 21600);
  autoPace.update(clock.jd);
  assert.equal(clock.speed, 21600);
});

test('turned on in the card, it unpauses and starts from its own pace again', () => {
  const { clock, autoPace } = paced();
  autoPace.start();
  clock.faster();
  autoPace.control().options[0].select();
  clock.paused = true;
  autoPace.control().options[0].select();
  assert.equal(autoPace.on, true);
  assert.equal(clock.paused, false);
  assert.equal(clock.speed, 3600);
  assert.equal(label(autoPace), 'Auto pace');
});

test('a jump to a step keeps the pace the buttons have set', () => {
  const { clock, autoPace } = paced();
  autoPace.start();
  clock.faster();
  autoPace.start();
  assert.equal(clock.speed, 7200);
});

test('a speed set by anything else takes the clock from it', () => {
  const { clock, autoPace } = paced();
  autoPace.start();
  clock.speed = 60;
  autoPace.update(clock.jd);
  assert.equal(autoPace.on, false);
  assert.equal(clock.speed, 60);
  clock.faster();
  assert.equal(clock.speed, 3600);
});

test('stop lets go of the clock and its buttons', () => {
  const { clock, autoPace } = paced();
  autoPace.start();
  autoPace.stop();
  assert.equal(autoPace.on, false);
  clock.faster();
  assert.equal(clock.speed, 21600);
});

test('started again after a stop, it runs at its own pace', () => {
  const { clock, autoPace } = paced();
  autoPace.start();
  clock.faster();
  autoPace.stop();
  autoPace.start();
  assert.equal(clock.speed, 3600);
  assert.equal(label(autoPace), 'Auto pace');
});

test('stopping one pace leaves the buttons with the one that has taken the clock since', () => {
  const clock = createClock({ jd: 1000, speed: 1 });
  const first = createAutoPace({ clock, speed: () => 3600, endJd: () => 1e9 });
  const second = createAutoPace({ clock, speed: () => 600, endJd: () => 1e9 });
  first.start();
  second.start();
  first.stop();
  clock.faster();
  assert.equal(clock.speed, 1200);
  assert.equal(second.on, true);
});

test('at the end it stops the clock there and lets go', () => {
  const { clock, autoPace } = paced({ endJd: () => 1001 });
  autoPace.start();
  clock.jd = 1001.5;
  autoPace.update(clock.jd);
  assert.equal(clock.jd, 1001);
  assert.equal(clock.paused, true);
  assert.equal(autoPace.on, false);
  clock.faster();
  assert.equal(clock.speed, 21600);
});
