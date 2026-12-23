// Downloads the Hubble Space Telescope's current element set from CelesTrak into
// data/hubble.json. Dev tool only: the app itself never touches the network.
// Usage: node scripts/fetch-hubble.mjs [file.tle]   (a local TLE file skips the download)
import { fetchElementSet } from './lib/element-set.mjs';

await fetchElementSet({ catalog: 20580, name: 'Hubble', file: 'hubble.json', from: process.argv[2] });
