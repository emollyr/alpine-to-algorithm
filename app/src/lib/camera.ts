import type { CameraPreset } from "@/content/types";

const RAD = Math.PI / 180;
const R_KM = 6371;
/** Furthest the camera ever zooms out (about the whole world on a laptop screen) */
const MIN_ZOOM = 1.5;
/** keepInView zoom = KEEP_IN_VIEW - log2(km); ~15.5 puts a point ~1/3 screen away on a laptop */
const KEEP_IN_VIEW = 15.5;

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
 * Progress along a leg (0-1) -> how far the camera has travelled (0-1).
 * Reading pauses happen in the scroll layout (dwell at each stop, see Story),
 * so the camera only eases in/out over a short `hold` at each end.
 */
export function travelWeight(f: number, hold = 0.05): number {
  return smoother(clamp((f - hold) / (1 - 2 * hold), 0, 1));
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

/**
 * Opacity of chapter i's card at scroll position t: fully shown while the
 * camera rests on it, gone a short way into the next/previous leg.
 */
export function cardOpacity(t: number, i: number, fade = 0.12): number {
  return 1 - smoother(clamp(Math.abs(t - i) / fade, 0, 1));
}

/**
 * Camera for route position t, where t = 0 rests on chapter 0, t = 1 on
 * chapter 1, and so on. Long legs zoom out to frame the journey and zoom back
 * in on arrival.
 */
export function cameraAt(t: number, cams: CameraPreset[]): CameraPreset {
  const n = cams.length;
  if (n === 0) throw new Error("No cameras");
  if (n === 1) return cams[0];
  const tc = clamp(t, 0, n - 1);
  const i = Math.min(Math.floor(tc), n - 2);
  const g = travelWeight(tc - i);
  const a = cams[i];
  const b = cams[i + 1];

  const zoomLinear = a.zoom + (b.zoom - a.zoom) * g;
  const legKm = distanceKm(a.center, b.center);
  // Zoom at which the whole leg is roughly in view (about z 8.5 for 50 km)
  const framing = 8.5 - Math.log2(Math.max(legKm, 1) / 50);
  const lowest = Math.max(MIN_ZOOM, Math.min(a.zoom, b.zoom, framing));
  const arc = zoomLinear - (zoomLinear - lowest) * Math.sin(Math.PI * g);

  // Never be so close in that the start or destination is out of view: zoom
  // out until the nearer endpoint is roughly a third of a screen away. Without
  // this the arc dives in while still hundreds of km out, over open sea.
  const center = interpolateLngLat(a.center, b.center, g);
  const nearestKm = Math.min(distanceKm(center, a.center), distanceKm(center, b.center));
  const keepInView = KEEP_IN_VIEW - Math.log2(Math.max(nearestKm, 1));

  return { center, zoom: Math.max(MIN_ZOOM, Math.min(arc, keepInView)) };
}
