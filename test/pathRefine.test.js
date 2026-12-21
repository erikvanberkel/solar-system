import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitTime, createPathRefiner } from '../src/scene/pathRefine.js';

const WIDTH = 1200, HEIGHT = 900;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => a.map((x) => x / Math.hypot(...a));

/** A camera at `eye` looking at `target`: its view-projection matrix (column-major, as three keeps it) and a way to project. */
function camera(eye, target, fovDeg = 45) {
  const back = unit(sub(eye, target));
  const right = unit(cross([0, 1, 0], back));
  const up = cross(back, right);
  const f = 1 / Math.tan((fovDeg * Math.PI) / 360);
  const near = 1e-3, far = 1e9;
  const row = (axis, scale) => [...axis.map((x) => x * scale), -dot(axis, eye) * scale];
  const rx = row(right, f / (WIDTH / HEIGHT)), ry = row(up, f), rz = row(back, 1);
  const a = (far + near) / (near - far), b = (2 * far * near) / (near - far);
  const zRow = [rz[0] * a, rz[1] * a, rz[2] * a, rz[3] * a + b];
  const wRow = rz.map((x) => -x);
  const matrix = [];
  for (let c = 0; c < 4; c++) matrix.push(rx[c], ry[c], zRow[c], wRow[c]);
  /** Pixels from the middle of the picture, or null behind the eye. */
  const project = (p) => {
    const w = wRow[0] * p[0] + wRow[1] * p[1] + wRow[2] * p[2] + wRow[3];
    if (w <= 0) return null;
    return [((rx[0] * p[0] + rx[1] * p[1] + rx[2] * p[2] + rx[3]) / w) * (WIDTH / 2), ((ry[0] * p[0] + ry[1] * p[1] + ry[2] * p[2] + ry[3]) / w) * (HEIGHT / 2)];
  };
  return { matrix, width: WIDTH, height: HEIGHT, project };
}

/** A refiner holding the curve `at(jd)` sampled at `times`; a `null` among the times leaves a break before the next. */
function sampled(at, times, capacity = 4096) {
  const refiner = createPathRefiner(capacity);
  refiner.begin();
  let broken = false;
  for (const t of times) {
    if (t === null) broken = true;
    else {
      refiner.add(t, ...at(t), broken);
      broken = false;
    }
  }
  return refiner;
}

const points = (refiner) => {
  const list = [];
  refiner.each((jd, x, y, z, breakBefore) => list.push({ jd, p: [x, y, z], breakBefore }));
  return list;
};

/** How far (pixels) the drawn line strays from the curve: the worst of every on-screen stretch, looked at half way along. */
function worstStrayPx(list, at, cam) {
  let worst = 0;
  for (let i = 0; i + 1 < list.length; i++) {
    if (list[i + 1].breakBefore) continue;
    const a = cam.project(list[i].p), b = cam.project(list[i + 1].p);
    const mid = cam.project(at((list[i].jd + list[i + 1].jd) / 2));
    if (!a || !b || !mid) continue;
    if (Math.abs(mid[0]) > WIDTH / 2 || Math.abs(mid[1]) > HEIGHT / 2) continue;
    // Distance of the curve's point from the straight stretch.
    const ab = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(...ab);
    if (l === 0) continue;
    worst = Math.max(worst, Math.abs((mid[0] - a[0]) * ab[1] - (mid[1] - a[1]) * ab[0]) / l);
  }
  return worst;
}

const range = (from, to, step) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

// A circle of radius 10 round the origin in the plane facing +Z, an eighth of a turn a day.
const circle = (jd) => [10 * Math.cos((jd * Math.PI) / 4), 10 * Math.sin((jd * Math.PI) / 4), 0];
const faceOn = camera([0, 0, 40], [0, 0, 0]); // the circle is some 540 pixels across

