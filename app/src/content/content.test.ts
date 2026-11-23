import { describe, expect, it } from "vitest";
import { formatRange } from "@/lib/dates";
import { chapters } from "./chapters";
import { knownPaths, linksForChapter, projects } from "./collections";
import { places } from "./places";
import { projectSchema } from "./schema";

const chapterIds = new Set(chapters.map((c) => c.id));

describe("content links", () => {
  it("every in-site link points at a real page", () => {
    for (const c of chapters) {
      for (const link of linksForChapter(c.id)) {
        expect(knownPaths.has(link.to), `${c.id} -> ${link.to}`).toBe(true);
      }
    }
  });

  it("every project's chapter exists", () => {
    for (const p of projects) {
      if (p.chapter) expect(chapterIds.has(p.chapter), p.slug).toBe(true);
    }
  });

  it("every project's place exists", () => {
    const placeIds = new Set(places.map((p) => p.id));
    for (const p of projects) {
      if (p.place) expect(placeIds.has(p.place), p.slug).toBe(true);
    }
  });

  it("projects that name a chapter appear on it", () => {
    for (const p of projects.filter((p) => p.chapter)) {
      const labels = linksForChapter(p.chapter!).map((l) => l.label);
      expect(labels).toContain(p.navTitle ?? p.title);
    }
  });
});

describe("project frontmatter", () => {
  const valid = { title: "T", date: "2026-01-15", summary: "S" };

  it("accepts the minimum and fills defaults", () => {
    expect(projectSchema.parse(valid)).toEqual({ ...valid, tags: [], links: [] });
  });

  it.each([
    ["a missing title", { ...valid, title: undefined }],
    ["a non-ISO date", { ...valid, date: "15/01/2026" }],
    ["a misspelt field", { ...valid, sumary: "typo" }],
    ["a link without a URL", { ...valid, links: [{ label: "x", href: "not a url" }] }],
  ])("rejects %s", (_, data) => {
    expect(projectSchema.safeParse(data).success).toBe(false);
  });

  it("loads the real projects with slugs", () => {
    expect(projects.length).toBeGreaterThan(0);
    for (const p of projects) expect(p.slug).toMatch(/^[a-z0-9-]+$/);
  });
});

describe("chapter dates", () => {
  it("start before they end", () => {
    for (const { id, when } of chapters) {
      if (when.end) expect(when.start <= when.end, id).toBe(true);
    }
  });

  it("format readably", () => {
    expect(formatRange({ start: "2026-10", end: "2027-07" })).toBe("Oct 2026 – Jul 2027");
    expect(formatRange({ start: "2019" })).toBe("2019 – now");
  });
});
