import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseElements, parsePhysical, parseDiscovery, parseWikipediaList, displayName, moonId, matchKey, tableRates, tableTiming,
} from '../scripts/lib/moon-tables.mjs';

// Rows pasted from the real pages (blank lines and long references trimmed).

// https://ssd.jpl.nasa.gov/sats/elem/
const ELEMENTS_HEAD = `<table id="sat_elem" class="sat-elem table table-striped table-bordered">
  <thead>
    <tr>
      <th>ID</th>
      <th>Planet<br>&nbsp;</th>
      <th>Satellite<br>&nbsp;</th>
    </tr>
  </thead>
  <tbody>`;
const ELEMENTS = `${ELEMENTS_HEAD}
    <tr>
      <td>0</td>
      <td>Earth</td>
      <td>Moon</td>
      <td>301</td>
      <td class="text-center">
        DE405/LE405
      </td>
      <td class="text-center">
        <a href="#EC" ng-click="$event.preventDefault();open('#EC')">
          ecliptic
        </a>
      </td>
      <td class="text-nowrap">2000-01-01.5</td>
      <td class="text-center">384400.</td>
      <td class="text-center">0.0554</td>
      <td class="text-center">318.15</td>
      <td class="text-center">135.27</td>
      <td class="text-center">5.16</td>
      <td class="text-center">125.08</td>
      <td class="text-center">27.322</td>
      <td class="text-center">5.997</td>
      <td class="text-center">18.600</td>
      <td class="text-center"></td>
      <td class="text-center"></td>
      <td class="text-center"></td>
      <td class="text-center">n/a</td>
    </tr>
    <tr>
      <td>5</td>
      <td>Jupiter</td>
      <td>Ganymede</td>
      <td>503</td>
      <td class="text-center">
        <a href="#JUP365" ng-click="$event.preventDefault();open('#JUP365')">JUP365</a>
      </td>
      <td class="text-center">
        <a href="#LP" ng-click="$event.preventDefault();open('#LP')">
          Laplace
        </a>
      </td>
      <td class="text-nowrap">2000-01-01.5</td>
      <td class="text-center">1070400.</td>
      <td class="text-center">0.001</td>
      <td class="text-center">198.3</td>
      <td class="text-center">324.8</td>
      <td class="text-center">0.2</td>
      <td class="text-center">58.5</td>
      <td class="text-center">7.155588</td>
      <td class="text-center">68.301</td>
      <td class="text-center">137.812</td>
      <td class="text-center">268.2</td>
      <td class="text-center">64.6</td>
      <td class="text-center">0.1</td>
      <td class="text-center"><a href="#refs">29</a></td>
    </tr>
    <tr>
      <td>456</td>
      <td>Pluto</td>
      <td>Charon</td>
      <td>901</td>
      <td class="text-center">
        <a href="#PLU060" ng-click="$event.preventDefault();open('#PLU060')">PLU060</a>
      </td>
      <td class="text-center">
        <a href="#EQ" ng-click="$event.preventDefault();open('#EQ')">
          equatorial
        </a>
      </td>
      <td class="text-nowrap">2000-01-01.5</td>
      <td class="text-center">19600.</td>
      <td class="text-center">0.000</td>
      <td class="text-center">0.0</td>
      <td class="text-center">304.1</td>
      <td class="text-center">0.0</td>
      <td class="text-center">0.0</td>
      <td class="text-center">6.387222</td>
      <td class="text-center">-</td>
      <td class="text-center">-</td>
      <td class="text-center"></td>
      <td class="text-center"></td>
      <td class="text-center"></td>
      <td class="text-center"><a href="#refs">6</a></td>
    </tr>
  </tbody>
</table>`;

