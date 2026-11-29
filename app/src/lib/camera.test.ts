import { describe, expect, it } from "vitest";
import { cameraAt, distanceKm, interpolateLngLat, legLengths } from "./camera";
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

  it("zooms straight out over the start, without moving sideways", () => {
    for (const t of [0.05, 0.15, 0.3]) {
      const cam = cameraAt(t, cams);
      expect(cam.center).toEqual(cams[0].center);
    }
    expect(cameraAt(0.15, cams).zoom).toBeLessThan(cams[0].zoom);
  });

  it("pans only once zoomed out, at a constant height", () => {
    const zooms = [0.35, 0.5, 0.65].map((t) => cameraAt(t, cams).zoom);
    zooms.forEach((z) => expect(z).toBeCloseTo(zooms[0], 6));
    expect(cameraAt(0.5, cams).center).not.toEqual(cams[0].center);
  });

  it("zooms straight down onto the destination", () => {
    for (const t of [0.7, 0.85, 0.95]) {
      expect(cameraAt(t, cams).center).toEqual(cams[1].center);
    }
    expect(cameraAt(0.85, cams).zoom).toBeLessThan(cams[1].zoom);
  });

  it("pans at a regional scale on the intercontinental leg, not the whole world", () => {
    // Cape Town -> Salzburg: zoomed out, but not so far that Mercator's
    // stretching puts southern Africa and Europe in one frame
    const i = chapters.findIndex((c) => c.id === "salzburg") - 1;
    expect(distanceKm(cams[i].center, cams[i + 1].center)).toBeGreaterThan(8000);
    expect(cameraAt(i + 0.5, cams).zoom).toBeCloseTo(4, 6);
  });

  it("caps the zoom-out on every long leg", () => {
    // Salzburg -> Brittany (~1000 km) would fit at ~3.1, but stays at the cap
    const mid = cameraAt(0.5, [
      { center: [13.04, 47.8], zoom: 11.5 },
      { center: [-2.76, 47.66], zoom: 11 },
    ]);
    expect(mid.zoom).toBeCloseTo(4, 6);
  });

  it("zooms out only a little on a short leg", () => {
    // Salzburg -> across town (~15 km)
    const mid = cameraAt(0.5, [
      { center: [13.04, 47.8], zoom: 11.5 },
      { center: [13.12, 47.68], zoom: 11.8 },
    ]);
    expect(mid.zoom).toBeGreaterThan(8);
  });

  it("clamps outside the range", () => {
    expect(cameraAt(-5, cams).zoom).toBeCloseTo(cams[0].zoom, 6);
    expect(cameraAt(99, cams).zoom).toBeCloseTo(cams[cams.length - 1].zoom, 6);
  });
});

describe("legLengths", () => {
  it("has one entry per leg, longer for longer legs", () => {
    expect(legLengths(cams)).toHaveLength(cams.length - 1);
    // Cape Town -> Salzburg (~9000 km) vs Salzburg -> across town (~15 km)
    const legs = legLengths([
      { center: [18.42, -33.96], zoom: 11 },
      { center: [13.04, 47.8], zoom: 11.5 },
      { center: [13.12, 47.68], zoom: 11.8 },
    ]);
    expect(legs[0]).toBeGreaterThan(legs[1] * 3);
    legs.forEach((l) => expect(l).toBeGreaterThanOrEqual(1));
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
