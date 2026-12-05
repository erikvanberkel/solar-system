# Mars rovers: Curiosity and Perseverance (design)

Approved 2026-12-05 ("ok" to this document, after the review's question was answered).

## Intent

Add the Mars rovers as scenarios: the flight from Earth, the landing, then the drive
across the crater floor, followed from launch to the latest drive NASA has published.
The user's words, in order: "Or the rovers to mars" (offered instead of Pioneer 11),
"rovers with the detailed patches", "1" (watch the drive from above, not down at the
rover) and "1" (a detailed patch set into the globe). They did not say why. The app's
habit is real data shown honestly, and that holds here too: what is measured, what is
drawn larger than life and what is adjusted to fit is kept apart on screen.

## What exists today

- **Mars** is a globe of 3396.2 km × 3376.2 km (`src/data/bodies.js`), a 128 × 64
  segment sphere (`src/scene/planet.js`) turned by the IAU rotation model
  (`src/astro/rotation.js`). It is painted with Solar System Scope's map (CC BY 4.0):
  8192 px wide on computers and 2048 px on phones, about 2.6 km per pixel at its
  sharpest. Its local `+X` axis is the prime meridian and `+Y` the pole, and 90°E lies
  on `−Z`, as `src/astro/earthFixed.js` does it for Earth. Gale crater falls where it
  should on the map (checked by eye at 137.8°E, 5.4°S); Jezero has not been checked.
  Phobos and Deimos are drawn at their true distances: Mars has no system scale of its
  own in `src/scale.js`.
- **Spacecraft scenarios** share `src/scenarios/common.js` (auto pace, camera hold,
  following a craft, View and Facing controls, milestone steps) and `src/astro/flight.js`
  (a flight from JPL Horizons tracks, hung on the app's planets). `orbiter.js` is the
  pattern for two scenarios sharing code (Cassini, Juno and MESSENGER are one scenario
  with three missions). Scenarios are registered in launch order in `src/main.js`, each
  with a hotkey. A card's steps carry an `id` for links (`?scenario=…&step=…`).
- **Camera** (`src/camera/controller.js`): it orbits the focus, which sits at the scene
  origin (the origin floats with the focus). Its up is fixed to scene `+Y`. The closest
  it gets is 1.05 × the focus's radius, and flights between bodies keep 1.1 radii clear
  of every body. A first-person mode exists. The near plane is 1 m, with a logarithmic
  depth buffer; one scene unit is 1,000 km.
- **Spacecraft models** are converted from NASA 3D Resources into the app's own format
  (`scripts/convert-*-model.mjs`); `scripts/build-orion-model.mjs` builds one from
  published dimensions instead.
- **Texture store** (`src/scene/textures.js`): it loads maps off the main thread and
  never loads one larger than the device allows (4096 px on phones and tablets).

## Data found

- **Flight to Mars:** JPL Horizons has Curiosity (MSL, `-76`): the cruise from
  26 Nov 2011 15:52 UTC to entry, the entry, descent and landing (EDL) to
  6 Aug 2012 05:19, then the landing site. It has Perseverance (Mars 2020, `-168`):
  the cruise from 30 Jul 2020 12:53 UTC, then `edl-landed` from 17 Feb 2021. Neither
  has the drive.
- **The drives:** NASA's mission maps (MMGIS) publish each rover's waypoints and path
  as GeoJSON:
  `https://mars.nasa.gov/mmgis-maps/{MSL,M20}/Layers/json/{MSL,M20}_{waypoints,traverse}.json`.
  Each waypoint has its sol, latitude, longitude, height above the geoid, heading,
  roll, pitch and distance driven so far.
  - Curiosity: 1,394 waypoints and 27,052 path points, to sol 5093 (about
    4 Dec 2026); 38.4 km driven over an area of 5.7 × 14.1 km, climbing 1,066 m.
  - Perseverance: 708 waypoints and 36,661 path points, to sol 2022 (about late
    October 2026); 45.3 km driven over 13.8 × 4.7 km, climbing 800 m. Its path
    segments also carry the spacecraft clock at the start and end of each drive.
- **Detailed maps (USGS, public domain; HiRISE images by NASA/JPL/University of
  Arizona):** single GeoTIFFs on S3 that can be read in parts (HTTP ranges). Each
  label gives an equirectangular projection on a 3396.19 km sphere.
  - Gale: *MSL Gale Merged DEM 1m* v3, 3.9 GB, covering 5.10–4.13°S and
    137.12–137.68°E. *MSL Gale Merged Orthophoto Mosaic 25cm* v3, 50 GB, greyscale,
    covering 5.25–4.07°S and 137.09–137.85°E. There is also a colour HiRISE
    cloud-optimised mosaic, `MSL_Gale_HiRISE-LRGB_78quads_sharp_cog.tif`, 1 GB, of
    unknown coverage.
  - Jezero: *Mars 2020 TRN HiRISE DTM Mosaic* (1 m, 1.8 GB) and *HiRISE
    Orthorectified Image Mosaic* (25 cm, 7.4 GB, greyscale). Both cover 18.307–18.669°N
    and 77.223–77.584°E. That misses the westernmost ~300 m of Perseverance's drive
    (77.218°E, on the crater rim). The *CTX DTM Mosaic* (20 m) and *CTX ortho mosaic*
    (6 m, 36 MB) cover 18.21–18.72°N and 77.160–77.699°E, which is the whole crater.
  - All of Mars: *Mars MGS MOLA – MEX HRSC Blended DEM Global 200m v2*, 11.4 GB, also
    readable in parts. It is the coarse ring's heights (see The patch). The MOLA-only
    463 m version (2.1 GB) is a fallback.
- **Models:** NASA 3D Resources (GitHub) has "Curiosity Rover (MSL)" and "Mars 2020
  Perseverance Rover", along with Ingenuity and the MER rovers. It has no cruise stage
  or aeroshell.

## Goals

- Two scenarios, **Curiosity** and **Perseverance**, each from launch to the last drive
  in its bundled data: the flight to Mars along JPL's trajectory, the landing at the
  real site, then the drive.
- Each drive shown on a **detailed patch** of its crater: a 3D surface with real relief,
  about 2.4 m per pixel (4.9 m on phones). Around it, a coarser ring of real heights
  reaches out to the crater's rim, so the whole crater sits at its true depth. Mount
  Sharp rises 5 km over Curiosity. Patch and ring together blend into the globe at the
  rim, in colour and in height. The rover's whole route is drawn on the patch.
- The rover where NASA's data puts it, sitting on the ground and heading along its
  path. It is drawn at real size up close and enlarged as the camera pulls back, so it
  stays visible, and the card says by how much.
- A camera that follows the rover from tens of metres up to the whole solar system:
  never below the ground, turning with Mars so the landscape keeps still on screen.
- When time runs fast, the light at the rover holds at mid-afternoon, so the ground
  does not flicker between day and night.
- Milestones as steps, each with an id for links, and the card's usual live rows.

## Non-goals

- **Detail down at the rover** (the other option): a sharp 25 cm strip along the drive,
  3D rocks, riding along at mast height with a crisp view. This can be added to the
  same patch later. An on-board view is offered, but its ground is soft and the card
  says so.
- Spirit, Opportunity, Sojourner, Ingenuity's flights and the sample depot. The code
  should not rule them out, but they are not built now.
- Relief for the rest of Mars.
- A Martian sky: from the ground the sky stays black with stars, as everywhere else
  in the app.
- Moving parts: no turning wheels, arm or mast.
- Fetching anything while the app runs. As with every other scenario, copies are
  bundled and refreshed by scripts.

## Anti-goals

- A patch that looks like a grey stamp on a red planet, or that has a visible cliff
  at its edge from the usual viewing heights.
- The camera going under the ground, or the landscape whirling or strobing while time
  runs fast.
- Any change to how free roam or the other scenarios behave. New camera behaviour
  applies only while a rover is in focus.
- Adjusted ground passed off as real. The only invented heights are the band at the
  rim where the ring eases into the globe, well away from the drives. The only bent
  path is the end of the descent (see The flight to Mars).

## Approaches considered

How close to the ground (asked first):
1. **From above (chosen).** One sharp map per crater, about 2.4 m per pixel, with
   real heights. You watch the route and the climbs from a few hundred metres up and
   higher; close in, the ground goes soft. It needs roughly 15–25 MB of maps per crater.
2. **Down at the rover.** All of option 1, plus a 25 cm strip about 200 m wide along
   each drive, loaded piece by piece. That adds roughly 50–70 MB per rover, the app
   cannot yet load in pieces, and it is about twice the work. Left for later.

How the surface is built (asked second):
1. **A patch on the globe (chosen).** A height-mapped surface fixed to Mars at the
   landing site and turning with it. The globe is hidden under it and the edges blend
   in. The zoom from the rover out to the solar system stays continuous, as it is
   everywhere else in the app.
2. **A separate surface scene.** A flat piece of ground of its own, entered on
   landing. The ground is simpler to build, but the zoom out to Mars and beyond breaks,
   and the Sun, Earth and Phobos in the sky need their own handling.
3. **Relief for all of Mars**, with the patches set into it. This is the most faithful
   (Gale's floor at its true depth), but a far bigger job whose gain shows mostly from
   orbit.

How the patch meets the globe (asked third, after the review). A 20 km patch runs from
the floor up onto Mount Sharp (Gale) or up to the rim (Jezero). Whatever height it is
set at, its opposite edges end up 500–700 m off the globe.
1. **Real heights out to the crater rim (chosen).** A coarser ring from the global
   200 m height map surrounds the patch. The crater sits at its true depth, no lift is
   needed, and the blend into the globe happens at the rim, where the heights roughly
   match anyway. It costs one more data source and a ring mesh.
2. **Flatten the regional slope toward the edges.** Cheap, but the climb up Mount
   Sharp looks smaller and bent near the edges.
3. **Accept a ramp or trench round the patch.** The cheapest, but the edge shows.

## The design

### Two scenarios, one rover module

`createRoverScenario(deps, mission)`, after the pattern of `orbiter.js`, with
`curiosity.js` and `perseverance.js` giving what differs: ids, name, hotkey, colour,
data, model, patch, facts, milestones and backdrop. They are placed by launch date in
`src/main.js`, the README and `docs/scenarios.md`: Curiosity (Nov 2011) after Juno,
and Perseverance (Jul 2020) after Starlink. *My call:* hotkey `U` for Curiosity and
`B` for Perseverance (after the Octavia E. Butler landing site); `b d f u y` are free.

### The flight to Mars

- The cruise follows the Horizons track through `createFlight`: an Earth departure,
  then a Mars encounter.
- Mars gets a **scale of its own** in `src/scale.js`, like Mercury's: true out past
  Deimos (about 25,000 km), then growing ever more slowly. The approach, entry and
  landing are shown as they were, and Phobos and Deimos stay where they are now.
- EDL comes from Horizons' own EDL track, down to the landing site. That track cannot
  end on the drawn site as it stands. The app turns Mars on UTC taken as TT, about 69 s
  late, which is about 17 km at the equator. The squashed globe also puts its map's
  latitudes a few km off true ones (about 2 km at Gale and 6 km at Jezero). So the last
  part of the descent is bent onto the drawn site, and the card says the descent is
  adjusted to fit. *Builder:* where the bend starts (high enough that it is gentle).
- During cruise the craft is a **simple cruise stage and aeroshell made for the app**
  (as Orion was): a disc about 4.5 m across over a 70° cone. Both rovers flew the same
  design. It is drawn enlarged, as the other spacecraft are. At touchdown the rover
  model takes over. The sky crane is not modelled.

### The patch

- **Extent:** a lat/lon box around the drive's area with a margin, about 20 × 20 km.
  It is one texture: 8192 px on computers and 4096 on phones, through the texture
  store, like a planet's high-resolution map. *Builder:* the exact box (keep it inside
  the data; for Jezero the CTX data covers the west).
- **Picture:** the HiRISE greyscale gives the detail, and the colour is taken from the
  globe's own map around it. The patch then matches what surrounds it, and Gale and
  Jezero are treated alike. Gaps in the mosaics are filled from the coarser data (CTX
  for Jezero, the global map otherwise). *Builder:* whether Gale's colour mosaic is
  worth using where it covers.
- **Heights:** from the 1 m DEMs, thinned to a grid of about 1,000 × 1,000 points
  (about 20 m apart) on computers, and fewer on phones. They are true heights above
  Mars's mean level (the areoid), laid on the drawn globe, so Gale's floor lies about
  4.5 km below the globe's surface and Jezero's about 2.5 km. Nothing is lifted.
- **The ring:** around the patch, a coarser surface of real heights from the global
  200 m height map reaches out past the crater's rim. For Gale (154 km across, with the
  patch north-west of Mount Sharp) that is roughly 90 km from the crater's centre; for
  Jezero (45 km), roughly 35 km. Where the two meet, the patch's heights take over from
  the ring's. Past the rim, across a band of several km, the ring's heights ease onto
  the globe; that band is the only ground made up to fit. The ring's picture is the
  sharpest data covering each place: the USGS mosaics where they reach (the Gale
  orthophoto, the Jezero CTX mosaic), the globe's map beyond. It is coloured like the
  patch, and the detailed picture fades into it. *Builder:* the ring's extent and
  resolution (about 4096 px across, and a few hundred points of height each way, are a
  starting point), the band's width, and the difference between the areoid and the
  drawn ellipsoid (a few hundred metres, absorbed by the band).
- **Fitting to the globe:** the globe's surface is hidden under the patch and the ring.
  The 128-segment sphere sags up to ~1 km between its vertices, so the ring's outer edge
  would float above it. Mars's globe is therefore drawn finer (about 512 × 256), and the
  ring carries a skirt hanging down at its edge.
- **Precision:** the vertices of the patch and of the ring are relative to their own
  centres. They are placed each frame from a double-precision position, the way the
  floating origin places everything else.
- **Lifetime:** a rover's patch and ring are loaded when its scenario starts and
  released when it stops. In free roam Mars is as it is today.
- **Lighting:** normals from the heights, lit by the Sun like the planets. The HiRISE
  picture carries its own shading as well, which is accepted.

### The rover on the ground

- **Place:** from the waypoints and the path's points. On sols in between, it stands
  at its last waypoint. Its height is taken from the patch (so it sits on the drawn
  ground, not at the file's elevation, which may differ by metres). Its heading comes
  from the path, and its tilt from the ground under it.
- **Time:** sol numbers turn into UTC by the Mars24 algorithm (Allison & McEwen; NASA
  GISS), checked against each landing (sol 0). On a slow clock a sol's drive takes up
  the local afternoon: from the spacecraft clock for Perseverance, and a set window
  for Curiosity.
- **Size:** real size within about 100 m of the camera, then enlarged so it stays a
  readable size on screen. The card says "Drawn: real size" or "Drawn: N× real size".
- **The route:** drawn just above the ground. The part already driven by the clock's
  date is brighter, and the rest is fainter, like the flown and planned parts of other
  paths.

### Time and light on the surface

- **Auto pace:** about a month per second in cruise, slowing near Mars. EDL runs at
  close to real time ("seven minutes of terror"). On the surface the pace keeps the
  rover's progress even on screen, so stretches where it stood still for months pass
  quickly. The whole drive takes about two to three minutes on screen. *Builder:* the
  numbers.
- **Holding the light:** whenever the clock runs fast enough that the Sun would race
  across the sky (faster than about an hour a second), time at the rover moves a whole
  sol at a time. The local time stays at mid-afternoon, and the rover glides along its
  path in between rather than hopping. Slower than that, days and nights pass as they
  are. *Builder:* how this sits with the shared clock (the world is computed before
  scenarios update, so a correction made in `update` would be a frame late).

### The camera with a rover in focus

- It orbits the rover with **up along the local vertical**, so dragging feels like
  walking round it. It is never lower than a few metres above the patch. The zoom runs
  from tens of metres out to the whole system.
- It **turns with Mars**, so the ground stays put on screen, as `createCameraSwing`
  holds a planet in place for orbiters.
- *My call:* both of these hold near Mars only. Beyond a few Mars radii they blend back
  to today's camera, with ecliptic north up and no turning. Otherwise, from far out,
  the ecliptic would show tilted and the planets and stars would wheel round the
  screen once a sol (a full turn every ~20 s under auto pace).
- **Flights to the rover** must be let through Mars's 1.1-radius keep-out (see
  `pushOutside`).
- **On board:** at mast height (about 2 m), facing Ahead, the Sun or Earth. The ground
  is soft there, and the card says so.
- All of this applies only while a rover is in focus. Everything else keeps today's
  camera.

### The card

- **Facts:** launched (date, rocket), landed (date, site), mass, size, power (a
  plutonium generator, MMRTG), drawn (real size, or N×).
- **Live rows:**
  - In cruise: mission time, from the Sun, speed, from Mars, from Earth, signal takes,
    next stop.
  - On the surface: sol, local time at the rover, driven so far (km), height above
    Mars's mean level (from the file), climbed since landing, from Earth, signal takes.
- **Controls:** View (Follow / On board), Facing on board, Clock (Auto pace).
- **Steps** (each with an `id`; drafted from memory, so the builder checks each date
  against NASA's mission pages and the waypoint file):
  - Curiosity: launch (26 Nov 2011); landing at Bradbury Landing (6 Aug 2012);
    Yellowknife Bay and the first drill hole, where an old lake could have supported
    life (Feb 2013); the foot of Mount Sharp (Sep 2014); Murray Buttes (2016); Vera
    Rubin Ridge (2017–2019); the clay unit, Glen Torridon (2019–2020); the sulfate unit
    (2022); Gediz Vallis channel and the sulfur crystals (2024); the boxwork (2025);
    the latest drive.
  - Perseverance: launch (30 Jul 2020); landing at Octavia E. Butler Landing
    (18 Feb 2021); Ingenuity's first flight, told on the card but not drawn
    (19 Apr 2021); the first sample (Sep 2021); the delta front and the sample depot
    (Dec 2022–Jan 2023); Cheyava Falls (Jul 2024); the climb onto the crater rim
    (Dec 2024); Witch Hazel Hill (2025); the latest drive.

### Files

- `data/curiosity.json` and `data/perseverance.json`: the Horizons tracks, the events
  (launch, entry, landing) and the drive (waypoints and a thinned path).
- Per crater, the patch (picture at 8192 and 4096, and heights) and the ring (picture
  and heights). *Builder:* where they go and the height format (a 16-bit PNG or raw
  binary).
- The models: two rovers converted from NASA 3D Resources, plus the cruise craft built
  by a script.
- Scripts in `scripts/` that refresh each of these. The patch builder reads parts of
  the USGS GeoTIFFs. *Builder:* the tool (a dev-only package or Python are fine; the
  app itself gets no new dependencies).
- README sections for both scenarios, with sources and credits (USGS, NASA/JPL/
  University of Arizona for HiRISE, NASA/JPL-Caltech for the drives and models), and
  `docs/scenarios.md` moved to Built.

## Constraints

- A static, offline app: three.js is vendored, there are no runtime dependencies, and
  the development machine runs Windows. Scripts are Node, as the others are.
- Phones and tablets: maps of at most 4096 px, and a lighter height grid.
- Tests (`node --test`) cover the pure logic: sols to UTC, a place on Mars to the scene
  (agreeing with the globe's map, as `earthFixed.test.js` does for Earth), the rover's
  place and heading at a time, sampling the heights of the patch and the ring (and
  their ease onto the globe), auto pace, holding the light, and the milestones.

## Risks

- **The global map against the ring:** Gale lines up by eye; Jezero is unchecked. A
  mismatch of a few km would show where the ring meets the globe. Check it first.
- **Reading the GeoTIFFs** (compression, tiling) decides the patch tool. Try a small
  read early.
- **The shared camera** gains new behaviour; it must stay switched off unless a rover
  is in focus.
- **Memory on phones:** a 4096 patch and a ring picture on top of the existing maps.
