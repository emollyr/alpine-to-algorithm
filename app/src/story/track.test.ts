import { describe, expect, it } from "vitest";
import { chapters } from "@/content/chapters";
import {
  DWELL,
  LEAD_IN,
  nowChapter,
  routePosition,
  stopTops,
  timelinePosition,
  tops,
  trackHeight,
} from "./track";

describe("scroll track", () => {
  it("has one increasing stop per chapter, all inside the track", () => {
    expect(tops).toHaveLength(chapters.length);
    expect(tops[0]).toBe(LEAD_IN);
    tops.slice(1).forEach((top, i) => expect(top).toBeGreaterThan(tops[i] + DWELL));
    expect(tops[tops.length - 1] + DWELL).toBeLessThan(trackHeight);
  });

  it("gives longer legs more scroll", () => {
    const t = stopTops([1, 4]);
    expect(t[2] - t[1]).toBeGreaterThan(t[1] - t[0]);
  });
});

describe("routePosition", () => {
  it("undoes timelinePosition", () => {
    for (const t of [0, 0.3, 0.5, 1, 1.5, chapters.length - 1]) {
      expect(routePosition(timelinePosition(t))).toBeCloseTo(t);
    }
    expect(routePosition(0.625, [0, 100, 400])).toBeCloseTo(1.5);
  });

  it("clamps off the ends of the bar", () => {
    expect(routePosition(-1)).toBe(0);
    expect(routePosition(2)).toBeCloseTo(chapters.length - 1);
  });
});

describe("nowChapter", () => {
  const list = [
    { when: { start: "2019", end: "2026-09" } },
    { when: { start: "2026-10", end: "2027-07" } },
    { when: { start: "2026-10", end: "2027-07" } },
    { when: { start: "2027-09", end: "2028-07" } },
  ];

  it("picks the first chapter whose dates include today", () => {
    expect(nowChapter(list, "2026-11-20")).toBe(1);
    expect(nowChapter(list, "2026-09-30")).toBe(0); // end month is inclusive
    expect(nowChapter(list, "2027-07-31")).toBe(1);
  });

  it("falls back to the latest chapter that has started", () => {
    expect(nowChapter(list, "2027-08-15")).toBe(2);
    expect(nowChapter(list, "2030-01-01")).toBe(3);
    expect(nowChapter(list, "2010-01-01")).toBe(0);
  });
});

describe("timelinePosition", () => {
  it("runs from 0 at the first stop to 1 at the last, never backwards", () => {
    expect(timelinePosition(0)).toBe(0);
    expect(timelinePosition(chapters.length - 1)).toBe(1);
    let prev = -1;
    for (let t = 0; t <= chapters.length - 1; t += 0.1) {
      const p = timelinePosition(t);
      expect(p).toBeGreaterThanOrEqual(prev);
      prev = p;
    }
  });

  it("clamps outside the route", () => {
    expect(timelinePosition(-2)).toBe(0);
    expect(timelinePosition(99)).toBe(1);
  });

  it("spaces stops like the scroll", () => {
    // stops at 0, 100, 400: chapter 1 is a quarter of the way along
    expect(timelinePosition(1, [0, 100, 400])).toBeCloseTo(0.25);
    expect(timelinePosition(1.5, [0, 100, 400])).toBeCloseTo(0.625);
  });
});
