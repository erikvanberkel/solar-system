// Physical facts, display settings and texture paths (relative to textures/)
// for every body. The planets' moons are counted from the moon catalogue. A
// moon's rotation is its orbit (they are tidally locked).
import { MOON_CATALOG } from './moonCatalog.js';
import { orbitPeriodDays } from '../astro/moonOrbits.js';

const tex = (lo, hi) => (hi ? { lo, hi } : { lo });
const moonCount = (planet) => MOON_CATALOG.filter((m) => m.planet === planet).length;

// A body with a `normal` map has its ground's measured slopes drawn (see
// scripts/fetch-relief-maps.mjs). The maps hold them RELIEF_MAP_STEEPER times
// steeper than they are, or most of the ground would be too gentle to store in
// eight bits; `relief` scales that, so the ground is drawn twice as steep as it
// is, enough for craters and mountains to show from as far as the app looks.
export const RELIEF_MAP_STEEPER = 4;
const RELIEF = 2 / RELIEF_MAP_STEEPER;

export const CATALOG_BY_ID = Object.fromEntries(MOON_CATALOG.map((m) => [m.id, m]));

// The Sun, the planets, Pluto and six moons, written out in full.
const WRITTEN_OUT = [
  {
    id: 'sun', name: 'Sun', type: 'G2V star', parent: null, hotkey: null, color: '#ffcc55',
    radiusKm: 695700, equatorialRadiusKm: 695700, polarRadiusKm: 695700, frameRadiusKm: 695700, frameFactor: 3.5,
    textures: { map: tex('2k/2k_sun.jpg', '8k/8k_sun.jpg') },
    atmosphere: null, rings: null,
    facts: { massEarths: 333000, gravity: 274, rotationHours: 609.12, orbitDays: 0, tiltDeg: 7.25, moons: 0, meanTempC: 5505 },
    description: 'A middle-aged yellow dwarf holding 99.86% of the solar system\'s mass. Its light takes about 8 minutes to reach Earth.',
  },
  {
    id: 'mercury', name: 'Mercury', type: 'Terrestrial planet', parent: 'sun', hotkey: '1', color: '#b1a8a0',
    radiusKm: 2439.7, equatorialRadiusKm: 2440.5, polarRadiusKm: 2438.3, frameRadiusKm: 2440.5, frameFactor: 3.5,
    textures: { map: tex('2k/2k_mercury.jpg', '8k/8k_mercury.jpg'), normal: tex('2k/2k_mercury_normal.jpg', '8k/4k_mercury_normal.jpg') },
    relief: RELIEF,
    atmosphere: null, rings: null,
    facts: { massEarths: 0.0553, gravity: 3.7, rotationHours: 1407.6, orbitDays: 87.969, tiltDeg: 0.034, moons: moonCount('mercury'), meanTempC: 167 },
    description: 'The smallest planet and the closest to the Sun, scarred by ancient impacts. Its days swing from 430 °C to −180 °C at night.',
  },
  {
    id: 'venus', name: 'Venus', type: 'Terrestrial planet', parent: 'sun', hotkey: '2', color: '#e8c98f',
    radiusKm: 6051.8, equatorialRadiusKm: 6051.8, polarRadiusKm: 6051.8, frameRadiusKm: 6051.8, frameFactor: 3.5,
    textures: { map: tex('2k/2k_venus_atmosphere.jpg', '8k/4k_venus_atmosphere.jpg') },
    atmosphere: { color: '#f5deb0', intensity: 1.1, thickness: 0.03 }, rings: null,
    facts: { massEarths: 0.815, gravity: 8.87, rotationHours: -5832.5, orbitDays: 224.701, tiltDeg: 177.4, moons: moonCount('venus'), meanTempC: 464 },
    description: 'Wrapped in thick sulphuric-acid clouds over a crushing CO₂ atmosphere, it is the hottest planet. It spins backwards, so slowly that its day is longer than its year.',
  },
  {
    id: 'earth', name: 'Earth', type: 'Terrestrial planet', parent: 'sun', hotkey: '3', color: '#5fa8ff',
    radiusKm: 6371.0, equatorialRadiusKm: 6378.1, polarRadiusKm: 6356.8, frameRadiusKm: 6378.1, frameFactor: 3.5,
    textures: {
      map: tex('2k/2k_earth_daymap.jpg', '8k/8k_earth_daymap.jpg'),
      night: tex('2k/2k_earth_nightmap.jpg', '8k/8k_earth_nightmap.jpg'),
      clouds: tex('2k/2k_earth_clouds.jpg', '8k/8k_earth_clouds.jpg'),
      normal: tex('2k/2k_earth_terrain_normal.jpg', '8k/8k_earth_terrain_normal.jpg'),
      specular: tex('2k/earth_specular_2048.jpg'),
    },
    // shadowLight: what still reaches the middle of its shadow, as a share of full
    // sunlight in red, green and blue. Earth's air bends red light into its shadow,
    // which is what colours the Moon in a total eclipse (far brighter here than in life).
    atmosphere: { color: '#5fa8ff', intensity: 1.2, thickness: 0.025, twilight: '#ff9a5c', shadowLight: [0.1, 0.024, 0.008] }, rings: null,
    facts: { massEarths: 1, gravity: 9.81, rotationHours: 23.9345, orbitDays: 365.256, tiltDeg: 23.44, moons: moonCount('earth'), meanTempC: 15 },
    description: 'The only known world with liquid surface oceans and life. The lit side you see matches the real time of day.',
  },
  {
    id: 'moon', name: 'Moon', type: 'Moon of Earth', parent: 'earth', hotkey: 'm', color: '#c8c8c8',
    radiusKm: 1737.4, equatorialRadiusKm: 1738.1, polarRadiusKm: 1736.0, frameRadiusKm: 1738.1, frameFactor: 3.5,
    textures: { map: { ...tex('2k/2k_moon.jpg', '8k/8k_moon_lroc.jpg'), ultra: '16k/16k_moon_lroc.jpg' }, normal: tex('2k/2k_moon_normal.jpg', '8k/4k_moon_normal.jpg') },
    relief: RELIEF,
    atmosphere: null, rings: null,
    facts: { massEarths: 0.0123, gravity: 1.62, rotationHours: 655.72, orbitDays: 27.322, tiltDeg: 6.68, moons: 0, meanTempC: -20 },
    description: 'Tidally locked, it always shows Earth the same face. Its phase here matches the real sky for the shown date.',
  },
  {
    id: 'mars', name: 'Mars', type: 'Terrestrial planet', parent: 'sun', hotkey: '4', color: '#d9734e',
    radiusKm: 3389.5, equatorialRadiusKm: 3396.2, polarRadiusKm: 3376.2, frameRadiusKm: 3396.2, frameFactor: 3.5,
    textures: { map: tex('2k/2k_mars.jpg', '8k/8k_mars.jpg'), normal: { ...tex('2k/2k_mars_normal.jpg', '8k/8k_mars_normal_mola.jpg'), medium: '8k/4k_mars_normal_mola.jpg' } },
    relief: RELIEF,
    atmosphere: { color: '#d98c5f', intensity: 0.5, thickness: 0.012 }, rings: null,
    facts: { massEarths: 0.107, gravity: 3.71, rotationHours: 24.6229, orbitDays: 686.98, tiltDeg: 25.19, moons: moonCount('mars'), meanTempC: -65 },
    description: 'A cold desert world coloured by iron oxide dust, home to Olympus Mons and the Valles Marineris canyon. Its day is just 40 minutes longer than Earth\'s.',
  },
  {
    id: 'jupiter', name: 'Jupiter', type: 'Gas giant', parent: 'sun', hotkey: '5', color: '#d8b48c',
    radiusKm: 69911, equatorialRadiusKm: 71492, polarRadiusKm: 66854, frameRadiusKm: 71492, frameFactor: 3.5,
    textures: { map: tex('2k/2k_jupiter.jpg', '8k/8k_jupiter.jpg') },
    atmosphere: { color: '#d8c7a8', intensity: 0.5, thickness: 0.012 }, rings: null,
    facts: { massEarths: 317.8, gravity: 24.79, rotationHours: 9.925, orbitDays: 4332.589, tiltDeg: 3.13, moons: moonCount('jupiter'), meanTempC: -110 },
    description: 'The largest planet, more than twice as massive as all the others combined. Its fast spin flattens it visibly and stretches its clouds into bands.',
  },
  {
    id: 'io', name: 'Io', type: 'Moon of Jupiter', parent: 'jupiter', hotkey: 'i', color: '#e9cf6a',
    // Pulled slightly out of round by Jupiter, like Enceladus by Saturn.
    radiusKm: 1821.6, equatorialRadiusKm: 1829.4, sideRadiusKm: 1819.4, polarRadiusKm: 1815.7, frameRadiusKm: 1829.4, frameFactor: 3.8,
    textures: { map: tex('2k/1k_io.jpg') },
    atmosphere: null, rings: null,
    // Half lit, so that plumes stand out against the sky round the edge.
    arrival: { fromSunDeg: 100, latitudeDeg: -8 },
    facts: { massEarths: 0.015, gravity: 1.8, rotationHours: 42.459, orbitDays: 1.769138, tiltDeg: 0, moons: 0, meanTempC: -143 },
    description: 'The most volcanic world known. Jupiter\u2019s tides knead its insides, driving hundreds of volcanoes whose plumes arch hundreds of kilometres high. Voyager 1 discovered them in March 1979.',
  },
  {
    id: 'saturn', name: 'Saturn', type: 'Gas giant', parent: 'sun', hotkey: '6', color: '#e6d29a',
    radiusKm: 58232, equatorialRadiusKm: 60268, polarRadiusKm: 54364, frameRadiusKm: 140220, frameFactor: 3.2,
    textures: { map: tex('2k/2k_saturn.jpg', '8k/8k_saturn.jpg') },
    atmosphere: { color: '#e8d8a8', intensity: 0.45, thickness: 0.012 },
    rings: { innerKm: 74500, outerKm: 140220, texture: tex('2k/2k_saturn_ring_alpha.png', '8k/8k_saturn_ring_alpha.png') },
    facts: { massEarths: 95.2, gravity: 10.44, rotationHours: 10.656, orbitDays: 10759.22, tiltDeg: 26.73, moons: moonCount('saturn'), meanTempC: -140 },
    description: 'Its rings span 280,000 km yet are mostly only tens of metres thick. It is the least dense planet, and the most flattened.',
  },
  {
    id: 'enceladus', name: 'Enceladus', type: 'Moon of Saturn', parent: 'saturn', hotkey: 'e', color: '#d6ecf5',
    // Slightly egg-shaped: longest toward Saturn, shortest from pole to pole.
    radiusKm: 252.1, equatorialRadiusKm: 256.6, sideRadiusKm: 251.4, polarRadiusKm: 248.3, frameRadiusKm: 256.6, frameFactor: 6,
    textures: { map: tex('2k/2k_enceladus.jpg', '8k/4k_enceladus.jpg') },
    atmosphere: null, rings: null,
    // Seen from over its night side, a little to the south, where the jets show best.
    arrival: { fromSunDeg: 125, latitudeDeg: -12 },
    facts: { massEarths: 0.0000181, gravity: 0.113, rotationHours: 32.885, orbitDays: 1.370218, tiltDeg: 0, moons: 0, meanTempC: -198 },
    description: 'A salt-water ocean lies under its bright icy crust. Four long cracks at the south pole, the “tiger stripes”, spray it into space as jets of vapour and ice that feed Saturn’s faint E ring.',
  },
  {
    id: 'titan', name: 'Titan', type: 'Moon of Saturn', parent: 'saturn', hotkey: 'n', color: '#e3aa5e',
    radiusKm: 2574.7, equatorialRadiusKm: 2574.7, polarRadiusKm: 2574.7, frameRadiusKm: 2574.7, frameFactor: 3.5,
    textures: { map: tex('2k/2k_titan.jpg') },
    atmosphere: { color: '#e6a860', intensity: 1.0, thickness: 0.15 }, rings: null,
    facts: { massEarths: 0.0225, gravity: 1.352, rotationHours: 382.69, orbitDays: 15.945, tiltDeg: 0.3, moons: 0, meanTempC: -179 },
    description: 'Saturn\'s largest moon, bigger than Mercury, and the only moon with a thick atmosphere: nitrogen, denser than Earth\'s, under an orange haze that hides the ground. Below it lie lakes and seas of liquid methane. The Huygens probe landed there in 2005.',
  },
  {
    id: 'uranus', name: 'Uranus', type: 'Ice giant', parent: 'sun', hotkey: '7', color: '#8fdbe6',
    radiusKm: 25362, equatorialRadiusKm: 25559, polarRadiusKm: 24973, frameRadiusKm: 25559, frameFactor: 3.5,
    textures: { map: tex('2k/2k_uranus.jpg') },
    atmosphere: { color: '#9fe3ee', intensity: 0.6, thickness: 0.02 }, rings: null,
    facts: { massEarths: 14.5, gravity: 8.87, rotationHours: -17.24, orbitDays: 30688.5, tiltDeg: 97.77, moons: moonCount('uranus'), meanTempC: -195 },
    description: 'Knocked onto its side long ago, it rolls around the Sun with each pole getting 42 years of daylight. Methane gives it its pale cyan colour.',
  },
  {
    id: 'neptune', name: 'Neptune', type: 'Ice giant', parent: 'sun', hotkey: '8', color: '#5b7cff',
    radiusKm: 24622, equatorialRadiusKm: 24764, polarRadiusKm: 24341, frameRadiusKm: 24764, frameFactor: 3.5,
    textures: { map: tex('2k/2k_neptune.jpg') },
    atmosphere: { color: '#5f86ff', intensity: 0.6, thickness: 0.02 }, rings: null,
    facts: { massEarths: 17.1, gravity: 11.15, rotationHours: 16.11, orbitDays: 60195, tiltDeg: 28.32, moons: moonCount('neptune'), meanTempC: -200 },
    description: 'The windiest planet, with gusts over 2,000 km/h. Sunlight there is 900 times dimmer than on Earth.',
  },
  {
    id: 'triton', name: 'Triton', type: 'Moon of Neptune', parent: 'neptune', hotkey: 'r', color: '#e3cfc4',
    radiusKm: 1353.4, equatorialRadiusKm: 1353.4, polarRadiusKm: 1353.4, frameRadiusKm: 1353.4, frameFactor: 2.7,
    textures: { map: tex('2k/2k_triton.jpg', '8k/8k_triton.jpg') },
    // A very thin nitrogen air with a faint haze.
    atmosphere: { color: '#a9bfe8', intensity: 0.22, thickness: 0.022 }, rings: null,
    // Looking down on the southern ice, between the two geysers.
    arrival: { over: { lat: -42, lonE: 17 } },
    facts: { massEarths: 0.00358, gravity: 0.78, rotationHours: -141.04, orbitDays: 5.876854, tiltDeg: 0, moons: 0, meanTempC: -235 },
    description: 'It circles Neptune backwards, probably a captured world from the outer solar system. In 1989 Voyager 2 saw dark geysers rise 8 km from its southern ice and trail away on the thin wind. Zoom in to see them.',
  },
  {
    id: 'pluto', name: 'Pluto', type: 'Dwarf planet', parent: 'sun', hotkey: '9', color: '#d8b48f',
    radiusKm: 1188.3, equatorialRadiusKm: 1188.3, polarRadiusKm: 1188.3, frameRadiusKm: 1188.3, frameFactor: 2.7,
    // New Horizons' map: the south was in its long winter night and never seen.
    textures: { map: tex('2k/2k_pluto.jpg', '8k/4k_pluto.jpg') },
    // A thin nitrogen air with layers of blue haze up to 200 km high.
    atmosphere: { color: '#8fb0f0', intensity: 0.3, thickness: 0.05 }, rings: null,
    // Looking down on the heart.
    arrival: { over: { lat: 25, lonE: 175 } },
    facts: { massEarths: 0.00218, gravity: 0.62, rotationHours: -153.29, orbitDays: 90560, tiltDeg: 122.53, moons: moonCount('pluto'), meanTempC: -229 },
    description: 'A world of ice beyond Neptune, called a planet from its discovery in 1930 until 2006. In 2015 New Horizons found a heart-shaped glacier of frozen nitrogen, mountains of water ice and blue haze in its thin air.',
  },
  {
    id: 'charon', name: 'Charon', type: 'Moon of Pluto', parent: 'pluto', hotkey: 'k', color: '#b9b3ab',
    radiusKm: 606, equatorialRadiusKm: 606, polarRadiusKm: 606, frameRadiusKm: 606, frameFactor: 2.7,
    textures: { map: tex('2k/2k_charon.jpg', '8k/4k_charon.jpg') },
    atmosphere: null, rings: null,
    facts: { massEarths: 0.000266, gravity: 0.288, rotationHours: -153.29, orbitDays: 6.387221, tiltDeg: 0, moons: 0, meanTempC: -220 },
    description: 'Half as wide as Pluto, so big that the two circle a point in the space between them, each keeping one face to the other. Its reddish north pole is stained by gas that escapes Pluto and freezes there in the long polar night.',
  },
];

