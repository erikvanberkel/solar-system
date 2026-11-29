// Downloads the planet textures into textures/2k and textures/8k. The star map
// behind them comes from scripts/fetch-starmap.mjs.
// Dev tool only: the app itself never touches the network.
// Usage: node scripts/fetch-textures.mjs
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'textures');
const SSS = 'https://www.solarsystemscope.com/textures/download/';
const THREE = 'https://raw.githubusercontent.com/mrdoob/three.js/r187/examples/textures/planets/';

const FILES = [
  ...[
    '2k_sun.jpg', '2k_mercury.jpg', '2k_venus_atmosphere.jpg', '2k_earth_daymap.jpg',
    '2k_earth_nightmap.jpg', '2k_earth_clouds.jpg', '2k_moon.jpg', '2k_mars.jpg',
    '2k_jupiter.jpg', '2k_saturn.jpg', '2k_saturn_ring_alpha.png', '2k_uranus.jpg',
    '2k_neptune.jpg',
  ].map((f) => ({ dir: '2k', file: f, base: SSS })),
  ...[
    '8k_sun.jpg', '8k_mercury.jpg', '4k_venus_atmosphere.jpg', '8k_earth_daymap.jpg',
    '8k_earth_nightmap.jpg', '8k_earth_clouds.jpg', '8k_moon.jpg', '8k_mars.jpg',
    '8k_jupiter.jpg', '8k_saturn.jpg', '8k_saturn_ring_alpha.png',
  ].map((f) => ({ dir: '8k', file: f, base: SSS })),
  ...['earth_normal_2048.jpg', 'earth_specular_2048.jpg'].map((f) => ({ dir: '2k', file: f, base: THREE })),
];

async function exists(path) {
  try {
    return (await stat(path)).size > 0;
  } catch {
    return false;
  }
}

let failed = 0;
for (const { dir, file, base } of FILES) {
  const target = join(ROOT, dir, file);
  if (await exists(target)) {
    console.log(`skip  ${dir}/${file}`);
    continue;
  }
  await mkdir(dirname(target), { recursive: true });
  const res = await fetch(base + file);
  if (!res.ok) {
    console.error(`FAIL  ${dir}/${file}: HTTP ${res.status}`);
    failed++;
    continue;
  }
  const bytes = Buffer.from(await res.arrayBuffer());
  await writeFile(target, bytes);
  console.log(`ok    ${dir}/${file} (${(bytes.length / 1e6).toFixed(1)} MB)`);
}
if (failed) {
  console.error(`${failed} file(s) failed`);
  process.exit(1);
}
