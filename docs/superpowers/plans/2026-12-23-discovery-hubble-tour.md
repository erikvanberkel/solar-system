# Discovery and Hubble Tour Implementation Plan

> Built in one session by the one who wrote it (superpowers:executing-plans).

**Goal:** a `discovery` scenario for STS-31 with a three-minute guided tour.

**Architecture:** pure flight logic in `src/astro/` (times, climb, orbit, what the doors, arm and
wings do when), models and scenery in `src/scene/`, shots in `src/tour/`. The launch scene is
split into what every launch shares and the rocket on it.

**Tech stack:** plain ES modules, three.js (vendored), `node --test`. Converters are dev tools
with their own dependencies, installed outside the repo.

**Spec:** `docs/superpowers/specs/2026-12-23-discovery-hubble-tour-design.md`

## Global constraints

- Voyager 1's tour looks and sounds the same after the split.
- The app needs no network and no new runtime dependency.
- Everything a tour shows follows from its time, so it can be paused and wound back.
- True scale; the tour is 180 s ± 1; captions at most 17 characters a second.
- Nothing is committed or pushed unless the user asks.

## Review focus

- Tour closed or replayed while its models load: nothing left behind, nothing loaded twice.
- Clock dragged to before the lift-off or after the landing in the scenario: no NaN, a card that says so.
- An upright phone: what a shot is about stays in the picture, above the caption.
- Seeking backwards: doors, arm, wings and Hubble return to where they were.
- A device short of memory: the ground of the second site is loaded at half the usual size there (first meant: one site freed before the other loads, which winding back would undo).

## Tasks

- [x] **1. Models.** `scripts/convert-shuttle-models.mjs` → `models/discovery.*` (with doors as
  separate meshes), `models/shuttle-tank.*`, `models/shuttle-booster.*`, `models/shuttle-arm.*`
  (in its joints), `models/hubble.*` (body, wings apart). Metres; +Y toward the nose, +Z out of the
  cargo bay, +X to starboard. Check: sizes against the published ones, and a look at each.
- [x] **2. The flight.** `src/astro/sts31.js`: `STS31` (event times), `discoveryOrbit`, `hubbleOrbit`,
  `doorsAt(jd)`, `armAt(jd)`, `wingsAt(jd)`, `hubbleOffsetAt(jd)`, `entryAt(jd)`. Tests: event times,
  height 611 to 615 km, inclination, over the pad at lift-off, over Edwards at the landing.
- [x] **3. The climb.** `src/astro/shuttleAscent.js`: `stackAt(s)`. Tests: each row of the press kit's
  table within 5 % in height and speed; on its back after the roll.
- [x] **4. Any launch site.** `src/astro/launchSite.js`: `createSite({ lat, lon, ground })`; pad 41, pad
  39B and Edwards; pictures fetched for the new two; `launch.js` split into `launchSite` scenery
  and the Titan. Check: Voyager's tests pass, and its lift-off still looks the same.
- [x] **5. Discovery in the scene.** `src/scene/discovery.js` (doors, arm, Hubble, wings) and
  `src/scenarios/discovery.js` with card, steps, live rows and hotkey; registered in `main.js`.
- [x] **6. The tour.** `src/scene/shuttleLaunch.js`, `src/scene/entryGlow.js`, `src/scene/skyPicture.js`,
  `src/tour/discovery.js` (shots) and `src/tour/discoveryTour.js` (scenery). Tests as Voyager's:
  length, captions, what is in the picture on three screens, camera out of the ground, figures.
- [x] **7. Sound.** `scripts/build-tour-sound.py` and `tour-lines.mjs` take the tour's name;
  `sounds/discovery-tour.*`. Test: the recording speaks the captions.
- [x] **8. Words and a last look.** README, `docs/scenarios.md`, credits; a real playthrough;
  review of the whole change.
