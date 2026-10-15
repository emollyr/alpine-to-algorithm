import type { Chapter } from "./types";

// Placeholder copy and coordinates. Replace with your real story.
// Camera values are starting points to tune by eye.
export const chapters: Chapter[] = [
  {
    id: "cape-town",
    title: "Where it started",
    place: "Cape Town, South Africa",
    when: "TODO",
    body: "Studies and early career. TODO: write this chapter.",
    camera: { center: [18.42, -33.96], zoom: 11.5, pitch: 60, bearing: 20 },
  },
  {
    id: "salzburg",
    title: "Year one: Earth Observation & Geoinformatics",
    place: "Salzburg, Austria (PLUS)",
    when: "TODO",
    body: "First year of the Copernicus Master in Digital Earth. TODO: courses and projects.",
    camera: { center: [13.04, 47.8], zoom: 11, pitch: 65, bearing: -25 },
  },
  {
    id: "salzburg-alps",
    title: "Field notes",
    place: "Salzburger Land",
    body: "Hiking, side quests, and the GPS experiment. TODO.",
    camera: { center: [12.9, 47.45], zoom: 10.2, pitch: 70, bearing: 40 },
  },
  {
    id: "brittany",
    title: "Year two: GeoData Science & AI4EO",
    place: "Brittany, France (Université Bretagne Sud)",
    when: "TODO",
    body: "Specialisation track and thesis. TODO: confirm campus and modules.",
    camera: { center: [-2.76, 47.66], zoom: 10.5, pitch: 55, bearing: 0 },
  },
];
