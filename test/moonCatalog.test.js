import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOON_CATALOG, CATALOG_INFO } from '../src/data/moonCatalog.js';
import { orbitOffsetKm } from '../src/astro/moonOrbits.js';
import { angleDeg, len } from './helpers.js';

const PLANETS = ['earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];
const MAJOR = [
  'moon', 'phobos', 'deimos', 'io', 'europa', 'ganymede', 'callisto', 'mimas', 'enceladus', 'tethys', 'dione',
  'rhea', 'titan', 'iapetus', 'miranda', 'ariel', 'umbriel', 'titania', 'oberon', 'triton', 'charon',
];
const byId = (id) => MOON_CATALOG.find((m) => m.id === id);

// JPL Horizons, fetched on 3 December 2026 with scripts/fetch-moons.mjs's own
// call (vectors, the planet's body centre, ecliptic J2000): the moon relative
// to its planet, km, at the Julian date (TDB) given first: 5 March 1979 (Voyager
// 1 at Jupiter), 24 January 1986 (Voyager 2 at Uranus), J2000, 3 December 2026.
// The ephemeris Horizons used is noted after each.
const HORIZONS = {
  europa: [[2443937.5, -382238, 544759, 18387], [2446454.5, 470213, 469497, 27851], [2451545, -561244, -356013, -17954], [2461377.5, -505074, 432770, 2854]], // jup365_merged
  callisto: [[2443937.5, -1399047, 1279513, 25622], [2446454.5, 564496, 1794808, 67541], [2451545, 325080, 1852260, 64755], [2461377.5, -1392095, 1279186, 21343]], // jup365_merged
  mimas: [[2443937.5, -151869, -83923, 54590], [2446454.5, -153282, 97017, -33575], [2451545, 140988, -107643, 44399], [2461377.5, 155322, -91741, 37339]], // sat441l
  iapetus: [[2443937.5, -1022134, -3300592, 1009917], [2446454.5, -3360825, 1375455, 345606], [2451545, -2853773, -2019928, 1050757], [2461377.5, -3423649, -937032, 902875]], // sat441l
  miranda: [[2443937.5, -37033, -1082, -124435], [2446454.5, 127670, -24480, 1194], [2451545, -104330, 4598, -77053], [2461377.5, -77219, 37223, 97312]], // ura184_merged
  oberon: [[2443937.5, -487583, 61357, -315953], [2446454.5, -380848, 20476, -441367], [2451545, -560570, 104037, -124464], [2461377.5, 148252, 47601, 562222]], // ura184_merged
  phobos: [[2443937.5, 8194, 1984, -3776], [2446454.5, -8395, -2285, 3855], [2451545, -1989, -9288, 558], [2461377.5, -2220, 8946, 1544]], // mar099
  himalia: [[2443937.5, 6722015, -6035003, -3738000], [2446454.5, 7930228, -2476760, -4548482], [2451545, -4919978, 8938733, 4851926], [2461377.5, -10708890, -5542514, 787736]], // jup347_merged_DE442
  phoebe: [[2443937.5, -9581867, 10503518, 1369653], [2446454.5, 7477276, -8401947, -1029616], [2451545, -11732539, -2733633, 1338805], [2461377.5, -2321839, -10487286, 325931]], // sat441l
  nereid: [[2443937.5, 2585801, 9287140, 775136], [2446454.5, 2693912, 9230946, 777413], [2451545, 893765, 9317777, 679587], [2461377.5, -2795872, 3491851, 73128]], // nep098_merged
  hydra: [[2443937.5, 47491, 36966, -22740], [2446454.5, 33242, 49171, 20521], [2451545, 31410, -960, -57007], [2461377.5, -47616, -33459, 29984]], // plu060_merged
  amalthea: [[2443937.5, -178204, -35408, -4958], [2446454.5, 164694, -75424, -1477], [2451545, 112556, 141512, 7618], [2461377.5, 178907, 26456, 2573]], // jup365_merged
  halimede: [[2443937.5, -16032191, -12679281, -1316538], [2446454.5, 1052592, 6595730, 11293331], [2451545, -16279333, -11118511, 2679321], [2461377.5, -3954786, 3899271, 13105685]], // nep104_merged
};
const NEW_MAJOR = [
  'phobos', 'deimos', 'europa', 'ganymede', 'callisto', 'mimas', 'tethys', 'dione', 'rhea', 'iapetus',
  'miranda', 'ariel', 'umbriel', 'titania', 'oberon',
];

test('every moon of JPL\'s table is there once', () => {
  assert.ok(MOON_CATALOG.length >= 460);
  assert.equal(new Set(MOON_CATALOG.map((m) => m.id)).size, MOON_CATALOG.length);
  const count = (p) => MOON_CATALOG.filter((m) => m.planet === p).length;
  assert.ok(count('saturn') >= 292 && count('jupiter') >= 115 && count('uranus') >= 29 && count('neptune') >= 16);
  assert.deepEqual([count('earth'), count('mars'), count('pluto')], [1, 2, 5]);
  assert.deepEqual(CATALOG_INFO.fitYears, [1975, 2035]);
  assert.match(CATALOG_INFO.fetched, /^\d{4}-\d{2}-\d{2}$/);
});

test('the 21 major moons are all there', () => {
  const planetOf = {
    moon: 'earth', phobos: 'mars', deimos: 'mars', io: 'jupiter', europa: 'jupiter', ganymede: 'jupiter',
    callisto: 'jupiter', triton: 'neptune', charon: 'pluto',
  };
  for (const id of MAJOR) {
    const m = byId(id);
    assert.ok(m, `${id} is missing`);
    if (planetOf[id]) assert.equal(m.planet, planetOf[id], id);
    assert.equal(m.radiusFrom, 'measured', `${id}: its size is JPL's`);
    assert.ok(m.gmKm3S2 > 0, `${id}: JPL gives its GM`);
    assert.ok(m.placeKnown, `${id} is pinned down`);
  }
});

test('moons are listed nearest first within their planet', () => {
  const planets = MOON_CATALOG.map((m) => m.planet).filter((p, k, all) => p !== all[k - 1]);
  assert.deepEqual(planets, PLANETS); // grouped, from the Sun outward
  for (let k = 1; k < MOON_CATALOG.length; k++) {
    const [a, b] = [MOON_CATALOG[k - 1], MOON_CATALOG[k]];
    if (a.planet === b.planet) assert.ok(a.orbit.aKm <= b.orbit.aKm, `${a.name} before ${b.name}`);
  }
});

test('every orbit gives a finite place from 1800 to 2100', () => {
  const dates = [2378496.5, 2442413.5, 2451545, 2464328.5, 2488069.5]; // 1800, 1975, 2000, 2035, 2100
  for (const m of MOON_CATALOG) {
    const { aKm, e, pole } = m.orbit;
    assert.ok(Math.abs(len(pole) - 1) < 1e-9, `${m.name}: its reference pole is a unit vector`);
    for (const jd of dates) {
      const p = orbitOffsetKm(m.orbit, jd);
      assert.ok(p.every(Number.isFinite), `${m.name} at JD ${jd}: ${p}`);
      const r = len(p);
      assert.ok(r >= aKm * (1 - e) * 0.999999 && r <= aKm * (1 + e) * 1.000001, `${m.name} at JD ${jd}: ${r} km out`);
    }
  }
});

test('major moons are within 2° of JPL Horizons from the Voyager years to now', () => {
  for (const id of ['europa', 'callisto', 'mimas', 'iapetus', 'miranda', 'oberon', 'phobos']) {
    for (const [jd, ...want] of HORIZONS[id]) {
      const off = angleDeg(orbitOffsetKm(byId(id).orbit, jd), want);
      assert.ok(off < 2, `${id} at JD ${jd}: ${off.toFixed(2)}° off`);
    }
  }
});

test('the fifteen new major moons are fitted within 2°, whichever shape they take', () => {
  for (const id of NEW_MAJOR) {
    const m = byId(id);
    assert.ok(['table', 'average'].includes(m.shapeFrom), `${id}: ${m.shapeFrom}`);
    assert.equal(typeof m.fitErrDeg, 'number', `${id} has positions to fit`);
    assert.ok(m.fitErrDeg <= 2, `${id}: ${m.fitErrDeg}° off`);
  }
});

test('a moon that keeps far from the table\'s shape in these years takes the average', () => {
  // JPL's table gives Halimede e 0.521, tilt 119.6°; with that shape its best fit
  // was 38.6° off (fetch of 3 December 2026). Over 1975–2035 it keeps nearer e 0.26.
  const halimede = byId('halimede');
  const tableShapeErrDeg = 38.564;
  assert.equal(halimede.shapeFrom, 'average');
  assert.equal(typeof halimede.fitErrDeg, 'number');
  assert.ok(Math.abs(halimede.orbit.e - 0.521) > 0.1, `e ${halimede.orbit.e}`);
  assert.ok(halimede.fitErrDeg < tableShapeErrDeg, `${halimede.fitErrDeg}° against ${tableShapeErrDeg}° with the table's shape`);
  assert.ok(halimede.placeKnown && halimede.fitErrDeg < 5, `${halimede.fitErrDeg}° off`);
  for (const [jd, ...want] of HORIZONS.halimede) {
    const off = angleDeg(orbitOffsetKm(halimede.orbit, jd), want);
    assert.ok(off < 5, `halimede at JD ${jd}: ${off.toFixed(2)}° off`);
  }
  // Seen from Pluto, Charon's pull on Pluto spoils the speeds and so the average: the table wins.
  for (const id of ['styx', 'nix', 'kerberos', 'hydra']) assert.equal(byId(id).shapeFrom, 'table', id);
  for (const m of MOON_CATALOG) assert.ok(['table', 'average'].includes(m.shapeFrom), `${m.name}: ${m.shapeFrom}`);
});

test('small moons that are pinned down are within 20°', () => {
  for (const id of ['himalia', 'phoebe', 'nereid', 'hydra', 'amalthea']) {
    assert.ok(byId(id).placeKnown, `${id} is pinned down`);
    for (const [jd, ...want] of HORIZONS[id]) {
      const off = angleDeg(orbitOffsetKm(byId(id).orbit, jd), want);
      assert.ok(off < 20, `${id} at JD ${jd}: ${off.toFixed(2)}° off`);
    }
  }
});

test('no moon is announced before it was discovered', () => {
  for (const { name, discovered: { year, announced } } of MOON_CATALOG) {
    if (announced != null) assert.ok(year != null && announced >= year, `${name}: discovered ${year}, announced ${announced}`);
  }
  // Both years from one source (Wikipedia, which dates the images): Epimetheus
  // was seen in 1966, Larissa on Voyager's images of 1981.
  assert.deepEqual([byId('epimetheus').discovered.year, byId('larissa').discovered.year], [1966, 1981]);
});

test('unnamed moons carry their designation', () => {
  const unnamed = MOON_CATALOG.filter((m) => /^S\/\d{4} [JSUN] \d+$/.test(m.name));
  assert.ok(unnamed.length > 200, `${unnamed.length} moons known by designation`);
  for (const m of unnamed) assert.match(m.id, /^s-\d{4}-[jsun]-\d+$/);
  assert.equal(byId('s-2019-s-41').name, 'S/2019 S 41');
});

// Names and discoverers are written into the page as markup (labels, list rows, cards).
test('no text in the catalogue holds a character that markup would read: < > & or "', () => {
  const texts = (value) => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(texts) : []);
  for (const m of MOON_CATALOG) {
    for (const text of texts(m)) assert.doesNotMatch(text, /[<>&"]/, `${m.id}: ${text}`);
  }
  assert.ok(texts(byId('s-2019-s-41')).includes('S/2019 S 41'));
  assert.ok(texts(byId('phobos')).includes('A. Hall')); // the discoverer, inside `discovered`
});
