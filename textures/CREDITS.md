# Texture credits

## Mars terrain normals, NASA MOLA

`8k/4k_mars_normal_mola.jpg` and `8k/8k_mars_normal_mola.jpg` are derived
from the 32-pixel-per-degree MGS MOLA MEGDR topography grid. Slopes are
exaggerated four times in the map and scaled by the existing relief setting.
Credit NASA/JPL/GSFC, [MOLA MEGDR](https://pds-geosciences.wustl.edu/missions/mgs/megdr.html).
Rebuild with `python scripts/build-mars-normals.py` (NumPy and Pillow required).

## Earth terrain normals, NOAA ETOPO1

`2k/2k_earth_terrain_normal.jpg` and `8k/8k_earth_terrain_normal.jpg` are
derived from NOAA's ETOPO1 Ice Surface grid. Ocean depths are flattened and
land slopes are exaggerated 12 times for visibility. Credit C. Amante and
B. W. Eakins, NOAA, 2009, [ETOPO1 Global Relief](https://www.ngdc.noaa.gov/mgg/global/relief/).
Rebuild with `python scripts/build-earth-normals.py` (NumPy and Pillow required).

## NASA CGI Moon Kit, LROC color

`8k/8k_moon_lroc.jpg` and `16k/16k_moon_lroc.jpg` are derived from NASA's
2025 LROC color map in the [CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/).
Credit NASA/Goddard Space Flight Center Scientific Visualization Studio and
the LRO/LROC team. The source is converted to 8-bit JPEG and the 8K version
is downsampled. Rebuild with `python scripts/fetch-lunar-color.py` (Pillow required).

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

## NASA 3D Resources map of Io

`1k_io.jpg` is converted from "Jupiter - Io (A)":
https://github.com/nasa/NASA-3D-Resources

NASA 3D Resources describes its assets as free and without copyright.
The unmapped patches at the poles are filled in from their edges.
Rebuild with `node scripts/fetch-io-map.mjs`.

## NASA 3D Resources maps of fifteen more moons

`1k_phobos.jpg`, `1k_deimos.jpg`, `1k_europa.jpg`, `1k_ganymede.jpg`, `1k_callisto.jpg`,
`1k_mimas.jpg`, `1k_tethys.jpg`, `1k_dione.jpg`, `1k_rhea.jpg`, `1k_iapetus.jpg`,
`1k_miranda.jpg`, `1k_ariel.jpg`, `1k_umbriel.jpg`, `1k_titania.jpg` and `1k_oberon.jpg`
are converted from the grey global maps "Mars - Phobos", "Mars - Deimos",
"Jupiter - Europa", "Jupiter - Ganymede", "Jupiter - Callisto", "Saturn - Mimas",
"Saturn - Tethys", "Saturn - Dione", "Saturn - Rhea", "Saturn - Iapetus",
"Uranus - Miranda", "Uranus - Ariel", "Uranus - Umbriel", "Uranus - Titania" and
"Uranus - Oberon": https://github.com/nasa/NASA-3D-Resources

NASA 3D Resources describes its assets as free and without copyright.
Kept at 1440 × 720, grey. The lines along the maps' edges, the seams where sheets
of the source meet (Phobos, Deimos, Dione), a cut-off label (Deimos) and black
corners (Deimos, Dione) are painted over. Voyager 2 saw only the southern halves
of Uranus's five moons: the rest, about 60% of each map, is filled with the grey at
the edge of the imaged part, blending into one even tone. Those five are turned
south up: the app puts at the top the pole a moon's orbit turns counter-clockwise
about, which for them is the south pole. Rebuild with
`node scripts/fetch-moon-maps.mjs`.

## NASA Voyager 2 map of Triton

`2k_triton.jpg` and `8k_triton.jpg` are converted from PIA18668, "Map of Triton":
https://science.nasa.gov/photojournal/map-of-triton/

Credit: NASA/JPL-Caltech/Lunar & Planetary Institute.

Scaled down, the grid lines drawn on it painted over, and the area never imaged
filled with flat grey. Colours are as published (enhanced, close to natural).
Rebuild with `node scripts/fetch-triton-map.mjs`.

## NASA New Horizons maps of Pluto and Charon

`2k_pluto.jpg` and `4k_pluto.jpg` are converted from PIA11707, "Pluto Color Map":
https://science.nasa.gov/photojournal/pluto-color-map/

`2k_charon.jpg` and `4k_charon.jpg` are converted from PIA19866, "Global Map of
Pluto's Moon Charon":
https://science.nasa.gov/photojournal/global-map-of-plutos-moon-charon/

Credit: NASA/Johns Hopkins University Applied Physics Laboratory/Southwest Research
Institute.

Scaled to 4096 × 2048 and 2048 × 1024. Pluto's map is turned so longitude 0 is in the
middle, in enhanced colour as published; Charon's is tinted to its grey. The south of
both, never imaged, is filled with the colour at the edge of the imaged part, blending
into one even tone. Rebuild with `node scripts/fetch-pluto-maps.mjs`.

## NASA Cassini map of Enceladus

`2k_enceladus.jpg` and `4k_enceladus.jpg` are converted from PIA18435, "Color Maps of
Enceladus - 2014": https://science.nasa.gov/photojournal/color-maps-of-enceladus-2014/

Credit: NASA/JPL-Caltech/Space Science Institute/Lunar and Planetary Institute.

Scaled down, turned so longitude 0 is in the middle, and recoloured: the original
shows enhanced colour, so most of it is removed and the map brightened.
Rebuild with `node scripts/fetch-enceladus-map.mjs`.

## USGS maps of Gale and Jezero craters

`ground/gale-patch-8k.jpg`, `ground/gale-patch-4k.jpg` and `ground/gale-ring.jpg`, and
the same for `jezero`, are made from USGS Astrogeology's mosaics: the MSL Gale Merged
Orthophoto Mosaic (25 cm, v3) for Gale; the Mars 2020 TRN HiRISE orthomosaic (25 cm)
and CTX orthomosaic (6 m) for Jezero. The ground's heights (`data/ground/`) come from
the MSL Gale Merged DEM (1 m, v3), the Mars 2020 TRN HiRISE DTM (1 m) and CTX DTM
(20 m), and the Mars MGS MOLA – MEX HRSC Blended DEM Global (200 m, v2).

Public domain (USGS). HiRISE: NASA/JPL/University of Arizona; CTX: NASA/JPL/Malin
Space Science Systems; HRSC: ESA/DLR/FU Berlin.

The grey mosaics are coloured with `8k_mars.jpg` (Solar System Scope, above) blurred
to 20 km, so the ground matches the globe; beyond the mosaics the ring's picture is
that map itself. Rebuild with `node scripts/build-crater-ground.mjs gale` (and
`jezero`); the script names the dependencies it needs.

## three.js example textures

`earth_specular_2048.jpg` comes from the three.js
repository (https://github.com/mrdoob/three.js, `examples/textures/planets/`),
MIT licensed, derived from NASA imagery.

## Titan

`2k_titan.jpg` is a plain haze made for the app; in visible light Titan's
surface cannot be seen.

Re-download the other maps, and remake Titan's, with `node scripts/fetch-textures.mjs`.

## Relief maps of the Moon, Mars and Mercury

`2k_moon_normal.jpg`, `4k_moon_normal.jpg`, `2k_mars_normal.jpg`,
`2k_mercury_normal.jpg` and `4k_mercury_normal.jpg` hold the slope of the ground, worked
out from public elevation data:

- Moon: Lunar Orbiter Laser Altimeter gridded heights, 16 points per degree
  (`ldem_16.img`), NASA/GSFC/MIT, from the PDS Geosciences Node.
- Mars: Mars Orbiter Laser Altimeter gridded heights, 16 points per degree
  (`megt90n000eb.img`), NASA/JPL/GSFC, from the PDS Geosciences Node.
- Mercury: "Mercury MESSENGER Global DEM 665m v2", USGS Astrogeology Science Center,
  NASA/JHUAPL/Carnegie Institution of Washington.

The slopes are stored four times steeper than they are. Rebuild with
`node scripts/fetch-relief-maps.mjs`.

## The ground round Cape Canaveral and Edwards

`launch/region.jpg` is a true-colour picture by the MODIS instrument on NASA's Terra
satellite, 21 September 2019, from NASA's Global Imagery Browse Services (GIBS), part of
NASA's Earth Science Data and Information System. `launch/cape.jpg`, `launch/pad.jpg`
and `launch/pad39b.jpg` are aerial pictures from The National Map (USGS), the sea beyond them
painted in. `launch/california.jpg` is by MODIS on Terra too, 29 April 2021. Public domain.

`launch/antelope-valley.jpg` and `launch/edwards.jpg` are true-colour pictures by the Sentinel-2
satellites, 3 May 2021 (Harmonized Landsat Sentinel-2, NASA GIBS): contains modified Copernicus
Sentinel data 2021, free to use with that credit.

Rebuild with `node scripts/fetch-launch-ground.mjs`.

## The galaxy M100

`tour/m100-before.jpg` and `tour/m100-after.jpg` are Hubble's pictures of the middle of M100
from before and after its repair (27 November and 31 December 1993), cut out of the one NASA
and the Space Telescope Science Institute published in January 1994 and laid exactly over
each other. Credit: NASA, STScI. Public domain. Rebuild with `python scripts/cut-m100.py`.
