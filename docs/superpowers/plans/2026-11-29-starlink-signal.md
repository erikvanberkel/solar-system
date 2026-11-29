# Starlink signal routing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the Starlink scenario, pick a preset trip and see a signal's route from a dish through satellites (radio, lasers) to a ground station and on by fibre, live on the moving constellation, with a slow-motion "Send".

**Architecture:** Pure geometry and graph code in `src/astro/` (Earth-fixed points, laser mesh, routing), unit-tested with `node --test`. One three.js view in `src/scene/signalRoute.js` draws stations, route, pulse and endpoint labels in the satellite layer's own frame (equator of the snapshot date, km). The Starlink scenario wires them together and shows trips, legs and Send on its card.

**Tech Stack:** Plain ES modules, three.js (import map), `node --test`. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-11-29-starlink-signal-design.md`

## Global Constraints

- Dishes and ground stations use satellites at least **25°** above their horizon.
- Laser links: at most **3 per satellite** (ahead, behind in its own plane; one to a neighbouring plane of the same shell), mutual, at most **5,000 km**, and the straight line between the two satellites stays at least **100 km** above Earth's equatorial radius.
- Satellites below **340 km** altitude take no part (being raised or lowered).
- Radio and laser legs travel at c = 299,792.458 km/s; fibre at **2/3 c** over great-circle distance × **1.4**, always labelled as an estimate.
- Ground stations: operational sites only, from the CC-BY-4.0 copy `huggingface.co/datasets/28hery/starlink-ground-stations` (March 2026 copy of `juliensimon/starlink-ground-stations`; the upstream now lists US sites only). Credit it on the card and in the README.
- The card must say the laser pairing is modelled (SpaceX does not publish it) and station coordinates are approximate.
- No commits: the user commits when they ask.

## Review Focus

- A trip where no route exists at this instant (no satellite in view, or no path to a station): card says so, nothing is drawn stale, Send is unavailable, no exception. Test in Task 4 (`findRoute` returns null) and handled in Task 7.
- Stopping the scenario or switching trip mid-Send: clock goes back to its prior paused state, pulse disappears. Handled in Task 7 (`cancelSend`), checked in the browser.
- The user changes clock speed or reverses time with a trip on: mesh and route must refresh on any jd change, not only forward. Task 7 uses `Math.abs` of the jd difference.
- Satellites on the far side of Earth / route legs behind the planet: lines and markers are depth-tested against Earth; endpoint labels hide when Earth is in the way. Task 6.
- Shell groups switched off while a trip is on: routing still uses all satellites (the network does not care what is drawn); the route's satellites are drawn by the route view, so the route stays readable. Tasks 6 and 7.

---

### Task 1: Ground station data

**Files:**
- Create: `scripts/fetch-ground-stations.mjs`, `data/ground-stations.json`
- Modify: `package.json` (script `fetch-ground-stations`)
- Test: `test/groundStations.test.js`

**Interfaces:**
- Produces: `data/ground-stations.json` = `{ source: string, license: 'CC BY 4.0', date: ISO string, stations: [[name, latDeg, lonDeg], ...] }`, operational only, sorted by name, lat/lon rounded to 4 decimals; exact duplicate coordinates (same name or within 0.01°) kept once.

- [ ] **Step 1: Write the fetch script.** Pages through `https://datasets-server.huggingface.co/rows?dataset=28hery%2Fstarlink-ground-stations&config=gateways&split=train&offset=N&length=100` until `num_rows_total` is reached, keeps `status === 'operational'`, writes the file. Same shape and tone as `scripts/fetch-starlink.mjs` (header comment, `User-Agent: solar-system-sim`, refuses to overwrite with fewer than 150 stations).
- [ ] **Step 2: Run it.** `node scripts/fetch-ground-stations.mjs` → prints about 250 stations.
- [ ] **Step 3: Write the test** `ground station list has the operational sites worldwide`: at least 200 stations; every lat in [-90, 90], lon in [-180, 180]; names unique; includes a station within 3° of each of Ireland (51.7, -8.6), Awarua NZ (-46.5, 168.4), Punta Arenas (-53.2, -70.9), Honolulu (21.3, -157.9).
- [ ] **Step 4: Run** `node --test test/groundStations.test.js` → PASS.

