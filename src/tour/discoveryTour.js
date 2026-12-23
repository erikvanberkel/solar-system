import { jdFromDate } from '../astro/time.js';
import { M100 } from '../astro/sts31.js';
import { EDWARDS } from '../astro/launchSite.js';
import { createShuttleLaunch } from '../scene/shuttleLaunch.js';
import { createSiteStage } from '../scene/siteStage.js';
import { createSkyPicture } from '../scene/skyPicture.js';
import { allOrNone } from '../allOrNone.js';
import { createScenery } from './scenery.js';
import { M100_DEG, discoveryShots } from './discovery.js';

const NO_PICTURE = { strength: 0, share: 0 };
const DESERT_SMALL_PX = 1024; // on a device short of memory: the launch is in memory with it

/**
 * Discovery's guided tour, for createTourPlayer: the shots, and the scenery only
 * they need (the launch and the desert it comes home to: made each time the tour
 * plays, as they take too much memory to keep; and Hubble's pictures of a galaxy).
 * `craft()` gives the scenario's two craft (see createDiscoveryAndHubble), `today()`
 * Hubble's orbit now; `end` is the scenario's own way of taking the view back.
 */
export function createDiscoveryTour({ scene, camera, world, store, craft, today, end }) {
  const scenery = createScenery({ world, load: loadSites });
  let picture = null;
  let ownFill = 0;

  async function loadSites() {
    const [launch, desert] = await allOrNone([
      createShuttleLaunch({ scene, store }),
      createSiteStage({ id: 'desert', name: 'Edwards', scene, store, site: EDWARDS, smallPx: DESERT_SMALL_PX }),
    ]);
    return {
      launch, desert, objects: [launch.object, launch.stack, desert.object],
      release() {
        launch.release();
        desert.release();
      },
    };
  }

  /** What is in the picture for a shot, or for none of them. */
  function stage({ launch, landing, fill = 0 }) {
    const high = [launch, landing].includes('high'), sites = scenery.now;
    craft().fill.value = sites.launch.fill.value = fill;
    sites.launch.show(!!launch, { high });
    sites.desert.show(!!landing, { high });
    // In the air the sky is one of its own, seen from inside.
    world.views.get('earth').showAir(!launch && !landing, { withClouds: high || (!launch && !landing) });
  }

  return {
    name: 'Discovery and Hubble: a guided tour',
    minutes: 3,
    sound: 'sounds/discovery-tour.mp3', // made by scripts/build-tour-sound.py
    async prepare() {
      const [before, after] = await Promise.all([store.loadOne('tour/m100-before.jpg'), store.loadOne('tour/m100-after.jpg'), scenery.prepare()]);
      ownFill = craft().fill.value;
      if (picture) return; // it is there from the last time
      picture = createSkyPicture({ before, after, toward: M100, widthDeg: M100_DEG });
      scene.add(picture.mesh);
    },
    shots: () => discoveryShots({ positionKm: world.positionKm, today: today(), nowJd: jdFromDate(new Date()) }),
    enter: stage,
    /** Each frame, once everything stands where it will be drawn. */
    place(originKm, { shot, u }) {
      picture.update(shot.picture?.(u) ?? NO_PICTURE, camera);
    },
    end() {
      stage({ fill: ownFill });
      picture.update(NO_PICTURE, camera);
      end();
      scenery.drop();
    },
    cancel: scenery.drop,
  };
}
