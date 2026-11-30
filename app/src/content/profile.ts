/**
 * About page content, from the CV. No email address on purpose: the site is
 * public and scraped; LinkedIn is the contact route.
 */
export interface CvEntry {
  when: string;
  title: string;
  org: string;
  place: string;
  points: string[];
}

export interface Publication {
  title: string;
  venue: string;
  year: number;
  /** https://doi.org/... or another stable link */
  href?: string;
  /** One honest line on what I contributed */
  role: string;
}

export interface Profile {
  /** The pinned card at the top of the Journey's sidebar: who I am, at a glance */
  intro: {
    pitch: string;
  };
  bio: string[];
  linkedin?: string;
  /** PDF in app/public/, e.g. "cv.pdf" (served under the site's base path) */
  cvFile?: string;
  experience: CvEntry[];
  education: CvEntry[];
  publications: Publication[];
  awards: { title: string; year: string }[];
  skills: { area: string; items: string[] }[];
  languages: string[];
}

export const profile: Profile = {
  intro: {
    pitch:
      "I'm an interdisciplinary (and now international!) Earth observation student, with a background in statistics and industry experience as a data scientist. I'm most interested in climate risk.",
  },
  bio: [
    "I'm an interdisciplinary (and now international!) scientist with a background in statistics, computer science, geographical science, and history. I am specialising in geospatial data science and Earth observation.",
    "My research interest is quantifying risk under climate change to support adaptation and sustainable decision-making. I have professional experience structuring climate-model data for infrastructure vulnerability studies alongside engineers and climate specialists.",
    "In my free time, I am an avid hiker, reader, and crocheter.",
  ],
  linkedin: "https://www.linkedin.com/in/erica-molly-ryan",
  cvFile: undefined, // put a PDF in app/public/ (e.g. "cv.pdf") to offer a download
  experience: [
    {
      when: "Feb 2025 – Aug 2026",
      title: "Graduate Data Scientist",
      org: "Zutari",
      place: "Africa & Middle East",
      points: [
        "Set up a database of climate-model projections for South Africa, preparing data with the climate team for infrastructure vulnerability analyses.",
        "Engineered data workflows that extract and integrate multi-source spatial and design data into a single source of truth for digital twins.",
        "Assessed and improved the asset register of local bulk water infrastructure, including site visits to water treatment plants.",
        "Designed and built web applications to improve data access and cross-team collaboration.",
      ],
    },
    {
      when: "Aug 2024 – Dec 2024",
      title: "Research Assistant",
      org: "African Climate Development Initiative (ACDI), University of Cape Town",
      place: "South Africa",
      points: [
        "Analysed high-resolution JULES land surface model output across Southern Africa (1980–2014) with time series and spatial cluster analysis.",
        "Built R scripts for animated spatio-temporal visualisations of groundwater dynamics.",
      ],
    },
    {
      when: "Aug 2024 – Dec 2024",
      title: "Research Assistant",
      org: "Climate Risk Lab, University of Cape Town",
      place: "South Africa",
      points: [
        "Conducted systematic literature screening to build an early-stage global database of animal mass mortality events, for later hazard and vulnerability mapping.",
      ],
    },
    {
      when: "Jul 2021 – Nov 2023",
      title: "Statistics Tutor",
      org: "University of Cape Town",
      place: "South Africa",
      points: [
        "Taught undergraduate and postgraduate science students R programming, statistical analysis and study design.",
      ],
    },
  ],
  education: [
    {
      when: "Sep 2026 – now",
      title: "Copernicus Master in Digital Earth",
      org: "Paris Lodron University of Salzburg",
      place: "Austria",
      points: [
        "Geodata Science track (AI4EO).",
        "Advanced remote sensing (UAV, satellite, LiDAR, radar, optical), object-based image analysis, big Earth data (Copernicus), spatial statistics, geospatial data model design.",
      ],
    },
    {
      when: "2024",
      title: "BSc Hons Statistics and Data Science",
      org: "University of Cape Town",
      place: "South Africa",
      points: [
        "Thesis: making complex model calibration under uncertainty more accessible (history matching and emulation), applied to epidemiology.",
        "Spatial data science, time series, machine learning, multivariate and Bayesian statistics, simulation.",
      ],
    },
    {
      when: "2020 – 2023",
      title:
        "BSc Applied Statistics, Computer Science, Environmental & Geographical Science, History",
      org: "University of Cape Town",
      place: "South Africa",
      points: [
        "Advanced analytics, machine learning, operations research, software architecture, user-centred design, atmospheric science, systems thinking and sustainability, African intellectual history and gender studies.",
      ],
    },
  ],
  publications: [
    {
      title:
        "Dazzled by the light: the impact of light pollution from ships on seabirds at Tristan da Cunha",
      venue: "Ostrich",
      year: 2021,
      href: "https://doi.org/10.2989/00306525.2021.1984998",
      role: "Co-author: statistical analysis.",
    },
  ],
  awards: [
    {
      title: "First prize, SASA Honours Project Competition",
      year: "2025",
    },
    {
      title: "Second prize, Young Statisticians Poster Competition, SASA conference",
      year: "2025",
    },
    {
      title: "Class medallist, BSc Hons Statistics and Data Science (top student)",
      year: "2024",
    },
    { title: "Harry Crossley Foundation Prestigious Research Fellowship", year: "2024" },
    {
      title: "Hyman Liberman Scholarship (highest marks, science Bachelor's)",
      year: "2024",
    },
    { title: "Computer Science Top Achiever (top 5%)", year: "2022–2023" },
    { title: "Dean's Merit List, multiple class medals", year: "2021–2024" },
  ],
  skills: [
    {
      area: "Geospatial & remote sensing",
      items: [
        "Spatial prediction and kriging",
        "Spatial cluster analysis",
        "QGIS, ArcGIS Pro",
        "Remote sensing (UAV, LiDAR, radar, optical) and OBIA, in training",
      ],
    },
    {
      area: "Statistical modelling",
      items: [
        "Uncertainty quantification and model calibration",
        "Spatial statistics",
        "Machine learning",
      ],
    },
    {
      area: "Data science",
      items: [
        "Python",
        "R",
        "SQL",
        "Java",
        "Azure Pipelines",
        "Apache Airflow",
        "Docker",
      ],
    },
    {
      area: "Web development",
      items: ["TypeScript", "Vue.js", "Pinia", "REST", "GraphQL", "Nginx"],
    },
  ],
  languages: ["English (fluent)", "Afrikaans (basic)"],
};