### Task 2: Earth-fixed points in the satellites' frame

**Files:**
- Create: `src/astro/earthFixed.js`
- Test: `test/earthFixed.test.js`

**Interfaces:**
- Consumes: `bodyOrientation`, `sceneBasis` (`src/astro/rotation.js`); `equatorOfDateInScene` (`src/astro/satellites.js`) returns `frame = { x, y, z }` scene unit vectors.
- Produces:
  - `earthFixedBasis(jd, frame) → { meridian, east, pole }`: unit vectors in `frame` coordinates for lat 0/lon 0, lat 0/lon 90°E and the north pole. Built from the same `sceneBasis(bodyOrientation('earth', jd))` the world uses (local +X = meridian, +Y = pole, 90°E = local −Z), each projected onto `frame.x/y/z`, so points land exactly on the drawn texture.
  - `surfacePointKm(latDeg, lonDeg, basis, liftKm = 0) → [x, y, z]`: `(Re+lift)·cosφ·cosλ·meridian + (Re+lift)·cosφ·sinλ·east + (Rp+lift)·sinφ·pole`, with Re = 6378.1, Rp = 6356.8 (`BODY_BY_ID.earth`), matching the flattened Earth mesh.
  - `elevationDeg(groundKm, targetKm) → number`: angle of the target above the ground point's horizon (local vertical = `groundKm` normalised).
  - `greatCircleKm(aKm, bKm) → number`: 6371 km × angle between the two vectors.
  - `greatCirclePoints(aKm, bKm, n, liftKm) → number[][]`: n+1 points slerped between the two directions at radius |a|..|b| interpolated, plus `liftKm`.

- [ ] **Step 1: Write the tests.**
  - `the pole points along the frame's z axis`: at `jd = 2461373.77` (snapshot), `frame = equatorOfDateInScene(jd)`, `angleDeg(basis.pole, [0,0,1]) < 0.05`.
  - `the prime meridian sits at Greenwich sidereal time`: the right ascension `atan2(m[1], m[0])` of `basis.meridian` equals GMST = `280.46061837 + 360.98564736629·(jd − 2451545)` (mod 360) within 0.1°, at three jds a few hours apart.
  - `east is 90 degrees from the meridian, toward the east`: `angleDeg(meridian, east) ≈ 90` (1e-9) and `cross(meridian, east)` points along `pole`.
  - `surface points use the flattened Earth`: `len(surfacePointKm(90, 0, b)) ≈ 6356.8`, `len(surfacePointKm(0, 33, b)) ≈ 6378.1`.
  - `elevation`: a target 500 km straight above is 90°; a target along the horizon tangent 1,000 km away is within 0.01° of 0°.
  - `great-circle distance London to New York`: (51.507, −0.128) to (40.713, −74.006) is 5,570 km ± 1%.
- [ ] **Step 2: Run** `node --test test/earthFixed.test.js` → FAIL (module missing).
- [ ] **Step 3: Implement** `src/astro/earthFixed.js`.
- [ ] **Step 4: Run** → PASS.

### Task 3: Laser mesh

**Files:**
- Modify: `src/astro/satellites.js` (`createConstellation` exposes orbits and planes)
- Create: `src/astro/laserMesh.js`
- Test: `test/laserMesh.test.js`

**Interfaces:**
- Produces on the constellation (existing returns unchanged):
  - `radiusKm: Float64Array` (orbit radius a, per satellite)
  - `planeId: Int32Array`: satellites of one shell whose orbit normals at the snapshot epoch are within **1.5°** of each other and radii within **20 km** share an id (union-find over neighbours in RAAN order; RAAN wraps at 360°).
  - `normalsAt(jd, out = new Float64Array(3*count)) → Float64Array`: unit orbit normals `(sin i·sin Ω, −sin i·cos Ω, cos i)` in the equator-of-date frame.
  - `argLatAt(jd, out = new Float64Array(count)) → Float64Array`: argument of latitude, radians in [0, 2π).
