# Realistic Solar System Simulation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A photo-real, browser-based 3D solar system (Sun, 8 planets, Moon) at real positions for the shown date, with smooth fly-to-body camera flights and an animated switch between a viewable scale and true scale.

**Architecture:** Vanilla ES modules served from a local static server; three.js 0.187.0 vendored and wired with an import map. Pure, unit-tested modules (time, ephemeris, rotation, scale mapping, flight math, formatting) compute everything in km with JS doubles; three.js modules turn that into a scene using a floating origin (focus point at scene origin), a logarithmic depth buffer, custom/extended shaders and bloom. An HTML overlay provides UI.

**Tech Stack:** JavaScript (ES2022 modules), three.js 0.187.0 (WebGLRenderer, OrbitControls, EffectComposer + UnrealBloomPass + OutputPass, CSS2DRenderer), GLSL, Node ≥ 18 built-in test runner (`node --test`), Python `http.server` / `npx serve` for local serving.

**Spec:** `docs/superpowers/specs/2026-11-26-solar-system-design.md`

## Global Constraints

- No build step, no bundler; runtime needs no npm. Import map: `"three": "./vendor/three/build/three.module.js"`, `"three/addons/": "./vendor/three/examples/jsm/"`.
- three.js pinned to **0.187.0**, vendored under `vendor/three/` (only needed files + LICENSE).
- Fully offline: no `http(s)://` URLs in runtime code or HTML (scripts/fetch-textures.mjs is a dev tool, not runtime).
- Latest desktop Chrome, Edge, Firefox with WebGL2. Target 60 fps at 1080p on a mid-range laptop; `renderer.setPixelRatio(Math.min(devicePixelRatio, 2))`.
- Visible credit line: "Textures: Solar System Scope (CC BY 4.0) · Earth normal/specular maps: three.js examples (NASA) · Orbits: JPL approximate planetary elements".
- Pure modules (`src/astro/*`, `src/scale.js`, `src/camera/flight.js`, `src/camera/input.js`, `src/scene/screen.js`, `src/ui/format.js`, `src/data/bodies.js`) must not import three.js or touch the DOM.
- Frames & units: astronomy modules return **ecliptic J2000** vectors in km as `[x, y, z]` (x → vernal equinox, z → ecliptic north). Scene frame = `[x, z, −y]` (Y up = ecliptic north). Render unit: `KM_PER_UNIT = 1000`. Every frame, scene positions = (mapped km − floating origin km) / 1000.
- Scale parameter `t ∈ [0,1]`: 0 = Viewable, 1 = True scale. Viewable constants: `sunRadiusKm = 25·RE`, `k = 52·RE`, `p = 0.6`, `moonDistanceKm = 5.5·RE` (RE = 6371 km); mapped heliocentric distance = `sunRadiusKm + k·(d/AU)^p`. Planet radii are true in both modes.
- Timing: scale switch 3 s eased; flights 2–4.5 s; real frame dt clamped to `MAX_FRAME_DT = 0.25` s everywhere (clock, flights, scale animator).
- Default clock: current date/time, speed 3600 sim-s per real s ("1 hour/s"). Initial view: focused on Earth.
- Custom `ShaderMaterial`s must include three's logdepthbuf chunks (`<common>`, `<logdepthbuf_pars_vertex>`, `<logdepthbuf_vertex>`, `<logdepthbuf_pars_fragment>`, `<logdepthbuf_fragment>`).
- Tests: `npm test` → `node --test test/`. Browser checks: serve with `python -m http.server 8000`, open `http://localhost:8000/` in Chrome, console must show no errors or 404s.
- Work on branch `feat/solar-system`; commit at the end of every task.

## Review Focus

