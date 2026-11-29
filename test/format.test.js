import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatKm, formatAu, formatLightTime, formatHours, formatDays, formatDateTimeUTC, formatElapsed, formatDateUTC } from '../src/ui/format.js';

test('formatKm', () => {
  assert.equal(formatKm(384400), '384,400 km');
  assert.equal(formatKm(149597870.7), '149.6 million km');
  assert.equal(formatKm(4.5e9), '4.50 billion km');
});

test('formatAu', () => {
  assert.equal(formatAu(149597870.7), '1.00 AU');
  assert.equal(formatAu(384400), '0.0026 AU');
});

test('formatLightTime', () => {
  assert.equal(formatLightTime(149597870.7), '8 min 19 s');
  assert.equal(formatLightTime(384400), '1.3 s');
  assert.equal(formatLightTime(4.5e9), '4 h 10 min');
});

test('formatHours', () => {
  assert.equal(formatHours(23.9345), '23 h 56 min');
  assert.equal(formatHours(9.925), '9 h 56 min');
  assert.equal(formatHours(-5832.5), '243.0 days (retrograde)');
  assert.equal(formatHours(-17.24), '17 h 14 min (retrograde)');
});

test('formatDays', () => {
  assert.equal(formatDays(365.256), '365.26 days');
  assert.equal(formatDays(87.969), '87.97 days');
  assert.equal(formatDays(4332.589), '11.86 years');
});

test('formatDateTimeUTC', () => {
  assert.equal(formatDateTimeUTC(new Date(Date.UTC(2026, 10, 26, 18, 40))), '26 Nov 2026 18:40 UTC');
  assert.equal(formatDateTimeUTC(new Date(Date.UTC(2026, 0, 5, 3, 7))), '5 Jan 2026 03:07 UTC');
});

test('formatElapsed counts mission time in the units that fit', () => {
  assert.equal(formatElapsed(0.05), '1 h 12 min');
  assert.equal(formatElapsed(1), '1 day');
  assert.equal(formatElapsed(181.4), '181 days');
  assert.equal(formatElapsed(546.2), '1 year 180 days');
  assert.equal(formatElapsed(17983), '49 years 85 days');
});

test('formatDateUTC gives the day without the time', () => {
  assert.equal(formatDateUTC(new Date(Date.UTC(1979, 2, 5, 12, 5))), '5 Mar 1979');
});