- Produces in `laserMesh.js`:
  - `export const LASER = { maxKm: 5000, clearanceKm: 100, minAltitudeKm: 340, crossMaxNormalDeg: 20, slots: 3 }`
  - `buildLaserMesh(constellation, positionsKm, jd) → { links: Int32Array(3*count), active: Uint8Array(count), jd }`. `links[3i]` = satellite ahead in its plane, `links[3i+1]` = behind, `links[3i+2]` = neighbouring-plane partner; −1 for none. Every link is mutual (`links[3i]=j ⇔ links[3j+1]=i`; `links[3i+2]=j ⇔ links[3j+2]=i`). `active[i]` = altitude ≥ 340 km.
  - `linkOk(aKm, bKm) → boolean`: length ≤ 5,000 km and the segment's closest approach to Earth's centre ≥ 6378.1 + 100 km.
- In-plane: per plane, sort active members by argument of latitude, link each to the next (cyclic) when `linkOk`; a two-member plane gets one link. Cross-plane: spatial hash of active positions (1,000 km cells), for each satellite its 4 nearest candidates within 3,000 km in the same shell, a different plane, normals within 20°, `linkOk`; sort all proposals by length and accept greedily while both slot-2s are free.

- [ ] **Step 1: Write the tests** (synthetic snapshot via `createConstellation({ epochJd, count, elements })`, elements `[inc, raan, argLat, revPerDay]`, 15.2 rev/day ≈ 490 km).
  - `satellites link to their neighbours ahead and behind in the same plane`: two planes (RAAN 0° and 5°, inc 53°), 20 satellites each, argLat 0, 18, … 342. Every satellite's slot 0 is the one 18° ahead, slot 1 the one 18° behind.
  - `links are mutual and at most three per satellite`: same set; check both mutual rules for every satellite.
  - `cross-plane links join neighbouring planes only`: every slot-2 link joins a plane-0 satellite to a plane-1 one; at least 15 satellites have one.
  - `low satellites take no part`: add one satellite at 16.2 rev/day (≈ 260 km) in plane 0 → `active` 0, all its slots −1, and no other satellite links to it.
  - `links too long or through the air are refused`: a 3-satellite plane (argLat 0, 120, 240) → no in-plane links; `linkOk` false for two points 4,700 km apart at 490 km altitude (clearance below 100 km).
  - `the real constellation is almost fully linked` (reads `data/starlink.json`, `positionsKm(epochJd)`): ≥ 85% of active satellites have both in-plane slots; every link passes `linkOk`; ≥ 60% have a cross-plane link.
- [ ] **Step 2: Run** `node --test test/laserMesh.test.js` → FAIL.
- [ ] **Step 3: Implement** the constellation additions and `laserMesh.js`.
- [ ] **Step 4: Run** `node --test test/laserMesh.test.js test/satellites.test.js` → PASS (existing satellite tests unchanged).

### Task 4: Routing

**Files:**
- Create: `src/astro/routing.js`
- Test: `test/routing.test.js`

**Interfaces:**
- Consumes: `elevationDeg`, `greatCircleKm`, `greatCirclePoints` (Task 2); `links`, `active` (Task 3).
- Produces:
  - `export const SIGNAL = { cKmS: 299792.458, minElevationDeg: 25, fibreFactor: 1.4, fibreSpeedFraction: 2 / 3 }`
  - `findRoute({ positionsKm, links, active, startKm, stationsKm }) → { sats: number[], station: number } | null`. `stationsKm` is a `Float64Array`, 3 per station. Dijkstra on distance: sources are active satellites ≥ 25° above `startKm` with cost = their distance; edges are `links`; a virtual sink is relaxed from each settled satellite through every station that sees it ≥ 25° (cost + distance); stop when the sink is settled. Returns satellites in order from the dish, and the station index.
  - `routeLegs(route, { positionsKm, startKm, stationsKm, destKm }) → Leg[]`, `Leg = { kind: 'up' | 'laser' | 'down' | 'fibre', km, ms, points: number[][] }`. One `up`, one `laser` leg per hop, one `down`, one `fibre` (points from `greatCirclePoints(station, dest, 48, 5)`, km = great circle × 1.4, ms at 2/3 c).
  - `pulseAt(legs, ms) → number[]`: position along the legs at signal time `ms` (clamped to [0, total]), linear within a leg's polyline by distance.
  - `totalMs(legs) → number`.

