import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScenarioManager } from '../src/scenarios/manager.js';
import { createDeepLinks } from '../src/deeplink.js';

/** A scenario with steps, as its card lists them; `at` is the step it is on. */
function fake(id, stepIds = [], { fail = false } = {}) {
  const s = {
    id,
    at: null,
    async start() {
      if (fail) throw new Error('no data');
    },
    stop() {
      s.at = null;
    },
    update() {},
    cardKey: () => String(s.at),
    card: () => ({
      steps: [
        { label: 'Off', current: s.at === null, go: () => { s.at = null; } },
        ...stepIds.map((step) => ({ id: step, label: step, current: s.at === step, go: () => { s.at = step; } })),
      ],
    }),
  };
  return s;
}

/** The browser's address bar: `location`, and a `history` that rewrites it. */
function addressBar(search = '', { pathname = '/', hash = '' } = {}) {
  const location = { pathname, search, hash };
  const written = [];
  const history = {
    replaceState(state, title, url) {
      written.push(url);
      const [rest, h = ''] = url.split('#');
      const [path, query = ''] = rest.split('?');
      Object.assign(location, { pathname: path, search: query ? `?${query}` : '', hash: h ? `#${h}` : '' });
    },
  };
  return { location, history, written };
}

function setup(search, scenarioList = [fake('starlink', ['highlands', 'flight']), fake('voyager2', ['launch', 'neptune'])]) {
  const scenarios = createScenarioManager(scenarioList);
  const bar = addressBar(search);
  return { scenarios, bar, links: createDeepLinks({ scenarios, location: bar.location, history: bar.history }) };
}

test('a link to a scenario starts it', async () => {
  const { scenarios, links } = setup('?scenario=voyager2');
  await links.open();
  assert.equal(scenarios.active.id, 'voyager2');
  assert.equal(scenarios.active.at, null);
});

test('a link to a step starts the scenario and goes to that step', async () => {
  const { scenarios, links } = setup('?scenario=starlink&step=flight');
  await links.open();
  assert.equal(scenarios.active.id, 'starlink');
  assert.equal(scenarios.active.at, 'flight');
});

test('with no link, nothing starts', async () => {
  const { scenarios, links } = setup('');
  await links.open();
  assert.equal(scenarios.active, null);
});

test('a link to a scenario that does not exist starts nothing', async () => {
  const { scenarios, links } = setup('?scenario=apollo&step=landing');
  await links.open();
  assert.equal(scenarios.active, null);
});

test('a link to a step that does not exist still starts the scenario', async () => {
  const { scenarios, links } = setup('?scenario=starlink&step=moon');
  await links.open();
  assert.equal(scenarios.active.id, 'starlink');
  assert.equal(scenarios.active.at, null);
});

test('a link to a scenario that fails to start goes to no step', async () => {
  const broken = fake('starlink', ['flight'], { fail: true });
  const { scenarios, links } = setup('?scenario=starlink&step=flight', [broken]);
  await links.open();
  assert.equal(scenarios.active, null);
  assert.equal(broken.at, null);
});

test('the address follows the running scenario and its step', async () => {
  const { scenarios, bar, links } = setup('');
  await scenarios.toggle('starlink');
  links.sync();
  assert.equal(bar.location.search, '?scenario=starlink');
  scenarios.active.at = 'flight';
  links.sync();
  assert.equal(bar.location.search, '?scenario=starlink&step=flight');
  await scenarios.toggle('voyager2');
  links.sync();
  assert.equal(bar.location.search, '?scenario=voyager2');
  await scenarios.toggle('voyager2');
  links.sync();
  assert.equal(bar.location.search, '');
});

test('the address a link was opened from stays as it is', async () => {
  const { bar, links } = setup('?scenario=starlink&step=flight');
  await links.open();
  links.sync();
  assert.deepEqual(bar.written, []);
});

test('the address is rewritten only when it changes', async () => {
  const { scenarios, bar, links } = setup('');
  links.sync();
  await scenarios.toggle('starlink');
  for (let frame = 0; frame < 5; frame++) links.sync();
  assert.deepEqual(bar.written, ['/?scenario=starlink']);
});

test('the rest of the address is kept', async () => {
  const scenarios = createScenarioManager([fake('starlink', ['flight'])]);
  const bar = addressBar('?debug=1', { pathname: '/solar/', hash: '#top' });
  const links = createDeepLinks({ scenarios, location: bar.location, history: bar.history });
  await scenarios.toggle('starlink');
  links.sync();
  assert.deepEqual(bar.written, ['/solar/?debug=1&scenario=starlink#top']);
  await scenarios.toggle('starlink');
  links.sync();
  assert.equal(bar.written.at(-1), '/solar/?debug=1#top');
});

test('a link is not wiped from the address while its scenario is still loading', async () => {
  let release;
  const slow = { ...fake('starlink', ['flight']), start: () => new Promise((resolve) => { release = resolve; }) };
  const scenarios = createScenarioManager([slow]);
  const bar = addressBar('?scenario=starlink&step=flight');
  const links = createDeepLinks({ scenarios, location: bar.location, history: bar.history });
  const opening = links.open();
  links.sync();
  assert.equal(bar.location.search, '?scenario=starlink&step=flight');
  release();
  await opening;
  links.sync();
  assert.equal(bar.location.search, '?scenario=starlink&step=flight');
});

test('a link works whatever the case of its ids', async () => {
  const { scenarios, links } = setup('?scenario=Starlink&step=Flight');
  await links.open();
  assert.equal(scenarios.active.id, 'starlink');
  assert.equal(scenarios.active.at, 'flight');
});

test('opening a link to the step already shown leaves it shown', async () => {
  // A step can be a switch, as Starlink's trips are: picking the one shown turns it off.
  const starlink = fake('starlink', ['flight']);
  const card = starlink.card;
  starlink.card = () => {
    const steps = card().steps.map((step) => ({ ...step, go: () => (step.current ? card().steps[0].go() : step.go()) }));
    return { steps };
  };
  const { scenarios, links } = setup('?scenario=starlink&step=flight', [starlink]);
  await links.open();
  await links.open();
  assert.equal(scenarios.active.at, 'flight');
});

test('an address that already names what is running is left as written', async () => {
  const { bar, links } = setup('?x=a%20b&step=Flight&debug&scenario=starlink');
  await links.open();
  links.sync();
  assert.deepEqual(bar.written, []);
});

test('with nothing running, an address without a link is left as written', () => {
  const { bar, links } = setup('?debug');
  links.sync();
  assert.deepEqual(bar.written, []);
});

test('a link can play a scenario’s guided tour, and the address names the tour while it runs', async () => {
  const scenario = { ...fake('voyager1', ['launch', 'jupiter']), tour: { name: 'Tour' } };
  const scenarios = createScenarioManager([scenario]);
  const bar = addressBar('?scenario=voyager1&tour');
  const tours = { active: false, play(tour) { tours.playing = tour; tours.active = true; } };
  const links = createDeepLinks({ scenarios, location: bar.location, history: bar.history, tours });
  await links.open();
  assert.equal(tours.playing, scenario.tour);
  links.sync();
  assert.deepEqual(bar.written, [], 'it names the tour already');
  tours.active = false;
  links.sync();
  assert.equal(bar.location.search, '?scenario=voyager1');
  tours.active = true;
  links.sync();
  assert.equal(bar.location.search, '?scenario=voyager1&tour=1');
});
