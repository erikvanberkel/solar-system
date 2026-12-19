import { jdFromUTC } from '../astro/time.js';
import { createRoverScenario } from './rover.js';

// What to frame behind the craft on the way to Mars. Leaving Earth, its
// direction swings round fast for the first hours, so the camera is set for
// where things stand half a day on.
const BACKDROP = {
  launch: { body: 'earth', leadDays: 0.5 },
  landing: { body: 'mars', turn: -0.35 },
};

// The steps of the mission (see milestones in src/astro/rover.js). A step on
// the ground is a day the rover was at the place the text tells of.
const MILESTONES = [
  {
    id: 'launch', label: 'Launch',
    text: 'Lifted off from Cape Canaveral on 26 November 2011 on an Atlas V, folded up inside a shell 4.5 m across with a ring of solar cells and thrusters on top to fly it there. The trip to Mars took eight and a half months and 567 million km.',
  },
  {
    id: 'landing', label: 'Landing',
    text: 'On 6 August 2012 it hit the top of Mars\'s air at 5.8 km a second. Seven minutes later it stood on its wheels: slowed first by its heat shield, then a parachute, then lowered on cords from a rocket-powered crane, a way of landing never tried before. The place was named Bradbury Landing, on the floor of Gale crater.',
  },
  {
    id: 'yellowknife', label: 'Yellowknife Bay', jd: jdFromUTC(2013, 1, 8),
    text: 'Before heading for the mountain it drove the other way, to a hollow called Yellowknife Bay, and on 8 February 2013 drilled into a rock on another planet for the first time. The grey powder was mudstone from the bed of an old lake, whose water was neither too acid nor too salty: a place where microbes could have lived.',
  },
  {
    id: 'sharp', label: 'The foot of Mount Sharp', jd: jdFromUTC(2014, 8, 24),
    text: 'After two years and nine kilometres it reached Pahrump Hills in September 2014, the lowest layers of Mount Sharp: a mountain 5 km high in the middle of the crater, built of layer on layer of old lake mud and windblown sand. Climbing it is reading Mars\'s history from the bottom up.',
  },
  {
    id: 'murray', label: 'Murray Buttes', jd: jdFromUTC(2016, 8, 8),
    text: 'In August and September 2016 it wound its way between the Murray Buttes, flat-topped hills of sandstone some 15 m high: the remains of old sand dunes, turned to stone and then worn away again by the wind.',
  },
  {
    id: 'ridge', label: 'Vera Rubin Ridge', jd: jdFromUTC(2017, 10, 1),
    text: 'From September 2017 it spent over a year on Vera Rubin Ridge, a hard band along the mountain\'s side that had been seen from orbit to hold hematite, an iron mineral that often forms in water. The rock was so hard that the drill, newly back at work after a year\'s fault, failed on some of it.',
  },
  {
    id: 'clay', label: 'The clay unit', jd: jdFromUTC(2019, 3, 6),
    text: 'Past the ridge lies Glen Torridon, a valley rich in clay, one of the reasons Gale was chosen: clay forms in water and keeps a good record of it. The first hole drilled here, in April 2019, held more clay than any sample before it.',
  },
  {
    id: 'sulfate', label: 'The sulfate unit', jd: jdFromUTC(2022, 9, 3),
    text: 'In the autumn of 2022, through a narrow pass, it reached the layers it had been making for since landing: rock rich in salty sulfates, left as Mars\'s water dried up. Here the mountain records the planet turning from wet to dry.',
  },
  {
    id: 'gediz', label: 'Gediz Vallis', jd: jdFromUTC(2024, 4, 30),
    text: 'In 2024 it explored Gediz Vallis, a channel cut down the mountainside by water or by landslides, late in Mars\'s wet times. On 30 May 2024 a wheel cracked a rock open and showed yellow crystals inside: pure sulfur, never seen on Mars before.',
  },
  {
    id: 'boxwork', label: 'The boxwork', jd: jdFromUTC(2025, 9, 19),
    text: 'From 2025 it worked among the boxwork: low ridges that cross each other like a spider\'s web, kilometres across, seen from orbit long before. They are thought to be minerals that groundwater left in cracks in the rock, standing proud now the softer rock between has blown away. In October 2025 it drilled into one of the hollows between them.',
  },
  {
    id: 'today', label: 'The latest drive',
    text: 'The end of the route in the app\'s copy of NASA\'s record of where the rover has been. Built for a mission of two years, it is still climbing.',
  },
];

/**
 * Scenario: Curiosity, from its launch in 2011 to its latest drive, along
 * JPL's trajectory to Mars and NASA's record of its route up Mount Sharp in
 * Gale crater (bundled copies; refresh them with scripts/fetch-rover.mjs). See
 * createRoverScenario.
 */
export function createCuriosityScenario(deps) {
  return createRoverScenario(deps, {
    id: 'curiosity',
    name: 'Curiosity',
    hotkey: 'u',
    color: '#ffb36b',
    dataUrl: 'data/curiosity.json',
    modelUrl: 'models/curiosity',
    crater: 'gale',
    mastM: 2.2,
    type: 'Mars rover · NASA / JPL',
    facts: [
      ['Launched', '26 Nov 2011 · Atlas V'],
      ['Landed', '6 Aug 2012 · Bradbury Landing, Gale crater'],
      ['Mass', '899 kg'],
      ['Size', '3 m long, 2.7 m wide, 2.2 m tall'],
      ['Power', 'A plutonium generator, about 110 W'],
    ],
    waiting: 'On the launch pad at Cape Canaveral, waiting for 26 November 2011.',
    milestones: MILESTONES,
    backdrop: BACKDROP,
  });
}
