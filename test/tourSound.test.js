import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTourSound } from '../src/tour/sound.js';

/** An <audio> element as far as the tour's sound uses one. `refuse`: the browser wants a tap first. */
function fakeAudio({ refuse = false } = {}) {
  const audio = {
    src: '', paused: true, ended: false, seeking: false, muted: false, duration: 180, refuse, plays: 0, seeks: [], place: 0,
    get currentTime() { return audio.place; },
    set currentTime(s) { audio.place = s; audio.seeks.push(s); },
    async play() {
      audio.plays++;
      if (audio.refuse) throw Object.assign(new Error('no tap yet'), { name: 'NotAllowedError' });
      audio.paused = false;
    },
    pause() { audio.paused = true; },
    removeAttribute() { audio.src = ''; },
  };
  return audio;
}
const settled = () => new Promise((r) => setTimeout(r, 0));
const found = async () => new Response(new Blob(['sound']));

async function loaded(options) {
  const audio = fakeAudio(options), sound = createTourSound({ audio, fetchFile: found });
  sound.unlock();
  await sound.load('tour.mp3');
  audio.paused = true; // giving it another source stops it
  return { audio, sound };
}

test('the sound plays with the tour, stops with it, and is only moved when it has drifted', async () => {
  const { audio, sound } = await loaded();
  assert.equal(sound.state, 'on');
  sound.follow(0, true);
  await settled();
  assert.equal(audio.paused, false);
  audio.place = 5;
  sound.follow(5.1, true);
  assert.deepEqual(audio.seeks, [], 'near enough');
  sound.follow(40, true);
  assert.deepEqual(audio.seeks, [40]);
  sound.follow(40, false);
  assert.equal(audio.paused, true);
  sound.stop();
  assert.equal(sound.state, 'none');
});

test('at its end it is left alone', async () => {
  const { audio, sound } = await loaded();
  Object.assign(audio, { ended: true, place: 180 });
  const before = audio.plays;
  sound.follow(179.95, true);
  assert.equal(audio.plays, before);
});

test('muted, it keeps going along', async () => {
  const { audio, sound } = await loaded();
  sound.toggle();
  assert.equal(sound.state, 'muted');
  sound.follow(3, true);
  await settled();
  assert.ok(audio.muted && !audio.paused);
  sound.toggle();
  assert.equal(sound.state, 'on');
});

test('where the browser wants a tap first it says so once, and the tap lets it sound', async () => {
  const { audio, sound } = await loaded({ refuse: true });
  sound.follow(1, true);
  await settled();
  assert.equal(sound.state, 'blocked');
  const { plays } = audio;
  sound.follow(1.1, true);
  assert.equal(audio.plays, plays, 'it does not keep asking');
  audio.refuse = false;
  sound.toggle();
  await settled();
  assert.ok(sound.state === 'on' && !audio.paused && !audio.muted);
});

test('without the recording the tour is silent, and one closed while loading stays so', async () => {
  const warn = console.warn;
  console.warn = () => {};
  const sound = createTourSound({ audio: fakeAudio(), fetchFile: async () => new Response('', { status: 404 }) });
  await sound.load('tour.mp3');
  console.warn = warn;
  assert.equal(sound.state, 'none');
  sound.follow(3, true);

  let ready;
  const late = createTourSound({ audio: fakeAudio(), fetchFile: () => new Promise((r) => { ready = r; }) });
  const loading = late.load('tour.mp3');
  late.stop();
  ready(await found());
  await loading;
  assert.equal(late.state, 'none');
});
