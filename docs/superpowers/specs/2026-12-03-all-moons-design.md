# All known moons — design

Approved 2026-12-03 ("ok" to the proposal this document writes down).

## Intent

Put every known moon of the planets and Pluto into the app, and make each one
reachable, without the list on the left growing to hundreds of rows and without the
3D view filling with names and lines. The user's words: "Add all known moons in the
solar system. Figure out how to add them to the UI without clogging it." They did
not say why; the app's habit is real data shown honestly, so what is measured, what
is estimated and what is imagined is kept apart on screen.

## What exists today

- Six moons: the Moon, Io, Enceladus, Titan, Triton, Charon. Each is a hand-written
  entry in `src/data/bodies.js`, a row in the list, a globe with a map, a label and
  an orbit line. Their motion is in `src/astro/moons.js` (the Moon's in
  `ephemeris.js`), and scenarios rely on where they are.
- The list (`src/ui/ui.js`) is one button per body, then the scenarios: 26 rows,
  which already fills the height of a laptop screen.
- The Viewable scale keeps planets full size and squeezes distances from the Sun;
  neighbouring planets end up 400,000–700,000 km apart. Moons are shown at their
  true distance from the planet, except in Saturn's system and Pluto's, which have
  a squeezed scale of their own (`src/scale.js`).

## Data found

