// Preset trips for the Starlink scenario, each picked to show a different way
// Starlink carries a message. `expect` is what test/starlinkTrips.test.js checks
// against the bundled snapshot: how many laser hops the route usually takes.
// A trip's `id` is what a link names it by (`?scenario=starlink&step=flight`).
const LONDON = { name: 'London', lat: 51.507, lon: -0.128 };

export const TRIPS = [
  {
    id: 'highlands',
    label: 'Highlands → London',
    note: 'no lasers',
    from: { name: 'Croft in the Highlands', lat: 57.9, lon: -5.2 },
    to: LONDON,
    expect: { maxLasers: 0 },
  },
  {
    id: 'ship',
    label: 'Ship → London',
    note: 'lasers at sea',
    from: { name: 'Ship in the mid-Atlantic', lat: 32, lon: -28 },
    to: LONDON,
    // Comes down in Europe, not across the ocean in Newfoundland.
    expect: { minLasers: 1, landsEastOf: -20 },
  },
  {
    id: 'flight',
    label: 'Flight → Los Angeles',
    note: 'a long laser chain',
    from: { name: 'Flight over the Pacific', lat: -12, lon: -140 },
    to: { name: 'Los Angeles', lat: 34.052, lon: -118.244 },
    expect: { minLasers: 3 },
  },
  {
    id: 'mcmurdo',
    label: 'McMurdo → Christchurch',
    note: 'polar orbits',
    from: { name: 'McMurdo Station', lat: -77.846, lon: 166.676 },
    to: { name: 'Christchurch', lat: -43.532, lon: 172.637 },
    // Only the 70° and 97° orbits reach this far south.
    expect: { minLasers: 1, firstShellIn: [2, 3] },
  },
];
