import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLIGHT_TABLE, SHUTTLE_ASCENT, boosterFallAt, shuttleBurning, stackAt, tankFallAt } from '../src/astro/shuttleAscent.js';

test('the climb goes through the figures of the press kit', () => {
  // Seconds, feet a second over the ground, feet up (STS-31 press kit, "Trajectory Sequence of Events").
  for (const [s, fps, feet] of [
    [9, 160, 605], [15, 313, 2173], [28, 656, 7771], [51, 1155, 25972], [59, 1321, 33823], [126, 4145, 159670], [246, 7153, 341470], [513, 24768, 361988],
  ]) {
    const { heightKm, speedKmS } = stackAt(s);
    assert.ok(Math.abs(heightKm / (feet * 0.0003048) - 1) < 0.05, `${heightKm} km at ${s} s`);
    assert.ok(Math.abs(speedKmS / (fps * 0.0003048) - 1) < 0.05, `${speedKmS} km/s at ${s} s`);
  }
  assert.ok(FLIGHT_TABLE.length >= 9);
});

test('it stands still until lift-off, then climbs without a break', () => {
  assert.equal(stackAt(-5).heightKm, 0);
  assert.equal(stackAt(0).heightKm, 0);
  let before = stackAt(0);
  for (let s = 0.5; s <= 250; s += 0.5) {
    const now = stackAt(s);
    assert.ok(now.heightKm > before.heightKm && now.downrangeKm >= before.downrangeKm, `at ${s} s`);
    assert.ok(now.speedKmS - before.speedKmS < 0.02, `no jerk at ${s} s`);
    before = now;
  }
  assert.ok(stackAt(4).heightKm * 1000 > 25 && stackAt(4).heightKm * 1000 < 70, 'clear of the tower in some six seconds');
});

test('it rolls between nine and fifteen seconds, and flies on its back', () => {
  assert.equal(stackAt(8.9).roll, 0);
  assert.ok(Math.abs(stackAt(15.5).roll - Math.PI / 2) < 1e-6);
  assert.ok(stackAt(126).lean > 0.9 && stackAt(126).lean < 1.3);
  assert.ok(stackAt(520).lean > 1.4, 'nearly level when the engines stop');
});

test('the main engines light first, the boosters at lift-off', () => {
  assert.deepEqual(shuttleBurning(-7), { engines: 0, boosters: 0 });
  assert.deepEqual(shuttleBurning(-1), { engines: 1, boosters: 0 });
  assert.deepEqual(shuttleBurning(20), { engines: 1, boosters: 1 });
  assert.deepEqual(shuttleBurning(130), { engines: 1, boosters: 0 });
  assert.deepEqual(shuttleBurning(520), { engines: 0, boosters: 0 });
});

test('boosters and tank hang on until they are let go, then fall away', () => {
  assert.deepEqual(boosterFallAt(SHUTTLE_ASCENT.boostersGone), { out: 0, back: 0, down: 0, tumble: 0 });
  const booster = boosterFallAt(SHUTTLE_ASCENT.boostersGone + 6);
  assert.ok(booster.out > 10 && booster.back > 30);
  assert.deepEqual(tankFallAt(SHUTTLE_ASCENT.tankGone), { away: 0, back: 0, tumble: 0 });
  assert.ok(tankFallAt(SHUTTLE_ASCENT.tankGone + 20).away > 15);
});