- [ ] **Step 1: Write the tests** (hand-placed positions in a plane, Earth radius 6378.1, satellites at 6878 km radius, angles measured from the x axis).
  - `straight down when a station is in view`: start at 0°, station at 4°, satellite above 2° → `{ sats: [s], station: 0 }`.
  - `lasers carry the signal to a station out of reach`: satellites at 0°, 15°, 30° linked in a chain, station at 30° → sats `[0, 1, 2]`.
  - `the shortest of two paths wins`: two chains to two stations, one clearly shorter → its satellites.
  - `satellites low on the horizon are not used`: the only satellite at 20° elevation from the dish → `null`.
  - `no station in reach gives no route` → `null`.
  - `legs add up`: for the chain route, kinds are `['up','laser','laser','down','fibre']`; radio/laser `ms = km / 299792.458 * 1000` (1e-9); fibre `km = 1.4 × greatCircleKm`, `ms = km / (299792.458 * 2/3) * 1000`.
  - `the pulse starts at the dish and ends at the destination`: `pulseAt(legs, 0)` = start, `pulseAt(legs, totalMs)` = last fibre point, `pulseAt(legs, legs[0].ms)` = first satellite (1e-6 km).
- [ ] **Step 2: Run** `node --test test/routing.test.js` → FAIL.
- [ ] **Step 3: Implement** `src/astro/routing.js` (binary heap inline; no allocation per node beyond typed arrays sized `count + 1`).
- [ ] **Step 4: Run** → PASS.

### Task 5: Trips, checked against the real data

**Files:**
- Create: `src/scenarios/starlinkTrips.js`
- Test: `test/starlinkTrips.test.js`

**Interfaces:**
- Produces: `export const TRIPS = [{ id, label, note, from: { name, lat, lon }, to: { name, lat, lon }, expect }]` with
  - `highlands`: "Highlands → London", note "no lasers", from Highlands croft (57.9, −5.2), to London (51.507, −0.128), `expect: { maxLasers: 0 }`
  - `atlantic`: "Ship → London", note "lasers at sea", from ship mid-Atlantic (45, −38), to London, `expect: { minLasers: 1 }`
  - `pacific`: "Flight → Los Angeles", note "a long laser chain", from flight over the Pacific (5, −140), to Los Angeles (34.052, −118.244), `expect: { minLasers: 2 }`
  - `antarctica`: "McMurdo → Christchurch", note "polar orbits", from McMurdo Station (−77.846, 166.676), to Christchurch (−43.532, 172.637), `expect: { minLasers: 1, firstShellIn: [2, 3] }`
  - Start points may be moved to make the tests pass; keep them recognisable.

- [ ] **Step 1: Write the test** `every trip shows its case on the real constellation`: load both data files; for each trip and 12 instants spread over one day from the snapshot epoch: build mesh, route; a route exists at ≥ 11 of 12; its laser hop count (`sats.length − 1`) meets `expect` at ≥ 9 of 12; for antarctica, `constellation.shell[sats[0]]` is in `[2, 3]` whenever a route exists.
- [ ] **Step 2: Run** `node --test test/starlinkTrips.test.js`; tune start coordinates until PASS. Note the typical hop counts and ms for the card copy.

### Task 6: Route view

**Files:**
- Create: `src/scene/signalRoute.js`

