import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDrive } from '../src/astro/drive.js';

const R = 3396190;
const RAD = Math.PI / 180;
const load = (n) => JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url)));

// Local flat-earth metres between two lat/lon points (fine at tens of metres).
function metres(a, b) {
  const dn = (b[0] - a[0]) * RAD * R;
  const de = (b[1] - a[1]) * RAD * R * Math.cos(a[0] * RAD);
  return [de, dn];
}

for (const name of ['curiosity', 'perseverance']) {
  const data = load(name);
  const { waypoints: wps, path, pathAlongM } = data.drive;
  const drive = createDrive(data.drive, { ...data.site, landingJd: data.events.landing });
  const last = wps[wps.length - 1];
  const moving = [];
  for (let i = 1; i < wps.length; i++) if (wps[i][3] > wps[i - 1][3]) moving.push(i);

  test(`${name}: before landing and after the last drive the rover stands still`, () => {
    assert.equal(drive.landingJd, data.events.landing);
    assert.equal(drive.endJd, last[2]);
    const a = drive.placeAt(drive.landingJd - 100);
    assert.equal(a.alongM, 0);
    assert.equal(a.latDeg, path[0]);
    assert.equal(a.lonDeg, path[1]);
    const b = drive.placeAt(drive.endJd + 100);
    assert.equal(b.alongM, last[3]);
    assert.equal(drive.odometerAt(drive.endJd + 100), last[4]);
    assert.equal(drive.elevAt(drive.endJd + 100), last[5]);
    assert.equal(drive.odometerAt(drive.landingJd - 5), 0);
  });

  test(`${name}: during a drive it moves along the route, between drives it stands`, () => {
    const i = moving[Math.floor(moving.length / 2)];
    const [, s, e, along, , ,] = wps[i];
    const prev = wps[i - 1][3];
    assert.equal(drive.placeAt(s).alongM, prev);
    const mid = drive.placeAt((s + e) / 2).alongM;
    assert.ok(Math.abs(mid - (prev + along) / 2) < 1e-6);
    assert.equal(drive.placeAt(e).alongM, along);
    // Between this drive and the next: standing.
    if (i + 1 < wps.length) {
      const gap = (e + wps[i + 1][1]) / 2;
      assert.equal(drive.placeAt(gap).alongM, along);
    }
    // Stepwise odometer.
    assert.equal(drive.odometerAt((s + e) / 2), wps[i - 1][4]);
    assert.equal(drive.odometerAt(e), wps[i][4]);
    assert.equal(drive.elevAt(e), wps[i][5]);
  });

  test(`${name}: smooth: it glides at an even pace from one waypoint to the next`, () => {
    const i = moving[Math.floor(moving.length / 2)];
    const e0 = wps[i - 1][2], e1 = wps[i][2];
    const a0 = wps[i - 1][3], a1 = wps[i][3];
    for (const f of [0, 0.25, 0.5, 0.9]) {
      const p = drive.placeAt(e0 + f * (e1 - e0), { smooth: true });
      assert.ok(Math.abs(p.alongM - (a0 + f * (a1 - a0))) < 1e-6);
    }
    assert.equal(drive.placeAt(e1, { smooth: true }).alongM, a1);
    assert.equal(drive.placeAt(drive.endJd + 9, { smooth: true }).alongM, last[3]);
  });

  test(`${name}: backwards in time it drives back the same way`, () => {
    const t0 = drive.landingJd - 1, t1 = drive.endJd + 1, n = 400;
    const fwd = [];
    for (let k = 0; k <= n; k++) fwd.push(drive.placeAt(t0 + (t1 - t0) * k / n));
    for (let k = n; k >= 0; k--) {
      assert.deepEqual(drive.placeAt(t0 + (t1 - t0) * k / n), fwd[k]);
    }
  });

  test(`${name}: it is always on the route: within 0.5 m of a path point or segment`, () => {
    const t0 = drive.landingJd, t1 = drive.endJd, n = 3000;
    for (const smooth of [false, true]) {
      for (let k = 0; k <= n; k++) {
        const p = drive.placeAt(t0 + (t1 - t0) * k / n, { smooth });
        // Find the segment by alongM, then measure distance to it.
        let lo = 0, hi = pathAlongM.length - 1;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pathAlongM[m] <= p.alongM) lo = m; else hi = m; }
        let best = Infinity;
        for (let j = Math.max(0, lo - 1); j <= Math.min(pathAlongM.length - 2, lo + 1); j++) {
          const A = [path[2 * j], path[2 * j + 1]], B = [path[2 * j + 2], path[2 * j + 3]];
          const ab = metres(A, B), ap = metres(A, [p.latDeg, p.lonDeg]);
          const L2 = ab[0] * ab[0] + ab[1] * ab[1];
          const u = L2 ? Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1]) / L2)) : 0;
          best = Math.min(best, Math.hypot(ap[0] - u * ab[0], ap[1] - u * ab[1]));
        }
        assert.ok(best < 0.5, `off route by ${best} m at k=${k}`);
      }
    }
  });

  test(`${name}: heading points along the route`, () => {
    const t0 = drive.landingJd, t1 = drive.endJd, n = 5000;
    for (let k = 0; k < n; k++) {
      const jd = t0 + (t1 - t0) * k / n;
      const p = drive.placeAt(jd, { smooth: true });
      if (p.alongM > last[3] - 5) continue;
      // Step a little forward along the route (skipping steps that cross a vertex).
      let lo = 0, hi = pathAlongM.length - 1;
      const target = p.alongM + 0.3;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pathAlongM[m] <= target) lo = m; else hi = m; }
      let at = 0, h2 = pathAlongM.length - 1;
      while (h2 - at > 1) { const m = (at + h2) >> 1; if (pathAlongM[m] <= p.alongM) at = m; else h2 = m; }
      if (at !== lo) continue;
      const f = (target - pathAlongM[lo]) / (pathAlongM[lo + 1] - pathAlongM[lo]);
      const q = [path[2 * lo] + f * (path[2 * lo + 2] - path[2 * lo]), path[2 * lo + 1] + f * (path[2 * lo + 3] - path[2 * lo + 1])];
      const [de, dn] = metres([p.latDeg, p.lonDeg], q);
      if (Math.hypot(de, dn) < 0.1) continue;
      const bearing = Math.atan2(de, dn) / RAD;
      let d = Math.abs(bearing - p.headingDeg) % 360;
      if (d > 180) d = 360 - d;
      assert.ok(d < 5, `heading ${p.headingDeg} vs ${bearing} at k=${k}`);
    }
  });
}

test('sol numbers follow the rover clock', () => {
  const data = load('curiosity');
  const drive = createDrive(data.drive, { ...data.site, landingJd: data.events.landing });
  assert.equal(drive.solAt(data.events.landing), 0);
  assert.equal(drive.solAt(data.events.landing + 10.3), 10);
});
