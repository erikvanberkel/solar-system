import * as THREE from 'three';
import { createConstellation, sunlitByShell, equatorOfDateInScene, SHELLS } from '../astro/satellites.js';
import { buildLaserMesh } from '../astro/laserMesh.js';
import { findRoute, routeHolds, routeLegs, pulseAt, totalMs } from '../astro/routing.js';
import { earthFixedBasis, surfacePointKm } from '../astro/earthFixed.js';
import { createSatelliteLayer } from '../scene/satellites.js';
import { createSignalRouteView, ROUTE_COLORS } from '../scene/signalRoute.js';
import { TRIPS } from './starlinkTrips.js';
import { formatThousands as num } from '../ui/format.js';
import { fetchJson } from '../fetchFile.js';
import { BODY_BY_ID } from '../data/bodies.js';

const DATA_URL = 'data/starlink.json';
const STATIONS_URL = 'data/ground-stations.json';
const SHELL_COLORS = ['#ffbe5c', '#cfe0ff', '#6ff0b8', '#ff8ad0']; // 43°, 53°, 70°, 97°
const SHELL_NOTES = ['tropics and mid-latitudes', 'the original shells', 'high latitudes', 'pole to pole'];
const START_SPEED = 60; // one simulated minute per second: an orbit takes about a minute and a half
const round10 = (x) => Math.round(x / 10) * 10;
const km = (x) => `${num(x)} km`;
const ms = (x) => `${x.toFixed(1)} ms`;

// Trips: a message from a dish to a place, through the satellites.
const MESH_REFRESH_S = 600; // simulated seconds between rebuilds of the laser network...
const MESH_MIN_GAP_S = 2; // ...and at least this many real seconds, as a rebuild takes a few tens of ms
const ROUTE_REFRESH_S = 0.5; // real seconds between route searches while the old route still holds
const SLOW_MOTION = 100; // a Send plays at one hundredth of the signal's speed
const ARRIVAL_HOLD_S = 0.6;
const TRIP_DIM = 0.45; // the swarm steps back while a trip is shown
const TRIP_VIEW_DISTANCE_KM = 2.8 * BODY_BY_ID.earth.equatorialRadiusKm;
const MARK_LIFT_KM = 8; // markers sit just above the ground, clear of it in the depth test

/**
 * Scenario: the Starlink constellation around Earth, from a bundled snapshot
 * of CelesTrak tracking data (refresh it with scripts/fetch-starlink.mjs), and
 * trips that show how a message travels through it to a ground station
 * (scripts/fetch-ground-stations.mjs).
 */
