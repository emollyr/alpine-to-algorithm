import type { Chapter } from "./types";

// The camera travels from chapter to chapter in this order as the reader scrolls.
// Title = field of work, subtitle = role at the time, body = one short first-person line.
export const chapters: Chapter[] = [
  {
    id: "cape-town",
    title: "Statistics, Computing & Geography",
    subtitle:
      "Undergraduate across two faculties, statistics tutor and research assistant",
    place: "Cape Town, South Africa (UCT)",
    when: { start: "2020", end: "2024" },
    body: "I studied applied statistics, computer science, environmental & geographical science and history at UCT, then did my Honours in statistics and data science. I put my statistics to work on environmental and climate research.",
    marker: "uct",
    // From Century City (north) to Muizenberg (south), with False Bay in view
    camera: { center: [18.47, -34.0], zoom: 10.5 },
  },
  {
    id: "industry",
    title: "Infrastructure & Climate Data",
    subtitle: "Graduate Data Scientist at Zutari",
    place: "Cape Town, South Africa (Zutari)",
    when: { start: "2025-02", end: "2026-08" },
    body: "My first role in industry, at an engineering consultancy: building data systems for infrastructure design and climate risk.",
    marker: "zutari",
    // Same view, panned a little north towards Century City
    camera: { center: [18.5, -33.94], zoom: 10.5 },
  },
  {
    id: "salzburg",
    title: "Earth Observation & Geoinformatics",
    subtitle: "CDE Year one · EMJM Master's student",
    place: "Salzburg, Austria (PLUS)",
    when: { start: "2026-09", end: "2027-07" },
    body: "Remote sensing, spatial analysis and big Earth data at the University of Salzburg.",
    marker: "plus-techno-z",
    camera: { center: [13.04, 47.8], zoom: 11.5 },
  },
  {
    id: "brittany",
    title: "GeoData Science & AI4EO",
    subtitle: "CDE Year two · EMJM Master's student",
    place: "Brittany, France (UBS)",
    when: { start: "2027-09", end: "2028-07" },
    body: "On the horizon: specialising in AI for Earth observation, and my thesis.",
    marker: "ubs-vannes",
    camera: { center: [-2.76, 47.66], zoom: 11 },
  },
];
