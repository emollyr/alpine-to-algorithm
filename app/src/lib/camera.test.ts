import { describe, expect, it } from "vitest";
import {
  cameraAt,
  cardOpacity,
  distanceKm,
  interpolateLngLat,
  legLengths,
} from "./camera";
import { chapters } from "@/content/chapters";

const cams = chapters.map((c) => c.camera);

describe("cameraAt", () => {
  it("rests exactly on each chapter when t is a whole number", () => {
    cams.forEach((c, i) => {
      const cam = cameraAt(i, cams);
      expect(cam.center[0]).toBeCloseTo(c.center[0], 6);
      expect(cam.center[1]).toBeCloseTo(c.center[1], 6);
      expect(cam.zoom).toBeCloseTo(c.zoom, 6);
    });
  });

  it("eases out of a stop (brief hold at the very start of a leg)", () => {
    const a = cameraAt(0, cams);
    expect(cameraAt(0.03, cams).zoom).toBeCloseTo(a.zoom, 6);
    expect(cameraAt(0.2, cams).zoom).toBeLessThan(a.zoom);
  });

  it("zooms far out on the intercontinental leg", () => {
    const mid = cameraAt(0.5, cams);
    expect(distanceKm(cams[0].center, cams[1].center)).toBeGreaterThan(8000);
    expect(mid.zoom).toBeLessThan(3);
  });

  it("stays zoomed out until the destination is close", () => {
    // t = 0.8 is still a few hundred km short of Salzburg
    expect(cameraAt(0.8, cams).zoom).toBeLessThan(8);
  });

  it("zooms out only a little on a short leg", () => {
    const mid = cameraAt(1.5, cams);
    expect(mid.zoom).toBeGreaterThan(10);
  });

  it("clamps outside the range", () => {
    expect(cameraAt(-5, cams).zoom).toBeCloseTo(cams[0].zoom, 6);
    expect(cameraAt(99, cams).zoom).toBeCloseTo(cams[cams.length - 1].zoom, 6);
  });
});

describe("legLengths", () => {
  it("has one entry per leg, longer for longer legs", () => {
    const legs = legLengths(cams);
    expect(legs).toHaveLength(cams.length - 1);
    // Cape Town -> Salzburg (~9000 km) vs Salzburg -> the Alps (~15 km)
    expect(legs[0]).toBeGreaterThan(legs[1] * 3);
    legs.forEach((l) => expect(l).toBeGreaterThanOrEqual(1));
  });
});

describe("cardOpacity", () => {
  it("is fully shown at its stop and hidden away from it", () => {
    expect(cardOpacity(1, 1)).toBe(1);
    expect(cardOpacity(1.5, 1)).toBe(0);
    expect(cardOpacity(0.5, 1)).toBe(0);
    const mid = cardOpacity(1.06, 1);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
  });
});

describe("interpolateLngLat", () => {
  it("returns the endpoints", () => {
    const a: [number, number] = [18.42, -33.96];
    const b: [number, number] = [13.04, 47.8];
    expect(interpolateLngLat(a, b, 0)[1]).toBeCloseTo(a[1], 6);
    expect(interpolateLngLat(a, b, 1)[1]).toBeCloseTo(b[1], 6);
  });
});
