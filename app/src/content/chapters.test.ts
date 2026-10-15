import { describe, expect, it } from "vitest";
import { chapters } from "./chapters";

describe("chapters", () => {
  it("have unique ids", () => {
    const ids = chapters.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("have valid camera values", () => {
    for (const { camera: c, id } of chapters) {
      expect(Math.abs(c.center[0]), id).toBeLessThanOrEqual(180);
      expect(Math.abs(c.center[1]), id).toBeLessThanOrEqual(90);
      expect(c.pitch, id).toBeGreaterThanOrEqual(0);
      expect(c.pitch, id).toBeLessThanOrEqual(85);
    }
  });
});
