import * as THREE from 'three';
import { createConstellation, sunlitByShell, equatorOfDateInScene, SHELLS } from '../astro/satellites.js';
import { createSatelliteLayer } from '../scene/satellites.js';

const SHELL_COLORS = ['#ffbe5c', '#cfe0ff', '#6ff0b8', '#ff8ad0']; // 43°, 53°, 70°, 97°
const SHELL_NOTES = ['tropics and mid-latitudes', 'the original shells', 'high latitudes', 'pole to pole'];
const START_SPEED = 60; // one simulated minute per second: an orbit takes about a minute and a half
const num = (x) => Math.round(x).toLocaleString('en-US');
const round10 = (x) => Math.round(x / 10) * 10;

/**
 * Scenario: the Starlink constellation around Earth, from a bundled snapshot
 * of CelesTrak tracking data (refresh it with scripts/fetch-starlink.mjs).
 */
export function createStarlinkScenario({ scene, world, clock, controller, url = 'data/starlink.json' }) {
  let constellation = null;
  let layer = null;
  let snapshotDate = null;
  const sunLocal = [1, 0, 0];
  const shellOn = SHELLS.map(() => true);

  async function load() {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const snapshot = await res.json();
    constellation = createConstellation(snapshot);
    snapshotDate = new Date(snapshot.date);
    layer = createSatelliteLayer({ count: constellation.count, shell: constellation.shell, colors: SHELL_COLORS });
    // Element sets live in the equatorial frame of their date.
    const f = equatorOfDateInScene(constellation.epochJd);
    layer.points.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(new THREE.Vector3(...f.x), new THREE.Vector3(...f.y), new THREE.Vector3(...f.z)),
    );
    layer.points.visible = false;
    scene.add(layer.points);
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
      layer.points.visible = false;
    },

    update({ jd, viewportHeightPx, pixelRatio }) {
      constellation.positionsKm(jd, layer.positions);
      layer.commit();
      const sunDir = layer.place({
        centerUnits: world.views.get('earth').group.position,
        sunPosUnits: world.views.get('sun').group.position,
        viewportHeightPx,
        pixelRatio,
      });
      sunDir.toArray(sunLocal);
    },

    card() {
      const { count, stats, shellCounts } = constellation;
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
        description:
          'Every dot is one satellite, on its real orbit as tracked on the date above. Colours mark how steeply an orbit is tilted to the equator: steeper orbits reach higher latitudes. Click a group to hide or show it. Dots dim inside Earth\'s shadow. They are drawn far larger than the satellites, which are only a few metres across.',
      };
    },

    /** Counts cover the shells that are switched on. */
    liveRows() {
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