// Fifteen more major moons: what the catalogue does not hold (see majorMoon).
// Mars's two are lumps, given as radii toward Mars, along the orbit and pole to pole.
const MORE_MOONS = {
  phobos: {
    color: '#ab9c8c', frameFactor: 4, radiiKm: [13.0, 11.4, 9.1], meanTempC: -40,
    description: 'The larger of Mars\'s two moons, a lump of dark rock 26 km long scarred by the 9 km crater Stickney. It circles only 6,000 km above the ground, three times a day, and is slowly spiralling inward.',
  },
  deimos: {
    color: '#c7b8a3', frameFactor: 4, radiiKm: [7.8, 6.0, 5.1], meanTempC: -40,
    description: 'The smaller and farther of Mars\'s moons, 16 km long, its craters softened under a thick blanket of dust. It takes 30 hours to go round Mars, so seen from the ground it drifts across the sky for more than two days before it sets.',
  },
  europa: {
    color: '#eee2c6', meanTempC: -160,
    description: 'An icy moon a little smaller than our Moon, its bright shell criss-crossed by long brown cracks. Beneath the ice lies a salt-water ocean that may hold twice as much water as all of Earth\'s seas.',
  },
  ganymede: {
    color: '#b8a891', meanTempC: -163,
    description: 'The largest moon in the solar system, wider than Mercury, and the only moon known to make its own magnetic field. Dark, ancient, cratered regions alternate across its ice with younger bright bands of grooves.',
  },
  callisto: {
    color: '#94877a', meanTempC: -139,
    description: 'The most heavily cratered world known, nearly as wide as Mercury, its dark surface little changed for four billion years. Its largest scar, the Valhalla basin, is a bright centre circled by rings of ridges 3,800 km across.',
  },
  mimas: {
    color: '#c6c3be', meanTempC: -209,
    description: 'Saturn\'s smallest round moon, 396 km across, with one giant crater, Herschel, a third as wide as the moon itself. The blow that made it nearly broke Mimas apart.',
  },
  tethys: {
    color: '#e9e5dc', meanTempC: -187,
    description: 'A moon made almost entirely of water ice, crossed by Ithaca Chasma, a canyon 2,000 km long. Its largest crater, Odysseus, is 450 km wide, two fifths of the moon\'s own width.',
  },
  dione: {
    color: '#c8d2da', meanTempC: -186,
    description: 'An icy moon whose trailing side is laced with bright wisps, which Cassini showed to be cliffs of ice hundreds of metres high. An ocean may lie about 100 km below its surface.',
  },
  rhea: {
    color: '#bbb3a8', meanTempC: -197,
    description: 'Saturn\'s second-largest moon, an old ball of ice and rock covered in craters. As on Dione, bright cliffs of ice streak its trailing side.',
  },
  iapetus: {
    color: '#ac9473', meanTempC: -163,
    description: 'Its leading half is as dark as coal and its trailing half as bright as snow. A ridge up to 20 km high runs along much of its equator, giving it the look of a walnut.',
  },
  // Voyager 2 passed in 1986, when the northern halves of Uranus's moons lay in darkness.
  miranda: {
    color: '#c4c4c4', meanTempC: -213,
    description: 'The smallest of Uranus\'s round moons, a patchwork of grooved regions and huge cliffs, among them Verona Rupes, perhaps the tallest in the solar system. Voyager 2 saw only its sunlit southern half in 1986; the north is shown in an even grey.',
  },
  ariel: {
    color: '#dadada', meanTempC: -213,
    description: 'The brightest of Uranus\'s large moons, its young surface cut by long canyons whose floors were later smoothed over by icy flows. Voyager 2 saw only its sunlit southern half in 1986; the north is shown in an even grey.',
  },
  umbriel: {
    color: '#8e8e8e', meanTempC: -198,
    description: 'The darkest of Uranus\'s large moons, old and heavily cratered, with a bright ring 130 km across, Wunda, near its equator. Voyager 2 saw only its sunlit southern half in 1986; the north is shown in an even grey.',
  },
  titania: {
    color: '#c9bdaf', meanTempC: -203,
    description: 'Uranus\'s largest moon, cut by canyons and faults up to 1,500 km long that probably opened as its interior froze and swelled. Voyager 2 saw only its sunlit southern half in 1986; the north is shown in an even grey.',
  },
  oberon: {
    color: '#a7988b', meanTempC: -198,
    description: 'The outermost of Uranus\'s large moons, an old icy world covered in craters, several of them with dark floors. Voyager 2 saw only its sunlit southern half in 1986; the north is shown in an even grey.',
  },
};

