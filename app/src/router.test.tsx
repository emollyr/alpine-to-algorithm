// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { projects } from "@/content/collections";
import { pages, projectPath } from "@/routes";
import { routes } from "./router";

// MapLibre needs WebGL, which jsdom doesn't have; the map is decorative anyway
vi.mock("@/map/MapCanvas", () => ({ MapCanvas: () => null }));
// Same for the fog-of-war map on the Salzburg exploration project page
vi.mock("@/map/FogMap", () => ({ FogMap: () => null }));

const renderAt = (path: string) =>
  render(
    <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />,
  );

describe("routes", () => {
  it.each(Object.values(pages).map((p) => [p.path, p.title]))(
    "%s renders with a heading and sets the tab title",
    async (path, title) => {
      renderAt(path);
      expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
      // The title is set just after the page renders, so wait for it too
      await waitFor(() => expect(document.title).toContain(title));
    },
  );

  it("renders a project page", async () => {
    const p = projects[0];
    renderAt(projectPath(p.slug));
    expect(await screen.findByRole("heading", { level: 1, name: p.title })).toBeTruthy();
  });

  it.each(["/nope", projectPath("no-such-project")])(
    "%s shows not found",
    async (path) => {
      renderAt(path);
      expect(await screen.findByRole("heading", { name: "Page not found" })).toBeTruthy();
    },
  );

  it("marks the current page in the menu", async () => {
    renderAt(pages.about.path);
    await screen.findByRole("heading", { level: 1, name: pages.about.title });
    const nav = screen.getByRole("navigation", { name: "Main" });
    const current = nav.querySelector('[aria-current="page"]');
    expect(current?.textContent).toBe(pages.about.nav);
  });

  it("shows every chapter on the journey, with the first one current", async () => {
    renderAt(pages.journey.path);
    const panel = await screen.findByRole("complementary", { name: "Chapters" });
    const items = panel.querySelectorAll("[data-chapter]");
    expect(items.length).toBeGreaterThan(1);
    expect(items[0].getAttribute("aria-current")).toBe("step");
    expect(screen.getByRole("navigation", { name: "Journey timeline" })).toBeTruthy();
  });
});