export function createStarlinkScenario({ scene, world, clock, controller, camera }) {
  let constellation = null;
  let placedJd = null; // when the satellites were last placed
  let layer = null;
  let snapshotDate = null;
  let frame = null; // the equatorial frame the element sets live in
  let stations = null; // [name, lat, lon]
  let stationsKm = null; // on the ground, for the routing
  let stationMarks = null; // lifted a little, for drawing
  let view = null;
  const sunLocal = [1, 0, 0];
  const shellOn = SHELLS.map(() => true);

  let trip = null;
  let mesh = null;
  let meshAt = -Infinity;
  let route = null;
  let routeJd = null;
  let routeAt = -Infinity;
  let legs = null;
  let sending = null; // { elapsedMs, holdS, wasPaused }
  let realS = 0;

  async function load() {
    const [snapshot, stationList] = await Promise.all([fetchJson(DATA_URL), fetchJson(STATIONS_URL)]);
    constellation = createConstellation(snapshot);
    snapshotDate = new Date(snapshot.date);
    layer = createSatelliteLayer({ count: constellation.count, shell: constellation.shell, colors: SHELL_COLORS });
    // Element sets live in the equatorial frame of their date.
    frame = equatorOfDateInScene(constellation.epochJd);
    layer.points.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(new THREE.Vector3(...frame.x), new THREE.Vector3(...frame.y), new THREE.Vector3(...frame.z)),
    );
    layer.points.visible = false;
    scene.add(layer.points);

    stations = stationList.stations;
    stationsKm = new Float64Array(3 * stations.length);
    stationMarks = new Float32Array(3 * stations.length);
    view = createSignalRouteView({ stationCount: stations.length });
    scene.add(view.group);
  }

  function cancelSend() {
    if (!sending) return;
    clock.paused = sending.wasPaused;
    sending = null;
  }

  function send() {
    if (sending || !legs) return;
    sending = { elapsedMs: 0, holdS: 0, wasPaused: clock.paused };
    clock.paused = true; // the satellites barely move in a tenth of a second anyway
  }

  /** Turns a trip on, or off if it is the one shown; the view swings round to face it. */
  function pickTrip(next) {
    cancelSend();
    trip = trip === next ? null : next;
    route = legs = null;
    routeJd = null;
    layer.uniforms.opacity.value = trip ? TRIP_DIM : 1;
    view.setVisible(!!trip);
    if (!trip) return;
    const basis = earthFixedBasis(clock.jd, frame);
    const a = surfacePointKm(trip.from.lat, trip.from.lon, basis);
    const b = surfacePointKm(trip.to.lat, trip.to.lon, basis);
    const dir = new THREE.Vector3(a[0] + b[0], a[1] + b[1], a[2] + b[2]).normalize().applyQuaternion(layer.points.quaternion);
    controller.focus('earth', { dir: dir.toArray(), distanceKm: TRIP_VIEW_DISTANCE_KM });
  }

  function updateTrip(jd, dt) {
    realS += dt;
    view.group.position.copy(layer.points.position);
    view.group.quaternion.copy(layer.points.quaternion);
    view.group.scale.copy(layer.points.scale);

    const basis = earthFixedBasis(jd, frame);
    stations.forEach(([, lat, lon], g) => {
      stationsKm.set(surfacePointKm(lat, lon, basis), 3 * g);
      stationMarks.set(surfacePointKm(lat, lon, basis, MARK_LIFT_KM), 3 * g);
    });
    view.setStations(stationMarks);
    const startKm = surfacePointKm(trip.from.lat, trip.from.lon, basis);
    const destKm = surfacePointKm(trip.to.lat, trip.to.lon, basis);
    view.setEndpoints(
      surfacePointKm(trip.from.lat, trip.from.lon, basis, MARK_LIFT_KM),
      surfacePointKm(trip.to.lat, trip.to.lon, basis, MARK_LIFT_KM),
      trip.from.name,
      trip.to.name,
    );

    const positionsKm = layer.positions;
    // The clock was started again mid-Send: that moment has passed, and the clock is the user's.
    if (sending && !clock.paused) sending = null;
    if (!sending) {
      // Time may run either way, at any speed: what counts is how far it has moved.
      const meshStale = !mesh || (Math.abs(jd - mesh.jd) * 86400 > MESH_REFRESH_S && realS - meshAt >= MESH_MIN_GAP_S);
      if (meshStale) {
        mesh = buildLaserMesh(constellation, positionsKm, jd);
        meshAt = realS;
        routeJd = null;
      }
      // A fresh search twice a second, and at once when the route breaks (at speed, every frame).
      const due =
        routeJd === null ||
        (jd !== routeJd &&
          (realS - routeAt >= ROUTE_REFRESH_S || (route && !routeHolds(route, { positionsKm, startKm, stationsKm }))));
      if (due) {
        route = findRoute({ positionsKm, links: mesh.links, active: mesh.active, startKm, stationsKm });
        routeJd = jd;
        routeAt = realS;
      }
    }
    // Rebuilt every frame from where the satellites are now, so the lines move with them.
    legs = route ? routeLegs(route, { positionsKm, startKm, stationsKm, destKm }) : null;
    view.setRoute(legs);

    if (sending && legs) {
      const total = totalMs(legs);
      sending.elapsedMs = Math.min(total, sending.elapsedMs + (dt * 1000) / SLOW_MOTION);
      if (sending.elapsedMs >= total) sending.holdS += dt;
      view.setPulse(pulseAt(legs, sending.elapsedMs));
      if (sending.holdS >= ARRIVAL_HOLD_S) cancelSend();
    } else {
      if (sending) cancelSend();
      view.setPulse(null);
    }
    view.hideOccludedLabels(camera);
  }

  function tripRows() {
    if (routeJd === null) return [['Route', 'finding one…']];
    if (!legs) return [['Route', 'no satellite path right now']];
    const up = legs[0];
    const lasers = legs.filter((l) => l.kind === 'laser');
    const down = legs.find((l) => l.kind === 'down');
    const fibre = legs.find((l) => l.kind === 'fibre');
    const laserKm = lasers.reduce((s, l) => s + l.km, 0);
    const laserMs = lasers.reduce((s, l) => s + l.ms, 0);
    const total = totalMs(legs);
    const rows = [
      ['Radio up', `${km(up.km)} · ${ms(up.ms)}`],
      ['Lasers', lasers.length ? `${lasers.length} hop${lasers.length === 1 ? '' : 's'} · ${km(laserKm)} · ${ms(laserMs)}` : 'none needed'],
      ['Radio down', `${km(down.km)} · ${ms(down.ms)}`],
      ['Ground station', stations[route.station][0]],
      ['Fibre (estimate)', `~${km(fibre.km)} · ~${ms(fibre.ms)}`],
      ['Travel time', ms(total)],
    ];
    if (sending) rows.unshift(['Signal', `${ms(sending.elapsedMs)} of ${ms(total)}`]);
    return rows;
  }

  return {
    id: 'starlink',
    name: 'Starlink',
    hotkey: 's',
    color: SHELL_COLORS[1],
    /** The scenario's card replaces this body's card while the scenario runs. */
    anchor: 'earth',

    async start() {
      if (!layer) await load();
      layer.points.visible = true;
      clock.setNow();
      clock.speed = START_SPEED;
      clock.paused = false;
      if (controller.focusId !== 'earth' || controller.distanceKm() > 2 * world.frameDistanceKm('earth')) {
        controller.focus('earth');
      }
    },

    stop() {
      if (trip) pickTrip(trip); // turns it off
      layer.points.visible = false;
    },

    update({ jd, viewportWidthPx, viewportHeightPx, pixelRatio, dt = 0 }) {
      if (jd !== placedJd) {
        // While the clock stands still (as it does for a message sent) so do the satellites.
        constellation.positionsKm(jd, layer.positions);
        layer.commit();
        placedJd = jd;
      }
      const sunDir = layer.place({
        centerUnits: world.views.get('earth').group.position,
        sunPosUnits: world.views.get('sun').group.position,
        viewportHeightPx,
        pixelRatio,
      });
      sunDir.toArray(sunLocal);
      if (trip) {
        view.setViewport(viewportWidthPx, viewportHeightPx, pixelRatio);
        updateTrip(jd, dt);
      }
    },

    /** Changes whenever the card needs redrawing. */
    cardKey() {
      return [trip?.id, !!sending, !!legs].join('|');
    },

    card() {
      const { count, stats, shellCounts } = constellation;
      const steps = [
        { label: 'Off', note: 'just the satellites', current: !trip, go: () => trip && pickTrip(trip) },
        ...TRIPS.map((t) => ({ id: t.id, label: t.label, note: t.note, current: trip === t, go: () => pickTrip(t) })),
      ];
      if (trip) {
        return {
          name: 'Starlink',
          type: 'How a message travels',
          color: SHELL_COLORS[1],
          facts: [
            ['From', trip.from.name],
            ['To', trip.to.name],
            ['Ground stations', `${num(stations.length)} operating`],
            ['Lasers', '3 per satellite'],
          ],
          legend: [
            { color: ROUTE_COLORS.radio, label: 'Radio', note: 'between the ground and a satellite', value: '' },
            { color: ROUTE_COLORS.laser, label: 'Laser', note: 'from satellite to satellite', value: '' },
            { color: ROUTE_COLORS.fibre, label: 'Fibre', note: 'on the ground, estimated', value: '' },
            { color: ROUTE_COLORS.station, label: 'Ground stations', note: 'approximate sites', value: num(stations.length) },
          ],
          controls: legs
            ? [{ label: 'Signal', options: [{ label: sending ? 'Sending…' : 'Send', active: !!sending, select: send }] }]
            : null,
          steps,
          description:
            'The dish talks by radio to a satellite at least 25° above the horizon. If that satellite can see a ground station, the message goes straight down; if not, lasers pass it on until a satellite can. It comes down at the first station it reaches, and fibre carries it from there. Send plays it at a hundredth of its speed. The times are the signal\'s travel alone: the dish, satellites and stations add more on top. Which satellites the lasers join is modelled, as SpaceX does not publish it. Ground stations: Starlink Insider and FCC filings, via juliensimon/starlink-ground-stations (CC BY 4.0).',
        };
      }
      return {
        name: 'Starlink',
        type: 'Satellite constellation · SpaceX',
        color: SHELL_COLORS[1],
        facts: [
          ['Satellites', num(count)],
          ['Altitude', `${round10(stats.altitudeKm[0])}–${round10(stats.altitudeKm[1])} km`],
          ['One orbit', `${Math.round(stats.periodMin)} min`],
          ['Speed', `${stats.speedKmS.toFixed(1)} km/s`],
          ['Tracked on', snapshotDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })],
        ],
        // Each row switches its shell on and off.
        legend: SHELLS.map((s, i) => ({
          color: SHELL_COLORS[i],
          label: `${s.label} orbits`,
          note: SHELL_NOTES[i],
          count: shellCounts[i],
          on: shellOn[i],
          toggle: () => {
            shellOn[i] = !shellOn[i];
            layer.setShellVisible(i, shellOn[i]);
          },
        }))
          .sort((a, b) => b.count - a.count)
          .map(({ count: n, ...row }) => ({ ...row, value: num(n) })),
        steps,
        description:
          'Every dot is one satellite, on its real orbit as tracked on the date above. Colours mark how steeply an orbit is tilted to the equator: steeper orbits reach higher latitudes. Click a group to hide or show it. Dots dim inside Earth\'s shadow. They are drawn far larger than the satellites, which are only a few metres across. Pick a trip to see how a message travels through them.',
      };
    },

    /** Counts cover the shells that are switched on. */
    liveRows() {
      if (trip) return tripRows();
      const sum = (perShell) => perShell.reduce((total, n, i) => total + (shellOn[i] ? n : 0), 0);
      const shown = sum(constellation.shellCounts);
      const lit = sum(sunlitByShell(layer.positions, constellation.shell, sunLocal));
      const rows = [
        ['In sunlight', num(lit)],
        ['In Earth\'s shadow', num(shown - lit)],
      ];
      if (shown < constellation.count) rows.unshift(['Shown', `${num(shown)} of ${num(constellation.count)}`]);
      return rows;
    },
  };
}
