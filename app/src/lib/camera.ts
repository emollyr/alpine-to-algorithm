import type { CameraPreset } from "@/content/types";

const RAD = Math.PI / 180;
const R_KM = 6371;
/**
 * Furthest the camera ever zooms out. At zoom 4 a laptop frame spans only
 * ~60 deg of latitude: Web Mercator stretches area hugely towards the poles,
 * so a wider frame (e.g. southern Africa and Europe together) makes relative
 * sizes look badly wrong. Long legs pan at this height instead of zooming
 * out to fit.
 */
const MIN_ZOOM = 4;
/** Leg phases, as fractions of the leg: zoom out until OUT, pan until IN, then zoom in */
const OUT = 0.3;
const IN = 0.7;

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);
const smoother = (x: number) => x * x * x * (x * (6 * x - 15) + 10);

type LngLat = [number, number];

function toVec([lng, lat]: LngLat): [number, number, number] {
  return [
    Math.cos(lat * RAD) * Math.cos(lng * RAD),
    Math.cos(lat * RAD) * Math.sin(lng * RAD),
    Math.sin(lat * RAD),
  ];
}

export function distanceKm(a: LngLat, b: LngLat): number {
  const [ax, ay, az] = toVec(a);
  const [bx, by, bz] = toVec(b);
  return R_KM * Math.acos(clamp(ax * bx + ay * by + az * bz, -1, 1));
}

/** Point a fraction f along the great-circle path from a to b. */
export function interpolateLngLat(a: LngLat, b: LngLat, f: number): LngLat {
  const A = toVec(a);
  const B = toVec(b);
  const omega = Math.acos(clamp(A[0] * B[0] + A[1] * B[1] + A[2] * B[2], -1, 1));
  if (omega < 1e-9) return a;
  const s = Math.sin(omega);
  const wa = Math.sin((1 - f) * omega) / s;
  const wb = Math.sin(f * omega) / s;
  const x = wa * A[0] + wb * B[0];
  const y = wa * A[1] + wb * B[1];
  const z = wa * A[2] + wb * B[2];
  return [Math.atan2(y, x) / RAD, Math.asin(clamp(z, -1, 1)) / RAD];
}

/**
 * Relative scroll length of each leg between consecutive cameras. Grows with
 * the log of distance, so an intercontinental flight gets clearly more scroll
 * than a hop across town, but not 600x more.
 */
export function legLengths(cams: CameraPreset[]): number[] {
  return cams
    .slice(1)
    .map((c, i) => 1 + Math.log2(1 + distanceKm(cams[i].center, c.center) / 20));
}

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

/**
 * Camera for route position t, where t = 0 rests on chapter 0, t = 1 on
 * chapter 1, and so on. Each leg is three separate moves so the reader can
 * follow where they're going:
 *   1. zoom straight out over the start,
 *   2. pan across at that height (the only sideways movement),
 *   3. zoom straight down onto the destination.
 * The pan height is low enough that the destination is on screen when the
 * pan starts, but never further out than MIN_ZOOM; on longer legs the pan
 * carries the reader there at that regional scale.
 */
export function cameraAt(t: number, cams: CameraPreset[]): CameraPreset {
  const n = cams.length;
  if (n === 0) throw new Error("No cameras");
  if (n === 1) return cams[0];
  const tc = clamp(t, 0, n - 1);
  const i = Math.min(Math.floor(tc), n - 2);
  const f = tc - i;
  const a = cams[i];
  const b = cams[i + 1];

  // Zoom at which the whole leg fits on screen when centred on one end
  // (about z 7.5 for 50 km); never closer than either stop
  const legKm = distanceKm(a.center, b.center);
  const fitFromEnd = 7.5 - Math.log2(Math.max(legKm, 1) / 50);
  const high = clamp(fitFromEnd, MIN_ZOOM, Math.min(a.zoom, b.zoom));

  if (f <= OUT) return { center: a.center, zoom: lerp(a.zoom, high, smoother(f / OUT)) };
  if (f < IN) {
    const g = smoother((f - OUT) / (IN - OUT));
    return { center: interpolateLngLat(a.center, b.center, g), zoom: high };
  }
  return { center: b.center, zoom: lerp(high, b.zoom, smoother((f - IN) / (1 - IN))) };
}