const PUCK_TWICE = `${ELEMENTS_HEAD}
    <tr>
      <td>414</td>
      <td>Uranus</td>
      <td>Miranda</td>
      <td>705</td>
      <td class="text-center">
        <a href="#URA182" ng-click="$event.preventDefault();open('#URA182')">URA182</a>
      </td>
      <td class="text-center">
        <a href="#EQ" ng-click="$event.preventDefault();open('#EQ')">
          equatorial
        </a>
      </td>
      <td class="text-nowrap">2000-01-01.5</td>
      <td class="text-center">129846.</td>
      <td class="text-center">0.001</td>
      <td class="text-center">154.8</td>
      <td class="text-center">73.0</td>
      <td class="text-center">4.4</td>
      <td class="text-center">100.9</td>
      <td class="text-center">1.413479</td>
      <td class="text-center">8.939</td>
      <td class="text-center">17.787</td>
      <td class="text-center"></td>
      <td class="text-center"></td>
      <td class="text-center"></td>
      <td class="text-center"><a href="#refs">45</a></td>
    </tr>
    <tr>
      <td>415</td>
      <td>Uranus</td>
      <td>Puck</td>
      <td>715</td>
      <td class="text-center">
        <a href="#URA182" ng-click="$event.preventDefault();open('#URA182')">URA182</a>
      </td>
      <td class="text-center">
        <a href="#EQ" ng-click="$event.preventDefault();open('#EQ')">
          equatorial
        </a>
      </td>
      <td class="text-nowrap">2000-01-01.5</td>
      <td class="text-center">86004.</td>
      <td class="text-center">0.000</td>
      <td class="text-center">0.0</td>
      <td class="text-center">50.1</td>
      <td class="text-center">0.3</td>
      <td class="text-center">216.1</td>
      <td class="text-center">0.761833</td>
      <td class="text-center">2.226</td>
      <td class="text-center">4.454</td>
      <td class="text-center"></td>
      <td class="text-center"></td>
      <td class="text-center"></td>
      <td class="text-center"><a href="#refs">45</a></td>
    </tr>
    <tr>
      <td>425</td>
      <td>Uranus</td>
      <td>Puck</td>
      <td>715</td>
      <td class="text-center">
        <a href="#URA184" ng-click="$event.preventDefault();open('#URA184')">URA184</a>
      </td>
      <td class="text-center">
        <a href="#LP" ng-click="$event.preventDefault();open('#LP')">
          Laplace
        </a>
      </td>
      <td class="text-nowrap">2025-01-01.0</td>
      <td class="text-center">86007.</td>
      <td class="text-center">0.009</td>
      <td class="text-center">337.0</td>
      <td class="text-center">264.1</td>
      <td class="text-center">1.1</td>
      <td class="text-center">111.2</td>
      <td class="text-center">0.7618</td>
      <td class="text-center">1.9</td>
      <td class="text-center">3.9</td>
      <td class="text-center">77.3</td>
      <td class="text-center">15.2</td>
      <td class="text-center">180.0</td>
      <td class="text-center"><a href="#refs">10</a></td>
    </tr>
  </tbody>
</table>`;

// https://ssd.jpl.nasa.gov/sats/phys_par/ (its value cells are never closed)
const PHYSICAL = `<table id="sat_phys_par" class="sat-phys-par table table-striped table-bordered table-hover">
  <thead>
    <tr>
      <th rowspan="2" class="text-left">&nbsp;<br/>Planet</th>
    </tr>
  </thead>
  <tbody>
<tr>
<td class="text-left">Jupiter</td>
<td class="text-left">Europa</td>
<td class="text-center">502</td>
<td class="text-center">
3202.71210
<td class="text-center">
0.00181
<td class="text-center">
<a href="#JUP365" ng-click="$event.preventDefault();open('#JUP365')">JUP365</a>
</td>
<td class="text-center">
1560.80
<td class="text-center">
0.30
<td class="text-center">
<a href="#refs">1</a>
</td>
<td class="text-center">
3.0130
<td class="text-center">
0.0017
<td class="text-center">
<a href="#notes">*</a>
</td>
</tr>
<tr>
<td class="text-left">Neptune</td>
<td class="text-left">Nereid</td>
<td class="text-center">802</td>
<td class="text-center">
0.00000
<td class="text-center">
0.00000
<td class="text-center">
<a href="#NEP101" ng-click="$event.preventDefault();open('#NEP101')">NEP101</a>
</td>
<td class="text-center">
170.00
<td class="text-center">
25.00
<td class="text-center">
<a href="#refs">1</a>
</td>
<td class="text-center">
n/a
<td class="text-center">
n/a
<td class="text-center">
n/a
</td>
</tr>
<tr>
<td class="text-left">Pluto</td>
<td class="text-left">Kerberos</td>
<td class="text-center">904</td>
<td class="text-center">
<0.0002
<td class="text-center">
n/a
<td class="text-center">
<a href="#PLU060" ng-click="$event.preventDefault();open('#PLU060')">PLU060</a>
</td>
<td class="text-center">
6.0
<td class="text-center">
1.0
<td class="text-center">
<a href="#refs">3</a>
</td>
<td class="text-center">
n/a
<td class="text-center">
n/a
<td class="text-center">
n/a
</td>
</tr>
  </tbody>
</table>`;

