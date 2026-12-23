import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTourPlayer } from '../src/tour/player.js';

const pose = { focus: 'mars', at: [0, 0, 10], look: [0, 0, -1], up: [0, 1, 0], fov: 40, pivot: [0, 0, 0] };
const shot = (id, extra = {}) => ({ id, seconds: 10, scale: 1, lines: false, bodies: [id], captions: [], jd: (u) => 100 + u, pose: () => ({ ...pose }), ...extra });

/** A player with the app's parts replaced by ones that keep what they were told. */
function setup({ prepare = async () => {} } = {}) {
  const did = [];
  const clock = { jd: 5, speed: 60, paused: false };
  const scale = { target: 0, jump(v) { scale.target = v; } };
  const controller = { poseNow: null, direct(fn) { controller.poseNow = fn; } };
  const world = { views: new Map([['mars', { spin: {} }]]), positionKm: () => [0, 0, 0], radiusKm: () => 3 };
  const screen = { show() {}, setState() {}, setShots() {}, update() {}, hide: () => did.push('hide'), fail: () => did.push('fail') };
  const hooks = { setLines: (on) => did.push(`lines ${on}`), sharpen: (now, next) => did.push(`sharp ${now} then ${next}`), setSky() {}, aspect: () => 1.8, nextFrame: async () => {} };
  const sound = {
    state: 'on', at: null, moving: null, unlock: () => did.push('unlock'), load: async (url) => did.push(`sound ${url}`), stop: () => did.push('quiet'),
    follow(time, moving) { sound.at = time; sound.moving = moving; },
  };
  const player = createTourPlayer({ clock, controller, world, scale, screen, sound, hooks });
  const tour = {
    name: 'Test', sound: 'test.mp3', prepare, shots: () => [shot('a'), shot('b', { lines: true, scale: 0 }), shot('c')],
    end: () => did.push('end'), cancel: () => did.push('cancel'), enter: (s) => did.push(`enter ${s.id}`),
  };
  /** Plays on for so many seconds, frame by frame. */
  const run = (seconds) => { for (let i = 0; i < Math.round(seconds * 20); i++) player.update(0.05); };
  return { player, tour, sound, clock, scale, controller, hooks, did, run };
}

test('it takes the clock, the camera and the scale, and shows each shot in turn', async () => {
  const { player, tour, clock, scale, controller, did, run } = setup();
  await player.play(tour);
  assert.deepEqual(did.slice(0, 2), ['unlock', 'sound test.mp3']);
  assert.deepEqual(did.slice(-3), ['lines false', 'sharp a then b,c', 'enter a']);
  assert.ok(clock.paused && scale.target === 1 && controller.poseNow);
  run(5);
  assert.ok(Math.abs(clock.jd - 100.5) < 0.01);
  did.length = 0;
  run(6);
  assert.ok(player.lines && scale.target === 0);
  assert.deepEqual(did, ['lines true', 'sharp b then c', 'enter b']);
});

test('at its end, or when closed, everything is as it was', async () => {
  for (const finish of [({ run }) => run(31), ({ player }) => player.stop()]) {
    const all = setup();
    await all.player.play(all.tour);
    all.run(2);
    finish(all);
    assert.ok(!all.player.active && all.controller.poseNow === null);
    assert.deepEqual([all.clock.speed, all.clock.paused, all.scale.target], [60, false, 0]);
    assert.deepEqual(all.did.slice(-4), ['quiet', 'lines null', 'sharp  then ', 'end']);
    assert.ok(!all.did.includes('cancel'));
  }
});

test('looking round pauses it; going on turns the view back first, and then picks up at the same second', async () => {
  const { player, tour, controller, run } = setup();
  await player.play(tour);
  run(3);
  const was = player.time;
  player.look(200, 0);
  assert.equal(player.state, 'paused');
  run(5);
  assert.equal(player.time, was);
  assert.ok(Math.abs(controller.poseNow().at[0]) > 5, 'the camera has gone round');
  player.resume();
  run(0.5);
  assert.equal(player.time, was);
  run(1);
  assert.deepEqual(controller.poseNow().at, [0, 0, 10]);
  assert.ok(player.time > was && player.time < was + 1.1);
});

