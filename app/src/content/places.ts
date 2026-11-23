import type { Place } from "./types";

/**
 * Markers on the Journey map. Projects link to one with `place: <id>` in their
 * frontmatter; hovering the project's link in the chapter panel highlights it.
 * Coordinates are approximate (building level); check them against a map.
 */
export const places: Place[] = [
  {
    id: "uct",
    name: "University of Cape Town",
    coords: [18.4612, -33.9577], // upper campus
  },
  {
    id: "zutari",
    name: "Zutari, Century City",
    coords: [18.5115, -33.892], // 1 Century City Drive
  },
  {
    id: "plus-techno-z",
    name: "University of Salzburg, Techno-Z",
    coords: [13.0405, 47.8237], // Schillerstraße 30
  },
  {
    id: "ubs-vannes",
    name: "Université Bretagne Sud, Vannes",
    coords: [-2.7486, 47.6447], // Campus de Tohannic
  },
];
