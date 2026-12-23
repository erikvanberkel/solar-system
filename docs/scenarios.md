# Scenarios

What is built, what is lined up, and ideas not yet looked into. Tick an item when
it ships and move it to **Built**.

## Built

- [x] **Voyager 2** — launch to today, flybys of Jupiter, Saturn, Uranus and Neptune; shares
  Voyager 1's code, model and views.
- [x] **Voyager 1** — launch to today, Jupiter and Saturn flybys, follow and on-board views.
  Has a guided tour: three minutes with a narrator and captions, from the rocket launch to
  today.
- [x] **Discovery and Hubble** (STS-31, April 1990) — Hubble lifted out of the shuttle's cargo
  bay and let go, the way home through the glowing air, and Hubble where it is today. Has a
  guided tour: three minutes, from the launch at pad 39B to today.
- [x] **Cassini** — launch to the plunge into Saturn: four gravity assists, then 294 orbits,
  127 Titan flybys and the dives through Enceladus's plume and between the rings and the
  planet. Added Titan, and a scale of its own for Saturn's system.
- [x] **International Space Station** — where it is now, at its real size above Earth;
  orbital sunsets and sunrises, the view down from on board.
- [x] **MESSENGER** — launch to the crash into Mercury on 30 April 2015: flybys of Earth,
  Venus (twice) and Mercury (three times), then 4,105 orbits from March 2011, sinking to
  25 km above the surface in 2014 and lower still at the end. The first scenario at
  Mercury: added a scale of its own for Mercury's surroundings, and tracks that follow an
  orbit between their samples, so four thousand orbits fit in a sample or two each.
- [x] **New Horizons** — launch to today: Jupiter, the Pluto flyby of July 2015 (its closest
  pass, Charon, Pluto in front of the Sun) and Arrokoth. Added Pluto and Charon, and a
  scale of their own for Pluto's system.
- [x] **Juno** — launch to today: the Earth flyby, arrival at Jupiter, some ninety long
  orbits over its poles, and the flybys of Ganymede, Europa and twice Io. As flown up to
  23 November 2026 in the bundled copy, JPL's plan after that, to September 2028.
- [x] **Curiosity** — launch to its latest drive: the flight to Mars, the landing in Gale
  crater, and 39 km of its real route up Mount Sharp, sol by sol. The first scenario on a
  planet's ground: added the craters' detailed ground set into Mars's globe, a scale of
  its own for Mars, a camera that stands on the ground, and a clock a scenario can steer
  (the light is held at mid-afternoon while it runs fast).
- [x] **Parker Solar Probe** — launch to today, seven Venus flybys, the loops past the Sun
  down to 6.2 million km above its surface at 191 km/s.
- [x] **Starlink** — the constellation around Earth; orbit groups can be switched on and off;
  trips show how a message travels by radio, laser and fibre.
- [x] **Perseverance** — launch to its latest drive: the landing in Jezero crater, the
  lake floor, the delta, and the climb over the crater's rim. Shares Curiosity's code.
- [x] **Webb** — separation to L2, unfolding on its real timeline.
- [x] **Artemis I** — Orion's as-flown path out past the Moon, half a lap of the distant
  retrograde orbit and home; a simple Orion model made for the app.

## Next up

Nothing is lined up: the next one comes from the ideas below, once it has been assessed
against what the app already has.

## Ideas, not yet assessed

Not checked for models or fit; where data was checked, it says so.

- [ ] **Apollo 11** (July 1969) — to the Moon and back. Checked December 2026: JPL
  Horizons has only the spent S-IVB stage, not the command module, so the crew's own
  path is not available there. Skipped until a usable trajectory turns up.
- [ ] **Pioneer 11** (April 1973) — Jupiter (December 1974), then the first flyby of Saturn
  (September 1979). Horizons covers it from launch. Could share Voyager's code.
- [ ] **Galileo** (October 1989) — Venus, Earth twice, the asteroids Gaspra and Ida, the
  probe into Jupiter (December 1995), eight years in orbit and the plunge in September
  2003. Horizons covers all of it. Overlaps Juno; needs asteroids.
- [ ] **Rosetta** (March 2004) — to comet 67P, Philae's landing (November 2014) and the end
  on the comet (September 2016). Horizons covers all of it. Needs comets.
- [ ] **Europa Clipper** (October 2024) — Mars flyby (March 2025), Earth flyby (December
  2026), Jupiter in 2030. Past today Horizons has only the planned path.

## Would unlock more

Things the app lacks that several scenarios above run into.

- More moons: Miranda and the other major moons are now in the app. Still open:
  Voyager 1's Titan pass (1980) is not hung on the app's Titan yet.
- Uranus's rings: Voyager 2 (still open).
- Small bodies: Arrokoth, which New Horizons passed in 2019 and the app does not draw.
- A rocket ascent from the ground: Webb, Artemis I and Apollo start past it. Voyager 1's
  guided tour has one from Cape Canaveral (`src/scene/launch.js`), to build on: it needs
  their own rockets, and for Webb the ground round Kourou.
- Guided tours for the other scenarios: the player is there (`src/tour/`), each needs its
  own shots and captions.