**Interfaces:**
- Consumes: `Leg` (Task 4).
- Produces: `createSignalRouteView({ stationCount }) → view` with
  - `view.group: THREE.Group`. The caller copies the satellite layer's `position`, `quaternion`, `scale` onto it every frame, so children use km in the layer's frame.
  - `view.setStations(positionsKm: Float32Array)`: small round markers (`#e8f0ff`, ~4 px, fixed screen size, depth-tested so the far side is hidden; drawn 8 km above the surface).
  - `view.setEndpoints(startKm, destKm, startName, destName)`: two larger markers with CSS2D labels (class `label`, the app's label look).
  - `view.setRoute(legs | null)`: line segments coloured by kind: radio `#7fdcff`, laser `#ff5a4e`, fibre `#ffd84d`; the route's satellites as bright points. `null` hides them.
  - `view.setPulse(pKm | null)`: one glowing point (~14 px, white core).
  - `view.setVisible(on)`.
  - `view.hideOccludedLabels(camera)`: hides an endpoint label when Earth (sphere of 6371 km at the group origin) lies between camera and point.
  - Exports `ROUTE_COLORS = { radio, laser, fibre, station }` for the card's colour key.
- Geometry buffers are allocated once (route capacity: 64 segments + 48 fibre points); all materials use the log depth buffer like `src/scene/satellites.js`, `depthWrite: false`, render order after the satellite layer.

- [ ] **Step 1: Implement** `src/scene/signalRoute.js`.
- [ ] **Step 2: Run** `npm test` → all pass (the existing source-scanning tests in `test/review-fixes.test.js` cover new files too).

### Task 7: Scenario wiring, card and docs

**Files:**
- Modify: `src/scenarios/starlink.js`, `src/main.js` (pass `camera` to the Starlink scenario; add `dt` = real seconds, clamped to `MAX_FRAME_DT`, to the frame given to `scenarios.update`), `README.md` (feature line + ground station credit), `docs/scenarios.md` (Starlink line mentions trips)

**Interfaces:**
- Consumes everything above. Constants in `starlink.js`: `MESH_REFRESH_S = 120` (simulated seconds), `ROUTE_REFRESH_S = 0.5` (real seconds), `SLOW_MOTION = 100` (1 ms of signal takes 0.1 s on screen), `TRIP_DIM = 0.45` (swarm opacity while a trip is on), `TRIP_VIEW_DISTANCE_KM = 2.8 * 6378.1`.

- [ ] **Step 1: Load** `data/ground-stations.json` with the snapshot in `load()`; create the route view once and add its group to the scene.
- [ ] **Step 2: Update loop.** With a trip on: recompute station and endpoint positions from `earthFixedBasis(jd, frame)` (frame = the layer's `equatorOfDateInScene(epochJd)`); rebuild the mesh when none or `|jd − mesh.jd| · 86400 > MESH_REFRESH_S`; re-run `findRoute` when `ROUTE_REFRESH_S` of real time has passed and jd changed; rebuild `routeLegs` every frame from the current positions so lines follow the satellites; copy the layer transform onto `view.group`; `hideOccludedLabels(camera)`.
- [ ] **Step 3: Trips on the card.** `card().steps` lists `TRIPS` (`label`, `note`, `current` = this trip on); picking the current one turns trips off. Picking a trip: dim the swarm to `TRIP_DIM`, `controller.focus('earth', { dir, distanceKm: TRIP_VIEW_DISTANCE_KM })` with `dir` the scene direction of the midpoint of start and destination (frame → scene through the layer quaternion).
- [ ] **Step 4: Send.** `controls: [{ label: 'Signal', options: [{ label: sending ? 'Sending…' : 'Send', active: sending, select }] }]`, shown only when a trip is on and a route exists. Send stores `wasPaused`, pauses the clock, freezes the legs, advances `elapsedMs += dt * 1000 / SLOW_MOTION`, moves the pulse with `pulseAt`, holds 0.6 s at the destination, then restores `clock.paused = wasPaused`. `cancelSend()` does the restore immediately; called on trip change and in `stop()`.
- [ ] **Step 5: Card content with a trip on.** `cardKey()` = `[trip, sending, !!route].join('|')`. Facts: From, To, Ground stations (`250 operating`), Lasers (`3 per satellite`). Legend: colour key rows (Radio · dish and ground station links; Laser · between satellites; Fibre · on the ground, estimated; Ground stations · approximate sites) without toggles. `liveRows()`: Radio up `km · ms`; Lasers `n hops · km · ms` or `none needed`; Ground station name; Radio down; Fibre (estimate) `~km · ~ms`; Total `ms`; while sending, Signal `x of y ms`; with no route, one row "Route: no satellite path right now". Description: the routing rule in one or two plain sentences, that the laser pairing is modelled and stations are approximate, and the credit "Ground stations: Starlink Insider and FCC filings, via juliensimon/starlink-ground-stations (CC BY 4.0)". Trips off: the card is as today plus the trip list.
- [ ] **Step 6: Docs.** README gets a line under the Starlink scenario and the data credit; `docs/scenarios.md` Starlink line: "…; trips show how a signal travels".
- [ ] **Step 7: Verify.** `npm test` → all pass. Start the app (`start.cmd` / the project's run route), open Starlink, try each trip and Send; check: route drawn and following satellites, far-side lines hidden, labels hide behind Earth, Send pauses and resumes, switching trip mid-Send and stopping the scenario restore the clock, shell toggles still work, no console errors.
