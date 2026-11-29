import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTle,
  buildSnapshot,
  createConstellation,
  sunlitByShell,
  shellIndex,
  SHELLS,
  equatorOfDateInScene,
} from '../src/astro/satellites.js';
import { bodyOrientation } from '../src/astro/rotation.js';
import { eclToScene } from '../src/astro/frames.js';
import { angleDeg, dot, len } from './helpers.js';

// Two real Starlink element sets (CelesTrak, 29 Nov 2026).
const TLE = `STARLINK-32000
1 60289U 24132M   26333.09255777  .00024784  00000+0  74427-3 0  9997
2 60289  53.1610 262.0424 0000982  89.9012 270.2103 15.34313552132071
STARLINK-36000
1 66807U 25278S   26332.28216625  .00008906  00000+0  33268-3 0  9996
2 66807  43.0002  65.6042 0002431 278.9464  81.1113 15.27587095 55522
`;

// Positions of the same satellites from the full SGP4 model (satellite.js 5),
// km in the equator-of-date frame, at minutes after each satellite's own epoch.
const SGP4 = [
  {
    epochJd: 2461373.59255777,
    at: [
      [0, [-947.2, -6776.1, 0]],
      [30, [4079.1, 2371.9, 4944]],
      [1440, [4097, 3286.9, 4373.8]],
    ],
  },
  {
    epochJd: 2461372.78216625,
    at: [
      [0, [2833.7, 6248.1, 0]],
      [30, [-5336.4, -726, 4243.9]],
      [1440, [-5115.8, 790.9, 4495.7]],
    ],
  },
];

const SNAPSHOT_JD = 2461373.5;
const fromTle = () => createConstellation(buildSnapshot(parseTle(TLE), SNAPSHOT_JD));
const sat = (out, i) => [out[3 * i], out[3 * i + 1], out[3 * i + 2]];
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('parseTle reads the orbital elements of every satellite', () => {
  const sats = parseTle(TLE);
  assert.equal(sats.length, 2);
  const s = sats[0];
  assert.equal(s.name, 'STARLINK-32000');
  assert.equal(s.incDeg, 53.161);
  assert.equal(s.raanDeg, 262.0424);
  assert.equal(s.revPerDay, 15.34313552);
  assert.ok(Math.abs(s.argLatDeg - 0.1115) < 1e-9, `argLat ${s.argLatDeg}`);
  assert.ok(Math.abs(s.epochJd - 2461373.59255777) < 1e-7, `epoch ${s.epochJd}`);
});

test('parseTle skips blank and broken entries', () => {
  const sats = parseTle(`\n${TLE}\nSTARLINK-BROKEN\n1 garbage\n`);
  assert.equal(sats.length, 2);
});

test('positions match SGP4 at the element epoch and half an hour later', () => {
  const c = fromTle();
  SGP4.forEach((ref, i) => {
    for (const [minutes, want] of ref.at.slice(0, 2)) {
      const got = sat(c.positionsKm(ref.epochJd + minutes / 1440), i);
      const err = distance(got, want);
      assert.ok(err < 25, `sat ${i} +${minutes} min is ${err.toFixed(1)} km off`);
    }
  });
});

test('positions stay close to SGP4 a day later (needs the J2 drift rates)', () => {
  const c = fromTle();
  SGP4.forEach((ref, i) => {
    const [minutes, want] = ref.at[2];
    const err = distance(sat(c.positionsKm(ref.epochJd + minutes / 1440), i), want);
    assert.ok(err < 80, `sat ${i} +1 day is ${err.toFixed(1)} km off`);
  });
});

test('a sun-synchronous orbit turns its plane about one degree per day eastward', () => {
  // 560 km, 97.6°: the real polar Starlink shell.
  const c = createConstellation({ epochJd: SNAPSHOT_JD, count: 1, elements: [97.6, 10, 0, 15.0224] });
  const node = (jd) => {
    const a = sat(c.positionsKm(jd), 0);
    const b = sat(c.positionsKm(jd + 10 / 1440), 0);
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    return (Math.atan2(n[0], -n[1]) * 180) / Math.PI;
  };
  assert.ok(Math.abs(node(SNAPSHOT_JD) - 10) < 0.01, `node at epoch ${node(SNAPSHOT_JD)}`);
  const drift = node(SNAPSHOT_JD + 10) - node(SNAPSHOT_JD);
  assert.ok(Math.abs(drift - 9.856) < 0.15, `drift over 10 days ${drift}`);
});