const GM_EARTH_KM3_S2 = 398600.4418;
const round3 = (x) => Math.round(x * 1000) / 1000;
const nameOf = (id) => WRITTEN_OUT.find((b) => b.id === id).name;

/** A major moon from its catalogue entry (JPL's size, mass and orbit) and its hand-written extras. */
function majorMoon(id, { color, frameFactor = 3.5, radiiKm, meanTempC, description }) {
  const { name, planet, radiusKm, gmKm3S2, orbit } = CATALOG_BY_ID[id];
  const [equatorialRadiusKm, sideRadiusKm, polarRadiusKm] = radiiKm ?? [radiusKm, radiusKm, radiusKm];
  const orbitDays = orbitPeriodDays(orbit);
  return {
    id, name, type: `Moon of ${nameOf(planet)}`, parent: planet, hotkey: null, color,
    radiusKm, equatorialRadiusKm, sideRadiusKm, polarRadiusKm, frameRadiusKm: equatorialRadiusKm, frameFactor,
    textures: { map: tex(`2k/1k_${id}.jpg`) },
    atmosphere: null, rings: null,
    facts: {
      massEarths: gmKm3S2 / GM_EARTH_KM3_S2, gravity: round3((1000 * gmKm3S2) / radiusKm ** 2),
      rotationHours: 24 * orbitDays, orbitDays, tiltDeg: 0, moons: 0, meanTempC,
    },
    description,
  };
}

