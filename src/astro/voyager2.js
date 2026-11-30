// Voyager 2's milestones. Its flight is the same spacecraft and logic as
// Voyager 1's (see voyager.js), on the slower route that took in all four giant planets.
import { LEAD_DAYS } from './voyager.js';
import { jdFromDate } from './time.js';

const utc = (...args) => jdFromDate(new Date(Date.UTC(...args)));

/** Voyager 2's milestones in order. `jd` is the moment itself, `jumpJd` where the clock lands when you pick it. */
export function milestones(events, nowJd) {
  const flyby = (id, label, text) => ({ id, label, jd: events[id].jd, jumpJd: events[id].jd - LEAD_DAYS, text });
  return [
    {
      id: 'launch', label: 'Launch', jd: events.launch, jumpJd: events.launch,
      text: 'Lifted off from Cape Canaveral on a Titan IIIE-Centaur on 20 August 1977, sixteen days before Voyager 1. Its slower route used a line-up of the giant planets that comes round about once every 175 years: each one\'s gravity would fling it on to the next.',
    },
    flyby('jupiter', 'Jupiter flyby', 'Passed 721,000 km from Jupiter\'s centre on 9 July 1979, four months after its twin and twice as far out, with a closer look at the cracked ice of the moon Europa. Jupiter\'s gravity sped it on toward Saturn.'),
    flyby('saturn', 'Saturn flyby', 'Passed 100,000 km above Saturn\'s clouds on 26 August 1981. Voyager 1 had left the plane of the planets here; Voyager 2 was aimed so that Saturn\'s gravity turned it toward Uranus, where no spacecraft had been.'),
    flyby('uranus', 'Uranus flyby', 'Passed 81,500 km above the clouds of Uranus on 24 January 1986, after eight years in flight. It found ten new moons, two new rings and a magnetic field tilted far off the planet\'s axis. No spacecraft has been back.'),
    flyby('neptune', 'Neptune flyby', 'On 25 August 1989 it skimmed less than 5,000 km above the clouds over Neptune\'s north pole, its closest pass of any planet, and five hours later flew by the moon Triton and its geysers. The pass bent its path south, out of the plane of the planets.'),
    {
      id: 'interstellar', label: 'Interstellar space', jd: utc(2018, 10, 5), jumpJd: utc(2018, 10, 5),
      text: 'On 5 November 2018, at 119 times Earth\'s distance from the Sun, it followed Voyager 1 out of the Sun\'s bubble of charged particles. Its plasma instrument still worked (Voyager 1\'s had failed in 1980), so it made the first direct measurements of the crossing.',
    },
    {
      id: 'today', label: 'Today', jd: nowJd, jumpJd: nowJd,
      text: 'Still flying and still in contact, the only spacecraft to have visited Uranus and Neptune. It is so far south in the sky that only one dish, near Canberra in Australia, can send it commands. It gains about 3.2 Earth–Sun distances every year.',
    },
  ];
}
