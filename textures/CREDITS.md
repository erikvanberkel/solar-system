# Texture credits

## Solar System Scope — CC BY 4.0

The `2k_*`, `4k_*` and `8k_*` maps of the Sun, planets, Moon and Saturn's rings
come from Solar System Scope: https://www.solarsystemscope.com/textures/

They are licensed under Creative Commons Attribution 4.0 International
(https://creativecommons.org/licenses/by/4.0/). The maps are based on NASA
elevation and imagery data, with colours tuned to true-colour photos from
MESSENGER, Viking, Cassini and the Hubble Space Telescope.

## NASA Deep Star Maps 2020

`2k_starmap.jpg` and `8k_starmap.jpg` (the Milky Way and stars) are converted from
`starmap_2020_8k.exr`: https://svs.gsfc.nasa.gov/4851

Credit: NASA/Goddard Space Flight Center Scientific Visualization Studio.
Gaia DR2: ESA/Gaia/DPAC.

Brightened (exposure x 3) and saved as JPEG; the 2K map is also scaled down.
Rebuild with `node scripts/fetch-starmap.mjs`.

## three.js example textures

`earth_normal_2048.jpg` and `earth_specular_2048.jpg` come from the three.js
repository (https://github.com/mrdoob/three.js, `examples/textures/planets/`),
MIT licensed, derived from NASA imagery.

Re-download the other maps with `node scripts/fetch-textures.mjs`.