/** The id of the planet a moon goes round; null for the Sun, a planet, or no body at all. */
export function planetOf(body) {
  return body?.parent && body.parent !== 'sun' ? body.parent : null;
}
const isMoon = (b) => planetOf(b) !== null;
const MAJOR_MOONS = [...WRITTEN_OUT.filter(isMoon), ...Object.entries(MORE_MOONS).map(([id, extras]) => majorMoon(id, extras))];
const fromPlanetKm = (moon) => CATALOG_BY_ID[moon.id].orbit.aKm;

/** In the list's order: the Sun, then each planet followed by its major moons, nearest first. */
export const BODIES = WRITTEN_OUT.filter((b) => !isMoon(b)).flatMap((b) => [
  b,
  ...MAJOR_MOONS.filter((m) => m.parent === b.id).sort((m, n) => fromPlanetKm(m) - fromPlanetKm(n)),
]);

export const BODY_BY_ID = Object.fromEntries(BODIES.map((b) => [b.id, b]));

/** The 21 major moons, in the list's order. */
export const MAJOR_MOON_IDS = BODIES.filter(isMoon).map((b) => b.id);

const SMALL_COLOR = '#9aa3ad';

/** Every other moon in the catalogue: a record each, with no textures, facts or hotkey. */
export const SMALL_MOONS = MOON_CATALOG.filter((m) => !MAJOR_MOON_IDS.includes(m.id)).map((entry) => {
  const radiusKm = entry.radiusKm ?? 1;
  return {
    id: entry.id, name: entry.name, type: `Moon of ${nameOf(entry.planet)}`, parent: entry.planet, small: true, color: SMALL_COLOR,
    radiusKm, equatorialRadiusKm: radiusKm, polarRadiusKm: radiusKm, frameRadiusKm: radiusKm, frameFactor: 4,
    catalog: entry,
  };
});

// Small moons can be looked up by id, but are not in BODIES (the list, the scene).
for (const m of SMALL_MOONS) BODY_BY_ID[m.id] = m;

/** A planet's moons, major and small, each nearest first. */
export function moonsOf(planetId) {
  return {
    major: BODIES.filter((b) => b.parent === planetId),
    small: SMALL_MOONS.filter((m) => m.parent === planetId).sort((a, b) => a.catalog.orbit.aKm - b.catalog.orbit.aKm),
  };
}