// https://ssd.jpl.nasa.gov/sats/discovery.html
const DISCOVERY = `<table class="sat-discovery table table-bordered table-hover">
  <thead>
    <tr>
      <th>IAU<br>number</th>
      <th>IAU<br>name</th>
    </tr>
  </thead>
  <tbody>
<tr class="sat-discovery-planet">
  <td colspan="6">Satellites of  Mars:
    2</td>
</tr>
<tr>
  <td class="text-right">I</td>
  <td>Phobos</td>
  <td></td>
  <td>1877</td>
  <td>A. Hall</td>
  <td class="text-nowrap">IAU WGPSN</td>
</tr>
<tr class="sat-discovery-planet">
  <td colspan="6">Satellites of  Jupiter:
    115</td>
</tr>
<tr>
  <td class="text-right">XVIII</td>
  <td>Themisto</td>
  <td>S/1975 J1 = S/2000 J1</td>
  <td>1975, 2000</td>
  <td>C.T. Kowal, E. Roemer (1975), S.S. Sheppard, D.C. Jewitt, Y.R. Fernandez, G. Magnier (2000)</td>
  <td class="text-nowrap">IAUC 7525</td>
</tr>
<tr class="sat-discovery-planet">
  <td colspan="6">Satellites of  Saturn:
    293</td>
</tr>
<tr>
  <td class="text-right"></td>
  <td></td>
  <td>S/2019 S17</td>
  <td>2019</td>
  <td>S.S. Sheppard, , D.C. Jewitt, E.J. Ashton, B.J. Gladman, J.-M. Petit, M. Alexandersen</td>
  <td class="text-nowrap">MPEC 2023-J172</td>
</tr>
  </tbody>
</table>`;

// https://en.wikipedia.org/wiki/List_of_natural_satellites (wikitext)
const WIKIPEDIA = `[[Pluto]], the largest dwarf planet by diameter, has five known moons.

{| class="wikitable sortable" style="width:100%; border:0; text-align:center;"
|-
! style="width:10%;" | Name
! class="unsortable" style="width:8%;"| Image
! style="width:5%;"| Parent
! style="width:5%;"| Numeral
! style="width:10%;" | Mean radius (km)
!Mass (10<sup>18</sup> kg)
! style="width:10%;" | Orbital [[semi-major axis]] (km)
! style="width:10%;"| [[Sidereal period]] ([[Day|d]]) <br />(r = retrograde)
! style="width:10%;"| Discovery year
! style="width:10%;"| Year Announced
! style="width:30%;"| Discovered by
![[Apparent magnitude|Apparent Magnitude]]{{efn|Apparent magnitudes sourced from the moon's respective Wikipedia page.}}
! class="unsortable" style="width:10%;" | Notes
! class="unsortable" style="width:4%;"| Reference(s)
|- style="background:#E9967A"
| [[Phobos (moon)|Phobos]]
| style="background:black;" |[[Image:Phobos colour 2008.jpg|50px|center]] || [[Mars]] || data-sort-value="001" |I (1)
|| {{val|11.08|0.4}}
| 0.0106 || {{val|9375|}} || 0.318
| 1877 || 1877 || [[Asaph Hall|Hall]]
| 11.8 || [[Synchronous rotation]] || <ref name="Ernst2023">{{cite journal
 |display-authors = etal
 |first1     = Carolyn M. |last1 = Ernst
 |title      = High-resolution shape models of Phobos and Deimos from stereophotoclinometry
 |pmid = 37378051 |bibcode = 2023EP&S...75..103E|pmc= 10290967
  }}</ref>
|- style="background:#FFE8E8"
| '''''[[Io (moon)|Io]]'''''
| style="background:black;" |[[File:Io highest resolution true color.jpg|alt=|center|50x50px]]|| [[Jupiter]] || data-sort-value="001" |I (1)
|| {{sort|1821.6|{{val|1821.6|0.5|fmt=commas}}}}
|89,300|| 421,800 || 1.769
| 1610 || 1610 || [[Galileo Galilei|Galileo]]
|5.02|| Main-group moon ([[Galilean moons|Galilean]]) ||<ref name="nasa_satellite_parameters" /><ref name="Showman1999">{{Cite journal |last1=Showman |first1=Adam P. |date=1999 |title=The Galilean Satellites}}</ref>
|- style="background:#ffc;"
| [[S/2019 S 40]]
| || Saturn || data-sort-value="999" |—
| {{sort|0001.5|1.5}}
| || 24,549,100 || 1,436.04 (r)
| 2019 || 2025 || Ashton et al.
| || Retrograde [[Irregular moons|irregular]] ([[Norse group|Norse]]) || <ref name="MPEC-2025-E155"/>
|}

== See also ==`;

