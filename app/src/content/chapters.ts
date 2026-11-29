import type { Chapter } from "./types";

// The camera travels from chapter to chapter in this order as the reader scrolls.
export const chapters: Chapter[] = [
  {
    id: "cape-town",
    title: "Where it started",
    place: "Cape Town, South Africa",
    when: { start: "2020", end: "2026-08" },
    body: "Studies at UCT and early data science career at an engineering consultancy.",
    // From Century City (north) to Muizenberg (south), with False Bay in view
    camera: { center: [18.47, -34.0], zoom: 10.5 },
  },
  {
    id: "salzburg",
    title: "Year one: Earth Observation & Geoinformatics",
    place: "Salzburg, Austria (PLUS)",
    when: { start: "2026-09", end: "2027-07" },
    body: "First year of the Copernicus Master in Digital Earth.",
    camera: { center: [13.04, 47.8], zoom: 11.5 },
  },
  {
    id: "brittany",
    title: "Year two: GeoData Science & AI4EO",
    place: "Brittany, France (Université Bretagne Sud)",
    when: { start: "2027-09", end: "2028-07" },
    body: "(On the horizon) GeoData Science and AI4EO specialisation track and thesis.",
    camera: { center: [-2.76, 47.66], zoom: 11 },
  },
];
