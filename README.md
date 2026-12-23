# Solar System

A photo-real 3D solar system that runs in your browser: the Sun, the eight planets and
the dwarf planet Pluto at their real positions for the date shown, and every known moon
of them, 460 in all, most of them close to where they really are (see
[how exact](#how-exact-the-positions-are)). Fly to any body, look at it up close, then
zoom out to see where it sits among the others. A switch turns the whole system
smoothly into **true scale**.

## Running it

For the optional 16K lunar color map, append `?ultra` to the local address.
It requires a GPU with a 16384-pixel texture limit and substantial memory.
The app falls back to the regular resolution when the device limit is lower.

Browsers won't load the 3D code and textures from a double-clicked `index.html`, so
the folder has to be served by a small local web server:

- **Windows:** double-click `start.cmd`. It starts a server (Python, or Node.js as a
  fallback) and opens http://localhost:8000. Close the window to stop it.
- **Any system with Python:** `python -m http.server 8000` in this folder, then open
  http://localhost:8000.
- **Any system with Node.js:** `npx serve -l 8000 .`

Use a recent desktop Chrome, Edge or Firefox, or an iPad or phone with iPadOS or iOS
16.4 or later (or a recent Android Chrome). Everything runs offline; nothing is loaded
from the internet.

Tablets and phones would run out of memory on the largest maps, so there they stop at
4096 pixels, which leaves Earth, the Moon, Mercury, Mars and a few others on their
small maps, and the picture is drawn a little less finely. Every body starts on a
still smaller map there, and gets a sharper one when you fly to it. Add `?lite` to the address
to try this on a computer, or `?full` to lift the limit.

## Controls

| Action | Mouse / keyboard |
|---|---|
| Rotate around the focused body | Drag |
| Zoom (from just above the surface out to the whole system) | Scroll wheel / pinch |
| Fly to a body | Click it, its label, or its name in the list · keys `1`–`9` (`9` for Pluto), `M` for the Moon, `I` for Io, `E` for Enceladus, `N` for Titan, `R` for Triton, `K` for Charon |
| Whole system | `0` or **Overview** |
| Start / stop the Voyager 2 scenario | `G` (for its Grand Tour) or **Voyager 2** in the list |
| Start / stop the Voyager 1 scenario | `V` or **Voyager 1** in the list |
| Start / stop the Discovery and Hubble scenario | `D` or **Discovery and Hubble** in the list |
| Start / stop the Cassini scenario | `C` or **Cassini** in the list |
| Start / stop the ISS scenario | `X` or **ISS** in the list |
| Start / stop the MESSENGER scenario | `Q` (for quicksilver) or **MESSENGER** in the list |
| Start / stop the New Horizons scenario | `F` (for its flybys) or **New Horizons** in the list |
| Start / stop the Juno scenario | `J` or **Juno** in the list |
| Start / stop the Curiosity scenario | `U` or **Curiosity** in the list |
| Start / stop the Parker Solar Probe scenario | `P` or **Parker Solar Probe** in the list |
| Start / stop the Starlink scenario | `S` or **Starlink** in the list |
| Start / stop the Perseverance scenario | `B` (for Octavia E. Butler Landing) or **Perseverance** in the list |
| Start / stop the Webb scenario | `W` or **Webb** in the list |
| Start / stop the Artemis I scenario | `A` or **Artemis I** in the list |
| Pause / play | `Space` |
| Slower / faster (past zero runs time backwards; with a scenario's **Auto pace** on, half or twice its pace) | `,` / `.` |
| Jump to the current date and time | **Now** |
| Viewable ↔ true scale | `T` or the **Viewable / True scale** switch |
| Labels / orbit lines | `L` / `O` |
| Hide the interface | `H` |
| Cinematic view: the worlds alone, without the interface, labels, orbit lines, flight paths or routes | `Z` (again to bring them back) |
| Fold away the list / the card | ☰ on the date bar / ▾ on the card's title (or tap the bar or the title) |

On a phone, the list and the card start folded away, picking from the list folds it
again, and the time bar wraps onto two rows.

## The two scales

- **Viewable** (default): planets keep their true sizes relative to each other, but
  distances are compressed and the Sun is shrunk so you can actually see everything.
- **True scale**: every size and distance is real. Up close the focused body keeps its
  size on screen while everything else rushes away; from the overview the planets
  spread out to their real distances and the Sun shrinks to a bright point. Labels and
  orbit lines keep the planets findable.

## The moons

All 460 known moons of the planets and Pluto are in the app: Saturn 292, Jupiter 115,
Uranus 29, Neptune 16, Pluto 5, Mars 2 and Earth 1. Each can be found in the list,
flown to, and has a card. They come in two kinds:

- **21 major moons** are full bodies with a map, a label and an orbit line: the Moon;
  Phobos and Deimos; Io, Europa, Ganymede and Callisto; Mimas, Enceladus, Tethys,
  Dione, Rhea, Titan and Iapetus; Miranda, Ariel, Umbriel, Titania and Oberon; Triton;
  Charon. Their names and orbit lines show while the view is inside their planet's
  system (the focus is the planet, one of its moons, or something near them), so from
  the overview the planets are not crowded with moons' names.
- **439 small moons** have no map, no label and no orbit line until you ask. Each is
  marked by a small open ring, shown only round the planet in focus (or the planet of
  the moon in focus) and fading away as the view pulls far back. Point at a ring to see
  the moon's name and its orbit; click it to fly there. The **Labels** switch hides the
  rings with the names, and so does hiding the interface with `H` or `Z`; the moons themselves
  stay. A running scenario hides the small moons altogether, except one in focus.
  Close up, a small moon is a grey rock at its size. The rock's shape is made up, and
  the card says so. The card also says what is known of the size: measured; "about" so
  much, from a table of sizes (for an outer moon, estimated from its brightness); or
  not measured, and then the size shown is made up as well. A moon whose place along
  its orbit cannot be pinned down says "Place along its orbit: not known".

**The list** on the left shows the Sun, the planets and Pluto, and each planet with moons
shows its moon count and an arrow. Click the name to fly there; click the arrow to fold
its moons open. One planet is open at a time: flying to a planet or to one of its moons
opens that planet and closes the other. An open planet lists its major moons, nearest
first, then **+ N more**, which opens a box with a filter field and a row for each
small moon, nearest first; typing narrows the rows, and a click flies there. Moons
without a name are listed by their designation, such as S/2019 S 41. In the viewable
scale each planet's moons are drawn closer to it than they really are (true distances
close in, squeezed farther out) so the whole system stays near its planet; true scale
shows them where they are.

### How exact the positions are

- **Major moons** are within a degree or two of where they really are.
- **Small outer moons** are on the right orbit, but may be up to about 20° off along
  it, because the Sun tugs them about more than a fixed ellipse can follow.
- **Some are not pinned down** (114 of the 460): their fitted place along the orbit is
  more than about 20° off somewhere between 1975 and 2035, or there are no positions to
  fit it to. They are drawn on their orbit, and their cards say their place is not known.
- **A small moon's orbit shape** on its card (how oval, how tilted) is, for most of
  them, its average over 1975–2035, used where it fits the moon's positions better than
  the published figures, so it may differ from what other sources give. The tilt is
  measured from the plane JPL gives the orbit in: the planet's equator, its Laplace
  plane (which lies between the equator and the planet's own path round the Sun) or,
  for most outer moons, the ecliptic.
- All of this holds for **1975 to 2035**; outside those years the moons keep going on
  the same orbits but may be well off. The six moons that were in the app first (the
  Moon, Io, Enceladus, Titan, Triton, Charon) keep their own, finer motion, described
  below.

### Where the moons come from

- Orbits: JPL's [Planetary Satellite Mean Elements](https://ssd.jpl.nasa.gov/sats/elem/),
  with their timing fitted to JPL Horizons positions for 1975–2035. Sizes: JPL's
  physical parameters (46 measured), and for most of the rest Wikipedia's "List of
  natural satellites" (for the outer moons, sizes estimated from their brightness),
  which also gives the families of the outer moons. Discoverers: JPL's discovery
  table. The data was fetched on 2026-12-03 and is kept in `src/data/moonCatalog.js`;
  the app itself never touches the network.
- `npm run fetch-moons` rebuilds that file from those sources. It checks its own fits
  against Horizons and prints the worst errors.
- The 15 new moon maps are from NASA 3D Resources (Europa, Ganymede, Callisto and the
  others; see `textures/CREDITS.md`). `npm run fetch-moon-maps` rebuilds them (Windows
  only).

## Scenarios

Scenarios are set-pieces on top of the free-roam solar system, started from the
**Scenarios** section of the list. One runs at a time. Ideas for more are tracked in
[docs/scenarios.md](docs/scenarios.md).

### Links

The address can open the app straight into a scenario, and at a step of it:

- `http://localhost:8000/?scenario=starlink&step=flight` starts Starlink with the flight
  over the Pacific as the trip.
- `?scenario=voyager2&step=neptune` starts Voyager 2 at its Neptune flyby.
- `?scenario=voyager1&tour` plays Voyager 1's [guided tour](#guided-tours), and
  `?scenario=discovery&tour` Discovery's.

`scenario` is one of `voyager2`, `voyager1`, `discovery`, `cassini`, `iss`, `messenger`, `newhorizons`, `juno`, `parker`, `starlink`, `jwst`, `artemis1`; `step` is
optional, and capitals do not matter. The address bar follows along as you pick scenarios and steps and as milestones
pass, so the quickest way to make a link is to go there and copy it. Steps by scenario:

| Scenario | Steps |
|---|---|
| `voyager2` | `launch`, `jupiter`, `saturn`, `uranus`, `neptune`, `interstellar`, `today` |
| `voyager1` | `launch`, `jupiter`, `saturn`, `portrait`, `interstellar`, `lightday`, `today` |
| `discovery` | `orbit`, `doors`, `lift`, `wings`, `release`, `home`, `today` |
| `cassini` | `launch`, `venus1`, `venus2`, `earth`, `jupiter`, `arrival`, `huygens`, `smile`, `plume`, `finale`, `end` |
| `iss` | `now`, `sunset`, `sunrise` (the next after the current time) |
| `messenger` | `launch`, `earth`, `venus1`, `venus2`, `mercury1`, `mercury2`, `mercury3`, `arrival`, `eight`, `low`, `end` |
| `newhorizons` | `launch`, `jupiter`, `heart`, `pluto`, `charon`, `behind`, `arrokoth`, `today` |
| `juno` | `launch`, `earth`, `arrival`, `ganymede`, `europa`, `io1`, `io2`, `today` |
| `parker` | `launch`, `venus1`, `firstPass`, `corona`, `venus7`, `closest`, `today` |
| `starlink` | the trips: `highlands`, `ship`, `flight`, `mcmurdo` |
| `jwst` | `separation`, `antenna`, `pallets`, `tower`, `booms`, `tension`, `smss`, `wings`, `l2`, `images` |
| `artemis1` | `launch`, `flyby`, `dro`, `farthest`, `leaveDro`, `returnFlyby`, `splashdown` |

### Guided tours

A scenario can have a guided tour: a short film in the live app, with a narrator and
captions that say the same. Two have one, each three minutes long: **Play the tour** on
the card.

- **Voyager 1** opens with the launch and ends where the spacecraft is today, in seventeen
  shots. Most show the worlds alone; four draw the orbits and the path, to explain the
  route, the slingshot past Jupiter, the way up out of the planets' plane, and the edge of
  the Sun's bubble.
- **Discovery and Hubble** follows space shuttle mission STS-31 of April 1990 in sixteen
  shots: the launch, Hubble lifted out of the cargo bay and let go, and the way home
  through glowing air to California. Then Hubble's blurred sight, its repair, and where it
  is today.

| Action | During a tour |
|---|---|
| Pause / continue | `Space` or the button |
| Look around (this pauses it; **Continue** turns the view back and picks up at the same second) | Drag, scroll or pinch |
| Next shot / this one again, or the one before | `→` / `←` |
| Go to a moment | Click the bar |
| Sound off / on | `M` or the speaker button |
| End it, with the scale, the clock's pace, labels and orbits as they were | `Esc` or ✕ |

A tour opened from a link starts silent, as browsers let a page sound only after a click:
**Tap for sound** turns it on.

What they show is real, at true scale: everything stands where it was at the time in the
caption, lit by the Sun from where it was. Not real in Voyager 1's tour are these:

- **The launch** is a reconstruction. JPL's track starts 64 minutes after lift-off, so the
  climb is worked out from the rocket's thrust and mass, with its events at the times of
  NASA's press kit (`src/astro/ascent.js`). The rocket is a simple model built from its
  published size. The ground is today's, in satellite and aerial pictures; the stand is made up.
- **Its sound** is that of other rockets: a space shuttle, which rose on large solid boosters
  as the Titan did, and an Atlas V. The narrator's voice is synthetic.
- **The spacecraft** is drawn 1,000 times its size, as in the scenario, and gets a little
  extra light on its shaded side.
- **The planets as points of light** in the family portrait, and Earth in the pale blue
  dot, are drawn brighter than they would look.
- **The Sun's bubble** (the heliosphere) is drawn as a ball; its true shape is not known.

And in Discovery's:

- **The climb and the way home** are reconstructed: NASA published when things happened and
  how high and fast the climb was, but no track. The climb goes through the press kit's
  table (`src/astro/shuttleAscent.js`), the fall from the edge of the air to the runway
  through heights and distances as shuttles flew them (`src/astro/sts31.js`).
- **The orbit** is worked out from its height and tilt, the pad and time it left from and
  the runway and time it came back to. Over which country Discovery was may be somewhat off.
- **The times of Hubble's second day** (the lift, the wings) are estimates: NASA's report
  gives only their order.
- **The launch pad** is a simple one made for the app; the ground is today's, in satellite
  and aerial pictures. The lights and shadows are softened a little, as in Voyager's.
- **Its sound** is that of a later launch of Discovery itself (STS-131, 2010) and an
  Atlas V; the rumble and the wind on the way home are made up.
- **The galaxy** is real, in the two pictures NASA published side by side: before the
  repair and after it.

### The scenarios

- **Voyager 2:** the only spacecraft to have visited Uranus and Neptune: its whole flight
  from launch on 20 August 1977, sixteen days before its twin, past Jupiter (1979),
  Saturn (1981), Uranus (1986) and Neptune (1989) and out to where it is today, along
  the trajectory JPL publishes. It works like Voyager 1, described next: the same
  **Follow**, **On board** and **Next stop** views, the same model, the same drawn path.
  - **Milestones** in the card (launch, the four flybys, interstellar space in 2018,
    today) jump the clock to that moment.
  - **Auto pace** slows for each flyby and runs at four months a second between the
    outer planets: about eight minutes from launch to today.

  True scale shows the passes at their real distances from each planet's centre:
  721,000 km at Jupiter, 161,000 km at Saturn, 107,000 km at Uranus and 29,200 km at
  Neptune, less than 5,000 km above the clouds over its north pole. In the viewable
  scale they are drawn close in, as for Voyager 1; only the Neptune pass, really 1.18
  planet radii from the centre, is drawn a little farther out than it was (1.3).
  Triton is in the app, and at true scale Voyager 2 passes it as it did, 39,800 km from
  its centre at 09:10 UTC on 25 August 1989. Uranus's rings are not drawn, and its
  passes by Uranus's moons (Miranda and the rest are in the app) are not hung on them.
  `npm run fetch-voyager2` re-downloads the trajectory.

- **Voyager 1** (with a [guided tour](#guided-tours)): the spacecraft's whole flight, from launch on 5 September 1977 past
  Jupiter and Saturn and out to where it is today, along the trajectory JPL publishes.
  Its path is drawn through the system: bright where it has flown, faint where it is
  still to go.
  - **Milestones** in the card (launch, the two flybys, the 1990 family portrait,
    interstellar space, one light-day out, today) jump the clock to that moment.
  - **Follow** circles the spacecraft from outside. **On board** is the first-person
    view: drag to look around, scroll to zoom the lens, and pick what to face (the
    next planet, Earth, or straight ahead). **Next stop** looks ahead but turns just
    enough to keep the next planet in the picture, at most three-quarters of the way
    to its edge; once Saturn is behind, it falls back to straight ahead. The card
    counts down to the next planet.
  - **Auto pace** runs the clock slowly through a flyby and fast across the empty
    stretches, and stops on reaching today: about four and a half minutes from launch.
    In every scenario that has it, the clock runs four times as fast between the card's
    milestones as at them, slowing a second ahead of each. While it is on, the speed
    buttons halve and double its pace, from an eighth to sixteen times, and the card
    shows by how much (**Auto pace ×2**); click **Auto pace** to turn it off and pick
    the clock's speed yourself.
  - The spacecraft is NASA's model, drawn 1,000 times its real size (it is a 3.7 m
    dish), with the dish kept pointing at Earth.

  True scale shows the flybys at their real distances (349,000 km from Jupiter's
  centre, 184,000 km from Saturn's). In the viewable scale, where distances are
  squeezed about a thousandfold but planets are full size, a pass is shown much closer
  in than it was, though always clear of the planet and of Saturn's rings. The app's
  planets are only approximately where the real ones were, so near a planet the path
  is the real path relative to that planet. At true scale it passes Io
  as it really did, about 20,000 km away on 5 March 1979. Titan is in the app too, but
  Voyager 1's pass 6,500 km from it is not drawn to the app's Titan, so in the viewable
  scale the two are far apart. `npm run fetch-voyager` re-downloads the trajectory.

- **Discovery and Hubble** (with a [guided tour](#guided-tours)): space shuttle mission
  STS-31, 24 to 29 April 1990. Discovery takes the Hubble Space Telescope more than 610 km up,
  higher than a shuttle had ever been, lets it go, and comes home to Edwards in California.
  Both are drawn at their real size, above the real Earth.
  - **Steps** in the card: in orbit, the cargo doors open, Hubble is lifted out, its wings
    unroll (the second one sticks), it is let go, Discovery comes home; and **Hubble today**,
    where it is now, with the wings it has had since 2002.
  - **Follow** and **On board** work as for the ISS, and **Auto pace** slows down for what
    happens. The card shows what they fly over, how high and how fast, and on the way down
    the distance to the runway.
  - The flight is worked out from NASA's report, which gives no track: see
    [guided tours](#guided-tours) for what is estimated. Hubble's place today comes from
    tracking data, exact near the date in the card; `node scripts/fetch-hubble.mjs`
    refreshes it.

- **Cassini:** the orbiter's flight from launch on 15 October 1997 to its plunge into
  Saturn on 15 September 2017, along the trajectory JPL publishes: two Venus flybys,
  one of Earth and one of Jupiter on the way out, then thirteen years and 294 orbits
  around Saturn, with 127 close flybys of Titan and the dives past Enceladus, ending in
  22 dives through the gap between the rings and the planet.
  - **Milestones** in the card (launch, the four flybys, arrival, Huygens landing on
    Titan, the Day the Earth Smiled, the deepest dive through Enceladus's plume, the
    Grand Finale, the end) jump the clock there. The clock waits for the camera.
  - **Follow** circles the spacecraft and, in orbit, turns with it round Saturn, so the
    planet stays where it is in the picture. **On board** faces Saturn, Earth, ahead, or
    the **Next stop**: the next planet on the way out, then the next close flyby of
    Titan or Enceladus. The card counts down to it and, in orbit, counts the orbits and
    Titan flybys.
  - **Auto pace** runs the clock so that a loop round Saturn takes a second or two at
    a milestone and a quarter of that between them, however long it really took, and
    slows down for each close moon flyby and each milestone: about eight minutes from
    launch to the end.
  - Around Saturn only the last two loops and the next are drawn; thirteen years of them
    would be a ball of wool.
  - The spacecraft is NASA's model, drawn 1,000 times its real size, its dish turned to
    Earth. The Huygens probe on its side is gone after its release on 25 December 2004.

  Saturn's system has a scale of its own in the viewable scale: true out past the rings
  and Enceladus, so the dives between the rings and the planet are where they were,
  then squeezed, Titan's orbit to a third of its size, and farther out ever more
  (`saturnSystemDistanceKm` in `src/scale.js`). Close to Titan or Enceladus the path is
  shown at its real distance from the moon. True scale shows it all as it was. Titan's
  orbit is fitted to JPL's for 2004–2017, within 1,000 km, and Enceladus follows its
  resonance with Dione, within 0.3°; near a moon the path is the real path relative to
  the app's moon, so the dives through Enceladus's jets go through the jets drawn at its
  south pole. `npm run fetch-cassini` re-downloads the trajectory.

- **International Space Station:** where the station is now, from a bundled CelesTrak
  element set, drawn at its real size (109 m across) 420 km above the real Earth, in
  any scale. It starts in real time; **Orbit a minute** runs an orbit in a minute and a
  half.
  - **Follow** circles the station and turns with it round Earth, so the ground stays
    below and the horizon beyond. **On board** looks **Down** at the ground going by,
    **Ahead** to the horizon, or at the **Sun**.
  - **Next sunset** and **Next sunrise** jump to just before the station passes into or
    out of Earth's shadow, sixteen times a day; in the shadow the station goes dark.
    The card shows what it is over, its height and speed, and the countdown to the next.
  - The orbit is a circle turned by Earth's oblateness and sped up by drag, within 20 km
    of the full SGP4 model (JPL's) within a day of the element set; weeks away the real
    station has been boosted and the position is only indicative. The model is NASA's,
    turned to fly as the station does: modules along the orbit, truss across it.
    `npm run fetch-iss` refreshes the element set.

- **MESSENGER:** the first spacecraft to orbit Mercury. Its flight from launch on
  3 August 2004, past Earth (2005), Venus twice (2006, 2007) and Mercury three times
  (2008, 2008, 2009), into orbit on 18 March 2011 and through 4,105 orbits to its crash
  on 30 April 2015, along the trajectory JPL publishes. It works like Cassini.
  - **Milestones** in the card (launch, the six flybys, going into orbit, the cut to an
    eight-hour orbit, the low passes of 2014, the impact) jump the clock there. The clock
    waits for the camera.
  - **Follow** circles the spacecraft and, in orbit, turns with it round Mercury.
    **On board** faces Mercury, Earth, ahead, or the **Next stop**: each planet in turn,
    then the next pass closest to Mercury. The card counts the orbits and gives the
    height above the surface, measured as NASA does from Mercury's mean radius.
  - **Auto pace** slows for each flyby and runs an orbit in a little over half a second
    at a milestone (a day a second at the most) and four times as fast between them: the
    four years in orbit take some eleven minutes, so the milestones are the quicker way
    through.
  - Around Mercury only the last two loops and the next are drawn.
  - Mercury's surroundings have a scale of their own in the viewable scale, true out to
    20,000 km, past the far end of the orbit, so the flybys and the orbit are shown as
    they were. The bundled path keeps a sample or two an orbit: between them the app
    follows the orbit itself (`arcMu` in `src/astro/trajectory.js`), within 2 km of
    JPL's path. The model is NASA's, drawn 1,000 times its real size, its sunshade
    turned to the Sun. `npm run fetch-messenger` re-downloads the trajectory.

- **New Horizons:** the first visit to Pluto. The spacecraft's flight from launch on
  19 January 2006, past Jupiter (2007), through Pluto's system on 14 July 2015 and on
  past Arrokoth (2019) to where it is today, along the trajectory JPL publishes. It works
  like Voyager: **Follow** and **On board**, facing the next stop (Jupiter, then Pluto),
  Charon, Earth or ahead, or **Next stop**; the drawn path; the card counting down.
  - **Milestones** in the card (launch, Jupiter, the last picture of the whole heart,
    the closest pass over Pluto, Charon, Pluto in front of the Sun, Arrokoth, today) jump
    the clock there. The clock waits for the camera to arrive.
  - **Auto pace** runs at two minutes a second through the flyby (a minute and a half
    from the picture of the heart to the Sun going behind Pluto) and four months a
    second through the empty years, and stops on reaching today.
  - Pluto's system has a scale of its own in the viewable scale: true out to 60,000 km,
    past Charon's orbit and the whole flyby, then squeezed (`plutoSystemDistanceKm` in
    `src/scale.js`). So in either scale the spacecraft passes 12,500 km over Pluto at
    11:48 UTC and 28,800 km above Charon 14 minutes later, and from 12:44 Pluto stands in
    front of the Sun for 11 minutes. At true scale it hides it; in the viewable scale the
    shrunk Sun still looks bigger than Pluto from there, so it covers only part of it.
  - Arrokoth, 36 km long, is not drawn. The model is NASA's, drawn 1,000 times its real
    size, its dish turned to Earth. `npm run fetch-new-horizons` re-downloads the
    trajectory.

- **Juno:** the solar-powered Jupiter orbiter. Its flight from launch on 5 August 2011,
  out beyond Mars and back past Earth (9 October 2013, 559 km up), to Jupiter on 5 July
  2016 and some ninety long orbits over its poles since, along the trajectory JPL
  publishes: as flown up to 23 November 2026 in the bundled copy, JPL's plan after that
  (the card says so when the clock is past that point). It works like Cassini.
  - **Milestones** in the card (launch, the Earth flyby, arrival, the flybys of
    Ganymede, Europa and twice Io, today) jump the clock there. The clock waits for the
    camera.
  - **Follow** circles the spacecraft and, in orbit, turns with it round Jupiter.
    **On board** faces Jupiter, Earth, ahead, or the **Next stop**: Earth, then
    Jupiter, then whichever comes first of the next close pass of Jupiter and the next
    moon flyby. The card counts the orbits as NASA numbers the passes, and gives the
    height above the clouds of a planet flattened as the app draws it: the later passes
    come over the far north, where Jupiter is 4,600 km narrower than at the equator.
  - **Auto pace** runs the clock so that an orbit takes a second or two at a milestone
    and a quarter of that between them, however long it really took (53 days at first,
    33 now), and slows down for each moon flyby and milestone: about four minutes from
    launch to today.
  - Around Jupiter only the last two loops and the next are drawn.
  - Jupiter's system has a scale of its own in the viewable scale (true out past Io's
    orbit, then squeezed); close to Ganymede, Europa or Io the path is the real path
    relative to the app's moon, which is within 2,500 km of the real one there, and is
    shown at its real distance from it. The model is NASA's, drawn 1,000 times its real
    size, its dish turned to Earth. `npm run fetch-juno` re-downloads the trajectory.

- **Curiosity:** the Mars rover, from its launch on 26 November 2011 to its latest drive.
  It flies to Mars along the trajectory JPL publishes, lands in Gale crater on
  6 August 2012, and then drives its real route, sol by sol, from NASA's record of where
  it has been: 39 km so far, a kilometre up the side of Mount Sharp.
  - **The ground** of the crater is set into Mars's globe while the scenario runs: the
    20 km round the drive from USGS's mosaics of HiRISE pictures and heights (a dot is
    about 2.5 m, heights every 20 m), and the rest of the crater, out past its rim, more
    coarsely. Zoom in from the whole planet to 30 m from the rover. Close up the ground
    is soft: the picture has no more in it.
  - **Milestones** in the card (launch, landing, Yellowknife Bay, the foot of Mount
    Sharp, Murray Buttes, Vera Rubin Ridge, the clay and sulfate units, Gediz Vallis, the
    boxwork, the latest drive) jump the clock there. The clock waits for the camera.
  - **Follow** circles the rover with the ground level, turning with Mars, and never goes
    under the ground. **On board** looks from the top of the mast: ahead, at the Sun or
    at Earth. Far from Mars the camera is the usual one.
  - **The rover's size** is real within 100 m. From farther off it is drawn larger, up to
    200 times, so it can still be found; the card says how much. On the way to Mars it
    is a cruise stage and shell made for the app, drawn 1,000 times larger like the other
    spacecraft, and shrinks as it comes down.
  - **Auto pace** runs up to four months a second on the way, ten seconds a second
    through the seven minutes of the landing, and then a whole number of sols a second,
    more where the rover stood still and between the card's steps: the drive takes a
    minute or two. While the clock runs faster than an hour a second on the ground, the
    date moves a sol at a time and **the light is held at three in the afternoon** at
    the rover, so that day and night do not flicker; the rover glides along its route.
    Slower than that, days and nights pass as they do. Running the clock backwards
    drives the rover back.
  - The card gives the sol, the local time at the rover, the distance driven, the height
    and the climb since landing.
  - What is adjusted: the last minutes of the descent are bent to end on the landing site
    as the app draws it (the app's Mars is turned about a minute late, and its squashed
    globe puts the map's latitudes a few km off), and the sky crane is not drawn. The
    rover's height is the drawn ground's, which can differ by metres from NASA's record.
    `node scripts/fetch-rover.mjs curiosity` brings the flight and the drive up to date.

- **Parker Solar Probe:** the probe's flight from launch on 12 August 2018 to today,
  along the trajectory JPL publishes. Seven Venus flybys shrink its orbit step by step
  until it passes 6.2 million km above the Sun's surface every 88 days. Its path is drawn
  like Voyager's: bright for the loops it has flown, faint for those still to come.
  - **Milestones** in the card (launch, the first Venus flyby, the first pass by the
    Sun, into the corona, the last Venus flyby, the record pass of 24 December 2024,
    today) jump the clock there. The clock waits for the camera to arrive.
  - **Follow** circles the probe and turns with it as it swings round the Sun, so the
    Sun stays where it is in the picture. **On board** is the first-person view, facing
    the Sun, Earth or straight ahead, or **Next stop**: ahead, turned just enough to
    keep the next Venus flyby or pass by the Sun in the picture. The card counts down
    to it.
  - **Auto pace** runs the clock so that a loop round the Sun takes about 20 seconds at
    a milestone and 5 between them, half of it in the dive past the Sun, and slows down
    for the Venus flybys: about four and a half minutes from launch to today.
  - The live readout includes how many times stronger the sunlight is than at Earth
    (about 475 times at the closest) and how many passes it has made.
  - The probe is NASA's model, drawn 1,000 times its real size, heat shield to the Sun.
    The solar wings stay as modelled; the real ones fold back behind the shield close in.

  In the viewable scale, with the Sun shrunk, the closest passes skim just above its
  surface; true scale shows them at their real distance, about 10 solar radii from the
  centre. Near Venus the path is the real path relative to the planet, as for Voyager.
  JPL's data runs to 2030; after that the probe carries on round its last orbit.
  `npm run fetch-parker` re-downloads the trajectory.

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

  **Trips** in the card show how a message gets from a dish to a place: by radio up to
  a satellite at least 25° above the horizon, along laser links between satellites
  while no ground station is in reach, down to the first station it can reach, and on
  by fibre. Four presets each show a different case: the Scottish Highlands (straight
  down, no lasers), a ship in the mid-Atlantic, a flight over the Pacific (a long laser
  chain) and McMurdo Station in Antarctica (through the polar orbits). The route is
  redrawn live as the satellites move; **Send** plays it at a hundredth of its speed,
  with each leg's travel time in the card (the signal's flight only; the dish,
  satellites and stations add more on top). SpaceX does not publish which
  satellites its lasers join, so each satellite is linked to its neighbours ahead and
  behind in its orbit and to one in the next orbit; the fibre leg is an estimate
  (1.4 × the distance, at two thirds of light speed). The 249 operating ground
  stations, at approximate sites, are in `data/ground-stations.json`
  (`npm run fetch-ground-stations`).

- **Perseverance:** the rover that collects samples of Mars, from its launch on
  30 July 2020 to its latest drive: the landing in Jezero crater on 18 February 2021,
  across the old lake floor, up the river delta, and out over the crater's rim, 45 km so
  far. It works like Curiosity, on the ground of Jezero (HiRISE and CTX mosaics, USGS).
  - **Milestones:** launch, landing, Ingenuity's first flight (told, not drawn), the
    first sample, the delta and the sample depot, Cheyava Falls, the crater rim, Witch
    Hazel Hill, the latest drive.
  - `node scripts/fetch-rover.mjs perseverance` brings the flight and the drive up to
    date.

- **Webb:** the James Webb Space Telescope from the moment it left its Ariane 5, 1,400 km
  above Earth on 25 December 2021, unfolding on its real timeline on the way to L2,
  1.5 million km out, and on to today.
  - **Steps** in the card (separation, antenna, sunshield pallets, tower, covers and
    booms, sunshield tensioned, secondary mirror, mirror wings, arrival at L2, first
    images) jump the clock there, with the telescope as unfolded as it was then.
  - Each part moves on the day and, as far as it was reported, at the time it really
    did: the solar array, the antenna, the two pallets, the tower, the momentum flap,
    the booms, the five sunshield layers one by one, the secondary mirror and the two
    mirror wings. Most times are from NASA's blog posts of the day. A few are
    estimates (when layers 4 and 5 started, when the solar array finished, when in
    their operation the pallets swung down), and the tower and first mirror wing take
    as long as the whole operation NASA timed; `src/astro/jwst.js` lists which.
  - **Auto pace** plays each motion in 13 to 30 seconds, hurries through the waits
    between them (about eight minutes from separation to fully unfolded) and stops on
    reaching today, or the end of the bundled trajectory if that is older. Past that
    end the telescope's position is not reliable.
  - **Close-up** circles the telescope; **Journey** pulls back to frame Earth, the
    Moon, L2 and Webb's path, drawn as seen with the Sun kept in one direction so its
    loops around L2 show.
  - The telescope is NASA's model, drawn 1,000 times its real size, sunshield to the
    Sun. The model only comes unfolded, so the app folds it up itself: the hinges are
    placed by eye and the sunshield layers unroll sideways along the booms rather than
    unpleating. Webb's path in the viewable scale is squeezed like the Moon's distance.
    The rocket's climb from Kourou is not shown: no tracking data covers it.
    `npm run fetch-jwst` re-downloads the trajectory.

- **Artemis I:** Orion's uncrewed flight round the Moon in November and December 2022,
  along NASA's as-flown trajectory: out past the Moon 130 km above its far side, half a
  lap of a distant retrograde orbit up to 94,000 km from it, 432,000 km from Earth at the
  farthest, and back past the Moon to the top of the atmosphere.
  - **Milestones** in the card (on to the Moon, the outbound flyby, into the distant
    orbit, farthest from Earth, leaving the orbit, the return flyby, home) jump the clock
    there. **Auto pace** plays the 25 days in about two and a half minutes, slowing past the Moon,
    near Earth and for each burn, and stops where the path ends.
  - **Follow** circles Orion and turns with it round whichever of Earth and the Moon is
    nearer. **On board** faces the Moon, Earth or ahead.
  - The path starts two hours after lift-off, after the burn that sent Orion to the
    Moon, and ends a minute before it met the atmosphere at 11 km/s: JPL's trajectory
    covers no more. Near the Moon it is hung on the app's Moon, so the flybys pass at
    their real height; in the viewable scale, where the Moon is drawn closer to Earth,
    the distant orbit is squeezed with it.
  - Orion is a simple model made for the app from its published dimensions (there is no
    NASA model of it), drawn 1,000 times its real size, its nose along its path.
    `npm run fetch-artemis` re-downloads the trajectory.

## What's realistic

At close range, solid bodies receive subtle procedural color grain. This detail
is illustrative and does not represent measured terrain. It fades out as the
ground becomes too small to resolve on screen. Existing relief maps remain based
on the elevation sources listed in `textures/CREDITS.md`.

- Planet positions from JPL's approximate planetary elements (accurate to well under a
  degree for 1800–2050), the Moon from a low-precision lunar theory.
- Axial tilts and rotation from the IAU rotation models: Earth's lit side matches the
  real time of day, Uranus rolls on its side, the Moon is tidally locked.
- Animated Sun with granulation, limb darkening, corona and bloom.
- Earth with terrain relief, glinting oceans, drifting clouds that shade the ground
  below them and veil the city lights of the night side, sunlight that reddens toward
  the edge of night, and a blue atmosphere; hazy Venus, thin Martian atmosphere, flattened gas giants.
- Saturn's rings with the planet's shadow across them and their shadow on the planet.
- The relief of the Moon, Mars and Mercury, from their measured heights (LRO's and Mars
  Global Surveyor's laser altimeters, and USGS's MESSENGER elevation model): crater
  walls and mountains catch the light and fall dark along the edge of night. The ground
  is drawn twice as steep as it is, and nothing casts a shadow beyond its own slope.
- Shadows between a planet and its major moons, each point darkened by how much of the
  Sun's disc is hidden from it: the Moon's shadow crossing Earth in a solar eclipse (set
  the clock to 8 April 2024, 18:18 UTC), the Moon turning red in Earth's shadow (27 July
  2018, 20:22 UTC; far brighter than in life), the black dots of Jupiter's moons on its
  clouds, and the edge of a planet's shadow creeping over a moon. They are worked out
  from where everything truly is, in either scale, so in the viewable scale, where the
  Moon is drawn close to Earth, eclipses still come only when they really do. A moon's
  shadow on another moon, or on Saturn's rings, is not drawn.
- Shadows on spacecraft. A model shades itself: Webb's telescope lies in the dark
  behind its sunshield, the back of Voyager and Cassini behind their dishes, a rover's
  deck under its mast. On Mars the rover's shadow lies on the ground beside it, lit a
  little by the sky, also when you ride on board. A craft goes dark where a planet or a
  major moon stands between it and the Sun, worked out from where everything truly is:
  Cassini in Saturn's shadow (15 September 2006, 08:00 to 22:00 UTC), a rover at night.
  Only the model largest on screen has its own shadow worked out, and rings shade no
  spacecraft.
- Io, from NASA's global colour map, on its 42-hour orbit (within 0.1° of JPL's
  positions on the dates tested, 1979–2027), at its true distance from Jupiter in both
  scales. The map is small (1440 × 720), soft up close and blurred over part of one
  side, and the unmapped patches at the poles are filled in from their edges.
- Its volcanoes, at the places the official gazetteer gives them: lava glowing on the
  night side and in Jupiter's shadow, and ten umbrella-shaped plumes of typical height,
  their grains flying on paths bent by Io's gravity. Real eruptions come and go; the
  app shows the same set at every date. Several heights are rough, and the glow and the
  plumes are brighter than the eye would see them.
- Triton, from NASA's Voyager 2 map, circling Neptune backwards every 5.9 days (within
  0.1° of JPL's positions on the dates tested, 1989–2027), under a faint haze. The north
  was never imaged and is left a flat grey.
- Its two best-seen geysers, Hili and Mahilani: dark columns 8 km high whose dust
  drifts west for over 100 km and casts a shadow on the ice. They are tiny next to the
  moon, so zoom in. Voyager 2 saw them in August 1989 and nobody has looked closely
  since; the app shows them at every date, at a steady pace. Their exact trail lengths
  and shapes are made up. Flying to Triton arrives over them when the Sun is up there,
  and the card says which are in daylight.
- Pluto and Charon, from New Horizons' maps, each turning one face to the other every
  6.4 days. Pluto is placed like the planets (within 0.2° of JPL's position in 2026), and
  2,130 km from the point the pair circle, opposite Charon; Charon is within 50 km of
  JPL's positions on the dates tested (2006–2026). Pluto's map is in enhanced colour, as
  published, under a thin blue haze. The south of both lay in winter darkness during the
  flyby and was never imaged: it is filled with an even tone carried on from the edge
  of the map.
- Enceladus, from NASA's Cassini map, on its 33-hour orbit (within 0.3° of JPL's
  positions on the dates tested, 2014–2027), at its true distance from Saturn in both
  scales. It goes dark in Saturn's shadow, and Saturn lights its night side faintly
  (more strongly than in life).
- Its south polar jets: about a hundred, along the four "tiger stripes" traced on that
  map, each grain of ice flying on a path bent by the moon's gravity. They are
  brightest seen against the Sun, and strongest near the far point of the orbit, as
  Cassini found. The exact places and strengths of the single jets are made up, the
  plume is drawn brighter than the eye would see it, and it flows at a steady pace
  (150 times real) whatever the clock speed. Flying to Enceladus arrives over its
  night side, where the jets show best.
- The Milky Way and the stars behind the planets, from NASA's star map of 1.7 billion
  catalogued stars, in their true directions: the band crosses the planets' orbits at
  about 60°, with its bright centre in Sagittarius.
- 8K textures load automatically for the body you fly to (on computers).

## Development

- `npm test` runs the unit tests (Node 18+, no dependencies to install).
- `node scripts/fetch-textures.mjs` re-downloads the planet textures.
- `node scripts/fetch-starmap.mjs` rebuilds the star map from NASA's 125 MB original
  (Windows only).
- `node scripts/fetch-enceladus-map.mjs` rebuilds Enceladus' map from NASA's 18 MB
  original (Windows only).
- `node scripts/fetch-io-map.mjs` rebuilds Io's map from NASA's original (Windows only).
- `node scripts/fetch-triton-map.mjs` rebuilds Triton's map from NASA's original
  (Windows only).
- `node scripts/fetch-pluto-maps.mjs` rebuilds Pluto's and Charon's maps from NASA's
  originals (Windows only).
- `npm run fetch-moons` rebuilds `src/data/moonCatalog.js` from JPL and Wikipedia.
- `npm run fetch-relief-maps` rebuilds the relief maps of the Moon, Mars and Mercury from
  their elevation data (Windows only; Mercury's is a 530 MB download).
- `npm run fetch-moon-maps` rebuilds the 15 moon maps from NASA 3D Resources
  (Windows only).
- `node scripts/fetch-starlink.mjs` refreshes the Starlink snapshot.
- `node scripts/fetch-ground-stations.mjs` refreshes the Starlink ground stations.
- `node scripts/fetch-voyager.mjs` re-downloads Voyager 1's trajectory from JPL Horizons;
  `node scripts/fetch-voyager.mjs 2` Voyager 2's.
- `node scripts/fetch-cassini.mjs` re-downloads Cassini's trajectory from JPL Horizons,
  with every orbit of Saturn and every close flyby of Titan and Enceladus.
- `node scripts/fetch-iss.mjs` refreshes the ISS element set from CelesTrak.
- `node scripts/fetch-hubble.mjs` refreshes Hubble's, `data/hubble.json`.
- `node scripts/fetch-new-horizons.mjs` re-downloads New Horizons' trajectory from JPL
  Horizons, and works out the flyby events from finer tracks.
- `node scripts/fetch-juno.mjs` re-downloads Juno's trajectory from JPL Horizons, with
  every orbit of Jupiter and every flyby within 10,000 km of Io, Europa, Ganymede or
  Callisto, and where the path as flown gives way to JPL's plan.
- `node scripts/fetch-messenger.mjs` re-downloads MESSENGER's trajectory from JPL
  Horizons, every five minutes round Mercury, and keeps a sample or two an orbit
  (`scripts/lib/horizons.mjs` is the reading of Horizons it uses).
- `node scripts/fetch-rover.mjs curiosity` (or `perseverance`) re-downloads a rover's
  flight to Mars from JPL Horizons and its drives from NASA's map of the mission.
  `node scripts/build-crater-ground.mjs gale` (or `jezero`) rebuilds the crater's ground
  from USGS's mosaics (see `textures/CREDITS.md`).
- `node scripts/fetch-jwst.mjs` re-downloads Webb's trajectory from JPL Horizons.
- `node scripts/fetch-artemis.mjs` re-downloads Orion's Artemis I trajectory from JPL Horizons.
- `node scripts/fetch-parker.mjs` re-downloads Parker Solar Probe's trajectory from JPL
  Horizons, hourly, and keeps only the samples needed to reproduce it.
- `node scripts/build-orion-model.mjs` builds the simple Orion model, `models/orion.*`.
- `node scripts/build-titan-model.mjs` builds the simple Titan IIIE-Centaur, `models/titan.*`,
  and its boosters, `models/titan-booster.*`.
- `python scripts/build-tour-sound.py <folder> voyager1` (or `discovery`) records a guided
  tour's narrator and mixes in its launch, `sounds/voyager1-tour.*` (or `discovery-tour.*`);
  run it after changing a caption (a test says so when they differ). The script names what it needs.
- `node scripts/fetch-launch-ground.mjs` re-downloads the pictures of the ground round
  Cape Canaveral and Edwards, `textures/launch/` (Windows only).
- `python scripts/cut-m100.py <picture> textures/tour` cuts Hubble's two pictures of M100 out
  of the one NASA published.
- `scripts/convert-shuttle-models.mjs` turned NASA's models into `models/discovery.*`,
  `models/hubble.*`, `models/shuttle-tank.*` and `models/shuttle-booster.*`, split into the
  parts that move and with some faults mended; `scripts/paint-discovery.py` then gives
  Discovery the lettering it had in 1990.
- `scripts/convert-jwst-model.mjs` turned NASA's Webb model into `models/jwst.*`, split
  into the parts that move (a one-off, like the Voyager converter).
- `scripts/convert-parker-model.mjs` turned NASA's Parker model into `models/parker.*`,
  with its two textures (a one-off, like the Voyager converter).
- `scripts/convert-cassini-model.mjs` turned NASA's Cassini-Huygens model into
  `models/cassini.*`, with the Huygens probe as a part that can be hidden.
- `scripts/convert-new-horizons-model.mjs` turned NASA's New Horizons model into
  `models/new-horizons.*`, its textures as WebP.
- `scripts/convert-juno-model.mjs` turned NASA's Juno model into `models/juno.*`, its
  textures as WebP.
- `scripts/build-cruise-model.mjs` builds the cruise stage and shell that carry the
  rovers to Mars (`models/cruise.*`) from their published dimensions.
- `scripts/convert-rover-model.mjs` turned NASA's models of the two rovers into
  `models/curiosity.*` and `models/perseverance.*`, their textures as WebP: each stood
  on its wheels at the origin and thinned to about 2 MB, Perseverance with its mast raised.
- `scripts/convert-messenger-model.mjs` turned NASA's MESSENGER model into
  `models/messenger.*`, its textures as WebP, turned so that its sunshade is on the
  axis the app points a spacecraft by.
- `scripts/convert-iss-model.mjs` turned NASA's ISS model into `models/iss.*`, scaled to
  metres and coloured (the source has no textures).
- `scripts/convert-voyager-model.mjs` turned NASA's model into `models/voyager1.*`
  (a one-off; see the file for how to run it).
- `window.sim` in the browser console exposes the running simulation for debugging.
- three.js 0.187.0 is vendored in `vendor/three/`; there is no build step.

Code layout: `src/astro/` (time, ephemeris, rotation; pure and tested), `src/scale.js`,
`src/camera/` (flights, controller), `src/scene/` (rendering), `src/ui/` (overlay),
`src/data/bodies.js` (facts and settings), `src/deeplink.js` (links into scenarios),
`src/scenarios/` (the scenario switcher and
each scenario; a scenario is `{ id, name, anchor, start, stop, update, card, liveRows }`,
with a `cardKey` that changes when its card does; a step of its card with an `id` can be
linked to).
A scenario can add its own object to the world (`world.addObject`), as Voyager does, so
the camera can focus it like a body. The two Voyagers are one scenario given two missions
(`src/scenarios/voyager.js`, `voyager2.js`), and so are Cassini, Juno and MESSENGER, the
three orbiters (`src/scenarios/orbiter.js`, with `cassini.js`, `juno.js` and `messenger.js`).
The Voyagers, Cassini, Parker, New Horizons, Juno and MESSENGER share `src/astro/flight.js` (a
flight from JPL tracks, hung on the app's planets near a flyby) and
`src/scene/flightPath.js` (its drawn path).
Guided tours are in `src/tour/`: `player.js` plays any of them (the clock, the scale and
the camera follow from the second it is at), `timeline.js` and `pose.js` are the pure
timetable and camera maths, `sound.js` keeps the recording in step with the picture. `voyager1.js` is Voyager 1's list of
shots and captions and `voyager1Tour.js` the scenery only it needs; `discovery.js` and
`discoveryTour.js` are Discovery's. A new tour is mostly a new list of shots. A place on Earth
seen from close by is a site (`src/astro/launchSite.js`) and its ground and sky
(`src/scene/siteStage.js`, `launch*.js`); Voyager 1's launch there is `src/astro/ascent.js` and
`src/scene/launch.js`, Discovery's `src/astro/shuttleAscent.js` and `src/scene/shuttleLaunch.js`.
STS-31 itself, from orbit to runway, is `src/astro/sts31.js` (pure) and `src/scene/discovery.js`.
The two rovers are one scenario given two missions (`src/scenarios/rover.js`, with
`curiosity.js` and `perseverance.js`). Their logic is `src/astro/rover.js` (flight, landing
and pace), `drive.js` (the route), `marsTime.js` (sols) and `craterGround.js` (the
ground's heights); `src/scene/craterGround.js` sets the ground into Mars
(`src/scene/mars.js` cuts the hole for it), `src/camera/surface.js` is the camera that
stands on the ground, and `src/scenarios/lightHold.js` holds the afternoon light, through
the one hook a scenario has on the clock (`steerClock`).

## Credits

- Planet, Sun, Moon and ring textures: [Solar System Scope](https://www.solarsystemscope.com/textures/),
  licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (based on NASA imagery).
- Milky Way and stars: [Deep Star Maps 2020](https://svs.gsfc.nasa.gov/4851),
  NASA/Goddard Space Flight Center Scientific Visualization Studio. Gaia DR2:
  ESA/Gaia/DPAC.
- Io map: "Jupiter - Io (A)" from [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources).
  Volcano positions: [USGS Gazetteer of Planetary Nomenclature](https://planetarynames.wr.usgs.gov/).
- Triton map: [PIA18668](https://science.nasa.gov/photojournal/map-of-triton/),
  NASA/JPL-Caltech/Lunar & Planetary Institute. Geysers: Soderblom et al.,
  [Science, 1990](https://pubs.usgs.gov/publication/70015940); their positions from the
  USGS Gazetteer of Planetary Nomenclature.
- Pluto map: [PIA11707](https://science.nasa.gov/photojournal/pluto-color-map/); Charon map:
  [PIA19866](https://science.nasa.gov/photojournal/global-map-of-plutos-moon-charon/); both
  NASA/Johns Hopkins University Applied Physics Laboratory/Southwest Research Institute.
- Enceladus map: [PIA18435](https://science.nasa.gov/photojournal/color-maps-of-enceladus-2014/),
  NASA/JPL-Caltech/Space Science Institute/Lunar and Planetary Institute. Reference
  positions for these moons' orbits: NASA/JPL Horizons.
- Earth normal and specular maps: three.js examples (NASA-derived).
- Relief of the Moon: LRO LOLA gridded heights, NASA/GSFC/MIT. Of Mars: MGS MOLA gridded
  heights, NASA/JPL/GSFC. Of Mercury: MESSENGER global elevation model, USGS Astrogeology
  Science Center/NASA/JHUAPL/Carnegie Institution of Washington.
- Orbital elements: E. M. Standish, JPL, "Approximate Positions of the Planets".
- Starlink, ISS and Hubble orbital data: [CelesTrak](https://celestrak.org). ISS model:
  "International Space Station (ISS) (B)" from NASA 3D Resources.
- Starlink ground stations: [Starlink Insider](https://starlinkinsider.com/starlink-gateway-locations/)
  and FCC filings, compiled as [juliensimon/starlink-ground-stations](https://huggingface.co/datasets/juliensimon/starlink-ground-stations)
  (March 2026 copy, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)).
- Voyager 1 and 2 trajectories: NASA/JPL [Horizons](https://ssd.jpl.nasa.gov/horizons/).
  Flyby and milestone facts: NASA/JPL.
- Voyager model (used for both): "Voyager Probe (A)" from [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources).
- Voyager 1's launch, in its guided tour: times of events from NASA's
  [Voyager press kit](https://planetary.s3.amazonaws.com/assets/presskit/voyager-launch.pdf) (77-136);
  the rocket's size, thrust and mass from NASA TM X-68249 and NASA SP-4012. The rocket's
  model is made for the app. The ground: MODIS on Terra, NASA GIBS, and aerial pictures
  from The National Map (USGS); see `textures/CREDITS.md`. The sound: NASA's recordings of
  STS-131 and an Atlas V. The narrator: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)
  (Apache 2.0); see `sounds/CREDITS.md`.
- STS-31: times and events from NASA's [mission report](https://ibiblio.org/apollo/Shuttle/Reports/Mission%20Reports/STS-31%20National%20Space%20Transportation%20System%20Mission%20Report.pdf)
  (NSTS-08207, May 1990); the climb from the press kit (90-44, April 1990). Models: "Space
  Shuttle (D)", "Space Shuttle Parts", "Space Shuttle Remote Manipulator System (Canadarm)"
  and "Hubble Space Telescope (A)" from NASA 3D Resources. The launch pad is made for the
  app. The ground: MODIS on Terra and Sentinel-2 (modified Copernicus Sentinel data 2021),
  NASA GIBS, and aerial pictures from The National Map (USGS). M100: NASA, STScI (1994). See
  `textures/CREDITS.md` and `sounds/CREDITS.md`.
- Webb trajectory: NASA/JPL Horizons. Deployment times: NASA's Webb blog (Dec 2021 – Jan 2022),
  ESA, Spaceflight Now and Scientific American. Model: "James Webb Space Telescope (A)" from
  NASA 3D Resources.
- Parker Solar Probe trajectory: NASA/JPL Horizons. Milestones: NASA; the corona crossing from
  Kasper et al., Physical Review Letters 127, 255101 (2021). Model: "Parker Solar Probe" from
  NASA 3D Resources.
- Cassini trajectory, and Titan's orbit (fitted to SAT441): NASA/JPL
  Horizons. Milestones: NASA/JPL and ESA. Model: "Cassini-Huygens (A)" from NASA 3D Resources.
- New Horizons trajectory: NASA/JPL Horizons. Milestones: NASA/JHUAPL/SwRI. Model: "New
  Horizons" from [NASA](https://science.nasa.gov/resource/new-horizons-3d-model/).
- Juno trajectory: NASA/JPL Horizons (JPL navigation team). Milestones: NASA/JPL-Caltech/SwRI.
  Model: "Juno (A)" from NASA 3D Resources.
- MESSENGER trajectory: NASA/JPL Horizons. Milestones: NASA/Johns Hopkins APL/Carnegie
  Institution of Washington. Model: "MErcury Surface, Space ENvironment, GEochemistry, and
  Ranging (MESSENGER)" from NASA 3D Resources.
- Curiosity and Perseverance: trajectories to Mars from NASA/JPL Horizons; drives
  (waypoints and traverses) from NASA/JPL-Caltech's maps of the missions (MMGIS); sol
  dates by the Mars24 algorithm (Allison & McEwen 2000, NASA GISS). Milestones:
  NASA/JPL-Caltech. The ground of Gale and Jezero: USGS Astrogeology, from HiRISE
  (NASA/JPL/University of Arizona) and CTX (NASA/JPL/MSSS); see `textures/CREDITS.md`.
  Models: "Curiosity Rover 3D Model" (NASA/JPL-Caltech, mars.nasa.gov) and "Mars 2020
  Perseverance Rover" from NASA 3D Resources. The cruise stage and shell are made for the app.
- Artemis I trajectory: NASA/JSC as-flown navigation data via NASA/JPL Horizons. Milestones:
  NASA. The Orion model is made for the app.
- Titan's map is a plain haze made for the app: in visible light that is all there is to see.
- Moon orbits: JPL Planetary Satellite Mean Elements, fitted to NASA/JPL Horizons. Sizes of
  small moons: Wikipedia, "List of natural satellites". Moon maps (Phobos, Deimos, Europa,
  Ganymede, Callisto, Mimas, Tethys, Dione, Rhea, Iapetus, Miranda, Ariel, Umbriel,
  Titania, Oberon): NASA 3D Resources.
- Rotation models: IAU Working Group on Cartographic Coordinates and Rotational Elements.
- Rendering: [three.js](https://threejs.org) (MIT).

See `textures/CREDITS.md` for details.
