# Starlink: how a signal travels — design

Approved 2026-11-29 ("go ahead").

## Intent

Inside the existing Starlink scenario, show how a message gets from one place on
Earth to another: up from a dish by radio, along laser links between satellites
when needed, down to a ground station, and on by fibre. The user did not say why
they want it; the app's habit is real data told honestly, so the routing follows
how Starlink actually behaves rather than an idealised "lasers all the way" network.

## Goals

- A few preset trips, each showing a different case of Starlink routing.
- The route drawn on the real, moving constellation and real ground stations, and
  kept live: it re-forms as satellites move (the scenario runs at 1 min/s).
- A "Send" action that plays a pulse along the route in slow motion with the real
  milliseconds counting up, and the card listing each leg with distance and time.

## Non-goals

- Picking your own places by clicking on Earth (possible later).
- The return trip, dish-to-dish calls, network load, weather, Starlink's assignment
  of dishes to internet exchanges (PoPs).

## Anti-goals

- Presenting the laser pairing or the ground leg as exact. Both are modelled; the
  card says so.

## Approaches considered

1. **Realistic (picked by Claude; the user said "your choice").** The signal comes
   down at the first ground station it can reach; fibre carries the rest. Lasers
   appear only where no ground station is in reach: at sea, in the air, near the poles.
2. **Lasers all the way.** The signal stays in space until it is over the
   destination, compared against undersea fibre. Dramatic, but not how Starlink
   routes customer traffic today.

## Design

**Trips** (one row of buttons on the Starlink card, plus "Off"):

| Trip | Shows |
|---|---|
| Scottish Highlands → London | straight down to a nearby ground station, no lasers |
| Ship in the mid-Atlantic → London | lasers until a ground station is in reach |
| Flight over the Pacific → Los Angeles | a long laser chain |
| McMurdo Station, Antarctica → Christchurch | through the polar orbits |

Exact start points are the builder's to tune so each trip shows its case.

**Routing rule.** The dish uses satellites at least 25° above its horizon (the
long-standing FCC limit). From those, the quickest path in light-time through the
laser network to any satellite that sees an operational ground station at least 25°
up; the signal comes down there. The ground leg from that station to the destination
is fibre: great-circle distance × a route factor, at two thirds of light speed, shown
as an estimate.

**Laser network.** SpaceX says each satellite has 3 lasers at up to 200 Gbps; a link
over 5,400 km has been reported. Each satellite links to the nearest satellite ahead
and behind in its own orbit plane and to one in a neighbouring plane of the same
shell; links are mutual, at most 5,000 km long, and must pass above the atmosphere.
Only satellites in the working altitude band take part (not ones being raised or
lowered). The card says the real pairing is not public.

**What you see.** With a trip on: all operational ground stations as small markers
on Earth; the start and destination marked; the route as lines in distinct colours
for radio (up and down), laser and fibre (along the surface). The other satellites
stay visible. The route recomputes several times a second.

**Send.** Pauses the clock and moves a pulse along the route in slow motion (a fixed
ratio of screen time to signal time, so longer trips take longer); a counter shows
the elapsed real milliseconds; then the clock resumes.

**Card.** With a trip on, the card lists the legs instead of the shell groups, e.g.
"Radio up · 640 km · 2.1 ms", "Lasers · 3 hops · 5,900 km · 19.7 ms", "Radio down ·
…", "Fibre (estimate) · …", and the total. Facts credit the ground station list.

**Data.** `data/ground-stations.json`: name, latitude, longitude of the operational
ground stations, converted once from the CC-BY-4.0 dataset
huggingface.co/datasets/juliensimon/starlink-ground-stations (compiled from FCC
filings and Starlink Insider's community list), with a fetch script like the others.
Coordinates are approximate.

## Left to the builder

Colours, slow-motion ratio, fibre route factor, how many neighbouring-plane links
(one, or one each side if the count of 3 is kept), how often to recompute, how
ground stations are drawn, and the exact preset coordinates.