test('the sound goes along with the tour, and waits while the tour does', async () => {
  const { player, tour, sound, run } = setup();
  await player.play(tour);
  run(3);
  assert.ok(sound.moving && sound.at === player.time);
  player.look(200, 0);
  run(1);
  assert.equal(sound.moving, false, 'paused');
  player.resume();
  run(0.5);
  assert.equal(sound.moving, false, 'the view is still turning back');
  run(1);
  assert.ok(sound.moving);
  player.seek(22);
  run(0.05);
  assert.ok(Math.abs(sound.at - 22.05) < 1e-9);
});

test('pausing again while the view turns back leaves it where it had got to', async () => {
  const { player, tour, controller, run } = setup();
  await player.play(tour);
  run(3);
  player.look(200, 0);
  player.resume();
  run(0.3);
  const { at } = controller.poseNow();
  player.pause();
  controller.poseNow().at.forEach((x, k) => assert.ok(Math.abs(x - at[k]) < 1e-9));
  run(2);
  player.resume();
  controller.poseNow().at.forEach((x, k) => assert.ok(Math.abs(x - at[k]) < 1e-9));
});

test('zooming in stops short of the planet', async () => {
  const { player, tour, controller } = setup();
  await player.play(tour);
  for (let i = 0; i < 50; i++) player.zoom(0.5);
  assert.ok(Math.hypot(...controller.poseNow().at) >= 3.05);
});

test('the arrows go from shot to shot, and past the last one it ends', async () => {
  const { player, tour } = setup();
  await player.play(tour);
  player.step(1);
  assert.equal(player.time, 10);
  player.step(1);
  player.step(-1);
  assert.equal(player.time, 10);
  player.seek(25);
  player.step(1);
  assert.ok(!player.active);
});

test('every shot is drawn once before the tour starts, unseen; closed meanwhile, it leaves all as it was', async () => {
  const all = setup();
  const drawn = [];
  all.hooks.nextFrame = async () => { drawn.push(all.controller.poseNow() && all.clock.jd); };
  await all.player.play(all.tour);
  assert.deepEqual(all.did.filter((d) => d.startsWith('enter')), ['enter a', 'enter b', 'enter c', 'enter a']);
  assert.equal(drawn.length, 6);
  assert.deepEqual([all.player.state, all.player.time], ['playing', 0]);

  const closed = setup();
  closed.hooks.nextFrame = async () => {
    closed.player.seek(20);
    closed.player.look(50, 0);
    assert.equal(closed.player.state, 'loading', 'nothing but closing it does anything yet');
    closed.player.stop();
  };
  await closed.player.play(closed.tour);
  assert.ok(!closed.player.active && closed.controller.poseNow === null);
  assert.deepEqual([closed.clock.speed, closed.clock.paused, closed.scale.target], [60, false, 0]);
  assert.equal(closed.did.filter((d) => d === 'end').length, 1);
});

test('it can be closed while it loads, and says so when loading fails', async () => {
  let ready;
  const slow = setup({ prepare: () => new Promise((r) => { ready = r; }) });
  const playing = slow.player.play(slow.tour);
  assert.equal(slow.player.state, 'loading');
  slow.player.stop();
  ready();
  await playing;
  assert.ok(!slow.player.active && !slow.did.some((d) => d.startsWith('enter')));
  assert.ok(slow.did.includes('cancel') && !slow.did.includes('end'), 'the tour is told that it will not be shown after all');

  const warn = console.warn;
  console.warn = () => {};
  const broken = setup({ prepare: async () => { throw new Error('offline'); } });
  await broken.player.play(broken.tour);
  console.warn = warn;
  assert.ok(!broken.player.active && broken.did.includes('fail'));
  assert.ok(broken.did.includes('cancel') && !broken.did.includes('end'));
  assert.equal(broken.clock.paused, false);
});
