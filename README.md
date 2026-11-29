# Solar System

A photo-real 3D solar system that runs in your browser: the Sun, the eight planets and
the Moon, at their real positions for the date shown. Fly to any body, look at it up
close, then zoom out to see where it sits among the others. A switch turns the whole
system smoothly into **true scale**.

## Running it

Browsers won't load the 3D code and textures from a double-clicked `index.html`, so
the folder has to be served by a small local web server:

- **Windows:** double-click `start.cmd`. It starts a server (Python, or Node.js as a
  fallback) and opens http://localhost:8000. Close the window to stop it.
- **Any system with Python:** `python -m http.server 8000` in this folder, then open
  http://localhost:8000.
- **Any system with Node.js:** `npx serve -l 8000 .`

Use a recent desktop Chrome, Edge or Firefox. Everything runs offline; nothing is
loaded from the internet.

## Controls

| Action | Mouse / keyboard |
|---|---|
| Rotate around the focused body | Drag |
| Zoom (from just above the surface out to the whole system) | Scroll wheel / pinch |
| Fly to a body | Click it, its label, or its name in the list · keys `1`–`8`, `M` for the Moon |
| Whole system | `0` or **Overview** |
| Start / stop the Starlink scenario | `S` or **Starlink** in the list |
| Pause / play | `Space` |
| Slower / faster (past zero runs time backwards) | `,` / `.` |
| Jump to the current date and time | **Now** |
| Viewable ↔ true scale | `T` or the **Viewable / True scale** switch |
| Labels / orbit lines | `L` / `O` |
| Hide the interface | `H` |

## The two scales

- **Viewable** (default): planets keep their true sizes relative to each other, but
  distances are compressed and the Sun is shrunk so you can actually see everything.
- **True scale**: every size and distance is real. Up close the focused body keeps its
  size on screen while everything else rushes away; from the overview the planets
  spread out to their real distances and the Sun shrinks to a bright point. Labels and
  orbit lines keep the planets findable.

## Scenarios

Scenarios are set-pieces on top of the free-roam solar system, started from the
**Scenarios** section of the list. One runs at a time.

- **Starlink:** every tracked Starlink satellite (10,578 in the bundled snapshot) as a
  dot on its real orbit around Earth, coloured by how steeply the orbit is tilted and
  dimmed inside Earth's shadow. Starting it flies to Earth and sets the clock to now at
  1 minute per second. The dots are far larger than the real satellites. Click one of
  the four orbit groups in the card to hide or show its satellites.

  The positions come from a snapshot of [CelesTrak](https://celestrak.org) tracking
  data, stored in `data/starlink.json`, so the app stays offline. On the snapshot date
  each satellite is within about 10 km of the full tracking model. Days later the
  orbits are still right but each satellite has drifted along its orbit, and the
  constellation is always the one from the snapshot date, whatever the clock says.
  `npm run fetch-starlink` downloads a fresh snapshot.

## What's realistic

- Planet positions from JPL's approximate planetary elements (accurate to well under a
  degree for 1800–2050), the Moon from a low-precision lunar theory.
- Axial tilts and rotation from the IAU rotation models: Earth's lit side matches the
  real time of day, Uranus rolls on its side, the Moon is tidally locked.
- Animated Sun with granulation, limb darkening, corona and bloom.
- Earth with terrain relief, glinting oceans, drifting clouds, city lights on the night
  side and a blue atmosphere; hazy Venus, thin Martian atmosphere, flattened gas giants.
- Saturn's rings with the planet's shadow across them and their shadow on the planet.
- 8K textures load automatically for the body you fly to.

## Development

- `npm test` runs the unit tests (Node 18+, no dependencies to install).
- `node scripts/fetch-textures.mjs` re-downloads the textures.
- `node scripts/fetch-starlink.mjs` refreshes the Starlink snapshot.
- `window.sim` in the browser console exposes the running simulation for debugging.
- three.js 0.187.0 is vendored in `vendor/three/`; there is no build step.

Code layout: `src/astro/` (time, ephemeris, rotation; pure and tested), `src/scale.js`,
`src/camera/` (flights, controller), `src/scene/` (rendering), `src/ui/` (overlay),
`src/data/bodies.js` (facts and settings), `src/scenarios/` (the scenario switcher and
each scenario; a scenario is `{ id, name, anchor, start, stop, update, card, liveRows }`).

## Credits

- Planet, Sun, Moon, ring and Milky Way textures: [Solar System Scope](https://www.solarsystemscope.com/textures/),
  licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (based on NASA imagery).
- Earth normal and specular maps: three.js examples (NASA-derived).
- Orbital elements: E. M. Standish, JPL, "Approximate Positions of the Planets".
- Starlink orbital data: [CelesTrak](https://celestrak.org).
- Rotation models: IAU Working Group on Cartographic Coordinates and Rotational Elements.
- Rendering: [three.js](https://threejs.org) (MIT).

See `textures/CREDITS.md` for details.