test('orbits are circles at the altitude given by the orbital period', () => {
  const c = fromTle();
  for (const dt of [0, 0.01, 0.37, 200]) {
    const r = len(sat(c.positionsKm(SNAPSHOT_JD + dt), 0));
    assert.ok(Math.abs(r - 6841.6) < 1, `radius ${r} at +${dt} d`);
  }
});

test('positionsKm fills a caller-supplied buffer', () => {
  const c = fromTle();
  const out = new Float32Array(6);
  assert.equal(c.positionsKm(SNAPSHOT_JD, out), out);
  assert.ok(Math.abs(len(sat(out, 1)) - 6861.7) < 1.5, `radius ${len(sat(out, 1))}`);
});

test('shells are told apart by inclination', () => {
  const label = (inc) => SHELLS[shellIndex(inc)].label;
  assert.deepEqual([43.0, 53.16, 53.22, 69.99, 97.28, 97.66].map(label), ['43°', '53°', '53°', '70°', '97°', '97°']);
  const c = fromTle();
  assert.deepEqual([...c.shell].map((i) => SHELLS[i].label), ['53°', '43°']);
  assert.equal(c.shellCounts.reduce((a, b) => a + b, 0), 2);
});

test('constellation stats describe the typical orbit', () => {
  const c = fromTle();
  assert.equal(c.count, 2);
  assert.ok(Math.abs(c.stats.periodMin - 94.1) < 0.3, `period ${c.stats.periodMin}`);
  assert.ok(Math.abs(c.stats.speedKmS - 7.63) < 0.02, `speed ${c.stats.speedKmS}`);
  assert.ok(c.stats.altitudeKm[0] > 455 && c.stats.altitudeKm[1] < 490, `altitude ${c.stats.altitudeKm}`);
});

test('sunlitByShell counts, per shell, the satellites outside the cylinder of the shadow of Earth', () => {
  const positions = new Float32Array([
    7000, 0, 0, // day side
    -7000, 0, 0, // behind Earth
    -7000, 6000, 0, // behind Earth but still inside its shadow
    -7000, 7000, 0, // behind Earth, clear of the shadow
    0, 0, 7000, // over the terminator
    0, -7000, 0, // over the terminator
  ]);
  const shell = new Uint8Array([0, 0, 1, 1, 3, 3]);
  assert.deepEqual(sunlitByShell(positions, shell, [1, 0, 0]), [1, 1, 0, 2]);
});

test('the equator-of-date frame follows the precessing pole of the Earth model', () => {
  for (const jd of [2451545.0, SNAPSHOT_JD, 2469807.5]) {
    const f = equatorOfDateInScene(jd);
    const pole = eclToScene(bodyOrientation('earth', jd).pole);
    assert.ok(angleDeg(f.z, pole) < 0.01, `pole off by ${angleDeg(f.z, pole)}° at ${jd}`);
    // The x axis is the equinox: on the equator and in the ecliptic (scene Y is ecliptic north).
    assert.ok(Math.abs(dot(f.x, f.z)) < 1e-9);
    assert.ok(Math.abs(f.x[1]) < 2e-4, `equinox out of the ecliptic by ${f.x[1]}`);
    const cross = [f.z[1] * f.x[2] - f.z[2] * f.x[1], f.z[2] * f.x[0] - f.z[0] * f.x[2], f.z[0] * f.x[1] - f.z[1] * f.x[0]];
    assert.ok(angleDeg(cross, f.y) < 1e-6, 'frame is right-handed');
  }
});

test('the equinox of date moves west along the ecliptic by precession', () => {
  // 50.3″ per year: 26.9 years after J2000 the equinox has moved 0.376°.
  const f = equatorOfDateInScene(SNAPSHOT_JD);
  const x0 = eclToScene([1, 0, 0]);
  assert.ok(Math.abs(angleDeg(f.x, x0) - 0.376) < 0.005, `moved ${angleDeg(f.x, x0)}°`);
  assert.ok(f.x[2] > 0, 'toward decreasing ecliptic longitude (scene z = −ecliptic y)');
});
