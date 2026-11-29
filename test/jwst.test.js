import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createJwstTrack, deployState, paceSpeed, STEPS, MOTIONS, SEPARATION_JD, currentStep, activeMotion, l2OffsetKm,
} from '../src/astro/jwst.js';
import { heliocentricPositions, AU_KM } from '../src/astro/ephemeris.js';
import { jdFromDate } from '../src/astro/time.js';
import { len, sub, angleDeg } from './helpers.js';

const data = JSON.parse(readFileSync(new URL('../data/jwst.json', import.meta.url), 'utf8'));
const track = createJwstTrack(data);
const utc = (...args) => jdFromDate(new Date(Date.UTC(...args)));
const flat = (s) => [s.solarArray, s.antenna, s.fwdPallet, s.aftPallet, s.tower, s.flap, s.covers, s.boomPort, s.boomStarboard, ...s.layers, s.smss, s.wingPort, s.wingStarboard];

test('Webb leaves its rocket 1,400 km up and climbs away', () => {
  const r0 = len(track.geoKm(SEPARATION_JD));
  assert.ok(Math.abs(r0 - 6378 - 1400) < 150, `${r0 - 6378} km up at separation`);
  assert.ok(len(track.geoKm(SEPARATION_JD + 1)) > 2e5, 'a day later it is past 200,000 km');
});

test('Webb reaches the neighbourhood of L2, 1.5 million km out, by late January 2022', () => {
  const jd = utc(2022, 0, 24, 19);
  const planets = heliocentricPositions(jd);
  const offset = sub(track.geoKm(jd), l2OffsetKm(planets));
  assert.ok(len(track.geoKm(jd)) > 1.2e6 && len(track.geoKm(jd)) < 1.6e6, `${len(track.geoKm(jd))} km from Earth`);
  // Webb's orbit around L2 is loose: it swings up to 800,000 km from the point itself.
  assert.ok(len(offset) < 9e5, `${len(offset)} km from L2`);
});

test('L2 lies 1.5 million km from Earth, straight away from the Sun', () => {
  const planets = heliocentricPositions(utc(2023, 5, 1));
  const l2 = l2OffsetKm(planets);
  assert.ok(Math.abs(len(l2) - 1.5e6) < 3e4, `${len(l2)} km`);
  assert.ok(angleDeg(l2, planets.earth) < 1e-6, 'along the Sun–Earth line, beyond Earth');
});

test('before separation everything is folded; after the wings, everything is out', () => {
  assert.ok(flat(deployState(SEPARATION_JD - 1)).every((x) => x === 0));
  assert.ok(flat(deployState(utc(2022, 0, 9))).every((x) => x === 1));
});

test('each part moves only during its own motion, and only forward', () => {
  for (const m of MOTIONS) {
    const value = (jd) => {
      const s = deployState(jd);
      return m.key.startsWith('layer') ? s.layers[Number(m.key[5]) - 1] : s[m.key];
    };
    assert.equal(value(m.start - 1e-4), 0, `${m.key} before it starts`);
    assert.equal(value(m.end + 1e-4), 1, `${m.key} after it ends`);
    let prev = 0;
    for (let i = 1; i <= 20; i++) {
      const v = value(m.start + ((m.end - m.start) * i) / 20);
      assert.ok(v >= prev, `${m.key} goes backwards`);
      prev = v;
    }
    assert.ok(value((m.start + m.end) / 2) > 0.2 && value((m.start + m.end) / 2) < 0.8, `${m.key} halfway`);
  }
});

test('the deployment runs in the real order', () => {
  const start = (key) => MOTIONS.find((m) => m.key === key).start;
  const order = ['solarArray', 'antenna', 'fwdPallet', 'aftPallet', 'tower', 'covers', 'boomPort', 'boomStarboard', 'layer1', 'layer5', 'smss', 'wingPort', 'wingStarboard'];
  for (let i = 1; i < order.length; i++) assert.ok(start(order[i]) > start(order[i - 1]), `${order[i]} after ${order[i - 1]}`);
  assert.ok(start('solarArray') - SEPARATION_JD < 0.01, 'the solar array opens minutes after separation');
  assert.ok(start('wingStarboard') < utc(2022, 0, 9), 'the last wing locks on 8 January 2022');
});

test('the steps are in order, and the current one is the latest reached', () => {
  for (let i = 1; i < STEPS.length; i++) assert.ok(STEPS[i].jumpJd > STEPS[i - 1].jumpJd, `${STEPS[i].id} after ${STEPS[i - 1].id}`);
  assert.equal(STEPS[0].id, 'separation');
  assert.equal(currentStep(SEPARATION_JD - 1), -1);
  assert.equal(STEPS[currentStep(SEPARATION_JD + 0.001)].id, 'separation');
  assert.equal(STEPS[currentStep(utc(2022, 0, 2))].id, 'booms');
  assert.equal(STEPS[currentStep(utc(2022, 0, 20))].id, 'wings');
});

test('jumping to a step lands shortly before its first motion', () => {
  for (const step of STEPS) {
    const first = MOTIONS.find((m) => m.step === step.id);
    if (!first) continue;
    assert.ok(step.jumpJd < first.start && first.start - step.jumpJd < 0.05, `${step.id}: ${(first.start - step.jumpJd) * 1440} min early`);
  }
});

test('activeMotion names what is moving right now', () => {
  const m = MOTIONS.find((x) => x.key === 'smss');
  assert.equal(activeMotion((m.start + m.end) / 2)?.key, 'smss');
  assert.equal(activeMotion(m.end + 0.01), null);
});

test('the clock plays each motion in about a quarter of a minute', () => {
  for (const m of MOTIONS) {
    const speed = paceSpeed((m.start + m.end) / 2);
    const seconds = ((m.end - m.start) * 86400) / speed;
    assert.ok(seconds >= 5 && seconds <= 40, `${m.key} takes ${seconds.toFixed(1)} s on screen at ${speed}`);
  }
});

test('between motions the clock hurries but slows in time for the next one', () => {
  for (let i = 1; i < MOTIONS.length; i++) {
    const gapStart = MOTIONS[i - 1].end, next = MOTIONS[i].start;
    if (next - gapStart < 0.02) continue;
    // Stepping through the gap at the paced speed must not jump past the next motion's start.
    let jd = gapStart + 1e-6, frames = 0;
    while (jd < next && frames < 100000) {
      jd += (paceSpeed(jd) / 60) / 86400; // one frame at 60 fps
      frames++;
    }
    assert.ok(jd - next < 0.25 * (MOTIONS[i].end - MOTIONS[i].start), `overshot into ${MOTIONS[i].key}`);
    assert.ok(frames / 60 < 20, `gap before ${MOTIONS[i].key} takes ${(frames / 60).toFixed(1)} s`);
  }
});

test('after the deployment the clock runs on to L2 and beyond', () => {
  assert.ok(paceSpeed(utc(2022, 0, 15)) >= 3600);
  assert.ok(paceSpeed(utc(2024, 0, 1)) >= 604800);
});