test('JPL names are written as astronomers write them', () => {
  assert.equal(displayName('S2019_S_41'), 'S/2019 S 41');
  assert.equal(displayName('S2023_U1'), 'S/2023 U 1');
  assert.equal(displayName('Europa'), 'Europa');
  assert.equal(moonId('S/2019 S 41'), 's-2019-s-41');
  assert.equal(moonId('Moon'), 'moon');
  // The key tables are matched on: JPL's, the discovery table's and Wikipedia's spellings agree.
  assert.equal(matchKey('S2003_J_18'), matchKey('S/2003 J18'));
  assert.equal(matchKey('S/2003 J 18'), 's2003j18');
});

test('an elements row gives numbers, the frame and the Laplace pole', () => {
  const ganymede = parseElements(ELEMENTS).find((m) => m.name === 'Ganymede');
  assert.deepEqual(ganymede, {
    planet: 'jupiter', name: 'Ganymede', code: 503, ephemeris: 'JUP365', frame: 'Laplace',
    epochJd: 2451545, a: 1070400, e: 0.001, w: 198.3, M: 324.8, i: 0.2, node: 58.5,
    P: 7.155588, Papsis: 68.301, Pnode: 137.812, ra: 268.2, dec: 64.6, tilt: 0.1,
  });
});

test('a dash or an empty cell is null, a trailing full stop is dropped', () => {
  const rows = parseElements(ELEMENTS);
  assert.deepEqual(rows.map((m) => m.name), ['Moon', 'Ganymede', 'Charon']);
  const charon = rows.find((m) => m.name === 'Charon');
  assert.equal(charon.Papsis, null);
  assert.equal(charon.Pnode, null);
  assert.equal(charon.ra, null);
  assert.equal(charon.a, 19600);
  assert.equal(charon.frame, 'equatorial');
  const moon = rows.find((m) => m.name === 'Moon');
  assert.equal(moon.a, 384400);
  assert.equal(moon.frame, 'ecliptic');
  assert.equal(moon.ephemeris, 'DE405/LE405');
});

test('Puck, listed twice, is kept once, from the later epoch', () => {
  const rows = parseElements(PUCK_TWICE);
  assert.deepEqual(rows.map((m) => m.name), ['Miranda', 'Puck']);
  const puck = rows[1];
  assert.equal(puck.ephemeris, 'URA184');
  assert.equal(puck.epochJd, 2460676.5); // 2025-01-01.0
  assert.equal(puck.a, 86007);
  assert.equal(puck.frame, 'Laplace');
});

test('a Wikipedia row gives the radius, both years and the family', () => {
  const rows = parseWikipediaList(WIKIPEDIA);
  assert.deepEqual(rows.find((m) => m.name === 'S/2019 S 40'), {
    name: 'S/2019 S 40', planet: 'saturn', radiusKm: 1.5, year: 2019, announced: 2025, group: 'Norse',
  });
  assert.deepEqual(rows.find((m) => m.name === 'Io'), {
    name: 'Io', planet: 'jupiter', radiusKm: 1821.6, year: 1610, announced: 1610, group: 'Galilean',
  });
  const phobos = rows.find((m) => m.name === 'Phobos');
  assert.equal(phobos.planet, 'mars');
  assert.equal(phobos.radiusKm, 11.08);
  assert.equal(phobos.group, null); // its notes name no family
  assert.equal(rows.length, 3);
});

test('the physical table gives GM and radius; an upper limit or a zero is no value', () => {
  const rows = parsePhysical(PHYSICAL);
  assert.deepEqual(rows[0], { planet: 'jupiter', name: 'Europa', code: 502, gmKm3S2: 3202.7121, radiusKm: 1560.8 });
  assert.deepEqual(rows[1], { planet: 'neptune', name: 'Nereid', code: 802, gmKm3S2: null, radiusKm: 170 });
  assert.deepEqual(rows[2], { planet: 'pluto', name: 'Kerberos', code: 904, gmKm3S2: null, radiusKm: 6 });
});