test('the time to split a stretch at is the roundest binary fraction of a day inside it', () => {
  assert.equal(splitTime(0.3, 0.9), 0.5);
  assert.equal(splitTime(2.1, 3.9), 3);
  assert.equal(splitTime(3.9, 4.2), 4);
  assert.equal(splitTime(1000.1, 1000.2), 1000.125);
  assert.equal(splitTime(2443938.0001, 2443938.0002), 2443938.0001220703);
});

test('the split time stays put while an end of the stretch moves', () => {
  assert.equal(splitTime(0.31, 0.9), splitTime(0.3, 0.9));
  assert.equal(splitTime(0.3, 0.77), splitTime(0.3, 0.9));
});

test('a stretch is not split at its own ends, nor finer than a twelfth of a second', () => {
  assert.equal(splitTime(1, 2), 1.5);
  assert.equal(splitTime(5, 5), null);
  assert.equal(splitTime(5, 5 + 2 ** -21), null);
  assert.equal(splitTime(5, 5 + 2 ** -19), 5 + 2 ** -20);
});

test('a curve drawn in a few straight stretches gets points until it strays less than a pixel', () => {
  const coarse = sampled(circle, range(0, 8, 1));
  assert.ok(worstStrayPx(points(coarse), circle, faceOn) > 15, 'the test curve shows its corners to begin with');
  coarse.refine({ ...faceOn, pointAt: circle });
  const list = points(coarse);
  assert.ok(worstStrayPx(list, circle, faceOn) < 0.75, `strays ${worstStrayPx(list, circle, faceOn)} px`);
  assert.ok(list.length < 200, `${list.length} points`);
});

test('the points given stay, and all are in the order of their times', () => {
  const refiner = sampled(circle, range(0, 8, 1));
  refiner.refine({ ...faceOn, pointAt: circle });
  const list = points(refiner);
  for (const t of range(0, 8, 1)) assert.ok(list.some((q) => q.jd === t), `the point at ${t} is gone`);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].jd > list[i - 1].jd);
  for (const q of list) assert.deepEqual(q.p, circle(q.jd));
});

test('a straight line gets no points', () => {
  const line = (jd) => [jd - 4, 0.3 * jd, 0];
  const refiner = sampled(line, range(0, 8, 1));
  let asked = 0;
  refiner.refine({ ...faceOn, pointAt: (jd) => { asked++; return line(jd); } });
  assert.equal(refiner.count, 9);
  assert.equal(asked, 0);
});

test('a curve out of the picture gets no points', () => {
  const far = (jd) => { const p = circle(jd); return [p[0] + 400, p[1], p[2]]; };
  const refiner = sampled(far, range(0, 8, 1));
  let asked = 0;
  refiner.refine({ ...faceOn, pointAt: (jd) => { asked++; return far(jd); } });
  assert.equal(asked, 0);
});

test('a stretch that crosses the picture gets points though both its ends are outside it', () => {
  // Close up on the middle of one stretch of the circle: its ends are far out of the picture.
  const closeUp = camera([10 * Math.cos(Math.PI / 8), 10 * Math.sin(Math.PI / 8), 1], [10 * Math.cos(Math.PI / 8), 10 * Math.sin(Math.PI / 8), 0]);
  const refiner = sampled(circle, range(0, 8, 1));
  assert.ok(worstStrayPx(points(refiner), circle, closeUp) > 100);
  refiner.refine({ ...closeUp, pointAt: circle });
  assert.ok(worstStrayPx(points(refiner), circle, closeUp) < 0.75);
});

