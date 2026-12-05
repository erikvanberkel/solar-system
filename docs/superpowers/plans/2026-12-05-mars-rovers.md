# Mars rovers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Two new scenarios, Curiosity and Perseverance. Each follows its rover from launch, through the landing, to its latest drive. The drives are shown on detailed 3D patches of Gale and Jezero craters set into the Mars globe.

**Architecture:**
- **Pure logic** in `src/astro/` (sol clock, places on the drawn globe, the drive, the rover's flight and pace), tested with `node --test`.
- **Scene pieces** in `src/scene/`: Mars's globe with a hole cut in it, the crater's ground, the rover model.
- **Camera help** for the surface in `src/camera/surface.js`.
- **One shared scenario**, `src/scenarios/rover.js`, configured by `curiosity.js` and `perseverance.js`.
- **Dev scripts** in `scripts/` that build the bundled data, the ground and the models.

**Tech Stack:** Plain ES modules and three.js r187 (vendored). Tests run with `node --test`. The dev scripts are Node. One-off scripts may install packages in a scratch folder, as `scripts/convert-parker-model.mjs` does. The app gets no new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-05-mars-rovers-design.md`. Read it first: the plan argues from it.

## Global Constraints

- Static, offline app: nothing is fetched at run time. Data, maps and models are bundled, and scripts refresh them.
- Phones and tablets load maps of at most 4096 px (`store.maxSize`); computers load 8192.
- One scene unit is 1000 km (`KM_PER_UNIT`), with a floating origin at the focus. The near plane is 1 m.
- **Mars as drawn:** equatorial radius 3396.2 km, polar 3376.2 km. A point at (lat, lon) on the map lies in the globe's own frame at `(Re·cosφ·cosλ, Rp·sinφ, −Re·cosφ·sinλ)`: +X is the prime meridian and 90°E lies on −Z. Everything placed on Mars uses this, so it agrees with the map.
- Latitudes and longitudes are planetocentric, with longitude east, as USGS and NASA give them. Heights are metres above Mars's mean level (the areoid), laid along the radial direction of that drawn point.
- **Changes to shared code:** new camera behaviour applies only while a rover is in focus. Free roam and the other scenarios behave exactly as today.
- **Hotkeys:** `U` Curiosity, `B` Perseverance.
- **Order:** both are registered by launch date, in `src/main.js`, the README and `docs/scenarios.md`. Curiosity (26 Nov 2011) goes after Juno; Perseverance (30 Jul 2020) goes after Starlink.
- **Writing style:** comments and on-screen text follow the house style already in the repo: plain sentences, no jargon on screen, units written out ("km", "m", "sols").
- **Honesty:** the card says where something is adjusted (the end of the descent, the rover's enlargement, the soft ground on board).

## Review Focus

1. **Clock running backwards on the surface.** The rover drives back along its route, and the light stays held at mid-afternoon. *Tests in Task 4 and Task 9.*
2. **Before launch, and past the last waypoint.** Before launch the rover is at its launch state. Past its data it stays at its last waypoint, and the card says this is the latest drive. *Tests in Task 4 and Task 10.*
3. **True scale while on the surface.** Switching scale must leave the camera beside the rover, not throw it into space. The rover sits on the drawn ground at both scales. *Tests in Task 8 and Task 10.*
4. **Leaving the rover:** clicking another body, stopping the scenario, or pressing `0`. The camera's up and turning return to normal, the hole in Mars closes, and nothing is left on the globe. *Verification step in Task 11.*
5. **Opening straight into a surface step** (a deep link to `step=boxwork`, say) before the crater's ground has loaded. The rover must not appear at height 0 and then pop down: `start()` waits for the ground. *Verification step in Task 11.*

---

### Task 1: The sol clock

**Files:**
- Create: `src/astro/marsTime.js`
- Test: `test/marsTime.test.js`
- Also add: the spec and this plan (commit them with this task)

**Interfaces:**
- Produces:
  - `marsSolDate(jdUtc) → number`: Mars24 (Allison & McEwen 2000, NASA GISS). TT−UTC is 67.184 s before 2015-07-01, 68.184 s until 2017-01-01, and 69.184 s after.
  - `lmstHours(jdUtc, lonEDeg) → number in [0, 24)`.
  - `solAt(jdUtc, site) → integer`: `site = { lonDeg, landingJd }`; sol 0 is the landing's own sol at the site.
  - `jdOfSol(sol, hours, site) → jdUtc`: the moment it is `hours` LMST on `sol`.
  - `heldJd(jdUtc, site, holdHours) → jdUtc`: the same sol at `holdHours` LMST.

- [ ] **Step 1: Write the failing tests**

```js
test('Curiosity landed on its sol 0 at about 3 p.m. local time', () => {
  const site = { lonDeg: 137.4417, landingJd: jdFromUTC(2012, 7, 6, 5, 17, 57) }; // Horizons: landing 05:17:56 UTC (spacecraft time)
  assert.equal(solAt(site.landingJd, site), 0);
  assert.ok(Math.abs(lmstHours(site.landingJd, site.lonDeg) - 15.05) < 0.1);
});
test('sols and local times convert both ways', () => {
  // for sols 0, 1, 1000, 5093 and hours 0.5, 13, 23.5: solAt(jdOfSol(s, h)) === s and lmstHours(...) ≈ h within 1e-6
});
test('a sol lasts 1.0275 days', () => { /* jdOfSol(s+1, h) − jdOfSol(s, h) ≈ 1.0274912517 within 1e-9 */ });
test('Curiosity\'s sol 1000 fell on 30–31 May 2015 UTC', () => { /* jdOfSol(1000, 13, site) between 2015-05-30T00:00 and 2015-05-31T12:00 */ });
test('heldJd keeps the sol and sets the hour', () => { /* same sol; lmst = holdHours; heldJd(heldJd(x)) === heldJd(x) */ });
```

- [ ] **Step 2: Run** `node --test test/marsTime.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `src/astro/marsTime.js`. Use the Mars24 formulas: `MSD = (JD_TT − 2451549.5)/1.0274912517 + 44796.0 − 0.0009626`, and `LMST = 24·MSD + lonE/15 (mod 24)`. Local MSD is `MSD + lonE/360`, and the sol is `floor(localMSD) − floor(localMSD at landing)`.
- [ ] **Step 4: Run** `node --test test/marsTime.test.js`. Expected: PASS.
- [ ] **Step 5: Commit**

```bash
git add src/astro/marsTime.js test/marsTime.test.js docs/superpowers/specs/2026-12-05-mars-rovers-design.md docs/superpowers/plans/2026-12-05-mars-rovers.md
git commit -m "feat: Mars sol clock (Mars24) for the rover scenarios"
```

### Task 2: Places on the drawn Mars, and Mars's own scale

**Files:**
- Create: `src/astro/marsFixed.js`
- Modify: `src/scale.js` (add `mars` to `SYSTEMS`)
- Test: `test/marsFixed.test.js`, `test/scale.test.js`

**Interfaces:**
- Produces, in `marsFixed.js` ("body frame" = Mars's spin group, km):
  - `MARS = { equatorialKm: 3396.2, polarKm: 3376.2 }`, read from `BODY_BY_ID.mars`.
  - `bodyPointKm(latDeg, lonDeg, heightKm = 0) → [x, y, z]`: the Global Constraints formula, plus `heightKm` along the point's unit radial.
  - `localFrame(latDeg, lonDeg) → { up, east, north }`: unit vectors in the body frame. `up` is the radial of the drawn point and `east` is `(−sinλ, 0, −cosλ)`.
  - `capFor(latDeg, lonDeg, radiusKm) → { dir, cosAngle }`: `dir` is the unit sphere direction `(cosφcosλ, sinφ, −cosφsinλ)`. It is the hole in the globe, in the sphere geometry's own (unscaled) coordinates.
  - `bodyToEcliptic(v, jd) → [x, y, z]`, ecliptic J2000 km, using `bodyOrientation('mars', jd)`: `v.x·meridian + v.y·pole + v.z·(meridian × pole)`.
  - `bodyToScene(v, basis)`, with `basis` from `sceneBasis(bodyOrientation('mars', jd))`, as `world.place` turns the spin group.
- Produces, in `scale.js`: `systemDistanceKm('mars', r)` true within 30,000 km (past Deimos), then `slowBeyond` by 5,000 km per e-fold: `mars: squeezed(3396.2, 30000, 5000)`.

- [ ] **Step 1: Write the failing tests**

```js
test('the drawn globe: equator and pole radii, 90°E on −Z, prime meridian on +X', () => { /* len(bodyPointKm(0, 33)) = 3396.2; len(bodyPointKm(90, 0)) = 3376.2; angle(bodyPointKm(0, 90), [0, 0, -1]) < 1e-9; angle(bodyPointKm(0, 0), [1, 0, 0]) < 1e-9 */ });
test('a point lands where the map shows it', () => {
  // three's SphereGeometry: u = φ/2π with x = −cos(φ)·sin(θ), z = sin(φ)·sin(θ); v = 1 − θ/π.
  // For Gale (−4.59, 137.44) and Jezero (18.44, 77.45): the u, v of the unit sphere direction
  // equal ((lon + 180)/360, (lat + 90)/180) within 1e-9.
});
test('heights go along the radial', () => { /* len(bodyPointKm(lat, lon, 1)) − len(bodyPointKm(lat, lon)) = 1 */ });
test('the local frame is right-handed: east × north = up', () => {});
test('body frame to ecliptic agrees with the scene basis', () => { /* eclToScene(bodyToEcliptic(v, jd)) ≈ bodyToScene(v, sceneBasis(bodyOrientation('mars', jd))) within 1e-6 km */ });
test('the hole: cosAngle = cos(radiusKm / 3396.2 rad); dir is a unit vector', () => {});
// in scale.test.js
test('Mars\'s system is true out past Deimos', () => { /* systemDistanceKm('mars', r) === r for r ≤ 30000; grows and stays below r beyond */ });
test('Phobos and Deimos are shown where they were before Mars had a scale of its own', () => {
  // for jd in [2459000.5, 2461375.5] and t in [0, 1]: mapMoon('mars', marsKm, offset, t) vs the
  // old mapping (mapHeliocentric(marsKm, t) + offset) within 1 km, using moonOffsetKm from src/astro/moons.js.
});
```

- [ ] **Step 2: Run** `node --test test/marsFixed.test.js test/scale.test.js`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement** `src/astro/marsFixed.js`, and the `mars` entry in `SYSTEMS` (with Mercury's comment style).
- [ ] **Step 4: Run** `npm test`. Expected: everything PASSES. Many existing tests rely on positions near Mars staying the same.
- [ ] **Step 5: Commit** with `feat: places on the drawn Mars; Mars gets a scale of its own`.

### Task 3: Bundled flight and drive data

**Files:**
- Create: `scripts/fetch-rover.mjs` (usage: `node scripts/fetch-rover.mjs curiosity|perseverance`); output `data/curiosity.json`, `data/perseverance.json`
- Modify: `package.json` (scripts `fetch-curiosity`, `fetch-perseverance`)
- Test: `test/roverData.test.js`

**Interfaces:**
- Consumes: `scripts/lib/horizons.mjs` (`createHorizons`, `thinAround`, `pack`), and Task 1's `solAt` / `jdOfSol` / `lmstHours`.
- Produces: the data file shape every later task reads:

```jsonc
{
  "source": "...", "fetched": "2026-12-..", "frame": "ecliptic J2000, km, km/s",
  "tracks": { "sun": [/* flat rows of 7 */], "earth": [...], "mars": [...] }, // Horizons -76 / -168
  "events": { "launch": jd, "entry": jd, "landing": jd },      // UTC Julian dates; entry = 125 km above Mars
  "site": { "latDeg": n, "lonDeg": n },                       // landing site, planetocentric, east
  "drive": {
    "waypoints": [[sol, startJd, endJd, alongM, odometerM, elevM, headingDeg], ...],
    "path": [latDeg, lonDeg, latDeg, lonDeg, ...],             // the route, thinned to within 0.5 m
    "pathAlongM": [0, ...]                                     // distance along `path` at each point
  }
}
```

- **Horizons:**
  - Tracks: `sun` (`500@10`) for the cruise; `earth` (`500@399`) for the first weeks; `mars` (`500@499`) from 30 days before entry through EDL to landing, dense (1 min) in the last hour.
  - Curiosity: `msl_cruise_v1` from 2011-11-26 15:52 UTC, then `msl_edl_v01` to 2012-08-06 05:19.
  - Perseverance: cruise from 2020-07-30 12:53 UTC, then `edl-landed` to 2021-02-18.
  - The landing time is where the Mars-centred track stops descending.
- **Drive** (NASA MMGIS GeoJSON: `https://mars.nasa.gov/mmgis-maps/{MSL,M20}/Layers/json/{MSL,M20}_{waypoints,traverse}.json`):
  - Join the traverse features into one route in order, then thin it.
  - Snap each waypoint to the route to get `alongM` (it never decreases).
  - `odometerM` is the file's `dist_total_m`, `elevM` its `elev_geoid`, and `headingDeg` its `yaw`.
  - Perseverance's drive times come from the traverse segments' `SCLK_START` / `SCLK_END`: `jdTT = 2451545 + sclk/86400`, then minus TT−UTC.
  - Curiosity has no spacecraft clock times: use `jdOfSol(sol, 12)` to `jdOfSol(sol, 15)` (my call: drives take the early afternoon).
  - The landing waypoint (sol 0, `alongM` 0) comes first.

- [ ] **Step 1: Write the failing tests** (they read the bundled files)

```js
test('Curiosity landed at Bradbury Landing on 6 August 2012 and drove 38.4 km to sol 5093', () => {
  // events.landing within 2 min of 2012-08-06 05:17:57 UTC; site within 0.01° of (−4.5895, 137.4417);
  // last waypoint sol ≥ 5093 and odometerM/1000 ≥ 38.4; pathAlongM increasing; alongM never decreases.
});
test('Perseverance landed in Jezero on 18 February 2021 and drove 45.2 km to sol 2022', () => { /* similarly; site near (18.4447, 77.4508) */ });
test('Perseverance\'s drives start on their own sol, in the Martian daytime', () => {
  // with Task 1's clock: ≥ 97 % of waypoints have solAt(startJd) === sol (the file files a few under the
  // sol of their last localization); every startJd falls between 9:00 and 16:00 LMST.
});
test('the cruise track starts within an hour of launch and the Mars track reaches the landing', () => {});
```

- [ ] **Step 2: Run** `node --test test/roverData.test.js`. Expected: FAIL, no data files.
- [ ] **Step 3: Write `scripts/fetch-rover.mjs`** (comment header as in `fetch-messenger.mjs`), then run it for both rovers with `HORIZONS_CACHE` set to a scratch folder. Print the landing times, the site and the drive totals.
- [ ] **Step 4: Run** `node --test test/roverData.test.js`. Expected: PASS. Keep each data file under about 3 MB.
- [ ] **Step 5: Commit** with `feat: Curiosity and Perseverance flight and drive data`.

### Task 4: The drive

**Files:**
- Create: `src/astro/drive.js`
- Test: `test/drive.test.js`

**Interfaces:**
- Consumes: the `drive` and `site` from Task 3, and Task 1's sol clock.
- Produces: `createDrive(drive, site)`, with `site = { latDeg, lonDeg, landingJd }` (the data's `site` plus `events.landing`) `→ { landingJd, endJd, placeAt(jd, { smooth = false } = {}), odometerAt(jd), elevAt(jd), solAt(jd) }`.
  - `endJd` is the last waypoint's end.
  - `placeAt(jd)` returns `{ latDeg, lonDeg, headingDeg, alongM }`. Before landing it is the landing waypoint; after `endJd`, the last waypoint.
  - Without `smooth`, the rover moves from the previous waypoint to the next within the next one's `[startJd, endJd]` window, and stands still otherwise.
  - With `smooth`, `alongM` runs linearly in time from each waypoint's `endJd` to the next one's, so the rover glides. This is used when the light is held (Task 9).
  - `headingDeg` is the direction of the route at that point, east of north.
  - `odometerAt`, `elevAt`: the latest waypoint's values (stepwise).

- [ ] **Step 1: Write the failing tests** (on the bundled data)

```js
test('before landing and after the last drive the rover stands still', () => {});
test('during a drive it moves along the route, between drives it stands', () => {});
test('smooth: it glides at an even pace from one waypoint to the next', () => {});
test('backwards in time it drives back the same way', () => { /* placeAt(jd) for decreasing jd retraces exactly */ });
test('it is always on the route: within 0.5 m of a path point or segment', () => {});
test('heading points along the route', () => { /* small step forward along route ≈ heading within 5° */ });
```

- [ ] **Step 2: Run** the test. Expected: FAIL.
- [ ] **Step 3: Implement** `src/astro/drive.js`. Find points by binary search on `pathAlongM` and on waypoint times. No per-frame allocation in hot paths.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** with `feat: the rovers' drives, placed along their routes`.

### Task 5: The crater's ground (data)

**Files:**
- Create: `scripts/build-crater-ground.mjs` (usage: `node scripts/build-crater-ground.mjs gale|jezero`; one-off, with scratch-folder dependencies such as `geotiff`, as in `convert-parker-model.mjs`)
- Output: `textures/ground/{gale,jezero}-patch-8k.jpg`, `-patch-4k.jpg`, `-ring.jpg`; `data/ground/{gale,jezero}.json` and `.bin`
- Create: `src/astro/craterGround.js`
- Test: `test/craterGround.test.js`

**Interfaces:**
- Produces the ground header (`data/ground/<crater>.json`):

```jsonc
{
  "crater": "gale",
  "patch": { "latDeg": [s, n], "lonDeg": [w, e], "cols": 1025, "rows": 1025,
             "picture": { "hi": "ground/gale-patch-8k.jpg", "lo": "ground/gale-patch-4k.jpg" } },
  "ring":  { "centreDeg": [lat, lon], "radiusKm": 90, "easeKm": [78, 87],
             "latDeg": [s, n], "lonDeg": [w, e], "cols": 641, "rows": 641, "picture": "ground/gale-ring.jpg" },
  "heights": "ground/gale.bin",  // Int16 LE, quarter metres above the areoid; patch rows (north row first), then ring rows
  "sources": ["..."]
}
```

- Produces `createGroundHeights(header, int16Array) → { heightM(latDeg, lonDeg), inPatch(latDeg, lonDeg), inRing(latDeg, lonDeg) }`. Lookup is bilinear: the patch where it covers, then the ring within `radiusKm`, else 0 (the globe's level).
- **Rules the script bakes in** (spec, "The patch"):
  - Patch box: about 20 × 20 km around the drive, kept inside the HiRISE data (Jezero's west may use CTX).
  - Patch heights: from the 1 m DEMs, averaged down to the grid.
  - Ring heights: from `Mars_HRSC_MOLA_BlendDEM_Global_200mp_v2.tif`.
  - Ring extents: Gale is centred at (−5.4, 137.8) with a 90 km radius; Jezero at (18.38, 77.58) with 35 km. Both are my starting values: check that they reach past the rim, and widen if not.
  - The ease: from `easeKm[0]` to `easeKm[1]` the ring's heights ease (smoothstep) to 0, and from `easeKm[1]` to `radiusKm` they stay at 0 (the globe's level).
  - Where patch and ring meet: under the patch the ring lies 30 m lower, rising to meet the patch at its boundary. The patch's outer 500 m eases into the ring's heights.
  - Pictures: the HiRISE greyscale brightness, times the colour of the app's `textures/8k/8k_mars.jpg` blurred to about 20 km, so it matches the globe. The patch's outer 1 km fades into the ring's picture.
  - Ring picture: the sharpest data that covers each place (Jezero's CTX ortho; for Gale, the HiRISE colour COG where it covers and is cheap to read), else the global map.
  - Mosaic gaps (no data): filled from the coarser source.
- **First,** probe each GeoTIFF's layout (tiles or strips, compression, overviews) with a small range read. Choose reads that keep each download to a few GB, and cache them in a scratch folder.

- [ ] **Step 1: Probe** the USGS files: Gale DEM 1 m, Gale ortho 25 cm, Gale colour COG, Jezero DTM 1 m, Jezero ortho 25 cm, Jezero CTX DTM 20 m and CTX ortho 6 m, and the global blended DEM (URLs in the spec). Write the plan for reads into the script's header comment.
- [ ] **Step 2: Write the failing tests** (on the bundled ground files)

```js
test('the ground lies under each rover: heights within 15 m of every 25th waypoint\'s elevation', () => {});
test('heights are continuous across the patch edge and at the ring\'s ease', () => { /* sample pairs 20 m apart across each boundary: |Δh| < 40 m */ });
test('the ring reaches the globe\'s level at its edge', () => { /* heightM at easeKm[1] … radiusKm = 0 */ });
test('Gale\'s floor is about 4.5 km down and Mount Sharp rises above it', () => { /* landing site ≈ −4500 m ±100; ring max − patch min > 4000 m */ });
test('outside the ring the height is 0', () => {});
```

- [ ] **Step 3: Run** `node --test test/craterGround.test.js`. Expected: FAIL.
- [ ] **Step 4: Implement** `createGroundHeights`, write the script, and run it for both craters. Look at the four pictures by eye: no grey stamp, no seams, and Gale's crater and Mount Sharp should be recognisable in the ring.
- [ ] **Step 5: Check the global map's alignment.** Crop `8k_mars.jpg` around each ring and compare it with the ring picture: crater rims should coincide within one map pixel (2.6 km). If they are off, record the offset in the header as `"mapShiftDeg": [dLat, dLon]` and apply it in the script.
- [ ] **Step 6: Run** the test. Expected: PASS.
- [ ] **Step 7: Commit** with `feat: detailed ground for Gale and Jezero craters`.

### Task 6: Mars with a hole, and the crater's ground in the scene

**Files:**
- Modify: `src/scene/planet.js` (option `segments = [128, 64]`)
- Create: `src/scene/mars.js` (`createMarsView`)
- Modify: `src/scene/world.js` (`VIEW_FACTORIES.mars = createMarsView`)
- Create: `src/scene/craterGround.js`
- Test: `test/craterGround.test.js` (geometry helper)

**Interfaces:**
- Consumes: Task 2 (`bodyPointKm`, `capFor`), Task 5 (header and `createGroundHeights`).
- Produces:
  - `createMarsView(body, store)`: a planet view (`createPlanetView` with `segments: [512, 256]`) plus `setHole({ dir, cosAngle } | null)`. The material's `onBeforeCompile` discards fragments whose normalised geometry position has `dot(dir) > cosAngle`.
  - `gridPositions({ latDeg, lonDeg, cols, rows }, heightM, centreKm) → Float32Array`: body-frame points (`bodyPointKm`) relative to `centreKm`, in scene units. This is pure and tested.
  - `createCraterGround({ store, header, heights }) → { group, load(): Promise, release(), heightM(lat, lon), patchCentreKm }`. Its `group` is added to `world.views.get('mars').spin` and placed at `patchCentreKm / KM_PER_UNIT`. It holds:
    - the patch mesh, with picture `hi` if `store.maxSize ≥ 8192`, else `lo`;
    - the ring mesh, trimmed to a circle of `radiusKm` by discarding fragments beyond it;
    - a 50 m skirt round the patch, and one round the ring;
    - `MeshStandardMaterial` (roughness 1) with normals computed from the heights.
  - On phones (`store.maxSize < 8192`) the height grids are halved: every other row and column.

- [ ] **Step 1: Write the failing test**

```js
test('grid positions: corners and centre land on bodyPointKm, relative to the centre', () => {});
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `planet.js` segments, `mars.js`, `world.js` factory and `craterGround.js`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Look at it in the browser.** Serve the folder and, in the console, load Gale's ground into Mars, set the hole and fly to the patch at about 30 km distance. Take a screenshot with `.superpowers/tools/shot.mjs` if Chrome loses WebGL. Expected:
  - the crater sits sunk in the globe;
  - no gaps or cliffs at the ring's edge;
  - the patch is sharp, and Mount Sharp stands up;
  - free roam with no ground loaded looks exactly as before.
- [ ] **Step 6: Commit** with `feat: Mars can hold a crater's ground in its globe`.

### Task 7: Models

**Files:**
- Create: `scripts/convert-rover-model.mjs` (one-off; NASA 3D Resources "Curiosity Rover (MSL)" and "Mars 2020 Perseverance Rover")
- Create: `scripts/build-cruise-model.mjs` (in the style of `build-orion-model.mjs`)
- Output: `models/curiosity.{json,bin}`, `models/perseverance.{json,bin}` (plus any textures), `models/cruise.{json,bin}`
- Create: `src/scene/roverView.js`

**Interfaces:**
- **Rover models:** origin at the centre of the wheels' contact with the ground, +Y up, +Z forward, metres, in the app's model format (`loadModelBuffers`). Keep each under about 2 MB.
- **Cruise model:** cruise stage (a disc 4.5 m across, with solar cells on top) over the backshell and heat shield (a 70° cone, 4.5 m across), +Y toward the cruise stage.
- `createRoverView({ id, name, color, model, cruiseModel, mastM }) → view`. One view holds both crafts, so the world object keeps one id from launch to today. It has the same shape as `createSpacecraftView`'s (`group`, `mesh` (the one showing), `pickables: []`, `hidden`, `radiusKm` as a getter, `setTextureSet`, `update`), plus:
  - `setPhase('cruise' | 'ground')`: shows one model.
  - `setMagnify(m)`: in cruise, scales the cruise model about its centre. On the ground, scales the rover about its ground contact. The group's origin is then at mast height (`mastM`: Curiosity 2.2, Perseverance 2.2), with the rover hanging `mastM` below it.
  - `pointAt(dir)`: cruise only, as `createSpacecraftView`'s.
  - `place(upScene, forwardScene)`: on the ground, orients the rover.

- [ ] **Step 1:** Write and run both scripts. Check that `models/*.json` has `vertexCount > 0`, and that `radiusM` is 1.5–3.5 for the rovers and about 2.3 for the cruise craft.
- [ ] **Step 2:** Implement `roverView.js`.
- [ ] **Step 3:** In the browser console, load each model next to a body and look at it. Expected: the wheels are down and the mast is up.
- [ ] **Step 4: Commit** with `feat: Curiosity, Perseverance and cruise-stage models`.

### Task 8: The camera on the surface

**Files:**
- Create: `src/camera/surface.js`
- Modify: `src/camera/controller.js` (`setUp(dir)`), `src/camera/flight.js` (`pushOutside`), `src/scene/world.js` (`addObject` accepts `arrivalDir(towardSun)`; `world.arrivalDir` asks objects first)
- Test: `test/surfaceCamera.test.js`, `test/review-fixes.test.js` (where `pushOutside` is tested)

**Interfaces:**
- **Pure:**
  - `surfaceWeight(distanceKm, planetRadiusKm) → 0..1`: 1 within 2 R, 0 beyond 6 R, smoothstep in log distance between.
  - `liftAboveGround(offsetKm, upDir, groundAboveKm, clearanceKm) → offsetKm`. `offsetKm` is the camera relative to the focus (scene km). `groundAboveKm(offsetKm)` gives the ground's height at the camera's spot, relative to the focus point. The camera is raised along `upDir` so it stays at least `clearanceKm` (0.004) above the ground.
- **Runtime:** `createSurfaceCamera({ camera, controller, id }) → { update({ upDir, spin, groundAboveKm }), release() }`.
  - Only while `controller.focusId === id`, not flying and not on board. `w = surfaceWeight(...)` sets the camera's up to `slerp([0,1,0], upDir, w)` through `controller.setUp`. It turns `camera.position` by `spin` (Mars's turn since the last frame, a quaternion) slerped by `w`, then applies `liftAboveGround`.
  - `release()` puts up back to `[0, 1, 0]`.
- **`controller.setUp(dir)`:** sets `camera.up`, `controls._quat.setFromUnitVectors(camera.up, +Y)` and `controls._quatInverse`.
- **`pushOutside`:** a flight's target that lies inside a body but within 2 % of its radius (a crater floor) is reached at its own distance from the centre. Today's rule only covers targets above the surface.

- [ ] **Step 1: Write the failing tests**

```js
test('surface weight: 1 near Mars, 0 far out, falls steadily between', () => {});
test('the camera is lifted over a slope, not through it', () => { /* sloped groundAboveKm; result height − ground ≥ clearance; unchanged if already above */ });
test('a camera beside the rover stays beside it when the scale switches', () => {
  // cameraDistanceAfterScaleStep({ distanceKm: 0.05, focusRadiusBefore: 0.002, focusRadiusAfter: 0.002, extentBefore, extentAfter }) ≈ 0.05
});
test('a flight can reach a target on a crater floor 4.5 km below the drawn surface', () => {
  // pushOutside(cam near target, [{ centerKm: [0,0,0], radiusKm: 3396.2 }], 1.1, target at 3391.7 km): |result| ≥ 3391.7 − 1e-9 and ≤ |cam| when cam is above it
});
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the pure helpers, `createSurfaceCamera`, `setUp`, `pushOutside` and `world.addObject`'s `arrivalDir`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS, with every existing camera and flight test unchanged.
- [ ] **Step 5: Commit** with `feat: a camera that can stand on Mars's ground`.

### Task 9: Holding the light

**Files:**
- Create: `src/scenarios/lightHold.js`
- Modify: `src/scenarios/manager.js` (`steerClock(clock)` delegates to `active?.steerClock?.(clock)`), `src/main.js` (call `scenarios.steerClock(clock)` right after `clock.tick(dt)`, before `world.compute`)
- Test: `test/lightHold.test.js`, `test/scenarios.test.js`

**Interfaces:**
- `createLightHold({ site, holdHours = 15, fastSpeed = 3600 }) → { steer(clock), reset(jd), timeJd(clockJd), get holding }`.
  - When `holding` (enabled after landing and `|clock.speed| > fastSpeed`), each `steer` does three things:
    - adds the clock's advance since the last steer to its own running time;
    - sets `clock.jd = heldJd(running, site, holdHours)`;
    - makes `timeJd` return the running time, so the rover can glide.
  - When not holding, `timeJd(clockJd)` is `clockJd`. On leaving the hold, the clock is set to the running time.
  - `reset(jd)` is called on a jump (a step, Now).
- The manager's `steerClock` does nothing when no scenario, or one without `steerClock`, is running.

- [ ] **Step 1: Write the failing tests**

```js
test('fast: the clock moves a whole sol at a time and stays at 15:00 local time', () => { /* fake clock { jd, speed: 30 * 88775 }, tick and steer 100 frames: lmstHours(clock.jd) = 15 each frame; timeJd advances by speed × dt */ });
test('slow: the clock is left alone', () => {});
test('backwards: the held light stays at 15:00 and the running time goes back', () => {});
test('a jump resets the running time', () => {});
test('the manager hands steerClock to the running scenario only', () => {});
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** with `feat: scenarios can steer the clock; held afternoon light for the rovers`.

### Task 10: The rover's flight, landing, pace and milestones

**Files:**
- Create: `src/astro/rover.js`
- Test: `test/rover.test.js`

**Interfaces:**
- Consumes: Task 2 (`bodyPointKm`, `bodyToEcliptic`, `systemDistanceKm`), Task 3's data, Task 4 (`createDrive`), Task 5 (`createGroundHeights`, as `groundM(lat, lon)`), and `createFlight` and `EARTH_DEPARTURE` from `src/astro/flight.js`.
- Produces `createRover(data, { groundM = () => 0, mastM = 2.2 } = {})`. The drive is `createDrive(data.drive, { ...data.site, landingJd: data.events.landing })`. It returns:
  - `flight`: `createFlight` with encounters `{ earth: EARTH_DEPARTURE, mars: { radiusKm: 3396.2, blendKm: [5e5, 3e6], shownKm: (r) => systemDistanceKm('mars', r) } }`.
  - `drive`, `launchJd`, `entryJd`, `landingJd`, `endJd` (the drive's).
  - `surfaceBodyKm(jd, { smooth })`: the mast-height point in Mars's body frame, `bodyPointKm(lat, lon, (groundM(lat, lon) + mastM) / 1000)` at `drive.placeAt(jd, { smooth })`.
  - `positionKm(jd, planets)`: true, heliocentric ecliptic. On the ground it is `planets.mars + bodyToEcliptic(surfaceBodyKm)`.
  - `shownKm(jd, t, planets)`: ecliptic, as shown. On the ground it is `mapHeliocentric(planets.mars, t) + bodyToEcliptic(...)`. In flight it is `flight.display(...)`.
  - The landing bend: from `entryJd` to `landingJd`, both true and shown positions blend, by smoothstep in time, from the flight's toward the ground's. The craft therefore touches down exactly on the rover's spot.
  - `paceSpeed({ jd, nearest }) → speed`:
    - in cruise, as `orbiterPace`'s way out (`nearKm` `[3e4, 4e5, 2e6]`);
    - from 10 minutes before entry to 2 minutes after landing, 10 s/s;
    - on the ground, the speed that moves the rover about 300 m per second on screen, from its average driving over ±15 sols. It is not limited to the nice speeds: a whole number of sols per second, from 2 to 60, as `sols × 88775.244` s/s. *Builder:* tune the 300 m to the test below.
  - `milestones(rover, spec)`: steps as in `currentMilestone` / `milestoneSlow` (`{ id, label, jd, jumpJd, slow, text }`), from a mission list of `{ id, label, sol | jd, text }`. A sol becomes the end of that sol's drive; the last step, `today`, is the last waypoint.
  - `liveNumbers(jd)`: `{ sol, lmst, odometerKm, elevM, climbedM }`, where `climbedM` is the drive's highest elevation so far minus the landing's.
- **Milestone lists** (ids are the deep-link step ids). The texts are written in the house style, and each date and fact is checked against NASA's mission pages (WebSearch) before use; mark the source in a comment.
  - Curiosity: `launch`, `landing`, `yellowknife` (first drill, sol 182), `mount-sharp` (foot of Mount Sharp, Sep 2014), `murray-buttes` (2016), `vera-rubin` (2017), `glen-torridon` (2019), `sulfate` (2022), `gediz-vallis` (2024, sulfur), `boxwork` (2025), `today`.
  - Perseverance: `launch`, `landing`, `ingenuity` (19 Apr 2021, told and not drawn), `first-sample` (Sep 2021), `depot` (Dec 2022), `cheyava-falls` (Jul 2024), `rim` (Dec 2024), `witch-hazel` (2025), `today`.
  - These lists live in the scenario files (Task 11). `rover.js` only builds steps from them.

- [ ] **Step 1: Write the failing tests** (bundled data and ground)

```js
test('it touches down exactly on the rover\'s spot, in both scales', () => { /* |positionKm(landing) − ground point| < 1e-3 km; same for shownKm at t = 0 and 1 */ });
test('before entry the path is JPL\'s', () => { /* positionKm(entryJd − 1 min) = flight.positionKm */ });
test('on the ground it sits on the drawn ground, turning with Mars', () => { /* |positionKm − planets.mars| = radius of bodyPointKm with ground height; follows bodyOrientation over a sol */ });
test('in true scale and viewable scale the rover is at the same spot relative to Mars', () => {});
test('the whole drive takes two to three and a half minutes on screen under Auto pace', () => { /* integrate Δjd/speed from landing to endJd: 120 s ≤ total ≤ 210 s for each rover */ });
test('pace: a month a second in cruise, 10 s/s through the landing', () => {});
test('live numbers: Curiosity climbed about a kilometre, Perseverance about 800 m, by their last drives', () => {});
test('milestones are in order, each with an id, and the last is today', () => {});
test('before launch the rover is at its launch state; after the last drive, at its last waypoint', () => {});
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `src/astro/rover.js`.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** with `feat: the rovers' flight, landing and pace`.

### Task 11: The scenarios

**Files:**
- Create: `src/scenarios/rover.js` (`createRoverScenario(deps, mission)`), `src/scenarios/curiosity.js`, `src/scenarios/perseverance.js`
- Modify: `src/main.js` (register by launch date)

**Interfaces:**
- Consumes everything above, plus `common.js` (`createAutoPace`, `createCameraHold`, `viewControl`, `facingControl`, `milestoneSteps`, `setCraftVisible`), `createFlightPath` (shows only up to landing) and `createSmoothLine` (the route).
- **The world object:** `world.addObject` with:
  - `{ id, view, frameDistanceKm: 0.03, compute: (jd, t, planets) => eclToScene(rover.shownKm(hold.timeJd(jd), t, planets)), trueHeliocentricKm, arrivalDir }`;
  - `radiusKm` as a getter (`view.radiusKm`);
  - `arrivalDir(towardSun)`: on the ground, the local up tilted 40° toward the Sun's side, so a flight to the rover never comes in through the ground.

  Then `labels.add(id, view)`.
- `mission`:
  - `{ id, name, hotkey, color, dataUrl, modelUrl, crater, mastM, type, facts, waiting, milestones, backdrop }`.
  - Curiosity: `id: 'curiosity'`, `crater: 'gale'`, `hotkey: 'u'`, colour `#ffb36b`.
  - Perseverance: `id: 'perseverance'`, `crater: 'jezero'`, `hotkey: 'b'`, colour `#8fd3ff`.
- **Behaviour** (spec, "The design"):
  - **`start()`** awaits data, model, ground load, the hole and the light hold before its first jump.
  - **The craft:** before landing the view is in its `cruise` phase, drawn 1,000× (like the other spacecraft), with its cruise stage toward the Sun and its flight path drawn up to landing. After landing it is in its `ground` phase.
  - **The rover's size:** `magnify = clamp(distanceKm / 0.1, 1, 200)`, set each frame. The card shows "Drawn: real size" or "Drawn: N× real size".
  - **The route:** a line in the ground's group, 1 m above the ground. Its per-vertex `ahead` is the distance along the route minus the distance driven, so the part driven is bright.
  - **`steerClock`:** delegates to the light hold.
  - **`update`:** feeds the surface camera with Mars's up at the rover, Mars's turn since the last frame, and the ground height.
  - **Views:** On board faces Ahead, Sun or Earth, and the card notes that the ground is soft up close.
  - **`stop()`:** releases the ground, the hole and the surface camera, and focuses Mars.
  - **Card:** facts as in the spec, plus the live rows (cruise and surface sets in the spec), steps from `milestones`, and `cardKey` as in `orbiter.js`.

- [ ] **Step 1:** Implement the three files and register them in `src/main.js`.
- [ ] **Step 2: Run** `npm test`. Expected: PASS. The scenario list tests should see two more scenarios with unique hotkeys.
- [ ] **Step 3: Walk each scenario in the browser.** Use a fresh port, and fall back to headless Edge with `.superpowers/tools/` if Chrome loses WebGL. For each of the following, take a screenshot and read `sim.scenarios.active.liveRows()`:
  - launch;
  - the approach to Mars;
  - the landing (the craft touches the rover's spot);
  - a mid-drive step at 300 m away, at 3 km and from orbit;
  - true scale on the surface (Review Focus 3);
  - backwards clock (Review Focus 1);
  - On board;
  - clicking Phobos, then pressing `0`, then stopping the scenario: up and turning return to normal and the hole closes (Review Focus 4);
  - opening `?scenario=curiosity&step=boxwork` cold: the rover is on the ground from its first frame (Review Focus 5).
- [ ] **Step 4: Check** that free roam, Juno and MESSENGER look and behave as before.
- [ ] **Step 5: Commit** with `feat: Curiosity and Perseverance scenarios`.

### Task 12: Documentation

**Files:**
- Modify: `README.md` (Controls rows for `U` and `B`; a section for each scenario like MESSENGER's, with sources and credits; the ground's sources), `docs/scenarios.md` (move to Built, by launch date), `textures/CREDITS.md` (USGS and HiRISE: NASA/JPL/University of Arizona; HRSC-MOLA blend: USGS/DLR/ESA/FU Berlin; the globe's colour used in the patches), `index.html` (credits line: "Curiosity, Perseverance: NASA/JPL-Caltech, NASA 3D Resources · Gale, Jezero ground: USGS, NASA/JPL/UArizona")

- [ ] **Step 1:** Write the documentation.
- [ ] **Step 2: Run** `npm test`. Expected: PASS.
- [ ] **Step 3: Commit** with `docs: Curiosity and Perseverance`.
