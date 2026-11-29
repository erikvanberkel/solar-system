// Places on Earth's surface, expressed in the frame the Starlink satellites
// move in, so dishes, ground stations and satellites can be measured against
// each other. The rotation comes from the same IAU model that turns the drawn
// globe, so a point lands exactly on its spot of the texture.
import { bodyOrientation, sceneBasis } from './rotation.js';
import { BODY_BY_ID } from '../data/bodies.js';

const DEG = Math.PI / 180;
const { equatorialRadiusKm: RE, polarRadiusKm: RP } = BODY_BY_ID.earth;
const MEAN_RADIUS_KM = 6371;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (v) => Math.hypot(v[0], v[1], v[2]);

/**
 * Earth's axes at jd in `frame` coordinates (`frame` = scene unit vectors
 * { x, y, z }, as from equatorOfDateInScene): unit vectors toward latitude 0 /
 * longitude 0, latitude 0 / 90°E, and the north pole.
 */
export function earthFixedBasis(jd, frame) {
  const b = sceneBasis(bodyOrientation('earth', jd));
  const toFrame = (v) => [dot(v, frame.x), dot(v, frame.y), dot(v, frame.z)];
  // The globe's texture puts 90°E on its local −Z axis.
  return { meridian: toFrame(b.x), east: toFrame(b.z.map((c) => -c)), pole: toFrame(b.y) };
}

/** A point on the flattened Earth (as the globe is drawn), `liftKm` above it, in the basis's frame. */
export function surfacePointKm(latDeg, lonDeg, basis, liftKm = 0) {
  const phi = latDeg * DEG, lam = lonDeg * DEG;
  const e = (RE + liftKm) * Math.cos(phi);
  const m = e * Math.cos(lam), n = e * Math.sin(lam), p = (RP + liftKm) * Math.sin(phi);
  const { meridian: a, east: b, pole: c } = basis;
  return [m * a[0] + n * b[0] + p * c[0], m * a[1] + n * b[1] + p * c[1], m * a[2] + n * b[2] + p * c[2]];
}

/** Degrees of the target above the horizon of a ground point (vertical taken through Earth's centre). */
export function elevationDeg(groundKm, targetKm) {
  const d = [targetKm[0] - groundKm[0], targetKm[1] - groundKm[1], targetKm[2] - groundKm[2]];
  const s = dot(d, groundKm) / (len(d) * len(groundKm));
  return Math.asin(Math.min(1, Math.max(-1, s))) / DEG;
}

const angle = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(a, b) / (len(a) * len(b)))));

/** Distance along the ground between the points under two positions. */
export function greatCircleKm(aKm, bKm) {
  return MEAN_RADIUS_KM * angle(aKm, bKm);
}

/** n + 1 points along the ground from a to b, the radius blending from |a| to |b|, plus liftKm. */
export function greatCirclePoints(aKm, bKm, n, liftKm = 0) {
  const w = angle(aKm, bKm);
  const ra = len(aKm), rb = len(bKm);
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    // Slerp of the two directions; falls back to a straight blend when they nearly coincide.
    const s = Math.sin(w);
    const fa = s > 1e-9 ? Math.sin((1 - t) * w) / s : 1 - t;
    const fb = s > 1e-9 ? Math.sin(t * w) / s : t;
    const d = [0, 1, 2].map((i) => (fa * aKm[i]) / ra + (fb * bKm[i]) / rb);
    const r = ra + (rb - ra) * t + liftKm;
    const l = len(d);
    pts.push([(d[0] / l) * r, (d[1] / l) * r, (d[2] / l) * r]);
  }
  return pts;
}
