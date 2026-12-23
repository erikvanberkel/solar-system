// Downloads the International Space Station's current element set from
// CelesTrak into data/iss.json. Dev tool only: the app itself never touches the network.
// Usage: node scripts/fetch-iss.mjs [file.tle]   (a local TLE file skips the download)
import { fetchElementSet } from './lib/element-set.mjs';

await fetchElementSet({ catalog: 25544, name: 'ISS', file: 'iss.json', from: process.argv[2] });
