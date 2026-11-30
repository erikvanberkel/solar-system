import { createVoyagerScenario } from './voyager.js';
import { milestones } from '../astro/voyager2.js';

/**
 * Scenario: Voyager 2's flight from launch to today, past all four giant
 * planets. Voyager 1's scenario (see voyager.js) flown by its twin.
 */
export function createVoyager2Scenario(deps) {
  return createVoyagerScenario({
    ...deps,
    mission: {
      id: 'voyager2',
      name: 'Voyager 2',
      hotkey: 'g', // for the Grand Tour; V is Voyager 1's
      color: '#8fe3b0',
      dataUrl: 'data/voyager2.json',
      milestones,
      waiting: 'On the launch pad at Cape Canaveral, waiting for 20 August 1977.',
    },
  });
}