test('a gentle bend seen almost end-on gets points where it shows as a corner', () => {
  // A path curving by 3 degrees a day, watched from just behind and beside it, looking along it.
  const bend = (jd) => [100 * Math.sin((jd * Math.PI) / 60), 0, -100 * (1 - Math.cos((jd * Math.PI) / 60))];
  const along = camera([-0.3, 0.2, 0.5], [100 * Math.sin(Math.PI / 6), 0, -100 * (1 - Math.cos(Math.PI / 6))]);
  const refiner = sampled(bend, range(0, 40, 1));
  const before = worstStrayPx(points(refiner), bend, along);
  assert.ok(before > 2, `strays ${before} px to begin with`);
  refiner.refine({ ...along, pointAt: bend });
  const after = worstStrayPx(points(refiner), bend, along);
  assert.ok(after < 0.75, `strays ${after} px`);
});

test('nothing is added across a break in the line', () => {
  const refiner = sampled(circle, [0, 1, 2, null, 5, 6, 7]);
  refiner.refine({ ...faceOn, pointAt: circle });
  const list = points(refiner);
  assert.ok(list.length > 6);
  assert.ok(!list.some((q) => q.jd > 2 && q.jd < 5), 'points were put in the break');
  assert.deepEqual(list.filter((q) => q.breakBefore).map((q) => q.jd), [5]);
});

test('with no more points to be had the line is left as far as it got', () => {
  const none = sampled(circle, range(0, 8, 1));
  none.refine({ ...faceOn, pointAt: () => null });
  assert.equal(none.count, 9);

  let left = 5;
  const some = sampled(circle, range(0, 8, 1));
  some.refine({ ...faceOn, pointAt: (jd) => (left-- > 0 ? circle(jd) : null) });
  const list = points(some);
  assert.equal(list.length, 14);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].jd > list[i - 1].jd);
});

test('a real corner in the path is left a corner: it does not draw points without end', () => {
  const corner = (jd) => (jd < 4 ? [jd - 4, 0, 0] : [0, jd - 4, 0]);
  const refiner = sampled(corner, range(0, 8, 1));
  let asked = 0;
  refiner.refine({ ...faceOn, pointAt: (jd) => { asked++; return corner(jd); } });
  assert.ok(asked < 40, `${asked} points asked for`);
});

test('a path that runs on behind the eye is refined in front of it', () => {
  // The circle seen from inside it and above its plane, looking across: a third of it lies behind the eye.
  const onIt = camera([5, 0, 4], [-10, 0, 0]);
  const refiner = sampled(circle, range(0, 8, 1));
  assert.ok(points(refiner).some((q) => onIt.project(q.p) === null), 'part of the test path is behind the eye');
  const before = worstStrayPx(points(refiner), circle, onIt);
  assert.ok(before > 15, `strays ${before} px to begin with`);
  refiner.refine({ ...onIt, pointAt: circle });
  const list = points(refiner);
  assert.ok(list.length > 9 && list.length < 400, `${list.length} points`);
  for (const q of list) assert.ok(q.p.every(Number.isFinite));
  assert.ok(worstStrayPx(list, circle, onIt) < 0.75, `strays ${worstStrayPx(list, circle, onIt)} px`);
});

test('a second point at the same time is dropped', () => {
  const refiner = createPathRefiner(16);
  refiner.begin();
  refiner.add(1, 0, 0, 0);
  refiner.add(2, 1, 0, 0);
  refiner.add(2, 1.1, 0, 0);
  refiner.add(3, 2, 0, 0);
  assert.deepEqual(points(refiner).map((q) => q.p[0]), [0, 1, 2]);
});

test('it never holds more points than it has room for', () => {
  const refiner = sampled(circle, range(0, 8, 1), 20);
  refiner.refine({ ...faceOn, pointAt: circle });
  assert.equal(refiner.count, 20);
  const list = points(refiner);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].jd > list[i - 1].jd);

  const full = createPathRefiner(3);
  full.begin();
  for (const t of range(0, 8, 1)) full.add(t, ...circle(t));
  assert.equal(full.count, 3);
});

test('a new frame starts empty', () => {
  const refiner = sampled(circle, range(0, 8, 1));
  refiner.begin();
  assert.equal(refiner.count, 0);
  assert.deepEqual(points(refiner), []);
});