- **Orbits:** JPL's "Planetary Satellite Mean Elements" table
  (https://ssd.jpl.nasa.gov/sats/elem/), 460 moons: Saturn 292, Jupiter 115,
  Uranus 29 (Puck is listed twice), Neptune 16, Pluto 5, Mars 2, Earth 1. For each:
  size and shape of the orbit, its tilt, where the moon was at a stated date, how
  long one lap takes, and how fast the orbit itself turns. Three reference planes
  are used (the ecliptic, the planet's equator, and a "Laplace" plane whose pole
  the table gives).
- **Sizes:** JPL's physical-parameters table has a measured radius for 46. For the
  rest, Wikipedia's "List of natural satellites" gives a radius estimated from
  brightness, and the family each outer moon belongs to (for Saturn: Norse, Inuit,
  Gallic).
- **Discovery:** JPL's discovery table (https://ssd.jpl.nasa.gov/sats/discovery.html)
  has the year and discoverer for all 460.
- **Maps:** NASA 3D Resources (the source of the app's Io map) has global maps of
  Phobos, Deimos, Europa, Ganymede, Callisto, Mimas, Tethys, Dione, Rhea, Iapetus,
  Miranda, Ariel, Umbriel, Titania and Oberon. No other moon missing from the app
  has one there.

## Goals

- All 460 moons exist in the app: each can be found in the list, flown to, and has
  a card.
- The list is no longer than today when nothing is opened, and never grows by more
  than about a dozen rows.
- The 3D view shows no more names and lines than today (fewer, from far off)
  unless the user is inside a planet's system, and even there the small moons stay
  quiet.
- Every moon is on its real orbit, and at roughly its real place along it for any
  date from 1975 to 2035 wherever that place can be pinned down.
- The moon counts on the planets' cards come from the same data, so they always
  match what the list holds.

## Non-goals

- Moons of other dwarf planets and of asteroids (Eris, Haumea, Makemake, …): those
  bodies are not in the app.
- Maps or true shapes for mid-sized moons that have been photographed but have no
  ready map (Hyperion, Phoebe, Proteus, Amalthea, Janus, …). They are small moons
  in this pass; possible later.
- New keyboard shortcuts, new scenarios, links straight to a moon.
- Exact positions for small moons (see Motion).
- A search across all planets at once.

## Anti-goals

- A list or a view that shows 292 of anything at once without being asked.
- A made-up rock passed off as what a never-photographed moon looks like, or an
  estimated size shown as a measurement.
- Any change to where the six existing moons are, or to how the scenarios play.
  (When their names and rings show does change: see The 3D view.)

## Approaches considered

For the list:

1. **Planets fold open (picked; the user approved the proposal).** Planets only,
   each with its moon count; an opened planet shows its major moons, the rest
   behind one row that unfolds into a short scrolling list with a filter.
   Browsable, and short until asked.
2. **One search box.** Shortest, but nobody can browse what they cannot name, and
   most of these moons are called things like S/2019 S 41.
3. **Moons listed on the planet's card.** Keeps the left list as it is, but a
   running scenario replaces the card of the body it plays around, so Saturn's
   moons would vanish during Cassini.

For the 3D view:

1. **Two tiers (picked).** Twenty-one major moons are full bodies as today. The
   other 439 are dots with no name until pointed at.
2. **Everything a full body.** 460 name tags and orbit lines; Saturn would be a
   ball of wool.

## Design

### Two tiers

**Major moons (21):** the Moon; Phobos, Deimos; Io, Europa, Ganymede, Callisto;
Mimas, Enceladus, Tethys, Dione, Rhea, Titan, Iapetus; Miranda, Ariel, Umbriel,
Titania, Oberon; Triton; Charon. These are the round moons plus Mars's two (so that
Mars has something to open). Fifteen are new. Each new one is a globe with its NASA
map, a label and an orbit line, behaving as the existing moons do: it keeps one
face to its planet and darkens in its planet's shadow. Phobos and Deimos are drawn
as stretched globes with their three measured radii, as Io and Enceladus already
are.

**Small moons (439):** everything else.

### The list

```
 ● Sun
 ● Mercury        1
 ● Venus          2
 ● Earth          3     1 ▸
 ● Mars           4     2 ▸
 ● Jupiter        5   115 ▸
 ● Saturn         6   292 ▾
     Mimas
     Enceladus    e
     Tethys
     Dione
     Rhea
     Titan        n
     Iapetus
     + 285 more ▸
 ● Uranus         7    29 ▸
 ● Neptune        8    16 ▸
 ● Pluto          9     5 ▸
 SCENARIOS
 …
```

- A planet with moons shows their number and an arrow. Clicking the planet's name
  flies there, as now; clicking the arrow opens or closes its moons.
- One planet is open at a time. Flying to a planet or to one of its moons, by any
  route (list, label, key, scenario), opens that planet and closes the other. The
  user can close it again with the arrow; it stays closed until the focus moves to
  another system.
- An open planet lists its major moons, nearest first, then one row "+ N more"
  when it has small moons. Mars and Earth have none, so no such row.
- "+ N more" unfolds, in place, into a box about eight rows high that scrolls on
  its own: a filter field on top, then the small moons nearest first. Typing
  narrows the rows to names containing the text. Clicking a row flies there.

```
     − 285 more
     ┌────────────────────┐
     │ filter…            │
     │ Pan                │
     │ Daphnis            │
     │ Atlas              │
     │ Prometheus         │
     │ …                  ▒│
     └────────────────────┘
```

- Moons without a name are shown by their designation as astronomers write it:
  "S/2019 S 41" (JPL's table spells it `S2019_S_41`).
- When a small moon is in focus, its row is marked, and scrolled into view if the
  box is open; if the box is closed the "+ N more" row is marked instead.
- Typing in the filter must not trigger the app's keyboard shortcuts.
- The existing keys for moons (M, I, E, N, R, K) keep working whether or not the
  planet is open.
- On a phone the list starts folded as now; picking a moon folds it again.

### The 3D view

- **Major moons:** a moon's name and orbit line show only while the view is in
  its system: the focus is its planet, one of that planet's moons, or something
  near them such as a spacecraft passing through (the rule the orbit lines already
  use for "in a system"). Inside a system today's rules hold: a name gives way
  when it sits on top of its planet.
- That rule covers the six existing moons too, which changes today's look in one
  way: seen from far off, such as in the overview, the names and rings of Io,
  Enceladus, Titan and Triton no longer show beside their planets. Otherwise the
  overview would gain a dozen names and fifteen rings, seven of them stacked on
  Saturn (Claude's call).
- **Small moons** are drawn as faint marks with no label and no orbit line: a
  small open ring, about five pixels across, like the ring beside a named
  body's label but smaller and with no name. (A plain dot of a couple of pixels,
  the first idea, could not be told from a star once it was on screen; Claude's
  call.) They are called dots below. A planet's dots appear only while the focus is that
  planet or one of its moons, and fade out as the view pulls far back. The Labels
  switch hides them along with the names.
- Pointing at a dot shows its name beside it and its orbit as a faint line.
  Clicking it flies there. On a touch screen, tapping a dot flies there.
- A small moon in focus has its label and its orbit line, like a major moon.
- Up close a small moon is a lumpy grey rock at its size: one shared rough shape,
  turned differently for each moon. Its card says that it has never been seen up
  close and that the shape is made up.
- While a scenario is running the dots are hidden, so that the story stays about
  the spacecraft (Claude's call).

### Cards

A major moon's card is as today's moon cards: diameter, mass, gravity, rotation,
orbit, a written description, and the live rows.

A small moon's card shows only what is known, and says how it is known:

| Row | Example |
|---|---|
| Diameter | "about 3 km (estimated from its brightness)", or a measured value |
| Orbit | "1,436 days (around Saturn), backwards" |
| Distance from Saturn | average, and the live value below as today |
| Orbit shape | eccentricity and tilt |
| Family | "Norse group" where one is known |
| Discovered | "2019, announced 2025", with the discoverer |

No mass, gravity or temperature rows where nothing is known. The description is
put together from the data ("One of Saturn's outer moons, a captured body circling
backwards 24.5 million km out. It has never been seen up close; the shape shown is
made up."). The type line reads "Moon of Saturn".

The planets' "Moons" row is counted from the data.

### Motion

- A new data file, `src/data/moonCatalog.js`, built by `scripts/fetch-moons.mjs`
  (`npm run fetch-moons`) from the JPL tables, with sizes and families from
  Wikipedia where JPL has none. It is a module rather than a JSON file so that the
  app and the tests read it without a loading step. Like the other data files it
  is committed; the app never touches the network.
- Each moon follows a mean orbit: an ellipse in the table's reference plane, whose
  closest point and tilt direction turn steadily. The size and plane come from
  JPL's table. So does the shape (how oval, how tilted), except where the average
  shape over the fitted years follows the moon's positions better: the Sun pulls
  some outer moons' orbits far from the table's values (decided during the build).
- The table's lap times and turning rates are printed too coarsely to carry a moon
  across decades (Phobos's lap is given as 0.3187 days, which loses its place
  within a year), and JPL says the table is not meant for working out positions.
  So the script takes the timing from JPL Horizons instead: for every moon it fits
  the lap time, the starting place and, where the table's are too coarse, the
  turning rates, to Horizons' positions. Titan's orbit in the app is already made
  this way. The file holds the fitted numbers (Claude's call).
- The years that count are 1975 to 2035: from before Voyager reached Jupiter to
  some years ahead. Where Horizons does not reach back that far for a moon, the
  fit covers what Horizons has.
- The six existing moons keep their present, finer motion and are not driven from
  this file; the file still lists them, for the counts and the list.
- Honest limits, stated in the README: major moons land within a degree or two of
  where they really are; small outer moons are on the right orbit but may be
  several degrees off along it, because the Sun tugs them about more than a fixed
  ellipse can follow.
- The fetch script checks itself: for every moon it compares the fitted orbit
  against Horizons at dates across those years that the fit did not use, and
  prints the worst errors.
- No moon is left out, so the counts always hold. A moon whose place cannot be
  pinned down (more than about 20° off anywhere in those years, or no positions
  to fit) is still shown on its orbit; the script lists it, the file marks it, and
  its card says "Place along its orbit: not known" (Claude's call).

### The Viewable scale

Outer moons orbit up to 50 million km from their planet, a hundred times the gap
between neighbouring planets in the Viewable scale. So every planet with moons
beyond its inner few gets a squeezed scale of its own there, as Saturn has:

- True distances close in, out to where spacecraft in the scenarios fly and where
  the existing moons are. Nothing shown today moves: Io, Triton and Charon stay
  where they are, and Saturn's scale is unchanged out to Titan.
- Beyond that, distance grows ever more slowly, so the whole system stays near its
  planet and the orbits keep their order.
- How tightly each system is squeezed is the builder's to tune by eye. The aim:
  neighbouring major moons clearly apart, and the whole system as compact as that
  allows. Reaching across a neighbouring planet's orbit line is accepted, since
  Saturn's system already does and a system's small moons only show from inside
  it. For Jupiter, where Io already sits 421,800 km out and stays there, that
  means the other three big moons within roughly 650,000 km and the outermost
  small moon within roughly 800,000 km (Claude's call).
- In True scale everything is where it really is.

### Looks

- Fifteen new maps, made with the existing kind of script from NASA 3D Resources
  (holes at the poles and never-photographed halves filled in an even tone, as for
  Pluto and Triton), credited in `textures/CREDITS.md` and the credits line. One
  resolution each, about the size of Io's map, is enough; these sources are small.
- Small moons: no maps.

## Constraints

- No build step, no new dependencies; plain ES modules as now.
- The existing tests keep passing; the scenarios play as before.
- Start-up must not get noticeably slower, and the frame rate must hold with a
  system's dots showing (Saturn: 285).

## Testing

- Pure logic under `node --test`, as the repo does: the orbit sum against known
  positions from Horizons for a handful of moons of each kind, at dates from the
  Voyager years to now; when a moon counts as in the view's system; each system's scale
  (true close in, always growing, unchanged where today's moons are); how the list
  groups, orders and filters; what a small moon's card holds when facts are
  missing; the counts.
- The look, the list and the pointing are checked in the browser.

## Left to the builder

- How the 439 are drawn and picked efficiently, and how the list is built.
- Whether the new maps load at start or on first visit to a system.
- File and function names, how `bodies.js` and `moons.js` are reshaped to take
  data-driven moons, and the layout of the data file.
- Colours for the new moons' dots, labels and list rows.
- The words of the fifteen new descriptions (short, factual, in the voice of the
  existing ones).

## Afterwards

- README: the new list, the limits on positions, `npm run fetch-moons`.
- `docs/scenarios.md`: Miranda is in; Voyager 1's Titan pass and Uranus's rings
  are still open.