test('the discovery table gives each moon its planet, year and discoverers', () => {
  const rows = parseDiscovery(DISCOVERY);
  assert.deepEqual(rows, [
    { planet: 'mars', name: 'Phobos', designations: [], year: 1877, by: 'A. Hall' },
    {
      planet: 'jupiter', name: 'Themisto', designations: ['S/1975 J1', 'S/2000 J1'], year: 1975,
      by: 'C.T. Kowal, E. Roemer (1975), S.S. Sheppard, D.C. Jewitt, Y.R. Fernandez, G. Magnier (2000)',
    },
    {
      planet: 'saturn', name: null, designations: ['S/2019 S17'], year: 2019,
      by: 'S.S. Sheppard, D.C. Jewitt, E.J. Ashton, B.J. Gladman, J.-M. Petit, M. Alexandersen',
    },
  ]);
});

// Two rows of JPL's elements table as parseElements reads them: the Moon goes
// forward (tilt 5.16°), Phoebe backwards (175.2°). Periods in days, Papsis and Pnode in years.
const MOON_ROW = { frame: 'ecliptic', epochJd: 2451545, a: 384400, e: 0.0554, w: 318.15, M: 135.27, i: 5.16, node: 125.08, P: 27.322, Papsis: 5.997, Pnode: 18.6 };
const PHOEBE_ROW = { frame: 'Laplace', epochJd: 2451545, a: 12929400, e: 0.164, w: 240.3, M: 308, i: 175.2, node: 192.7, P: 550.30391, Papsis: 468.321, Pnode: 741.483 };

test('a forward moon\'s node turns backwards, and its closest point at ω\'s rate less the node\'s', () => {
  const rates = tableRates(MOON_ROW);
  assert.ok(Math.abs(rates.lon - 360 / 27.322) < 1e-12);
  assert.ok(Math.abs(rates.node + 360 / (18.6 * 365.25)) < 1e-12, `node ${rates.node}°/day`); // −0.052991
  assert.ok(Math.abs(rates.peri - (360 / (5.997 * 365.25) - 360 / (18.6 * 365.25))) < 1e-12, `closest point ${rates.peri}°/day`); // +0.111363
  assert.ok(rates.node < 0 && rates.peri > 0);
});

test('a backwards moon\'s node turns forward, and its closest point at ω\'s rate plus the node\'s', () => {
  const rates = tableRates(PHOEBE_ROW);
  assert.ok(Math.abs(rates.node - 360 / (741.483 * 365.25)) < 1e-12, `node ${rates.node}°/day`); // +0.001329
  assert.ok(Math.abs(rates.peri - (360 / (468.321 * 365.25) + 360 / (741.483 * 365.25))) < 1e-12, `closest point ${rates.peri}°/day`); // +0.003434
  assert.ok(rates.node > 0 && rates.peri > 0);
});

test('the table\'s timing is its angles at its epoch, carried to J2000 at its rates', () => {
  const later = { ...PHOEBE_ROW, epochJd: 2451545 + 1000 }; // the angles given 1000 days after J2000
  const rates = tableRates(later);
  const { node, peri, lon, wobble } = tableTiming(later, rates);
  const at = (angle, rate) => ((angle - rate * 1000) % 360 + 360) % 360;
  assert.deepEqual([node[1], peri[1], lon[1]], [rates.node, rates.peri, rates.lon]);
  assert.ok(Math.abs(node[0] - at(192.7, rates.node)) < 1e-9, `node ${node[0]}`);
  assert.ok(Math.abs(peri[0] - at(192.7 + 240.3, rates.peri)) < 1e-9, `closest point ${peri[0]}`);
  assert.ok(Math.abs(lon[0] - at(192.7 + 240.3 + 308, rates.lon)) < 1e-9, `mean longitude ${lon[0]}`);
  assert.equal(wobble, null);
});

test('a period the table leaves out, or gives with a sign, counts by its size', () => {
  assert.deepEqual(tableRates({ ...MOON_ROW, Papsis: null, Pnode: null }), { lon: 360 / 27.322, node: 0, peri: 0 });
  assert.deepEqual(tableRates({ ...MOON_ROW, Pnode: -18.6 }), tableRates(MOON_ROW));
});