1. **Opening `index.html` by double-click (file://)**: ES modules can't load, so instead of a black page, a plain message must say to run `start.cmd` (or `python -m http.server`) and open `http://localhost:8000`. Owned by Task 1 (inline classic script + browser check).
2. **Re-targeting mid-flight / toggling scale mid-flight**: the new flight starts exactly from the current camera state; no jump. Owned by Task 5 (`flight.test.js` continuity test) and Task 13 (browser check).
3. **Time far outside 1800–2050** (e.g. reversing at 1 year/s for minutes): positions stay finite, no NaN, orbits still drawn. Owned by Task 2 (`ephemeris.test.js` far-date test).
4. **Long frame gaps** (tab hidden, then shown): dt clamped, so no time leap, no skipped flight or scale animation. Owned by Task 2 (clock test), Task 4 (animator test), Task 5 (flight test).
5. **Window resize / high-DPI**: canvas, bloom composer and labels resize together without stretching. Owned by Task 1 (renderer `resize`) with a browser check in Task 12.

---

### Task 1: Scaffold, vendored three.js, textures, launcher, Milky Way background

**Files:**
- Create: `package.json`, `.gitignore`, `index.html`, `style.css`, `start.cmd`, `README.md` (stub), `scripts/fetch-textures.mjs`, `textures/CREDITS.md`, `textures/2k/*`, `textures/8k/*`, `vendor/three/**`, `src/scene/renderer.js`, `src/scene/starfield.js`, `src/main.js`

**Interfaces:**
- Produces: `createRenderer(container: HTMLElement) → { renderer: WebGLRenderer, composer: EffectComposer, bloomPass: UnrealBloomPass, renderPass: RenderPass, resize(): void, render(): void, setScene(scene, camera): void }`
- Produces: `createStarfield(scene: Scene, texture: Texture): void` and `setStarfieldTexture(scene: Scene, texture: Texture): void`

- [ ] **Step 1: Branch and commit the design docs**

```bash
git checkout -b feat/solar-system
git add docs && git commit -m "docs: solar system design and implementation plan"
```

- [ ] **Step 2: Vendor three.js 0.187.0**

`npm pack three@0.187.0` in the scratchpad, extract, copy into `vendor/three/`: `build/three.module.js`, `build/three.core.js`, `LICENSE`, and from `examples/jsm/`: `controls/OrbitControls.js`, `postprocessing/{EffectComposer,RenderPass,ShaderPass,MaskPass,Pass,UnrealBloomPass,OutputPass}.js`, `shaders/{CopyShader,LuminosityHighPassShader,OutputShader}.js`, `renderers/CSS2DRenderer.js`.

- [ ] **Step 3: Write `scripts/fetch-textures.mjs` and run it**

Node script (built-in `fetch`) that downloads into `textures/2k/` and `textures/8k/`, skipping files that already exist:
- From `https://www.solarsystemscope.com/textures/download/<file>` → `2k/`: `2k_sun.jpg 2k_mercury.jpg 2k_venus_atmosphere.jpg 2k_earth_daymap.jpg 2k_earth_nightmap.jpg 2k_earth_clouds.jpg 2k_moon.jpg 2k_mars.jpg 2k_jupiter.jpg 2k_saturn.jpg 2k_saturn_ring_alpha.png 2k_uranus.jpg 2k_neptune.jpg 2k_stars_milky_way.jpg`; → `8k/`: `8k_sun.jpg 8k_mercury.jpg 4k_venus_atmosphere.jpg 8k_earth_daymap.jpg 8k_earth_nightmap.jpg 8k_earth_clouds.jpg 8k_moon.jpg 8k_mars.jpg 8k_jupiter.jpg 8k_saturn.jpg 8k_saturn_ring_alpha.png 8k_stars_milky_way.jpg`
- From `https://raw.githubusercontent.com/mrdoob/three.js/r187/examples/textures/planets/<file>` → `2k/`: `earth_normal_2048.jpg earth_specular_2048.jpg`

Run: `node scripts/fetch-textures.mjs` → Expected: 28 files present, none 0 bytes (`ls -la textures/2k textures/8k`).
`textures/CREDITS.md`: sources, CC BY 4.0 attribution for Solar System Scope, three.js MIT/NASA for the two Earth maps.

- [ ] **Step 4: Write project files**

- `package.json`: `{"name":"solar-system","private":true,"type":"module","scripts":{"test":"node --test test/"}}`
- `.gitignore`: `node_modules/`, `.DS_Store`, `Thumbs.db`
- `start.cmd`: `cd /d "%~dp0"`; try `python`, then `py`, then `npx --yes serve -l 8000 .` (use `where` to detect); before starting the server, open `http://localhost:8000/` with `start ""`; if none found, print "Could not find Python or Node.js — install one, or serve this folder with any static web server." and `pause`.
- `index.html`: `<div id="app">` (canvas container), the import map, `<script type="module" src="src/main.js">`, and **before it** an inline classic `<script>` that, when `location.protocol === 'file:'`, shows `#file-warning` with: "This simulation must be opened through a local web server. Double-click **start.cmd** in this folder (or run `python -m http.server 8000` here), then open http://localhost:8000".
- `style.css`: full-viewport black body, `#app` fills the window, `#file-warning` centred card.

- [ ] **Step 5: Implement `createRenderer` and `createStarfield`; minimal `src/main.js`**

Renderer: `new WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true })`, `toneMapping = ACESFilmicToneMapping`, `outputColorSpace = SRGBColorSpace`, pixel ratio capped at 2. Composer: `RenderPass` → `UnrealBloomPass(size, strength 0.9, radius 0.5, threshold 1.0)` → `OutputPass`. `resize()` updates renderer, composer, bloom size and the camera aspect (it's wired to `window` resize). Starfield: `scene.background = texture` with `EquirectangularReflectionMapping`, `SRGBColorSpace`, `scene.backgroundIntensity = 0.35`. main.js: perspective camera (fov 45, near 1e-4, far 1e9), loads `textures/2k/2k_stars_milky_way.jpg`, OrbitControls, render loop.

- [ ] **Step 6: Browser check**

Run `python -m http.server 8000`, open `http://localhost:8000/` in Chrome. Expected: the Milky Way panorama is visible and you can drag to look around; the console is clean. Then open `index.html` via `file://`. Expected: the warning card shows.

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "feat: scaffold with vendored three.js, textures, launcher and starfield"
```

---

### Task 2: Time, frames and ephemeris

**Files:**
- Create: `src/astro/time.js`, `src/astro/frames.js`, `src/astro/ephemeris.js`, `test/helpers.js`, `test/time.test.js`, `test/ephemeris.test.js`

**Interfaces:**
- Produces (time.js): `J2000_JD = 2451545.0`, `MAX_FRAME_DT = 0.25`, `DEFAULT_SPEED = 3600`, `SPEED_LADDER: number[]`, `jdFromDate(date) → number`, `dateFromJd(jd) → Date`, `centuriesSinceJ2000(jd) → number`, `stepSpeed(speed, dir: 1|-1) → number`, `speedLabel(speed) → string`, `createClock({ jd, speed = DEFAULT_SPEED }) → { jd, speed, paused, tick(realDt) → jd, togglePause(), faster(), slower(), setNow(date = new Date()) }`
- Produces (frames.js): `OBLIQUITY_J2000_RAD`, `equToEcl(v) → v`, `eclToScene(v) → v`
- Produces (ephemeris.js): `AU_KM = 149597870.7`, `PLANET_IDS = ['mercury','venus','earth','mars','jupiter','saturn','uranus','neptune']`, `ELEMENTS`, `solveKepler(M, e) → E`, `orbitalElements(id, jd) → { aKm, e, i, node, argPeri, M }` (radians), `positionOnOrbit(el, E) → [x,y,z]`, `planetHeliocentric(id, jd) → [x,y,z]`, `moonGeocentric(jd) → [x,y,z]`, `heliocentricPositions(jd) → { sun, mercury, venus, earth, moon, mars, jupiter, saturn, uranus, neptune }` (all ecliptic J2000 km), `orbitAnomalies(E0, n) → Float64Array` (n+1 values; added in Task 12)

- [ ] **Step 1: Write failing tests**

`test/helpers.js`: `angleDeg(a, b)`, `len(v)`, `relErr(a, b)`.

`test/time.test.js`:
```js
test('jd round trip', () => {
  const d = new Date(Date.UTC(2000, 0, 1, 12));
  assert.equal(jdFromDate(d), 2451545.0);
  assert.equal(dateFromJd(2451545.0).getTime(), d.getTime());
});
test('speed ladder', () => {
  assert.deepEqual(SPEED_LADDER, [-31557600,-2629800,-604800,-86400,-21600,-3600,-60,-1,1,60,3600,21600,86400,604800,2629800,31557600]);
  assert.equal(stepSpeed(3600, 1), 21600);
  assert.equal(stepSpeed(1, -1), -1);
  assert.equal(stepSpeed(31557600, 1), 31557600);
  assert.equal(speedLabel(3600), '1 hour/s');
  assert.equal(speedLabel(1), 'Real time');
  assert.equal(speedLabel(-86400), '−1 day/s');
});
test('clock advances, pauses and clamps long frames', () => {
  const c = createClock({ jd: 2451545, speed: 86400 });
  c.tick(0.1); assert.ok(Math.abs(c.jd - 2451545.1) < 1e-9);
  c.tick(10);  assert.ok(Math.abs(c.jd - 2451545.35) < 1e-9);   // clamped to 0.25 s
  c.togglePause(); c.tick(0.1); assert.ok(Math.abs(c.jd - 2451545.35) < 1e-9);
  c.togglePause(); c.faster(); assert.equal(c.speed, 604800);
});
```
Labels: 1 'Real time', 60 '1 min/s', 3600 '1 hour/s', 21600 '6 hours/s', 86400 '1 day/s', 604800 '1 week/s', 2629800 '1 month/s', 31557600 '1 year/s'; negatives are prefixed with '−' (U+2212).

`test/ephemeris.test.js`, using JPL Horizons heliocentric ecliptic J2000 vectors (km) at JD 2461041.5 (2026-01-01 00:00 TDB):
```js
const REF = {
  mercury: [-3.219365690676167e7, -6.121658798298460e7, -2.049979952579837e6],
  venus:   [ 1.329584729627933e7, -1.079741155459946e8, -2.250558830319598e6],
  earth:   [-2.607213844816194e7,  1.447746738210197e8, -8.892861905746162e3],
  mars:    [ 5.094999446228143e7, -2.074925482420174e8, -5.597537454939082e6],
  jupiter: [-2.534193453689120e8,  7.373503057947004e8,  2.606925500009716e6],
  saturn:  [ 1.422278067199840e9,  3.855721158159366e7, -5.728636261760134e7],
  uranus:  [ 1.478073477048096e9,  2.513246041429985e9, -9.831518176030874e6],
  neptune: [ 4.468805898190670e9,  7.763207126367633e7, -1.045790075770329e8],
};
const MOON_GEO = [1.443257274919273e5, 3.293958308956202e5, 3.175297634320188e4];
test('planets within 0.2° and 0.5% of Horizons', ...)  // angleDeg < 0.2, relErr(len) < 0.005, for every PLANET_IDS entry of heliocentricPositions(2461041.5)
test('moon within 0.5° and 1% of Horizons', ...)       // on heliocentricPositions(jd).moon − .earth
test('kepler solver', ...)   // for e in [0, 0.2, 0.9], M in [-3, -1, 0, 0.5, 3]: |E − e·sin E − M| < 1e-10
test('far dates stay finite', ...)  // jd 2086308.5 (year 1000) and 3182030.5 (year 4000): every component Number.isFinite
```

- [ ] **Step 2: Run tests and confirm they fail**

Run: `npm test` → Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `time.js` and `frames.js`**

`jdFromDate = ms/86400000 + 2440587.5` (UTC treated as TT; the 69 s offset is ignored). `equToEcl([x,y,z]) = [x, y·cosε + z·sinε, −y·sinε + z·cosε]` with ε = 23.4392911°. `eclToScene([x,y,z]) = [x, z, −y]`. `stepSpeed` snaps to the nearest ladder entry, then moves one step and clamps.

- [ ] **Step 4: Implement `ephemeris.js`**

`ELEMENTS` = JPL "Approximate Positions of the Planets" Table 1 (J2000 value, then rate per Julian century):

| id | a (AU) | e | I (°) | L (°) | ϖ (°) | Ω (°) |
|---|---|---|---|---|---|---|
| mercury | 0.38709927, 0.00000037 | 0.20563593, 0.00001906 | 7.00497902, −0.00594749 | 252.25032350, 149472.67411175 | 77.45779628, 0.16047689 | 48.33076593, −0.12534081 |
| venus | 0.72333566, 0.00000390 | 0.00677672, −0.00004107 | 3.39467605, −0.00078890 | 181.97909950, 58517.81538729 | 131.60246718, 0.00268329 | 76.67984255, −0.27769418 |
| earth (EM bary) | 1.00000261, 0.00000562 | 0.01671123, −0.00004392 | −0.00001531, −0.01294668 | 100.46457166, 35999.37244981 | 102.93768193, 0.32327364 | 0, 0 |
| mars | 1.52371034, 0.00001847 | 0.09339410, 0.00007882 | 1.84969142, −0.00813131 | −4.55343205, 19140.30268499 | −23.94362959, 0.44441088 | 49.55953891, −0.29257343 |
| jupiter | 5.20288700, −0.00011607 | 0.04838624, −0.00013253 | 1.30439695, −0.00183714 | 34.39644051, 3034.74612775 | 14.72847983, 0.21252668 | 100.47390909, 0.20469106 |
| saturn | 9.53667594, −0.00125060 | 0.05386179, −0.00050991 | 2.48599187, 0.00193609 | 49.95424423, 1222.49362201 | 92.59887831, −0.41897216 | 113.66242448, −0.28867794 |
| uranus | 19.18916464, −0.00196176 | 0.04725744, −0.00004397 | 0.77263783, −0.00242939 | 313.23810451, 428.48202785 | 170.95427630, 0.40805281 | 74.01692503, 0.04240589 |
| neptune | 30.06992276, 0.00026291 | 0.00859048, 0.00005105 | 1.77004347, 0.00035372 | −55.12002969, 218.45945325 | 44.96476227, −0.32241464 | 131.78422574, −0.00508664 |

ω = ϖ − Ω, M = L − ϖ, normalized to [−π, π]. Clamp e to [0, 0.99] so far dates stay finite. `solveKepler`: Newton's method from E = M (E = π if e > 0.8), at most 50 iterations, stopping when |ΔE| < 1e-12. `positionOnOrbit`: the standard perifocal-to-ecliptic rotation by (ω, i, Ω).

`moonGeocentric(jd)`: low-precision lunar formula (Astronomical Almanac), T in Julian centuries, angles in degrees:
```
λ = 218.32 + 481267.881T + 6.29 sin(135.0+477198.87T) − 1.27 sin(259.3−413335.36T) + 0.66 sin(235.7+890534.22T)
    + 0.21 sin(269.9+954397.74T) − 0.19 sin(357.5+35999.05T) − 0.11 sin(186.5+966404.03T)
β = 5.13 sin(93.3+483202.02T) + 0.28 sin(228.2+960400.89T) − 0.28 sin(318.3+6003.15T) − 0.17 sin(217.6−407332.21T)
π = 0.9508 + 0.0518 cos(135.0+477198.87T) + 0.0095 cos(259.3−413335.36T) + 0.0078 cos(235.7+890534.22T) + 0.0028 cos(269.9+954397.74T)
r = 6378.14 / sin(π);   λ_J2000 = λ − 1.3969713·T   (precession of date → J2000)
```
`heliocentricPositions`: earth = EMB − moonGeo / (1 + 81.30056); moon = earth + moonGeo; sun = [0,0,0].

- [ ] **Step 5: Run tests and confirm they pass**

Run: `npm test` → Expected: all PASS. If the Moon is off by more than 0.5°, recheck the formula's signs before loosening the tolerance.

- [ ] **Step 6: Commit** — `git commit -m "feat: time, frames and planetary/lunar ephemeris"`

---

### Task 3: Body orientation (IAU rotation)

**Files:**
- Create: `src/astro/rotation.js`, `test/rotation.test.js`

**Interfaces:**
- Consumes: `equToEcl`, `J2000_JD`, `heliocentricPositions`
- Produces: `IAU` table; `bodyOrientation(id, jd) → { pole, meridian }` (ecliptic unit vectors; for `sun` and every planet); `moonOrientation(moonGeoEcl) → { pole, meridian }`; `sceneBasis({ pole, meridian }) → { x, y, z }` (scene-frame unit vectors: local +Y = pole, +X = prime meridian, Z = X × Y; three.js consumes it with `Matrix4.makeBasis`). Local +X matches texture u = 0.5 (longitude 0) of three's `SphereGeometry`.

- [ ] **Step 1: Write failing tests** (`test/rotation.test.js`)

```js
test('earth pole at J2000 is the celestial pole', () => {
  const { pole } = bodyOrientation('earth', 2451545.0);
  assertClose(pole, equToEcl([0, 0, 1]), 1e-6);
});
test('Greenwich faces the Sun at J2000 noon', () => {
  // project Earth→Sun onto Earth's equatorial plane; angle to meridian < 3°
});
test('northern summer at June solstice 2026', () => {
  const jd = jdFromDate(new Date(Date.UTC(2026, 5, 21, 8, 24)));
  // dot(pole, unit(sun − earth)) ≈ sin(23.44°) ± 0.01
});
test('uranus and venus poles', () => {
  // bodyOrientation('uranus', J2000).pole[2] ≈ 0.134 ± 0.01; venus pole[2] > 0.99
});
test('bases are orthonormal and right-handed', () => {
  // for every id: |dot(pole, meridian)| < 1e-9; sceneBasis det = +1 ± 1e-9
});
test('moon meridian faces Earth', () => {
  // moonOrientation([1e5, 3e5, 2e4]).meridian ≈ unit(−x, −y, 0)
});
```

- [ ] **Step 2: Run** `npm test` → Expected: FAIL.

- [ ] **Step 3: Implement**

d = jd − J2000_JD, T = d/36525. Pole in ICRF: P = (cosδ cosα, cosδ sinα, sinδ). Node Q = (−sinα, cosα, 0). Meridian M = Q·cosW + (P × Q)·sinW. Convert P and M to ecliptic with `equToEcl`. `IAU` (α0, α̇ per century, δ0, δ̇ per century, W0, Ẇ per day):

| id | α0, α̇ | δ0, δ̇ | W0, Ẇ |
|---|---|---|---|
| sun | 286.13, 0 | 63.87, 0 | 84.176, 14.1844000 |
| mercury | 281.0103, −0.0328 | 61.4155, −0.0049 | 329.5988, 6.1385108 |
| venus | 272.76, 0 | 67.16, 0 | 160.20, −1.4813688 |
| earth | 0.00, −0.641 | 90.00, −0.557 | 190.147, 360.9856235 |
| mars | 317.68143, −0.1061 | 52.88650, −0.0609 | 176.630, 350.89198226 |
| jupiter | 268.056595, −0.006499 | 64.495303, 0.002413 | 284.95, 870.5360000 |
| saturn | 40.589, −0.036 | 83.537, −0.004 | 38.90, 810.7939024 |
| uranus | 257.311, 0 | −15.175, 0 | 203.81, −501.1600928 |
| neptune | 299.36 + 0.70 sinN, 0 | 43.46 − 0.51 cosN, 0 | 249.978 − 0.48 sinN, 541.1397757 (N = 357.85 + 52.316T) |

Moon: pole = [0,0,1], meridian = the unit vector of the negated geocentric position projected onto the ecliptic (it's tidally locked).

- [ ] **Step 4: Run** `npm test` → Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: IAU body orientation"`

---

### Task 4: Scale mapping and scale animator

**Files:**
- Create: `src/scale.js`, `test/scale.test.js`

**Interfaces:**
- Consumes: `AU_KM`, `ELEMENTS` (tests), `MAX_FRAME_DT`
- Produces: `RE_KM = 6371`, `SUN_RADIUS_KM = 695700`, `MOON_MEAN_DISTANCE_KM = 384400`, `VIEWABLE = { sunRadiusKm, k, p, moonDistanceKm }` (values in Global Constraints), `lerpLog(a, b, t)`, `smoothstep(e0, e1, x)`, `mapHeliocentricDistance(dKm, t) → km`, `mapHeliocentric(v, t) → v` (same direction; zero stays zero), `sunRadiusKm(t)`, `moonOffsetFactor(t)` (scales the geocentric Moon vector), `systemExtentKm(t)` (mapped 30.33 AU), `cameraDistanceAfterScaleStep({ distanceKm, focusRadiusBefore, focusRadiusAfter, extentBefore, extentAfter }) → km`, `createScaleAnimator({ duration = 3 }) → { t, target, animating, toggle(), set(target), tick(dt) → t }`

- [ ] **Step 1: Write failing tests** (`test/scale.test.js`)

```js
test('true scale is identity', () => { /* mapHeliocentricDistance(AU_KM, 1) ≈ AU_KM; sunRadiusKm(1) ≈ 695700; moonOffsetFactor(1) ≈ 1 */ });
test('viewable values', () => { /* mapHeliocentricDistance(AU_KM, 0) ≈ 77·RE (rel 1e-9); sunRadiusKm(0) = 25·RE */ });
test('mapping is monotonic for t in {0, 0.5, 1}', ...);
test('no orbit overlaps at t=0', () => {
  // frame radii km: mercury 2439.7, venus 6051.8, earth 5.5·RE·(405500/384400)+1737.4, mars 3389.5,
  // jupiter 71492, saturn 140220, uranus 25559, neptune 24764
  // for consecutive planets: map(a(1+e)) + frame_inner < map(a(1−e)) − frame_outer
});
test('mercury clear of the sun', () => { /* map(a(1−e)) − 2439.7 > 1.5 · sunRadiusKm(0) */ });
test('moon orbit outside earth framing', () => { /* VIEWABLE.moonDistanceKm · 363300/384400 > 4 · RE_KM */ });
test('lerpLog', () => { /* (1,100,0.5) → 10; endpoints exact */ });
test('camera keeps close-up size and overview framing', () => {
  // close: distance 3.5R, radii equal, extent ×1600 → unchanged within 1%
  // overview: distance 2.2·extentBefore → scales by extentAfter/extentBefore within 1%
  // sun close-up: distance 3·Rb, Ra = 4.36·Rb → scales by 4.36 within 1%
});
test('animator eases, toggles and clamps dt', () => {
  // toggle(); tick(1.5) → t ≈ 0.5 (±0.01); tick(10) advances progress by only 0.25/3; reaches exactly 1 and animating = false
});
```

- [ ] **Step 2: Run** `npm test` → Expected: FAIL.
- [ ] **Step 3: Implement**

Interpolate every mapped quantity with `lerpLog(viewable, true, t)`. Camera blend: x = clamp(ln(d/Rb)/ln(Eb/Rb), 0, 1), w = smoothstep(0.35, 0.75, x), ln d′ = ln d + (1−w)·ln(Ra/Rb) + w·ln(Ea/Eb). Animator: progress p moves toward target by min(dt, MAX_FRAME_DT)/duration, and t = smoothstep(0, 1, p).

- [ ] **Step 4: Run** `npm test` → Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: viewable/true scale mapping and animator"`

---

### Task 5: Flight math and click detection

**Files:**
- Create: `src/camera/flight.js`, `src/camera/input.js`, `test/flight.test.js`

**Interfaces:**
- Consumes: `MAX_FRAME_DT`
- Produces (flight.js): `easeInOutCubic(u)`, `flightDuration(separationKm, d0Km, d1Km) → s`, `flightDistance(s, d0, d1, separation) → km`, `slerpDir(a, b, s) → unit`, `arrivalDirection(towardSunUnit) → unit`, `createFlight({ from: { originKm, distanceKm, dir }, toDistanceKm, toDir, separationKm }) → flight` (with `duration`, `elapsed`), `advanceFlight(flight, dt)`, `sampleFlight(flight, targetPosKm) → { originKm, distanceKm, dir, done }`
- Produces (input.js): `isClick(down: {x,y}, up: {x,y}, thresholdPx = 5) → boolean`

- [ ] **Step 1: Write failing tests** (`test/flight.test.js`)

```js
const from = { originKm: [0,0,0], distanceKm: 20000, dir: [1,0,0] };
test('starts exactly at the start state', () => { /* sample at elapsed 0 equals from; done false */ });
test('ends exactly at the target', () => { /* advance by duration in 0.1 s steps → origin = target, distance = 10000, dir = [0,0,1], done */ });
test('rises to see both bodies on long hops', () => { /* sep 1e8: mid distance > 2e6 */ });
test('no rise on short hops', () => { /* sep 5000: mid distance between 10000 and 20000 */ });
test('re-targeting mid-flight is continuous', () => {
  // flight A to [1e8,0,0], advance half, sample s; flight B from s → sample at 0 deep-equals s (1e-9)
});
test('dt is clamped', () => { /* advanceFlight(f, 10) → elapsed = 0.25 */ });
test('duration clamps', () => { /* flightDuration(1e3,1e4,1e4) = 2; flightDuration(4.3e9,1e5,8.7e4) = 4.5 */ });
test('arrival direction is 35° off the Sun line, 15° up', () => { /* angle to sun ∈ [35°,40°]; asin(dir.y) ≈ 15° for a sun dir in the ecliptic */ });
test('isClick threshold', () => { /* (0,0)->(2,2) true; (0,0)->(3,4) false */ });
```

- [ ] **Step 2: Run** `npm test` → Expected: FAIL.
- [ ] **Step 3: Implement**

s = easeInOutCubic(elapsed/duration). Origin = lerp(from.originKm, targetPosKm, s), with the target read live every frame. Distance: ln d = lerp(ln d0, ln d1, s) + h·sin(πs), where h = max(0, ln(0.9·sep) − (ln d0 + ln d1)/2). Duration = clamp(2 + 0.6·log10(max(1, sep / max(d0, d1))), 2, 4.5). When `slerpDir`'s inputs are opposite, it rotates about +Y. `arrivalDirection`: rotate the Sun direction 35° about +Y, then tilt it 15° toward +Y.

- [ ] **Step 4: Run** `npm test` → Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: camera flight math and click detection"`

---

### Task 6: Body data and formatting

**Files:**
- Create: `src/data/bodies.js`, `src/ui/format.js`, `test/bodies.test.js`, `test/format.test.js`

**Interfaces:**
- Produces: `BODIES: Body[]` (UI order: sun, mercury, venus, earth, moon, mars, jupiter, saturn, uranus, neptune) and `BODY_BY_ID`. Body = `{ id, name, type, parent, hotkey, color, radiusKm, equatorialRadiusKm, polarRadiusKm, frameRadiusKm, frameFactor, textures: { map: {lo, hi?}, night?, clouds?, normal?, specular? }, atmosphere: { color, intensity, thickness } | null, rings: { innerKm, outerKm, texture: {lo, hi} } | null, facts: { massEarths, gravity, rotationHours, orbitDays, tiltDeg, moons, meanTempC }, description }`. Texture paths are relative to `textures/`.
- Produces (format.js): `formatKm`, `formatAu`, `formatLightTime`, `formatHours`, `formatDays`, `formatDateTimeUTC`

- [ ] **Step 1: Write failing tests**

`test/format.test.js`:
```js
assert.equal(formatKm(384400), '384,400 km');
assert.equal(formatKm(149597870.7), '149.6 million km');
assert.equal(formatKm(4.5e9), '4.50 billion km');
assert.equal(formatAu(149597870.7), '1.00 AU');
assert.equal(formatAu(384400), '0.0026 AU');
assert.equal(formatLightTime(149597870.7), '8 min 19 s');
assert.equal(formatLightTime(384400), '1.3 s');
assert.equal(formatLightTime(4.5e9), '4 h 10 min');
assert.equal(formatHours(23.9345), '23 h 56 min');
assert.equal(formatHours(-5832.5), '243.0 days (retrograde)');
assert.equal(formatDays(365.256), '365.26 days');
assert.equal(formatDays(4332.589), '11.86 years');
assert.equal(formatDateTimeUTC(new Date(Date.UTC(2026, 10, 26, 18, 40))), '26 Nov 2026 18:40 UTC');
```
`test/bodies.test.js`: ids = sun + PLANET_IDS + moon; every texture path exists on disk (`fs.existsSync('textures/' + p)`); hotkeys unique; every body has all facts fields as numbers; colors are `#rrggbb`.

- [ ] **Step 2: Run** `npm test` → Expected: FAIL.
- [ ] **Step 3: Implement**

Use this data. The builder writes each two-sentence description and confirms moon counts with a quick web check, keeping the "(2025)" figures below if no newer IAU-recognised count is found. The hotkeys are 1–8 for the planets and `m` for the Moon; the Sun has no hotkey.

| id | type | radius / eq / polar km | mass ⊕ | g m/s² | rotation h | orbit d | tilt ° | moons | °C | color | frame |
|---|---|---|---|---|---|---|---|---|---|---|---|
| sun | G2V star | 695700 / 695700 / 695700 | 333000 | 274 | 609.12 | — (0) | 7.25 | 0 | 5505 | #ffcc55 | R, 3.5 |
| mercury | Terrestrial planet | 2439.7 / 2440.5 / 2438.3 | 0.0553 | 3.7 | 1407.6 | 87.969 | 0.034 | 0 | 167 | #b1a8a0 | R, 3.5 |
| venus | Terrestrial planet | 6051.8 / 6051.8 / 6051.8 | 0.815 | 8.87 | −5832.5 | 224.701 | 177.4 | 0 | 464 | #e8c98f | R, 3.5 |
| earth | Terrestrial planet | 6371.0 / 6378.1 / 6356.8 | 1 | 9.81 | 23.9345 | 365.256 | 23.44 | 1 | 15 | #5fa8ff | R, 3.5 |
| moon | Moon of Earth | 1737.4 / 1738.1 / 1736.0 | 0.0123 | 1.62 | 655.72 | 27.322 | 6.68 | 0 | −20 | #c8c8c8 | R, 3.5 |
| mars | Terrestrial planet | 3389.5 / 3396.2 / 3376.2 | 0.107 | 3.71 | 24.6229 | 686.980 | 25.19 | 2 | −65 | #d9734e | R, 3.5 |
| jupiter | Gas giant | 69911 / 71492 / 66854 | 317.8 | 24.79 | 9.925 | 4332.589 | 3.13 | 95 | −110 | #d8b48c | R, 3.5 |
| saturn | Gas giant | 58232 / 60268 / 54364 | 95.2 | 10.44 | 10.656 | 10759.22 | 26.73 | 274 | −140 | #e6d29a | 140220, 2.6 |
| uranus | Ice giant | 25362 / 25559 / 24973 | 14.5 | 8.87 | −17.24 | 30688.5 | 97.77 | 28 | −195 | #8fdbe6 | R, 3.5 |
| neptune | Ice giant | 24622 / 24764 / 24341 | 17.1 | 11.15 | 16.11 | 60195 | 28.32 | 16 | −200 | #5b7cff | R, 3.5 |

The last column gives frameRadiusKm and frameFactor; "R" means equatorialRadiusKm.

Saturn rings: innerKm 74500 and outerKm 140220, using `2k/2k_saturn_ring_alpha.png` and `8k/8k_saturn_ring_alpha.png`. Atmospheres (color, intensity, thickness as a fraction of the radius):
- earth: #5fa8ff, 1.2, 0.025
- venus: #f5deb0, 1.1, 0.03
- mars: #d98c5f, 0.5, 0.012
- jupiter: #d8c7a8, 0.5, 0.012
- saturn: #e8d8a8, 0.45, 0.012
- uranus: #9fe3ee, 0.6, 0.02
- neptune: #5f86ff, 0.6, 0.02
- The others: null.

The texture lo/hi paths come from the file lists in Task 1, Step 3. Uranus and Neptune have no hi texture.

- [ ] **Step 4: Run** `npm test` → Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: body data and display formatting"`

---

### Task 7: World — textures, planets, Moon, lighting, floating origin, loading screen

**Files:**
- Create: `src/scene/textures.js`, `src/scene/planet.js`, `src/scene/world.js`
- Modify: `src/main.js`, `index.html` (add `#loading` with a progress bar), `style.css`

**Interfaces:**
- Consumes: `heliocentricPositions`, `bodyOrientation`, `moonOrientation`, `sceneBasis`, `eclToScene`, `mapHeliocentric`, `moonOffsetFactor`, `sunRadiusKm`, `systemExtentKm`, `BODIES`
- Produces (textures.js): `createTextureStore(renderer) → { loadAll(paths, onProgress(done, total)) → Promise, get(path) → Texture, loadOne(path) → Promise<Texture>, release(path), maxSize }`. Paths containing `normal` or `specular` are linear (`NoColorSpace`); all others are `SRGBColorSpace`. Anisotropy is set to the maximum.
- Produces (planet.js): `createPlanetView(body, store) → BodyView`, where BodyView = `{ id, body, group: Group, spin: Group, mesh: Mesh, pickables: Object3D[], setTextureSet(set: 'lo'|'hi') → Promise, update(frame) }` and frame = `{ jd, timeS, sunPosUnits: Vector3, camera }`. The mesh is a `SphereGeometry(eqRadius/1000, 128, 64)` with `mesh.scale.y = polar/eq`, using `MeshStandardMaterial({ map, roughness: 1, metalness: 0 })`.
- Produces (world.js): `KM_PER_UNIT = 1000`; `createWorld(scene, store, { makeView } = {}) → { views: Map<id, BodyView>, compute(jd, t), positionKm(id) → [x,y,z]` (mapped, scene frame)`, trueHeliocentricKm(id) → [x,y,z]` (unmapped, ecliptic)`, radiusKm(id), frameDistanceKm(id), extentKm(), place(originKm, camera, timeS), t }`. `makeView(body, store)` lets later tasks plug in specialised views; the default is `createPlanetView`.

- [ ] **Step 1: Implement the texture store and planet view** as specified in Interfaces.
- [ ] **Step 2: Implement the world**

`compute`:
1. Run `heliocentricPositions(jd)`.
2. Planets get `mapHeliocentric(helio[id], t)`. The Moon gets `mapped(earth) + (helio.moon − helio.earth)·moonOffsetFactor(t)`.
3. Convert everything with `eclToScene`.
4. Set orientation bases through `sceneBasis`.

`place`:
- Set `group.position = (posKm − originKm)/KM_PER_UNIT`.
- Set the spin quaternion from `Matrix4.makeBasis`.
- Scale the Sun group by `sunRadiusKm(t)/SUN_RADIUS_KM`.
- Call `view.update(frame)`.

Lighting: `PointLight(0xffffff, 3, 0, 0)` (no decay) at the Sun, and `AmbientLight(0xffffff, 0.02)`. The Sun is temporarily a `MeshBasicMaterial` sphere until Task 8.

- [ ] **Step 3: Wire up `main.js`**

- Show `#loading` with progress while `loadAll` loads every lo path.
- Create the clock (`createClock({ jd: jdFromDate(new Date()) })`).
- Temporary focus on Earth: the origin is Earth's position, and OrbitControls targets (0,0,0) starting at a distance of 3.5 R.
- Loop order: `clock.tick(dt)` → `world.compute(jd, 0)` → `world.place(origin, camera, timeS)` → `render()`.
- Expose `window.sim = { world, clock, store }` for debugging.

- [ ] **Step 4: Browser check**

Open `http://localhost:8000/`. Expected: a progress bar, then Earth with its day side facing the Sun. The lit hemisphere matches the real time of day: at 18:40 UTC in November, the Americas are lit and Europe is at dusk.

In the console, `sim.world.positionKm('jupiter')` is finite. Temporarily moving the origin to Saturn shows a visibly flattened planet. There are no console errors.

- [ ] **Step 5: Commit** — `git commit -m "feat: world with textured planets, moon, lighting and floating origin"`

---

### Task 8: The Sun — animated surface, corona glow, bloom

**Files:**
- Create: `src/scene/sun.js`, `src/scene/shaders/noise.glsl.js` (exports `NOISE_GLSL`: 3D simplex noise + `fbm(vec3, int octaves)`)
- Modify: `src/scene/world.js` (use `createSunView` for `sun`, and move the PointLight into it)

**Interfaces:**
- Produces: `createSunView(body, store) → BodyView & { light: PointLight, corona: Mesh }`

- [ ] **Step 1: Implement the Sun surface**

It's a `ShaderMaterial` with logdepth chunks and uniforms `{ map, timeS }`:
- The texture colour is modulated by animated fBm granulation (±15% brightness, a slow drift of about 1 cycle per 60 real seconds).
- Limb darkening: `I = 1 − 0.6·(1 − μ)` with μ = dot(N, V), shifting towards orange-red at the limb.
- Output is multiplied by about 2.5, so the HDR result blooms.
- Animation uses real seconds, not sim time, so the surface keeps moving while paused.

- [ ] **Step 2: Implement the corona**

- A camera-facing quad (copy the camera quaternion each frame) with an additive, `depthWrite: false` `ShaderMaterial` using logdepth chunks.
- Radial falloff from 1 R to about 6 R, plus faint animated noise streamers.
- Quad size is `max(6·R, 0.04·distanceToCamera)`, so it never shrinks below a visible star.

- [ ] **Step 3: Browser check**

- Close up (camera at about 1.5 R from the Sun): the granulation moves, and the limb is darker and redder.
- From Earth (about 77 RE from the Sun in viewable mode): the Sun is a blooming bright disc, and planets and night lights don't bloom.
- Move the origin far out (the overview distance from Task 11's formula, `2.2·extentKm`): the Sun still reads as a bright star.

- [ ] **Step 4: Commit** — `git commit -m "feat: animated sun with corona and bloom"`

---

### Task 9: Earth details and atmospheres

**Files:**
- Create: `src/scene/earth.js`, `src/scene/atmosphere.js`
- Modify: `src/scene/planet.js` (add an atmosphere shell + rim haze when `body.atmosphere`), `src/scene/world.js` (`earth` → `createEarthView`)

**Interfaces:**
- Produces (atmosphere.js): `createAtmosphere({ radiusUnits, color, intensity, thickness }) → { mesh, setSunDirection(dirWorld: Vector3) }`, plus `addRimHaze(material: MeshStandardMaterial, { color, strength }) → { uniforms }` (an `onBeforeCompile` fresnel tint on the lit side, with uniform `sunDirView`)
- Produces (earth.js): `createEarthView(body, store) → BodyView` (adds `clouds: Mesh`)

- [ ] **Step 1: Implement the atmosphere shell**

- A `BackSide` additive `ShaderMaterial` (logdepth chunks, `depthWrite: false`) on a sphere of radius `R·(1 + thickness)`.
- Glow = fresnel rim × smoothstep(−0.25, 0.4, dot(N_world, sunDir)), so the night limb fades out.
- `planet.js` adds the shell and rim haze for every body with an atmosphere, and updates the Sun direction each frame.

- [ ] **Step 2: Implement the Earth view**

A `MeshStandardMaterial` with `map` = day, `normalMap` (normalScale 0.8) and `metalness` 0, plus an `onBeforeCompile` that:
- (a) Reads the specular map and sets `roughnessFactor = mix(0.95, 0.35, spec)` so oceans glint.
- (b) Adds emissive night lights `nightMap · 1.6 · smoothstep(0.05, −0.15, dot(geomNormalView, sunDirView))` in a warm tint.

Clouds:
- A sphere at `R·1.006` with a white `MeshStandardMaterial({ alphaMap: clouds, transparent: true, depthWrite: false })`.
- It drifts 360° per 40 sim days relative to the ground.

- [ ] **Step 3: Browser check**

- Earth from the sunlit side: ocean glint, clouds and a blue limb glow.
- From the night side: city lights only past the terminator, with a smooth transition.
- Venus shows a pale haze, Mars a thin rim, and the gas giants subtle rims.
- No z-fighting between clouds and ground at a distance of 1.05 R.

- [ ] **Step 4: Commit** — `git commit -m "feat: earth night lights, oceans, clouds and atmospheres"`

---

### Task 10: Saturn's rings and mutual shadows

**Files:**
- Create: `src/scene/rings.js`
- Modify: `src/scene/planet.js` (when `body.rings`: add the rings to `spin` and apply the ring shadow to the planet material)

**Interfaces:**
- Produces: `createRings(body, store) → { mesh, setTextureSet(set) → Promise, update(sunDirLocal: Vector3) }` and `applyRingShadow(material, { innerUnits, outerUnits, ringMap, flattening }) → { uniforms }` (an `onBeforeCompile` on the planet's `MeshStandardMaterial`, with uniform `sunDirLocal`)

- [ ] **Step 1: Implement the rings**

- `RingGeometry(inner, outer, 256, 1)` rotated into the local XZ plane (the equatorial plane), as a child of `spin` (not of the scaled mesh).
- A `ShaderMaterial` with logdepth chunks, `DoubleSide`, transparent. It samples `ringMap` at u = (r − inner)/(outer − inner) for colour and alpha.
- Lighting: 0.15 + 0.85·sunlit, slightly dimmer when seen from the unlit face.
- Planet shadow on the rings: in local space, with y scaled by 1/flattening, test the ray from the fragment toward the Sun against a sphere of radius `eqRadius`. Soften the edge with smoothstep on the closest-approach distance.

- [ ] **Step 2: Implement the ring shadow on the planet**

- Pass a local-position varying.
- For a fragment p and Sun direction L: when L.y ≠ 0, take t = −p.y/L.y. If t > 0 and r = |(p + tL).xz| is inside the rings, multiply the diffuse light by `1 − 0.9·alpha(r)`.

- [ ] **Step 3: Browser check**

Seen from the sunlit side at a moderate elevation: the rings show the Cassini division, a ring-shadow band crosses the globe, and the planet's shadow falls across the rings behind it. Tune `innerKm` and `outerKm` against the texture so the bands look right.

- [ ] **Step 4: Commit** — `git commit -m "feat: saturn rings with mutual shadows"`

---

### Task 11: Camera controller — focus, follow, flights, overview, picking

**Files:**
- Create: `src/camera/controller.js`
- Modify: `src/main.js` (replace the temporary Earth OrbitControls)

**Interfaces:**
- Consumes: `createFlight`, `advanceFlight`, `sampleFlight`, `flightDuration`, `arrivalDirection`, `slerpDir`, `isClick`, `world.*`
- Produces: `createCameraController({ camera, domElement, world, onFocusChange(id) }) → { focusId, originKm, focus(id, { instant } = {}), overview(), update(dt), applyScaleStep({ focusRadiusBefore, focusRadiusAfter, extentBefore, extentAfter }), distanceKm() → km, isFlying() → boolean, pick(clientX, clientY) → id | null }`

- [ ] **Step 1: Implement the controller**

OrbitControls:
- `target` is always (0,0,0), since the origin is the focus point.
- `enablePan = false`, damping 0.08, rotateSpeed 0.5.
- `minDistance = 1.05·eqRadius/1000` (the Sun uses its current radius).
- `maxDistance = 3·extentKm()/1000`.

Following: when not flying, `originKm = world.positionKm(focusId)` every frame and the camera offset is kept, so it follows the orbit but not the spin.

`focus(id)`:
- Build a flight from the current sample (or the current origin, distance and direction).
- `toDistance = world.frameDistanceKm(id)`. That's `frameFactor·frameRadiusKm`; for the Sun it's 3.5 × `sunRadiusKm(t)`, as defined in Task 7.
- `toDir = arrivalDirection(unit(sun − body))`. For the Sun, keep the current direction.
- `separationKm = |target − origin|`.
- During the flight, disable the controls, put the camera at `dir·distance/1000` and `lookAt(0,0,0)`. When it's done, re-enable the controls, set the limits and call `onFocusChange`.

`overview()`:
- A flight to `sun` with `toDistance = 2.2·extentKm()`.
- `toDir` keeps the current azimuth at 35° elevation.

Picking:
- Track `pointerdown`/`pointerup` and use `isClick` to tell a click from a drag.
- `Raycaster` against every `view.pickables`, then `focus(hit)`.

`applyScaleStep`:
- When not flying, set the camera distance with `cameraDistanceAfterScaleStep`.
- When flying, multiply both the flight's from and to distances by the same factor.

- [ ] **Step 2: Wire up `main.js`**

- Use `controller.focus('earth', { instant: true })`.
- Loop order: `clock.tick` → `world.compute` → `controller.update(dt)` → `world.place(controller.originKm, …)` → render.
- Add `controller` to `window.sim`.

- [ ] **Step 3: Browser check**

- Clicking Mars flies there smoothly: rising, travelling, then descending to a lit, gibbous view.
- Dragging never selects anything.
- `sim.controller.overview()` frames the whole system.
- Calling `sim.controller.focus('jupiter')` mid-flight changes course without a jump.
- Zooming to the minimum distance above Earth, the Moon and Saturn: no clipping and no z-fighting.
- Zooming out to the maximum shows the whole system.
- At 1 day/s, the camera stays locked on the moving planet.

- [ ] **Step 4: Commit** — `git commit -m "feat: camera controller with flights, follow, overview and picking"`

---

### Task 12: Orbit lines and labels

**Files:**
- Create: `src/scene/orbits.js`, `src/scene/labels.js`, `src/scene/screen.js`, `test/orbits.test.js`
- Modify: `src/astro/ephemeris.js` (add `orbitAnomalies`), `src/main.js`, `style.css` (label styles)

**Interfaces:**
- Produces: `orbitAnomalies(E0, n) → Float64Array(n + 1)` with E_k = E0 + 2π·g(k/n), where g(x) = x − 0.9·sin(2πx)/(2π) (dense near the planet)
- Produces: `screenRadiusPx(radius, distance, fovDeg, viewportHeightPx) → px` (pure, in `screen.js`)
- Produces: `createOrbits(scene, world) → { update({ jd, t, originKm, focusId, cameraDistanceKm }), setVisible(v), visible }`
- Produces: `createLabels(container, world, { onPick(id) }) → { update(camera, focusId), render(scene, camera), resize(), setVisible(v), visible }`

- [ ] **Step 1: Write failing tests** (`test/orbits.test.js`)

```js
test('orbit samples start and end at the planet and are dense near it', () => {
  const a = orbitAnomalies(1.0, 1024);
  assert.equal(a[0], 1.0); assert.ok(Math.abs(a[1024] - (1 + 2 * Math.PI)) < 1e-12);
  for (let k = 1; k <= 1024; k++) assert.ok(a[k] > a[k - 1]);
  assert.ok(a[1] - a[0] < 0.15 * (2 * Math.PI / 1024));
});
test('screen radius', () => { assert.ok(Math.abs(screenRadiusPx(1, 10, 90, 1000) - 50) < 1e-9); });
```

- [ ] **Step 2: Run** `npm test` → Expected: FAIL.
- [ ] **Step 3: Implement `orbitAnomalies` and `screenRadiusPx`; run** `npm test` → Expected: PASS.
- [ ] **Step 4: Implement orbits**

- One `Line` per planet: 1025 vertices, a dynamic buffer, `LineBasicMaterial({ color: body.color, transparent: true, opacity: 0.45, depthWrite: false })`.
- Rebuilt every frame starting at the planet's current eccentric anomaly: `mapHeliocentric(positionOnOrbit(el, E_k), t)` → `eclToScene` → minus the origin → /1000.
- Moon orbit: 256 samples of `moonGeocentric(jd + k·27.321661/256)·moonOffsetFactor(t)` plus Earth's mapped position.
- The focused body's own orbit fades with `smoothstep(10, 60, cameraDistance/frameRadius)`.

- [ ] **Step 5: Implement labels**

- Each label is a `CSS2DObject` (`<div class="label"><span class="dot"></span><span class="name">`) on `view.group`, coloured with `body.color`. Clicking a label calls `onPick(id)`.
- Hide a label when its body's `screenRadiusPx` is above 14.
- Hide the Moon's label when it's within 28 px of Earth's on screen.
- Hide a label when the focused body's sphere hides it (a ray–sphere test from the camera).
- `resize()` is called alongside the renderer's resize.

- [ ] **Step 6: Browser check**

- From the overview, every planet has a clickable label and an orbit.
- Clicking the "Neptune" label flies there.
- Close to Earth, Earth's label is hidden and its orbit fades.
- Resizing the window, and zooming the browser to 150% (high-DPI), keeps the canvas, bloom and labels aligned without stretching.

- [ ] **Step 7: Commit** — `git commit -m "feat: orbit lines and clickable labels"`

---

### Task 13: Scale mode switch

**Files:**
- Modify: `src/main.js`, `src/camera/controller.js` (update `maxDistance` from the current extent), `src/scene/world.js` (store `t`)

**Interfaces:**
- Consumes: `createScaleAnimator`, `controller.applyScaleStep`, `world.radiusKm`, `world.extentKm`
- Produces: on `window.sim`, `toggleScale()` and `scale` (the animator). The UI in Task 14 uses `sim.toggleScale` and reads `scale.target` and `scale.animating`.

- [ ] **Step 1: Implement**

Each frame:
1. Record `before = { focusRadius: world.radiusKm(focus), extent: world.extentKm() }`.
2. `t = scale.tick(dt)`.
3. `world.compute(jd, t)`.
4. Compute `after` the same way.
5. If t changed, call `controller.applyScaleStep(…)`.
6. Then `controller.update`, `world.place`, `orbits.update`, `labels.update`, and render.

- [ ] **Step 2: Browser check**

- Focused on Earth up close, `sim.toggleScale()`: Earth keeps its on-screen size while the Sun and Moon recede over about 3 s. Toggling back reverses it.
- From the overview: the planets spread out to their true distances and the Sun shrinks to a glowing point. The labels and orbits still find everything.
- At a middle zoom: a smooth blend.
- Toggling during a flight: no jump.
- At true scale, flying to Neptune and zooming close: no jitter or shimmer, and the orbit line passes through the planet.
- Toggling repeatedly mid-animation reverses smoothly.

- [ ] **Step 3: Commit** — `git commit -m "feat: animated switch between viewable and true scale"`

---

### Task 14: UI — body list, info card, time controls, toggles, keyboard

**Files:**
- Create: `src/ui/ui.js`
- Modify: `index.html` (overlay markup per the spec sketch: `#topbar` with title and `#date`, `nav#bodies`, `aside#info`, `footer#controls` holding `#slower #pause #faster #speed #now #scale-viewable #scale-true #toggle-labels #toggle-orbits #overview`, and `#credits`), `style.css` (dark glass: `rgba(10,14,24,.55)` background, `backdrop-filter: blur(10px)`, 1px `rgba(255,255,255,.08)` border, system-ui font), `src/main.js`

**Interfaces:**
- Consumes: `clock`, `controller` (`focus`, `overview`, `focusId`, `onFocusChange`), `world.trueHeliocentricKm`, `orbits.setVisible`, `labels.setVisible`, `sim.toggleScale`, `scale`, `BODIES`, `format.*`, `speedLabel`, `dateFromJd`
- Produces: `createUI({ clock, controller, world, orbits, labels, scale, toggleScale }) → { update(), setFocus(id) }`

- [ ] **Step 1: Implement**

Body list:
- Built from `BODIES`, with the Moon indented under Earth and a dot in each body's colour.
- The active body is highlighted, and clicking a body calls `controller.focus`.

Info card:
- Fields: type, diameter (2·radiusKm), mass, gravity, rotation (`formatHours`), orbit (`formatDays`; the Moon reads "… (around Earth)"), tilt, moons, mean temperature and description.
- Live **true** distances: from the Sun (`formatKm` + `formatAu`), and for bodies other than Earth, from Earth (+ `formatLightTime`).
- Updated about every 250 ms.

Bottom bar:
- Date (`formatDateTimeUTC`), the speed label and a pause icon.
- The scale segmented toggle reflects `scale.target`.

Keyboard (skipped when a modifier key is held):
- `0` overview, `1`–`8` planets, `m` Moon.
- `Space` pause, `,` and `.` slower and faster.
- `t` scale, `l` labels, `o` orbits.
- `h` toggles `body.ui-hidden`.

Credits line text: as in Global Constraints.

- [ ] **Step 2: Browser check**

- Every button and key works.
- The info card numbers match the table; Earth reads "From Sun ≈ 0.99 AU" in late November.
- At 1280×720 and 1920×1080 nothing overlaps, and `h` hides everything.

- [ ] **Step 3: Commit** — `git commit -m "feat: UI overlay with body list, info card, time and view controls"`

---

### Task 15: High-resolution textures on focus

**Files:**
- Modify: `src/scene/planet.js`, `src/scene/earth.js`, `src/scene/sun.js`, `src/scene/rings.js` (implement `setTextureSet`), `src/main.js`, `src/ui/ui.js` (a small "Loading high-resolution textures…" indicator)

**Interfaces:**
- Consumes: `store.loadOne`, `store.release`, `store.maxSize`, `setStarfieldTexture`, and the `onFocusChange` callback that `main.js` passes to `createCameraController`. That callback calls both `ui.setFocus(id)` and the texture-set switch below.

- [ ] **Step 1: Implement**

`setTextureSet('hi')`:
- Loads every `hi` path of that body (and its rings).
- Swaps the material texture references once everything has loaded.
- Ignores the result if the set was changed again in the meantime.

`'lo'` swaps back and calls `store.release` on the hi paths.

On focus change:
- The previous body goes to `'lo'`.
- The new body goes to `'hi'` when `store.maxSize >= 8192` (Venus's 4K needs `>= 4096`).

After the initial load, `8k/8k_stars_milky_way.jpg` loads once and replaces the background. It's never released.

- [ ] **Step 2: Browser check**

- Flying to Earth loads the 8K day, night and cloud maps (check the Network panel) and close-ups visibly sharpen.
- Flying on to Mars: `renderer.info.memory.textures` returns to its earlier count plus Mars's map.
- No console errors, and no visible pop beyond the sharpening itself.

- [ ] **Step 3: Commit** — `git commit -m "feat: on-demand 8K textures"`

---

### Task 16: README, performance and final verification

**Files:**
- Modify: `README.md`, plus any file a check below finds at fault

- [ ] **Step 1: Write the README**

Cover:
- What it is.
- How to run it: `start.cmd`, `python -m http.server 8000`, `npx serve`, and a note that file:// doesn't work.
- Controls and keyboard.
- The two scale modes.
- Data sources and credits.
- `npm test`.

- [ ] **Step 2: Performance pass**

Measure FPS in Chrome at 1920×1080 in three places: the overview, an Earth close-up and a Saturn close-up. Expected: ≥ 55 fps on this machine. If it's lower, reduce the sphere segments for distant bodies or the bloom resolution first.

- [ ] **Step 3: Full spec walkthrough**

Run `npm test` (all pass). Then go through every Goal, every Anti-goal and the Review Focus list in the browser, and fix whatever fails.

- [ ] **Step 4: Commit** — `git commit -m "docs: README; final polish"`
