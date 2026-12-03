import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatKm, formatAu, formatLightTime, formatHours, formatDays, formatDateTimeUTC, formatElapsed, formatDateUTC, formatCountdown, formatMass } from '../src/ui/format.js';

test('formatCountdown says how long until something, or that it is behind', () => {
  assert.equal(formatCountdown(12.4), 'in 12 days');
  assert.equal(formatCountdown(0.25), 'in 6 h 0 min');
  assert.equal(formatCountdown(400), 'in 1 year 34 days');
  assert.equal(formatCountdown(-0.1), 'just passed');
});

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

test('formatMass: in Earths, or in kilograms where Earths would be a string of zeros', () => {
  assert.equal(formatMass(1), '1 Earth');
  assert.equal(formatMass(333000), '333,000 Earths');
  assert.equal(formatMass(95.2), '95.2 Earths');
  assert.equal(formatMass(0.0123), '0.0123 Earths');
  assert.equal(formatMass(0.00010339559538340682), '0.0001 Earths'); // Tethys
  assert.equal(formatMass(0.0000181), '0.0000181 Earths'); // Enceladus
  assert.equal(formatMass(0.000006280700514767971), '0.00000628 Earths'); // Mimas
  assert.equal(formatMass(1.7779709345018596e-9), '1.06 × 10¹⁶ kg'); // Phobos
  assert.equal(formatMass(2.413444389714673e-10), '1.44 × 10¹⁵ kg'); // Deimos
  assert.equal(formatMass(9.9999e-10), '5.97 × 10¹⁵ kg');
  assert.equal(formatMass(1.6743e-9), '1.00 × 10¹⁶ kg'); // rounds up into the next power of ten
});
