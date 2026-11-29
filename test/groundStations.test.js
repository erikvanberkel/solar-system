import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const data = JSON.parse(readFileSync(new URL('../data/ground-stations.json', import.meta.url), 'utf8'));
const near = (lat, lon) => data.stations.some(([, a, b]) => Math.abs(a - lat) < 3 && Math.abs(b - lon) < 3);

test('ground station list has the operational sites worldwide', () => {
  assert.equal(data.license, 'CC BY 4.0');
  assert.ok(data.stations.length >= 200, `${data.stations.length} stations`);
  for (const [name, lat, lon] of data.stations) {
    assert.equal(typeof name, 'string');
    assert.ok(lat >= -90 && lat <= 90, `${name} lat ${lat}`);
    assert.ok(lon >= -180 && lon <= 180, `${name} lon ${lon}`);
  }
  const names = data.stations.map(([name]) => name);
  assert.equal(new Set(names).size, names.length, 'names are unique');
  assert.ok(near(51.7, -8.6), 'Ireland');
  assert.ok(near(-46.5, 168.4), 'Awarua, New Zealand');
  assert.ok(near(-53.2, -70.9), 'Punta Arenas, Chile');
  assert.ok(near(21.3, -157.9), 'Honolulu');
});
