// Building a simple spacecraft model from its dimensions, and writing it into
// models/<name>.json and models/<name>.bin (the format loadSpacecraftModel
// reads). Used by build-cruise-model.mjs and build-orion-model.mjs.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'models');

/** An empty model with these materials, in metres. */
export function createModel(materials) {
  const positions = [], normals = [];
  const byMaterial = materials.map(() => []); // each material's triangles, as indices of vertices

  /** Adds a vertex at p with normal n (of any length): its index. */
  const vertex = (p, n) => {
    positions.push(...p);
    const l = Math.hypot(...n);
    normals.push(...n.map((x) => Math.round((127 * x) / l)));
    return positions.length / 3 - 1;
  };

  /**
   * Surfaces of revolution round the y axis, in `around` segments. The profile
   * is a list of [material, outline], an outline being [radius, height] points,
   * bottom to top. Each segment of it gets its own rings, so edges stay sharp.
   * `[dx, dz]` moves the axis sideways, for an engine beside the middle.
   */
  function revolve(profile, around, [dx, dz] = [0, 0]) {
    for (const [material, outline] of profile) {
      for (let s = 1; s < outline.length; s++) {
        const [r1, y1] = outline[s - 1], [r2, y2] = outline[s];
        const nr = y2 - y1, ny = -(r2 - r1); // outward, as the outline climbs with the axis on its left
        const ring = (r, y) => Array.from({ length: around + 1 }, (_, k) => {
          const a = (2 * Math.PI * k) / around;
          return vertex([dx + r * Math.cos(a), y, dz + r * Math.sin(a)], [nr * Math.cos(a), ny, nr * Math.sin(a)]);
        });
        const lo = ring(r1, y1), hi = ring(r2, y2);
        for (let k = 0; k < around; k++) byMaterial[material].push(lo[k], hi[k], lo[k + 1], lo[k + 1], hi[k], hi[k + 1]);
      }
    }
  }

  /** Writes the model, centred on the middle of its length (yMin to yMax): { vertexCount, triangleCount, radius, bytes }. */
  async function write(name, { source, units, yMin, yMax }) {
    const centred = positions.map((x, i) => (i % 3 === 1 ? x - (yMin + yMax) / 2 : x));
    const indices = [];
    const groups = byMaterial.map((list, material) => {
      const start = indices.length;
      indices.push(...list);
      return { start, count: list.length, material };
    });
    const vertexCount = centred.length / 3;
    const pad = (bytes) => (4 - (bytes % 4)) % 4;
    const posBytes = Buffer.from(new Float32Array(centred).buffer);
    const norBytes = Buffer.concat([Buffer.from(new Int8Array(normals).buffer), Buffer.alloc(pad(normals.length))]);
    const idxBytes = Buffer.from(new Uint32Array(indices).buffer);
    let radius = 0;
    for (let i = 0; i < centred.length; i += 3) radius = Math.max(radius, Math.hypot(centred[i], centred[i + 1], centred[i + 2]));

    const bin = Buffer.concat([posBytes, norBytes, idxBytes]);
    await mkdir(OUT, { recursive: true });
    await writeFile(join(OUT, `${name}.bin`), bin);
    await writeFile(join(OUT, `${name}.json`), `${JSON.stringify({
      source,
      units,
      radiusM: Number(radius.toFixed(2)),
      vertexCount,
      indexCount: indices.length,
      // Layout of the .bin: Float32 positions, Int8 normals (×127, padded to 4 bytes), Uint32 indices.
      normalsOffset: posBytes.length,
      indicesOffset: posBytes.length + norBytes.length,
      materials,
      groups,
    }, null, 1)}\n`);
    return { vertexCount, triangleCount: indices.length / 3, radius, bytes: bin.length };
  }

  return { vertex, byMaterial, revolve, write };
}
