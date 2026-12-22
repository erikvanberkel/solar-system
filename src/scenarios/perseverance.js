import { jdFromUTC } from '../astro/time.js';
import { LEAVING_EARTH } from './common.js';
import { createRoverScenario } from './rover.js';

// What to frame behind the craft on the way to Mars (see backdropDir).
const BACKDROP = {
  launch: LEAVING_EARTH,
  landing: { body: 'mars', turn: -0.35 },
};

// The steps of the mission (see milestones in src/astro/rover.js). A step on
// the ground is a day the rover was at the place the text tells of.
const MILESTONES = [
  {
    id: 'launch', label: 'Launch',
    text: 'Lifted off from Cape Canaveral on 30 July 2020 on an Atlas V, in the same kind of shell and cruise stage that carried Curiosity, with a small helicopter folded under its belly. The trip to Mars took six and a half months and 472 million km.',
  },
  {
    id: 'landing', label: 'Landing',
    text: 'On 18 February 2021 it came down as Curiosity had, under a parachute and then on cords from a rocket-powered crane, with one thing new: it compared what its camera saw with a map and steered itself clear of the cliffs and boulders. The place was named Octavia E. Butler Landing, on the floor of Jezero crater.',
  },
  {
    id: 'ingenuity', label: 'Ingenuity flies', jd: jdFromUTC(2021, 3, 19),
    text: 'On 19 April 2021, with the rover watching from 64 m away, the helicopter Ingenuity rose 3 m, hovered and landed: the first powered flight on another planet, in air a hundredth as thick as Earth\'s. Meant for five flights, it made 72 before a rotor broke in January 2024. It is told of here but not drawn.',
  },
  {
    id: 'sample', label: 'The first sample', jd: jdFromUTC(2021, 8, 6),
    text: 'Its main work is to collect rock for a later mission to bring to Earth. A first try in August 2021 crumbled to powder; in early September it drilled a core the size of a piece of chalk from a rock named Rochette and sealed it in a titanium tube. The rock is volcanic: Jezero\'s floor is old lava.',
  },
  {
    id: 'delta', label: 'The delta and the depot', jd: jdFromUTC(2023, 0, 28),
    text: 'From April 2022 it studied the reason for coming here: the delta, a fan of mud and sand that a river laid down in the lake that filled the crater 3.5 billion years ago. At its foot, between 21 December 2022 and 28 January 2023, it laid ten sample tubes on the ground in a zigzag: a spare set, in case the rover cannot hand over its own.',
  },
  {
    id: 'cheyava', label: 'Cheyava Falls', jd: jdFromUTC(2024, 6, 21),
    text: 'In the old river valley that fed the lake it found a reddish rock with pale spots ringed in black, like a leopard\'s. On Earth, spots like these can form where microbes live in rock. On 21 July 2024 it took a core of it: only study on Earth could tell whether life made them.',
  },
  {
    id: 'rim', label: 'The crater rim', jd: jdFromUTC(2024, 11, 12),
    text: 'In August 2024 it left the crater floor and climbed half a kilometre up the inside of Jezero\'s rim, over slopes of up to 20°, slipping on loose sand. It reached the top, at a place named Lookout Hill, on 12 December 2024. The rim is rock thrown up from deep down when the crater was made: older than anything it had seen.',
  },
  {
    id: 'witchhazel', label: 'Witch Hazel Hill', jd: jdFromUTC(2025, 2, 10),
    text: 'Just over the top, on the rim\'s outer slope, lies Witch Hazel Hill, where layer on layer of very old rock stands open. In the first months of 2025 it took samples here faster than anywhere before, among them rock that formed in water before Jezero itself existed.',
  },
  {
    id: 'today', label: 'The latest drive',
    text: 'The end of the route in the app\'s copy of NASA\'s record of where the rover has been. It is still driving, and still filling sample tubes.',
  },
];

/**
 * Scenario: Perseverance, from its launch in 2020 to its latest drive, along
 * JPL's trajectory to Mars and NASA's record of its route over the floor of
 * Jezero crater, up its delta and over its rim (bundled copies; refresh them
 * with scripts/fetch-rover.mjs). See createRoverScenario.
 */
export function createPerseveranceScenario(deps) {
  return createRoverScenario(deps, {
    id: 'perseverance',
    name: 'Perseverance',
    hotkey: 'b', // for Octavia E. Butler Landing; P is taken
    color: '#8fd3ff',
    dataUrl: 'data/perseverance.json',
    modelUrl: 'models/perseverance',
    crater: 'jezero',
    mastM: 2.2,
    type: 'Mars rover · NASA / JPL',
    facts: [
      ['Launched', '30 Jul 2020 · Atlas V'],
      ['Landed', '18 Feb 2021 · Octavia E. Butler Landing, Jezero crater'],
      ['Mass', '1,025 kg'],
      ['Size', '3 m long, 2.7 m wide, 2.2 m tall'],
      ['Power', 'A plutonium generator, about 110 W'],
    ],
    waiting: 'On the launch pad at Cape Canaveral, waiting for 30 July 2020.',
    milestones: MILESTONES,
    backdrop: BACKDROP,
  });
}
